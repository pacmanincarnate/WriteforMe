/**
 * @module pipeline/proseContinuityBridge
 * Continuity Bridge handoff: locates prior scene prose, redacts cross-POV secrets,
 * evaluates continuity gaps via Continuity Bridge Agent, and delegates bridge
 * generation or revised-blueprint reconciliation.
 */

import { type NarrativeModeDefinition } from '@/config';
import { ensureStoryMemory, type ContinuityStoryState } from '@/domain/continuity';
import {
    collectBlueprintTextBlob,
    computeEffectiveStoryDay,
    extractSceneTransitionText,
    formatEntityDisplayLabel,
    getStoryDayAtCoord,
    migrateLegacyStoryToUnifiedMemory,
    parseTransition,
    resolveBlueprintEntities,
    runDeterministicPull,
    type LegacyMigratableStory
} from '@/domain/memory';
import { projectStoryBeforeCoord } from '@/domain/lifecycle/temporalProjection';
import { scrubSecretFromText } from '@/domain/continuity/secretScrub';
import { parseActNumber } from '@/domain/story';
import { PROMPTS } from '@/prompts';
import type { CastMember, UnifiedStoryMemory } from '@/types';
import { extractTag, tokenMatch } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { runAgentWithEscalation } from './escalation';
import { generateAndInsertBridgeScene } from './proseBridgeGenerator';
import { applyRevisedBlueprintFields } from './prosePreDraftSetup';

export const MAX_BRIDGES_PER_SEQUENCE = 1;

export async function runProseContinuityBridge(args: {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    scenesList: Array<Record<string, unknown>>;
    scene: Record<string, unknown>;
    sequenceData: Record<string, unknown>;
    actData: Record<string, unknown> | null;
    sequencesArr: Array<Record<string, unknown>>;
    scenesMap: Record<string, unknown>;
    seq: number;
    s: number;
    autoP: boolean;
    isManualOrForceRewrite: boolean;
    initialSceneSetting: string;
    initialSceneTransitionJump: string;
    initialSceneEntrance: string;
    initialSceneEvents: string;
    initialSceneObj: string;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
}): Promise<{
    storyToUse: PipelineStory;
    scenesList: Array<Record<string, unknown>>;
    scene: Record<string, unknown>;
    previousScene: Record<string, unknown> | null;
    previousSceneProseText: string | null;
    fullPreviousSceneProseText: string | null;
}> {
    const {
        ctx,
        storyToUse,
        sequenceData,
        actData,
        sequencesArr,
        scenesMap,
        seq,
        s,
        autoP,
        isManualOrForceRewrite,
        initialSceneSetting,
        initialSceneTransitionJump,
        initialSceneEntrance,
        initialSceneEvents,
        initialSceneObj,
        allNarrativeModes
    } = args;
    let scenesList = args.scenesList;
    let scene = args.scene;

    // Continuity Bridge Logic
    let previousScene: Record<string, unknown> | null = null;
    let previousSceneProseRaw: unknown = null;
    const proseMap = asRecord(storyToUse.prose);

    if (s > 0) {
        previousScene = scenesList[s - 1] || null;
        previousSceneProseRaw = proseMap[`${seq}-${s - 1}`] || proseMap[`${seq}-0-${s - 1}`];
    } else if (seq > 0) {
        const prevSeqScenes = asArray<Record<string, unknown>>(
            scenesMap[`${seq - 1}`] || scenesMap[`${seq - 1}-0`] || scenesMap[`0-${seq - 1}`]
        );
        if (prevSeqScenes.length > 0) {
            previousScene = prevSeqScenes[prevSeqScenes.length - 1];
            previousSceneProseRaw =
                proseMap[`${seq - 1}-${prevSeqScenes.length - 1}`] ||
                proseMap[`${seq - 1}-0-${prevSeqScenes.length - 1}`];
        }
    }

    let previousSceneProseText: string | null = null;
    if (typeof previousSceneProseRaw === 'string') {
        previousSceneProseText = previousSceneProseRaw;
    } else {
        const rawRec = asOptionalRecord(previousSceneProseRaw);
        if (rawRec) {
            previousSceneProseText = asString(rawRec.prose || rawRec.final || rawRec.draft) || null;
        }
    }

    const fullPreviousSceneProseText = previousSceneProseText;

    if (previousSceneProseText && typeof previousSceneProseText === 'string') {
        const words = previousSceneProseText.split(/\s+/);
        if (words.length > 500) {
            previousSceneProseText = `...${words.slice(-500).join(' ')}`;
        }

        if (
            previousScene &&
            scene &&
            previousScene.pov_character &&
            scene.pov_character &&
            previousScene.pov_character !== scene.pov_character
        ) {
            const currentPov = asString(scene.pov_character);
            const unrevealedSecrets = asArray<Record<string, unknown>>(storyToUse.secret_vault).filter(
                (sec) => {
                    if (sec.status === 'revealed') return false;
                    const rawConcealed = sec.concealed_from_characters ?? sec.concealed_from;
                    const concealedList = Array.isArray(rawConcealed)
                        ? rawConcealed.map((ch) => asString(ch)).filter(Boolean)
                        : typeof rawConcealed === 'string'
                          ? rawConcealed
                                .split(/[,;\n]+/)
                                .map((ch) => ch.trim())
                                .filter(Boolean)
                          : [];
                    return concealedList.some((ch) => tokenMatch(currentPov, ch));
                }
            );
            unrevealedSecrets.forEach((sec) => {
                previousSceneProseText = scrubSecretFromText(
                    previousSceneProseText || '',
                    { truth: asString(sec.truth) },
                    {
                        placeholder: '[Internal revelation redacted across POV boundary]',
                        ignoreWords: asArray<Record<string, unknown>>(storyToUse.cast).map((c) => asString(c.name))
                    }
                );
            });
        }
    }

    if (fullPreviousSceneProseText) {
        ctx.setLoadingStep('Linking it to the scene before');
        const prevWasBridge = Boolean(previousScene?.is_bridge_scene);
        const upcomingCastStr = Array.isArray(scene.characters_present)
            ? asArray(scene.characters_present).join(', ')
            : asString(scene.characters_present);
        const rawBridgeCast = Array.isArray(scene.characters_present)
            ? asArray(scene.characters_present)
            : upcomingCastStr
              ? upcomingCastStr
                    .split(/[,;]+/)
                    .map((x) => x.trim())
                    .filter(Boolean)
              : [];
        const bridgeCoord = `${Number(sequenceData?.number || seq + 1)}.${s + 1}`;
        const projectedBridgeStory = projectStoryBeforeCoord(
            storyToUse as Record<string, unknown>,
            bridgeCoord,
            { mode: 'prose' }
        ) as PipelineStory;
        const bridgeCharStatesObj = asRecord(projectedBridgeStory.character_states);
        const bridgeStateEntries: string[] = [];
        const seenBridgeNames = new Set<string>();

        rawBridgeCast.forEach((cn) => {
            const nameStr =
                typeof cn === 'string' ? cn.trim() : asString(asOptionalRecord(cn)?.name);
            if (!nameStr) return;
            const cs =
                asOptionalRecord(bridgeCharStatesObj[nameStr]) ||
                asOptionalRecord(
                    Object.values(bridgeCharStatesObj).find((st) => {
                        const stRec = asOptionalRecord(st);
                        return (
                            stRec &&
                            (asString(stRec.name).toLowerCase() === nameStr.toLowerCase() ||
                                asString(stRec.character).toLowerCase() === nameStr.toLowerCase())
                        );
                    })
                );
            if (cs) {
                seenBridgeNames.add(nameStr.toLowerCase());
                bridgeStateEntries.push(
                    `- ${asString(cs.name || cs.character) || nameStr}: Location: ${asString(cs.location) || 'Unspecified'} | Physical: ${asString(cs.physical_state) || 'Active'} | Emotional: ${asString(cs.emotional_state) || 'Baseline'}${cs.unresolved_tension ? ` | Tension: ${asString(cs.unresolved_tension)}` : ''}`
                );
            }
        });
        Object.entries(bridgeCharStatesObj).forEach(([k, csVal]) => {
            const cs = asOptionalRecord(csVal);
            if (!cs) return;
            const cName = asString(cs.name || cs.character) || k;
            if (!seenBridgeNames.has(cName.toLowerCase())) {
                seenBridgeNames.add(cName.toLowerCase());
                bridgeStateEntries.push(
                    `- ${cName}: Location: ${asString(cs.location) || 'Unspecified'} | Physical: ${asString(cs.physical_state) || 'Active'} | Emotional: ${asString(cs.emotional_state) || 'Baseline'}`
                );
            }
        });

        const bridgeCharStatesBlock = `<living_character_states>\n${bridgeStateEntries.length > 0 ? bridgeStateEntries.join('\n') : 'No tracked character state snapshots recorded yet.'}\n</living_character_states>`;
        const bridgeMem: UnifiedStoryMemory =
            (projectedBridgeStory.memory as UnifiedStoryMemory | undefined)?.version === 1
                ? (projectedBridgeStory.memory as UnifiedStoryMemory)
                : migrateLegacyStoryToUnifiedMemory({ ...projectedBridgeStory } as LegacyMigratableStory);
        const bridgeTrans = parseTransition(extractSceneTransitionText(scene));
        const priorBridgeDay = getStoryDayAtCoord(
            bridgeMem,
            bridgeCoord,
            projectedBridgeStory as ContinuityStoryState
        );
        const { effectiveStoryDay: bridgeDay } = computeEffectiveStoryDay(
            priorBridgeDay,
            bridgeTrans
        );
        const bridgeResolved = resolveBlueprintEntities(
            bridgeMem,
            asArray<CastMember>(projectedBridgeStory.cast),
            scene as never
        );
        const bridgePull = runDeterministicPull(bridgeMem, bridgeResolved, {
            targetCoord: bridgeCoord,
            effectiveStoryDay: bridgeDay,
            isContinuous: bridgeTrans.isContinuous,
            storyState: projectedBridgeStory as ContinuityStoryState,
            sceneTextBlob: collectBlueprintTextBlob(scene as Record<string, unknown>),
            strictBefore: true
        });
        const bridgeFactLines: string[] = [
            ...bridgePull.handoffBullets.map((b) => `- [Handoff] ${b}`),
            ...bridgePull.stateFacts.map(
                (sl) =>
                    `- ${formatEntityDisplayLabel(bridgeMem, bridgeMem.entities[sl.entity_id], sl.entity_id)} [${sl.slot_key}]: ${sl.value}${sl.detail_note ? ` (${sl.detail_note})` : ''}`
            ),
            ...bridgePull.custodyFacts.map(
                ({ object, holderName }) =>
                    `- ${formatEntityDisplayLabel(bridgeMem, object)}: currently at ${holderName}`
            ),
            ...bridgePull.pinnedFlags.map(
                (f) =>
                    `- ${formatEntityDisplayLabel(bridgeMem, bridgeMem.entities[f.entity_id], f.entity_id)}: ${f.statement}`
            )
        ];
        const rawBridgeLedger = bridgeFactLines.join('\n');
        const bridgeLedgerBlock = rawBridgeLedger
            ? `<story_state>\n${rawBridgeLedger}\n</story_state>`
            : '';

        // Deterministic Custody & Location Pre-Diff: surface verified prior locations and item
        // custody side-by-side against the upcoming blueprint so the Bridge Agent reconciles
        // mismatches immediately without missing drifted props or teleported characters.
        const preDiffLines: string[] = [];
        const upcomingSettingLower = asString(scene.setting).toLowerCase();
        for (const cn of rawBridgeCast) {
            const nameStr =
                typeof cn === 'string' ? cn.trim() : asString(asOptionalRecord(cn)?.name);
            if (!nameStr) continue;
            const cs =
                asOptionalRecord(bridgeCharStatesObj[nameStr]) ||
                asOptionalRecord(
                    Object.values(bridgeCharStatesObj).find((st) => {
                        const stRec = asOptionalRecord(st);
                        return (
                            stRec &&
                            (asString(stRec.name).toLowerCase() === nameStr.toLowerCase() ||
                                asString(stRec.character).toLowerCase() === nameStr.toLowerCase())
                        );
                    })
                );
            const trackedLoc = asString(cs?.location).trim();
            if (trackedLoc && trackedLoc.toLowerCase() !== 'unspecified') {
                const sameSpot =
                    upcomingSettingLower &&
                    (upcomingSettingLower.includes(trackedLoc.toLowerCase()) ||
                        trackedLoc.toLowerCase().includes(upcomingSettingLower));
                const flag =
                    bridgeTrans.isContinuous && upcomingSettingLower && !sameSpot
                        ? ' [CONTINUOUS-TRANSITION LOCATION MISMATCH — reconcile setting or transit]'
                        : '';
                preDiffLines.push(
                    `- Character Location: ${nameStr} was last verified at "${trackedLoc}" (upcoming blueprint setting: "${asString(scene.setting) || 'Unspecified'}").${flag}`
                );
            }
        }
        for (const { object, holderName } of bridgePull.custodyFacts) {
            const objLabel = formatEntityDisplayLabel(bridgeMem, object);
            preDiffLines.push(`- Tracked Custody: ${objLabel} is currently held by / located at ${holderName}.`);
        }
        const preDiffBlock =
            preDiffLines.length > 0
                ? `\n<custody_and_location_pre_diff>\nVerified facts below outrank <upcoming_scene_blueprint> whenever they conflict:\n${preDiffLines.join('\n')}\n</custody_and_location_pre_diff>`
                : '';

        const prevSeqForBridge =
            s === 0 && seq > 0 && Array.isArray(storyToUse.sequences)
                ? asOptionalRecord(sequencesArr[seq - 1])
                : null;
        const crossSeqHandoffNotice =
            s === 0 && seq > 0
                ? `\n<cross_sequence_handoff_notice>\n[CROSS-SEQUENCE BOUNDARY ACTIVE: Transitioning from Sequence ${seq} (${asString(prevSeqForBridge?.title) || 'Previous Sequence'}) -> Sequence ${asString(sequenceData?.number) || seq + 1} (${asString(sequenceData?.title) || 'Current Sequence'})]\n- Previous Sequence Ending Hook: ${asString(prevSeqForBridge?.ending_hook || prevSeqForBridge?.closing_image_or_cliffhanger) || 'Follow immediately from previous scene prose'}\n- Previous Sequence Boundary Guard: ${asString(prevSeqForBridge?.next_sequence_boundary_guard) || 'None recorded'}\n- Current Sequence Planned Starting State: ${asString(sequenceData?.starting_state) || 'Direct continuation from previous sequence'}\nCRITICAL INSTRUCTION: Check whether the previous scene ended in a location or character interaction/introduction that conflicts with the upcoming scene blueprint. Never allow Scene ${asString(sequenceData?.number) || seq + 1}.1 to teleport characters without transition or re-introduce an already-met character as a stranger. Reconcile in <revised_blueprint> if solvable cleanly, or trigger a bridge scene only if structurally impossible.\n</cross_sequence_handoff_notice>`
                : '';

        const continuityPrompt = `
<act_mandate>
Act ${parseActNumber(sequenceData.parent_act || 1)}
${actData ? asString(actData.act_mandate || actData.description) : ''}
</act_mandate>

<sequence_objective>
${asString(sequenceData.title)}
${asString(sequenceData.dramatic_question || sequenceData.tactical_question || sequenceData.description)}
</sequence_objective>

<story_so_far>
${asString(projectedBridgeStory.story_so_far) || 'The story is just beginning (no prior scene prose).'}
</story_so_far>

${bridgeLedgerBlock}

${bridgeCharStatesBlock}
${crossSeqHandoffNotice}

<remaining_scenes_in_sequence>
${scenesList
    .slice(s)
    .map(
        (sc, idx) =>
            `[Scene ${s + idx + 1}] Title: ${asString(sc.title)}\nSetting: ${asString(sc.setting)}\nGoal: ${asString(sc.objective || sc.goal)}\n`
    )
    .join('\n')}
</remaining_scenes_in_sequence>

<previous_scene_was_bridge>${prevWasBridge ? 'true' : 'false'}</previous_scene_was_bridge>

<previous_scene_prose>
${fullPreviousSceneProseText}
</previous_scene_prose>
${preDiffBlock}

<upcoming_scene_blueprint>
Title: ${asString(scene.title)}
POV Character: ${asString(scene.pov_character)}
Setting: ${asString(scene.setting)}
Transition Jump: ${asString(scene.transition_jump)}
Entrance Conditions: ${asString(scene.entrance_conditions)}
Characters Present: ${upcomingCastStr}
Goal/Objective: ${asString(scene.objective || scene.goal)}
Scene Events: ${asString(scene.scene_events)}
Exit Hook: ${asString(scene.exit_hook)}
</upcoming_scene_blueprint>
`;
        const continuityResult = await runAgentWithEscalation(ctx, {
            tierName: 'Continuity Bridge Agent',
            modelSize: 'review',
            isAutopilot: autoP,
            context: {},
            generatorPromptFn: () => continuityPrompt,
            systemPrompt:
                PROMPTS.continuityBridgeAgent ||
                'You are the Continuity Bridge Agent. Output strictly in the requested XML format.',
            parserFn: (raw) => {
                const rawStr = String(raw || '');
                return {
                    raw: rawStr,
                    synopsis: extractTag(rawStr, 'synopsis'),
                    narrative_gap_detected: extractTag(rawStr, 'narrative_gap_detected'),
                    gap_reasoning: extractTag(rawStr, 'gap_reasoning')
                };
            }
        });
        const continuityResultXML = continuityResult?.genOutput || '';

        const synopsisMatch = continuityResultXML.match(/<synopsis>([\s\S]*?)<\/synopsis>/);
        let synopsisText = '';
        if (synopsisMatch && synopsisMatch[1]) {
            synopsisText = synopsisMatch[1].trim();
            const updatedWithDossier = ctx.setStory((prev) => ({
                ...prev,
                story_memory: {
                    ...ensureStoryMemory(prev.story_memory),
                    lastHandoffDossier: synopsisText
                }
            }));
            storyToUse.story_memory = updatedWithDossier.story_memory;
        }

        const gapDetectedMatch = continuityResultXML.match(
            /<narrative_gap_detected>(true|false)<\/narrative_gap_detected>/i
        );
        const rawGapDetected =
            Boolean(gapDetectedMatch) && gapDetectedMatch?.[1]?.toLowerCase() === 'true';
        const existingBridgesInSeq = scenesList.filter((sc) =>
            Boolean(sc?.is_bridge_scene)
        ).length;
        const gapDetected =
            rawGapDetected &&
            !prevWasBridge &&
            existingBridgesInSeq < MAX_BRIDGES_PER_SEQUENCE &&
            !isManualOrForceRewrite;
        if (rawGapDetected && existingBridgesInSeq >= MAX_BRIDGES_PER_SEQUENCE) {
            console.log(
                `[Continuity Bridge] Sequence ${seq + 1} already has ${existingBridgesInSeq} bridge scene(s); reconciling in-place via <revised_blueprint>.`
            );
        }

        if (gapDetected) {
            const bridgeResult = await generateAndInsertBridgeScene({
                ctx,
                storyToUse,
                scenesList,
                scene,
                previousScene,
                previousSceneProseText,
                fullPreviousSceneProseText,
                sequenceData,
                actData,
                seq,
                s,
                autoP,
                upcomingCastStr,
                synopsisText,
                continuityResultXML,
                allNarrativeModes
            });
            scenesList = bridgeResult.scenesList;
            scene = bridgeResult.scene;
        } else if (!isManualOrForceRewrite) {
            scene = applyRevisedBlueprintFields({
                ctx,
                storyToUse,
                scene,
                seq,
                s,
                continuityResultXML,
                initialSceneSetting,
                initialSceneTransitionJump,
                initialSceneEntrance,
                initialSceneEvents,
                initialSceneObj
            });
        }
    }

    return {
        storyToUse,
        scenesList,
        scene,
        previousScene,
        previousSceneProseText,
        fullPreviousSceneProseText
    };
}
