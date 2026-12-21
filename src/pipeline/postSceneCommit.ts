/**
 * @module pipeline/postSceneCommit
 * Autonomous post-scene commit pipeline executing:
 *  0. Upstream Name Audit + cross-call rename cascade + prose patch
 *  1. Exact single-scene bi-temporal rollback (`rollbackMemoryForSingleScene`)
 *  2. Entity creation/alias resolution (`temp_id -> real_id`)
 *  3. Objective state slots, pinned flags, ending handoff, linear clock advance
 *  4. Autonomous Canon Conflict Gate (secret scrub, >=0.96 dedup, 0.80–0.95 LLM gate, user_canon inviolable)
 *  5. Call 1 commit (cast, states, relationships, GESM with resolved entities, series/serial, story_memory)
 */

import { MEMORY_LIMITS, WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { removeCastTimelineEntriesAtCoord } from '@/domain/cast';
import {
    buildFallbackSceneDelta,
    commitEpistemicSceneDeltas,
    ensureEpistemicGraph,
    formatSceneCoord,
    renderStorySoFar,
    resolveSequenceParentAct,
    sanitizeScenePlotDelta,
    syncWorldUpdateCast,
    syncWorldUpdateCharacterStates,
    syncWorldUpdateRelationships,
    textTellsSecret,
    upsertSceneMemoryDelta,
    type ContinuityStoryState,
    type EpistemicCallAIFn,
    type WorldUpdateStoryState
} from '@/domain/continuity';
import { compareSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import {
    cloneUnifiedMemory,
    commitCustodyTransfer,
    commitPinnedFlag,
    commitSlotUpdate,
    compactMemoryHistory,
    computeEffectiveStoryDay,
    ensureCharacterRefEntity,
    extractSceneTransitionText,
    getStoryDayAtCoord,
    migrateLegacyStoryToUnifiedMemory,
    nextSeasonForDayDelta,
    parseTransition,
    resolveBlueprintEntities,
    resolveOrCreateEntity,
    resolvePinnedFlag,
    rollbackMemoryForSingleScene,
    type LegacyMigratableStory
} from '@/domain/memory';
import { applyLongformSceneReport } from '@/domain/serial';
import { describeViolation } from '@/domain/series';
import { applyCascadingNameReplacements as domainApplyCascadingNameReplacements } from '@/domain/slop';
import { actForSequence, formOf, getSceneActiveCast, storySequenceCount, type ActiveCastMember } from '@/domain/story';
import type { CastMember, SceneBlueprint, Story, UnifiedStoryMemory } from '@/types';
import {
    asArray,
    asNumber,
    asOptionalRecord,
    asRecord,
    asString,
    asStringArray,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { cascadeStringFields, getAuditFn, repairBannedEntitiesWithAI } from './continuityBannedEntityRepair';
import { applyCanonConflictGate, resolveEntityRef, resolvePlaceEntityRef } from './postSceneCanonGate';
import {
    extractPostSceneMemoryDeltas,
    type PostSceneNarrativePayload,
    type PostSceneWorldPayload
} from './postSceneExtraction';
import {
    canAcceptPinnedFlag,
    isRedundantBaselineSlotUpdate,
    reconcileInjuryStateSlots,
    synthesizeFallbackStoryEvents
} from './postSceneReconcile';
import { unrevealedSecretsAt } from './proseCastSanitization';

function sceneRecallMeta(scene: Record<string, unknown>): { characters?: string[]; place?: string } {
    const rawCast = scene.characters_present;
    const characters = (Array.isArray(rawCast) ? rawCast : asStringArray(rawCast))
        .map((c) => (typeof c === 'string' ? c : asString(asRecord(c).name)).trim())
        .filter(Boolean);
    const place = asString(scene.location || scene.setting).trim();
    return {
        ...(characters.length > 0 ? { characters } : {}),
        ...(place ? { place: place.length > 80 ? `${place.slice(0, 77)}...` : place } : {})
    };
}

/**
 * Unified post-scene memory extraction & autonomous commit replacing the legacy
 * single-call Archivist + hidden Lore Merger + Tier 6.5 Lore Extraction loop.
 */
export async function runPostSceneMemoryUpdate(
    ctx: PipelineRuntimeContext,
    storyState: PipelineStory,
    sequenceIndex: number,
    sceneIdx: number
): Promise<PipelineStory> {
    try {
        const scenesMap = asRecord(storyState.scenes);
        const scenes = asArray<Record<string, unknown>>(
            scenesMap[`${sequenceIndex}`] || scenesMap[`${sequenceIndex}-0`] || []
        );
        const scene = asRecord(scenes[sceneIdx] || scenes[0] || { title: 'Scene', description: 'Scene' });
        const sequences = asArray<Record<string, unknown>>(storyState.sequences);
        const sequenceData = asRecord(
            sequences[sequenceIndex] || {
                number: sequenceIndex + 1,
                parent_act: actForSequence(sequenceIndex + 1, formOf(storyState))
            }
        );
        const seqNum = asNumber(sequenceData.number, sequenceIndex + 1);
        const sceneNum = sceneIdx + 1;
        const sceneCoord = formatSceneCoord(seqNum, sceneNum);
        const sId = `${sequenceIndex}-${sceneIdx}`;
        const proseMap = asRecord(storyState.prose);
        const finalProseText = asString(asOptionalRecord(proseMap[sId])?.final);
        const castList = asArray<ActiveCastMember>(storyState.cast);
        const activeCast = getSceneActiveCast(scene as SceneBlueprint & Record<string, unknown>, castList);
        const unrevealed = unrevealedSecretsAt(storyState as never, seqNum);
        const castNames = castList.map((c) => asString(c.name)).filter(Boolean);

        // Prepare working clone with unified memory guaranteed
        const rawMem = storyState.memory as UnifiedStoryMemory | undefined;
        const workingMemory: UnifiedStoryMemory = rawMem?.version === 1
            ? cloneUnifiedMemory(rawMem)
            : migrateLegacyStoryToUnifiedMemory({ ...storyState } as LegacyMigratableStory);
        const diagnostics: string[] = [];

        const transition = parseTransition(extractSceneTransitionText(scene));
        const baseStoryDay = getStoryDayAtCoord(workingMemory, sceneCoord, storyState as ContinuityStoryState);
        const { effectiveStoryDay, timelineMode } = computeEffectiveStoryDay(
            baseStoryDay,
            transition,
            scene.timeline_mode as 'linear' | 'flashback' | 'parallel' | undefined
        );
        const resolvedBefore = resolveBlueprintEntities(workingMemory, castList, scene as never);

        const extracted = await extractPostSceneMemoryDeltas({
            ctx,
            storyState,
            memory: workingMemory,
            scene,
            proseText: finalProseText,
            activeCast,
            sceneCoord,
            effectiveStoryDay,
            isContinuous: transition.isContinuous,
            settingId: resolvedBefore.settingId
        });

        let narrative: PostSceneNarrativePayload | null = extracted.narrative;
        let world: PostSceneWorldPayload | null = extracted.world;
        let effectiveProseText = finalProseText;
        let updatedProseMap = proseMap;

        // Step 0: Upstream Name Audit on Call 1 `new_characters`, cascading across BOTH calls + prose
        const slopConfig = ctx.getSlopConfig();
        const newChars = asArray<CastMember & Record<string, unknown>>(narrative?.new_characters);
        if (
            newChars.length > 0 &&
            slopConfig?.enableSlopAudit !== false &&
            slopConfig?.enableUpstreamNameAudit !== false
        ) {
            try {
                const auditFn = getAuditFn(ctx);
                const archAudit = auditFn({
                    characters: newChars,
                    existingCast: asArray<CastMember>(storyState.cast),
                    slopConfig,
                    story: storyState
                });
                if (!archAudit.valid && archAudit.violations.length > 0) {
                    const existingNames = castNames.concat(newChars.map((c) => asString(c.name))).filter(Boolean);
                    const { renameMap } = await repairBannedEntitiesWithAI(ctx, {
                        violations: archAudit.violations,
                        existingNames,
                        storyContext: `${asString(storyState.concept)}\n${asString(scene.description)}`,
                        story: storyState
                    });
                    if (Object.keys(renameMap).length > 0) {
                        const replaceFn = ctx.applyCascadingNameReplacements || domainApplyCascadingNameReplacements;
                        if (narrative) narrative = cascadeStringFields(narrative, renameMap, replaceFn) as PostSceneNarrativePayload;
                        if (world) world = cascadeStringFields(world, renameMap, replaceFn) as PostSceneWorldPayload;
                        const repairedProse = replaceFn(finalProseText, renameMap);
                        if (repairedProse && repairedProse !== finalProseText && proseMap[sId]) {
                            effectiveProseText = repairedProse;
                            updatedProseMap = {
                                ...proseMap,
                                [sId]: { ...asRecord(proseMap[sId]), final: repairedProse, draft: repairedProse }
                            };
                        }
                        ctx.showToast(
                            `Upstream Name Audit: Renamed ${Object.keys(renameMap)
                                .map((k) => `${k} → ${renameMap[k]}`)
                                .join(', ')}`,
                            'info'
                        );
                    }
                }
            } catch (auditErr) {
                console.warn('[postSceneCommit] Entity name audit warning:', auditErr);
            }
        }

        const workingStory: PipelineStory = {
            ...storyState,
            cast: castList.map((m) => removeCastTimelineEntriesAtCoord(m, sceneCoord, storyState as never)),
            prose: updatedProseMap,
            memory: workingMemory,
            epistemic_graph: JSON.parse(JSON.stringify(ensureEpistemicGraph(storyState as ContinuityStoryState)))
        };

        // Step 1: Exact single-scene atomic rollback (preserves later scenes)
        rollbackMemoryForSingleScene(workingStory as never, sceneCoord);

        // Step 2: Ensure cast character_ref + resolve/create Call 2 entities & aliases
        for (const member of castList) {
            if (member?.name) ensureCharacterRefEntity(workingMemory, { id: member.id, name: member.name }, '0.0');
        }
        const tempIdMap = new Map<string, string>();
        let createdThisScene = 0;
        for (const cand of asArray<NonNullable<PostSceneWorldPayload['entity_creations']>[number]>(world?.entity_creations)) {
            const prim = cand.primitive;
            if (!prim || !cand.canonical_name) continue;
            const res = resolveOrCreateEntity(
                workingMemory,
                {
                    primitive: prim,
                    subtype: cand.subtype,
                    canonical_name: cand.canonical_name,
                    aliases: cand.aliases,
                    parent_place_id: resolvePlaceEntityRef(workingMemory, cand.parent_place_id, tempIdMap, diagnostics, `entity "${cand.canonical_name}"`),
                    connects_place_ids: cand.connects_place_ids
                        ? cand.connects_place_ids
                              .map((p) => resolvePlaceEntityRef(workingMemory, p, tempIdMap, diagnostics, `entity "${cand.canonical_name}"`))
                              .filter((id): id is string => Boolean(id))
                        : null,
                    attached_to: resolveEntityRef(workingMemory, cand.attached_to, tempIdMap)
                },
                sceneCoord,
                { createdThisScene, maxCreations: MEMORY_LIMITS.maxEntityCreationsPerScene }
            );
            if (res.created) createdThisScene++;
            if (cand.temp_id && res.id) tempIdMap.set(cand.temp_id, res.id);
        }
        for (const al of asArray<NonNullable<PostSceneWorldPayload['alias_additions']>[number]>(world?.alias_additions)) {
            const eid = resolveEntityRef(workingMemory, al.entity_id, tempIdMap);
            const cleanAlias = asString(al.alias).trim();
            const ent = eid ? workingMemory.entities[eid] : undefined;
            if (ent && cleanAlias && ent.canonical_name.toLowerCase() !== cleanAlias.toLowerCase() && !ent.aliases.some((a) => a.toLowerCase() === cleanAlias.toLowerCase())) {
                ent.aliases.push(cleanAlias);
                if (!Array.isArray(workingMemory.alias_records)) workingMemory.alias_records = [];
                workingMemory.alias_records.push({
                    id: `alias_${Date.now().toString(36)}_${workingMemory.alias_records.length}`,
                    entity_id: ent.id,
                    alias: cleanAlias,
                    created_coord: sceneCoord
                });
            }
        }

        // Step 3: Commit state slots, custody transfers, pinned flags, handoff, and clock
        let seasonUpdatedByCall2 = false;
        for (const su of asArray<NonNullable<PostSceneWorldPayload['slot_updates']>[number]>(world?.slot_updates)) {
            const eid = resolveEntityRef(workingMemory, su.entity_id, tempIdMap);
            if (!eid || !su.slot_key || !su.value) {
                diagnostics.push(`Skipped slot_update (unresolved entity/field): ${String(su.entity_id)}.${String(su.slot_key)}=${String(su.value)}`);
                continue;
            }
            if (isRedundantBaselineSlotUpdate(workingMemory, eid, su.slot_key, su.value)) {
                diagnostics.push(`Skipped baseline default slot_update (${eid}.${su.slot_key}=${su.value}).`);
                continue;
            }
            const committed = commitSlotUpdate(
                workingMemory,
                { entity_id: eid, slot_key: su.slot_key, value: su.value, detail_note: su.detail_note, quote_evidence: su.quote_evidence },
                sceneCoord,
                effectiveStoryDay
            );
            if (!committed) {
                diagnostics.push(`Rejected slot_update (${eid}.${su.slot_key}=${su.value}): invalid key, subtype, or enum.`);
            } else if (eid === WORLD_SINGLETON_ID && committed.slot_key === 'season') {
                seasonUpdatedByCall2 = true;
            }
        }
        for (const tr of asArray<NonNullable<PostSceneWorldPayload['custody_transfers']>[number]>(world?.custody_transfers)) {
            const oid = resolveEntityRef(workingMemory, tr.object_id, tempIdMap);
            const hid = resolveEntityRef(workingMemory, tr.to_holder_id, tempIdMap);
            if (!oid || !hid) {
                diagnostics.push(`Skipped custody_transfer (unresolved): ${String(tr.object_id)} -> ${String(tr.to_holder_id)}`);
                continue;
            }
            const res = commitCustodyTransfer(
                workingMemory,
                { object_id: oid, to_holder_id: hid, quote_evidence: tr.quote_evidence },
                sceneCoord
            );
            if (!res.ok && res.reason) diagnostics.push(res.reason);
        }
        if (timelineMode === 'linear' && !seasonUpdatedByCall2 && transition.dayDelta >= 90) {
            const seasonHead = workingMemory.active_heads[`${WORLD_SINGLETON_ID}::season`];
            const curSeason = seasonHead ? workingMemory.state_slots.find((s) => s.id === seasonHead)?.value : undefined;
            const advanced = nextSeasonForDayDelta(curSeason, transition.dayDelta);
            if (advanced) commitSlotUpdate(workingMemory, { entity_id: WORLD_SINGLETON_ID, slot_key: 'season', value: advanced }, sceneCoord, effectiveStoryDay);
        }
        let acceptedFlagsThisScene = 0;
        for (const pf of asArray<NonNullable<PostSceneWorldPayload['pinned_flag_creations']>[number]>(world?.pinned_flag_creations)) {
            const statement = asString(pf.statement).trim();
            if (!statement) continue;
            if (unrevealed.some((sec) => sec.truth && textTellsSecret(statement, sec.truth, castNames))) continue;
            const rawFlagOrEntity = asString(pf.entity_id).trim();
            const targetFlag = rawFlagOrEntity ? workingMemory.pinned_flags.find((f) => f.id === rawFlagOrEntity) : undefined;
            const gate = canAcceptPinnedFlag(workingMemory, statement, acceptedFlagsThisScene, targetFlag?.id);
            if (!gate.ok) {
                if (gate.reason) diagnostics.push(gate.reason);
                continue;
            }
            const eid = targetFlag ? targetFlag.entity_id : resolveEntityRef(workingMemory, pf.entity_id, tempIdMap) || WORLD_SINGLETON_ID;
            const committed = commitPinnedFlag(workingMemory, { entity_id: eid, statement, quote_evidence: pf.quote_evidence }, sceneCoord);
            if (committed) acceptedFlagsThisScene++;
            if (targetFlag && targetFlag.resolved_at_coord === null && committed && committed.id !== targetFlag.id) {
                resolvePinnedFlag(workingMemory, targetFlag.id, sceneCoord);
                diagnostics.push(`Superseded pinned_flag ${targetFlag.id} via entity_id reference.`);
            }
        }
        for (const flagId of asArray<string>(world?.resolved_pinned_flag_ids)) {
            if (flagId) resolvePinnedFlag(workingMemory, flagId, sceneCoord);
        }
        const handoffBullets = asArray<string>(world?.continuity_handoff)
            .map((b) => String(b || '').trim())
            .filter(Boolean)
            .slice(0, MEMORY_LIMITS.maxHandoffBullets);
        if (handoffBullets.length > 0) {
            workingMemory.scene_handoffs.push({
                coord: sceneCoord,
                bullets: handoffBullets,
                story_day: effectiveStoryDay
            });
        }
        if (
            timelineMode === 'linear' &&
            compareSceneCoordinates(sceneCoord, workingMemory.world_clock?.last_coord || '0.0', workingStory as ContinuityStoryState) >= 0
        ) {
            workingMemory.world_clock = { story_day: effectiveStoryDay, last_coord: sceneCoord };
        }

        // Step 4: Autonomous Canon Conflict Gate
        const emergentCanon = asArray<NonNullable<PostSceneWorldPayload['emergent_canon']>[number]>(world?.emergent_canon);
        if (emergentCanon.length > 0) {
            await applyCanonConflictGate({
                ctx,
                storyId: asString(storyState.id),
                memory: workingMemory,
                candidates: emergentCanon,
                tempIdMap,
                sceneCoord,
                unrevealedSecrets: unrevealed,
                castNames,
                diagnostics
            });
        }

        const rawSynopsis = sanitizeScenePlotDelta(asString(narrative?.scene_synopsis));
        const effectiveSynopsis =
            rawSynopsis.length >= 15
                ? rawSynopsis
                : buildFallbackSceneDelta(scene, sequenceIndex, sceneIdx, effectiveProseText);

        // Step 5: Commit Call 1 (cast + fallback story_events, states, injury reconcile, relationships, GESM, story_memory)
        let resultStory: PipelineStory = { ...workingStory, memory: workingMemory };
        const narrativeForCommit = synthesizeFallbackStoryEvents(narrative, activeCast, effectiveSynopsis, asString(scene.pov_character));
        if (narrativeForCommit) {
            reconcileInjuryStateSlots(workingMemory, narrativeForCommit, sceneCoord, effectiveStoryDay, diagnostics, activeCast);
            const newCast = syncWorldUpdateCast(resultStory as unknown as WorldUpdateStoryState, narrativeForCommit, sceneCoord);
            for (const member of newCast) {
                if (member?.name) ensureCharacterRefEntity(workingMemory, { id: member.id, name: member.name }, sceneCoord);
            }
            const resolvedSettingName = resolvedBefore.settingId
                ? workingMemory.entities[resolvedBefore.settingId]?.canonical_name
                : undefined;
            const patchedNarrative = resolvedSettingName && narrativeForCommit.character_state_updates
                ? {
                      ...narrativeForCommit,
                      character_state_updates: narrativeForCommit.character_state_updates.map((u) => ({
                          ...u,
                          location: u.location && u.location !== 'Active scene' ? u.location : resolvedSettingName
                      }))
                  }
                : narrativeForCommit;
            const newCharStates = syncWorldUpdateCharacterStates(
                resultStory as unknown as WorldUpdateStoryState,
                patchedNarrative,
                newCast,
                sceneCoord
            );
            const newRels = syncWorldUpdateRelationships(
                resultStory as unknown as WorldUpdateStoryState,
                narrativeForCommit.relationship_updates,
                newCast,
                asNumber(sequenceData.parent_act, 1),
                sceneCoord
            );
            resultStory = { ...resultStory, cast: newCast, character_states: newCharStates, relationships: newRels };

            const resolvedTransitions = asArray<Record<string, unknown>>(narrativeForCommit.epistemic_transitions).map((t) => {
                const next = { ...t };
                if (typeof t.object_id === 'string' && t.object_id.trim()) {
                    const resolvedObj = resolveEntityRef(workingMemory, t.object_id, tempIdMap);
                    if (resolvedObj) next.object_id = resolvedObj;
                }
                if (typeof t.anchor_entity === 'string' && t.anchor_entity.trim()) {
                    const resolvedAnchor = resolveEntityRef(workingMemory, t.anchor_entity, tempIdMap);
                    if (resolvedAnchor) next.anchor_entity = resolvedAnchor;
                }
                return next;
            });
            const callAiBridge: EpistemicCallAIFn = (p, sys, schema, label, tier) =>
                ctx.callAI(p, sys, schema, label, tier);
            await commitEpistemicSceneDeltas(
                resultStory as ContinuityStoryState,
                resolvedTransitions,
                sceneCoord,
                scene,
                callAiBridge,
                { enableSleepCycleConsolidation: false }
            );

            const sceneCast = scene.characters_present;
            const seriesResult = applyLongformSceneReport(
                resultStory as Partial<Story>,
                narrative,
                asString(scene.number) || sceneCoord,
                {
                    seqNum,
                    sceneIdx,
                    sceneCount: asArray(asRecord(resultStory.scenes)[`${sequenceIndex}`]).length || sceneIdx + 1,
                    sequenceCount: asArray(resultStory.sequences).length || storySequenceCount(resultStory),
                    sceneKey: sId,
                    charactersPresent: (Array.isArray(sceneCast) ? sceneCast : asStringArray(sceneCast))
                        .map((c) => (typeof c === 'string' ? c : asString(asRecord(c).name)))
                        .filter(Boolean),
                    pov: asString(scene.pov_character) || undefined
                }
            );
            seriesResult.serialNotes.forEach((n) => ctx.showToast?.(n, 'info'));
            seriesResult.openedThreads.forEach((t) => ctx.showToast?.(`Series thread opened: ${t.title}`, 'info'));
            seriesResult.newViolations.forEach((v) => ctx.showToast?.(describeViolation(v), 'warning'));
            resultStory = { ...resultStory, ...seriesResult.patch } as PipelineStory;
        }

        const nextMemory = upsertSceneMemoryDelta(resultStory.story_memory, {
            key: sId,
            seqIdx: sequenceIndex,
            sceneIdx,
            sceneNumber: asString(scene.number) || sceneCoord,
            title: asString(scene.title) || `Scene ${sceneCoord}`,
            synopsis: effectiveSynopsis,
            importance: asNumber(narrative?.scene_importance, 0) || undefined,
            ...sceneRecallMeta(scene),
            parentAct: resolveSequenceParentAct(sequenceData, sequenceIndex, formOf(storyState)),
            totalScenesInSeq: scenes.length
        });

        compactMemoryHistory(workingMemory, resultStory as ContinuityStoryState);
        if (diagnostics.length > 0) {
            console.warn(`[postSceneCommit] Scene ${sceneCoord} diagnostics:`, diagnostics);
            ctx.logPipelineValidation?.(
                'Post-Scene Memory Diagnostics',
                true,
                diagnostics.slice(0, 6).join(' | '),
                null,
                { tierName: 'Archivist', type: 'memory_diagnostics', actionTaken: `${diagnostics.length} note(s)` }
            );
        }

        const clearedProseMap = updatedProseMap[sId]
            ? {
                  ...updatedProseMap,
                  [sId]: { ...asRecord(updatedProseMap[sId]), memory_stale: false }
              }
            : updatedProseMap;

        return {
            ...resultStory,
            prose: clearedProseMap,
            memory: workingMemory,
            story_memory: nextMemory,
            story_so_far: renderStorySoFar(nextMemory, resultStory)
        };
    } catch (err) {
        console.warn('[runPostSceneMemoryUpdate] Post-scene update failed or skipped:', err);
        return storyState;
    }
}
