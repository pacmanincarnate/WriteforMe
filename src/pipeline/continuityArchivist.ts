/**
 * @module pipeline/continuityArchivist
 * TIER 6.4 shared scene archivist: extracts scene deltas, continuity ledger
 * updates, lore, epistemic transitions, and serial thread notes after writing.
 */

import {
    buildFallbackSceneDelta,
    ensureEpistemicGraph,
    formatArchivistBlueprintContext,
    formatCanonicalWorldFactsForArchivist,
    formatKnownCharacterBackstoryForArchivist,
    normalizeEntityId,
    renderStorySoFar,
    resolveSequenceParentAct,
    sanitizeScenePlotDelta,
    selectActivePropositionsForPrompt,
    upsertSceneMemoryDelta,
    type ContinuityStoryState,
    type WorldUpdatesPayload
} from '@/domain/continuity';
import {
    applyLongformSceneReport,
    formatLongformContinuityAddendum,
    type SerialSceneReport
} from '@/domain/serial';
import { describeViolation, type SeriesSceneReport } from '@/domain/series';
import { applyCascadingNameReplacements as domainApplyCascadingNameReplacements } from '@/domain/slop';
import {
    actForSequence,
    formOf,
    getSceneActiveCast,
    selectRelevantLoreTopics,
    storySequenceCount,
    type ActiveCastMember
} from '@/domain/story';
import { PROMPTS } from '@/prompts';
import type { CastMember, SceneBlueprint, Story } from '@/types';
import { extractTag } from '@/utils';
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
import {
    cascadeStringFields,
    getAuditFn,
    repairBannedEntitiesWithAI
} from './continuityBannedEntityRepair';
import { handleWorldUpdates } from './lorePipeline';

function getCascadeReplaceFn(ctx: PipelineRuntimeContext) {
    return ctx.applyCascadingNameReplacements || domainApplyCascadingNameReplacements;
}

/** Who was in a scene and where, from its blueprint: what scene recall ranks and labels by. */
function sceneRecallContext(scene: Record<string, unknown>): { characters?: string[]; place?: string } {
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

/** TIER 6.4: Shared scene archivist executed after writing and directive verification. */
export async function runArchivistForScene(
    ctx: PipelineRuntimeContext,
    storyState: PipelineStory,
    sequenceIndex: number,
    sceneIdx: number
): Promise<PipelineStory> {
    try {
        const scenesMap = asRecord(storyState.scenes);
        const scenesRaw =
            scenesMap[`${sequenceIndex}`] ||
            scenesMap[`${sequenceIndex}-0`] ||
            scenesMap[`0-${sequenceIndex}`] ||
            scenesMap['0-0'] ||
            [];
        const scenes = asArray<Record<string, unknown>>(scenesRaw);
        const scene = asRecord(
            scenes[sceneIdx] || scenes[0] || { title: 'Scene', description: 'Scene', cast_names: [] }
        );
        const sequences = asArray<Record<string, unknown>>(storyState.sequences);
        const sequenceData = asRecord(
            sequences[sequenceIndex] || {
                number: sequenceIndex + 1,
                parent_act: actForSequence(sequenceIndex + 1, formOf(storyState))
            }
        );
        const proseMap = asRecord(storyState.prose);
        const finalProseText = asString(asOptionalRecord(proseMap[`${sequenceIndex}-${sceneIdx}`])?.final);
        const castList = asArray<ActiveCastMember>(storyState.cast);
        const activeCast = getSceneActiveCast(scene as SceneBlueprint & Record<string, unknown>, castList);
        const currentLoreList = selectRelevantLoreTopics(
            asArray<Record<string, unknown>>(storyState.lore),
            finalProseText,
            100
        );
        const archivistBlueprint = formatArchivistBlueprintContext(scene);
        const targetDeltas = asArray(scene.target_epistemic_deltas);
        const epistemicContractBlock =
            targetDeltas.length > 0
                ? `<target_epistemic_deltas>\n${JSON.stringify(targetDeltas, null, 2)}\n</target_epistemic_deltas>\n`
                : '';
        const epGraphForArchivist = ensureEpistemicGraph(storyState as ContinuityStoryState);
        const propOwnerMap = new Map<string, string>();
        for (const member of castList) {
            const displayName = asString(member?.name);
            if (!displayName) continue;
            propOwnerMap.set(normalizeEntityId(displayName), displayName);
            const rawId = asString((member as Record<string, unknown>)?.id);
            if (rawId) propOwnerMap.set(normalizeEntityId(rawId), displayName);
        }
        const activePropsList = selectActivePropositionsForPrompt(
            epGraphForArchivist,
            activeCast,
            { limit: 25, includeRootLies: true }
        )
            .map((p) => {
                if (p.predicate === 'HOLDS_ROOT_LIE' || p.predicate === 'NEEDS_TRUTH') {
                    const ownerLabel =
                        propOwnerMap.get(normalizeEntityId(p.subject_id)) ||
                        p.subject_id ||
                        'Unknown';
                    const kindLabel = p.predicate === 'HOLDS_ROOT_LIE' ? 'Root Lie' : 'Needs Truth';
                    return `- ${p.id} [${kindLabel} — Owner-only: ${ownerLabel}]: "${p.claim_text}" (Truth: ${p.objective_truth})`;
                }
                return `- ${p.id}: "${p.claim_text}" (Truth: ${p.objective_truth})`;
            })
            .join('\n');
        const activePropsBlock = activePropsList
            ? `<active_epistemic_propositions>\n${activePropsList}\n</active_epistemic_propositions>\n`
            : '';
        const canonicalFactsBlock = formatCanonicalWorldFactsForArchivist(
            storyState as ContinuityStoryState,
            activeCast,
            asString(scene.setting || scene.location || scene.description || '')
        );
        const knownBackstoryBlock = formatKnownCharacterBackstoryForArchivist(activeCast);

        const archivistPrompt = `<output_format_description>
FORMATTING DIRECTIVE: Output format must be strictly valid JSON. Do not write markdown code blocks, preamble, or explanations. Start directly with '{' and end with '}'.

Output Schema:
{
  "scene_synopsis": "2-3 concise narrative sentences (35-65 words) summarizing ONLY the key plot actions, causal turns, and irreversible character or relationship shifts dramatized in this scene. Name characters explicitly; omit room-by-room blocking and atmospheric description.",
  "scene_importance": "A whole number from 1 to 10: how much this scene matters to the story as a whole. 1-3 routine, 4-6 a real step forward, 7-8 a turning point, 9-10 changes everything.",
  "cast_updates": [
    {
      "name": "Character Name",
      "append_history": "Pre-story backstory newly revealed in dialogue or interiority during this scene ONLY (omit current-scene plot actions — put those in append_story_events or scene_synopsis).",
      "append_story_events": "New narrative events from the scene to append.",
      "update_goals": "How their active yearning, emotional drive, or personal stakes deepened or evolved in this scene (focus on human drive rather than a dry task checklist)."
    }
  ],
  "new_characters": [
    {
      "name": "New Character Name",
      "role": "Their role (e.g. Ally, Antagonist, Witness)",
      "core_desire": "their core yearning and motivation",
      "core_flaw": "their defining internal flaw or blind spot",
      "details": {
        "history": "their backstory",
        "story_events": "their initial scene events"
      }
    }
  ],
  "lore_updates": [
    {
      "topic": "Worldbuilding Category ONLY (e.g. Geography, History, Faction, Institution, Rule, Magic System — do NOT log Character Appearance, Character Backstory, or personal Objects here; put those in cast_updates or continuity_facts)",
      "detail": "Objective, encyclopedic worldbuilding fact established in the prose."
    }
  ],
  "continuity_facts": [
    {
      "category": "Appearance | Condition | Attire | Object | Place | Agreement",
      "key": "Specific Subject (e.g. Elara Hair Color)",
      "detail": "Concrete detail established in the prose text.",
      "character": "Character Name or entity",
      "persistence": "permanent | sequence | scene",
      "is_intentional_change": false
    }
  ],
  "resolved_facts": [
    "Key or tracking_tag of any transient fact from <active_transient_facts> that was resolved, changed, or ended in this scene"
  ],
  "relationship_updates": [
    {
      "from": "Character A",
      "to": "Character B",
      "new_feeling": "New relationship dynamic",
      "trigger": "Scene event that triggered this shift",
      "trust_level": 5,
      "hidden_tension": "Unspoken friction or suspicion (set to null if a prior conflict or tension has resolved)"
    }
  ],
  "character_state_updates": [
    {
      "name": "Character Name",
      "physical_state": "Physical condition, injuries, fatigue, posture, or physical status at scene end.",
      "emotional_state": "Core emotional state, feelings, or mood at scene end (e.g. Guarded, Elated, Betrayed, Suspicious, Determined).",
      "unresolved_tension": "Specific lingering psychological conflict, unanswered question, dilemma, or interpersonal friction carrying forward.",
      "location": "Physical location where this character ended the scene."
    }
  ],
  "epistemic_transitions": [
    {
      "operation": "ACQUIRE | ELEVATE_SUSPICION | INVALIDATE",
      "holder_id": "Character Name",
      "proposition_id": "Matching proposition ID from <active_epistemic_propositions> (or omit if brand new claim)",
      "new_claim_text": "Concrete statement if a brand new fact, secret, or belief was formed in this scene",
      "stance": "BELIEVES_TRUE | SUSPECTS_TRUE | DOUBTS | BELIEVES_FALSE",
      "confidence": 0.45,
      "source_type": "DIRECT_OBSERVATION | TOLD_BY_AGENT | INFERRED",
      "source_agent_id": "Character Name who stated this claim (if source_type is TOLD_BY_AGENT)",
      "exposed_liar_agent_id": "Character Name proven on-page to have lied (triggers provenance cascade)",
      "evidence_summary": "Specific physical observation or dialogue exchange that caused this belief shift"
    }
  ]
}
CRITICAL MANDATE:
- Reuse the EXACT character names from <cast_list> across "cast_updates", "relationship_updates", "character_state_updates", and "epistemic_transitions". NEVER add an existing <cast_list> character to "new_characters" under a title, nickname, or surname-only variant.
- For "relationship_updates", emit ONLY individual cast-to-cast edges where both "from" and "to" are single individual character names (never collective/group phrases like "The Six Women" or compound names like "A and B"). Update "trust_level" (1-10) when trust shifts, and set "hidden_tension": null when a prior conflict or suspicion resolves.
- For EVERY character listed in <cast_list> who participated in or was present during this scene, you MUST output their updated "character_state_updates" capturing their real-time emotional state, unresolved tension, physical condition, and location at the conclusion of the scene.
- Preserve <canonical_world_facts> verbatim (including [Physical Canon] baseline appearances): NEVER alter or redundantly re-log established numbers, addresses, floor numbers, ownership, or permanent traits unless an explicit, on-page in-story change occurred, in which case set "is_intentional_change": true.
- Mark temporary attire, posture, sweat, or transient physical conditions as "persistence": "scene" (or "sequence" if spanning the sequence), and list any resolved transient keys or tags from <active_transient_facts> in "resolved_facts".
- Check <known_character_backstory> before emitting "append_history": ONLY add genuinely new pre-story backstory not already recorded there (never paraphrase already-known backstory). Reuse exact keys from <canonical_world_facts> or <active_transient_facts> whenever updating an existing object or location.
</output_format_description>
${formatLongformContinuityAddendum(storyState as Partial<Story>)}
<current_lore_topics>
${currentLoreList}
</current_lore_topics>
${canonicalFactsBlock ? `${canonicalFactsBlock}\n` : ''}${knownBackstoryBlock ? `${knownBackstoryBlock}\n` : ''}${activePropsBlock}<cast_list>
${activeCast.map((ch) => ch.name).join(', ')}
</cast_list>
${archivistBlueprint ? `${archivistBlueprint}\n` : ''}${epistemicContractBlock}<scene_text>
${finalProseText}
</scene_text>

BEGIN EXTRACTING SCENE ARCHIVE FACTS
`;
        const rawArchivistOutput = await ctx.callAI(
            archivistPrompt,
            PROMPTS.archivist,
            false,
            'Archivist',
            'review'
        );
        interface ArchivistUpdatesPayload extends WorldUpdatesPayload {
            new_characters?: Array<CastMember & Record<string, unknown>>;
            lore_updates?: Array<{ topic?: string; detail?: string }>;
            epistemic_transitions?: Array<Record<string, unknown>>;
            open_thread_updates?: SeriesSceneReport['open_thread_updates'];
            new_thread_candidates?: SeriesSceneReport['new_thread_candidates'];
            secret_events?: SeriesSceneReport['secret_events'];
            serial_thread_notes?: SerialSceneReport['serial_thread_notes'];
        }
        let updates: ArchivistUpdatesPayload | null = null;

        if (rawArchivistOutput) {
            const jsonStr =
                extractTag(rawArchivistOutput, 'archived_facts') ||
                extractTag(rawArchivistOutput, 'response');
            if (jsonStr) {
                try {
                    updates = JSON.parse(jsonStr.trim()) as ArchivistUpdatesPayload;
                } catch (e) {
                    console.warn('Failed to parse tagged archivist JSON, attempting fallback:', e);
                }
            }
            if (!updates) {
                try {
                    const cleaned = rawArchivistOutput
                        .replace(/^```json\s*/i, '')
                        .replace(/^```\s*/i, '')
                        .replace(/```\s*$/i, '')
                        .trim();
                    const firstBrace = cleaned.indexOf('{');
                    const lastBrace = cleaned.lastIndexOf('}');
                    if (firstBrace !== -1 && lastBrace !== -1) {
                        updates = JSON.parse(
                            cleaned.substring(firstBrace, lastBrace + 1)
                        ) as ArchivistUpdatesPayload;
                    }
                } catch (e) {
                    console.warn('Archivist direct JSON parse failed:', e);
                }
            }
        }

        if (updates) {
            let archStoryState = storyState;
            let effectiveUpdates: ArchivistUpdatesPayload = updates;
            const slopConfig = ctx.getSlopConfig();
            const newChars = asArray<CastMember & Record<string, unknown>>(updates.new_characters);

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
                        const existingNames = asArray<Record<string, unknown>>(storyState.cast)
                            .map((c) => asString(c.name))
                            .concat(newChars.map((c) => asString(c.name)))
                            .filter(Boolean);
                        const { renameMap } = await repairBannedEntitiesWithAI(ctx, {
                            violations: archAudit.violations,
                            existingNames,
                            storyContext: `${asString(storyState.concept)}\n${asString(scene.description)}`,
                            story: storyState
                        });
                        if (Object.keys(renameMap).length > 0) {
                            const replaceFn = getCascadeReplaceFn(ctx);
                            effectiveUpdates = cascadeStringFields(
                                updates,
                                renameMap,
                                replaceFn
                            ) as ArchivistUpdatesPayload;
                            const sId = `${sequenceIndex}-${sceneIdx}`;
                            const repairedProse = replaceFn(finalProseText, renameMap);
                            if (
                                repairedProse &&
                                repairedProse !== finalProseText &&
                                proseMap[sId]
                            ) {
                                archStoryState = {
                                    ...storyState,
                                    prose: {
                                        ...proseMap,
                                        [sId]: {
                                            ...asRecord(proseMap[sId]),
                                            final: repairedProse,
                                            draft: repairedProse
                                        }
                                    }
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
                } catch (archAuditErr) {
                    console.warn('[runArchivistForScene] Entity name audit warning:', archAuditErr);
                }
            }

            let resultStory: PipelineStory = storyState;
            const mergedStory = await handleWorldUpdates(
                ctx,
                effectiveUpdates,
                asNumber(sequenceData.parent_act, 1),
                asString(scene.number) || 1,
                archStoryState,
                scene
            );
            if (mergedStory) {
                const sceneCast = scene.characters_present;
                const seriesResult = applyLongformSceneReport(
                    mergedStory as Partial<Story>,
                    effectiveUpdates,
                    asString(scene.number) || `${sequenceIndex + 1}.${sceneIdx + 1}`,
                    {
                        seqNum: asNumber(sequenceData.number, sequenceIndex + 1),
                        sceneIdx,
                        sceneCount: asArray(asRecord(mergedStory.scenes)[`${sequenceIndex}`]).length || sceneIdx + 1,
                        sequenceCount:
                            asArray(mergedStory.sequences).length ||
                            storySequenceCount(mergedStory),
                        sceneKey: `${sequenceIndex}-${sceneIdx}`,
                        charactersPresent: (Array.isArray(sceneCast) ? sceneCast : asStringArray(sceneCast))
                            .map((c) => (typeof c === 'string' ? c : asString(asRecord(c).name)))
                            .filter(Boolean),
                        pov: asString(scene.pov_character) || undefined
                    }
                );
                seriesResult.serialNotes.forEach((note) => ctx.showToast(note, 'info'));
                seriesResult.openedThreads.forEach((t) =>
                    ctx.showToast(`Series thread opened: ${t.title}`, 'info')
                );
                seriesResult.newViolations.forEach((v) => ctx.showToast(describeViolation(v), 'warning'));
                resultStory = { ...mergedStory, ...seriesResult.patch } as PipelineStory;
            }
            const rawSynopsis = sanitizeScenePlotDelta(asString(effectiveUpdates.scene_synopsis));
            const effectiveSynopsis =
                rawSynopsis.length >= 15
                    ? rawSynopsis
                    : buildFallbackSceneDelta(scene, sequenceIndex, sceneIdx, finalProseText);
            const nextMemory = upsertSceneMemoryDelta(resultStory.story_memory, {
                key: `${sequenceIndex}-${sceneIdx}`,
                seqIdx: sequenceIndex,
                sceneIdx,
                sceneNumber:
                    asString(scene.number) || `${Number(sequenceData.number || sequenceIndex + 1)}.${sceneIdx + 1}`,
                title: asString(scene.title) || `Scene ${sequenceIndex + 1}.${sceneIdx + 1}`,
                synopsis: effectiveSynopsis,
                importance: asNumber(effectiveUpdates.scene_importance, 0) || undefined,
                ...sceneRecallContext(scene),
                parentAct: resolveSequenceParentAct(sequenceData, sequenceIndex, formOf(storyState)),
                totalScenesInSeq: scenes.length
            });
            const nextSoFar = renderStorySoFar(nextMemory, resultStory);
            return {
                ...resultStory,
                story_memory: nextMemory,
                story_so_far: nextSoFar
            };
        }
        console.warn('Archivist returned no usable updates.');
        const fallbackSynopsis = buildFallbackSceneDelta(scene, sequenceIndex, sceneIdx, finalProseText);
        const fallbackMemory = upsertSceneMemoryDelta(storyState.story_memory, {
            key: `${sequenceIndex}-${sceneIdx}`,
            seqIdx: sequenceIndex,
            sceneIdx,
            sceneNumber:
                asString(scene.number) || `${Number(sequenceData.number || sequenceIndex + 1)}.${sceneIdx + 1}`,
            title: asString(scene.title) || `Scene ${sequenceIndex + 1}.${sceneIdx + 1}`,
            synopsis: fallbackSynopsis,
            ...sceneRecallContext(scene),
            parentAct: resolveSequenceParentAct(sequenceData, sequenceIndex, formOf(storyState)),
            totalScenesInSeq: scenes.length
        });
        return {
            ...storyState,
            story_memory: fallbackMemory,
            story_so_far: renderStorySoFar(fallbackMemory, storyState)
        };
    } catch (archError) {
        console.warn('Archivist step failed or skipped:', archError);
    }
    return storyState;
}
