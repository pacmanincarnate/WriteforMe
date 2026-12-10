/**
 * @module pipeline/sceneBlueprintAudits
 * Post-planning verification passes: cross-sequence boundary continuity audit
 * with surgical scene repair, and the upstream slop & place-name audit with
 * cascading rename repair.
 */

import {
    buildScenePlannerContinuityBlock,
    formatSceneCharactersList,
    type ContinuityStoryState
} from '@/domain/continuity';
import {
    applyCascadingNameReplacements as domainApplyCascadingNameReplacements,
    auditEntityNamesAndPlaces as domainAuditEntityNamesAndPlaces,
    extractCandidatePlaceNames as domainExtractCandidatePlaceNames
} from '@/domain/slop';
import { normalizeSceneBlueprint } from '@/domain/story';
import type { NarrativeModeDefinition } from '@/config';
import { getFeatureOptions } from '@/stores';
import type { CastMember, SceneBlueprint, Story } from '@/types';
import { extractTag, isSerializationPlaceholder } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { repairBannedEntitiesWithAI } from './continuityPipeline';
import { parseSceneBlueprints } from './sceneBlueprintParser';

export interface SceneBoundaryAuditInput {
    ctx: PipelineRuntimeContext;
    newScenes: Array<SceneBlueprint & Record<string, unknown>>;
    storyToUse: PipelineStory;
    seqIdx: number;
    currentSequence: Record<string, unknown>;
    currentSeqNum: number;
    isPrefetch: boolean;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
}

export async function auditSceneBoundaryContinuity(input: SceneBoundaryAuditInput): Promise<void> {
    const {
        ctx,
        newScenes,
        storyToUse,
        seqIdx,
        currentSequence,
        currentSeqNum,
        isPrefetch,
        allNarrativeModes
    } = input;

    // Post-Planning Cross-Sequence Boundary Continuity Verification Pass
    const liveStoryForAudit = ctx.getStory() || storyToUse;
    const totalPlannedSequences = asArray(liveStoryForAudit.sequences).length;
    if (
        ctx.getEnableReview() &&
        newScenes.length > 0 &&
        (seqIdx > 0 || seqIdx + 1 < totalPlannedSequences)
    ) {
        try {
            if (!isPrefetch) {
                ctx.setActivePipelineWork?.({
                    mode: 'novel',
                    phase: 3,
                    elementType: 'sequence',
                    seqIdx,
                    seqNumber: currentSeqNum,
                    subStep: 'Auditing Scene Continuity Boundaries (Tier 4.4)'
                });
                ctx.setLoadingStep(
                    `Auditing Scene Continuity Boundaries for Sequence ${currentSeqNum}...`
                );
            }
            const liveSeqForAudit =
                asArray<Record<string, unknown>>(liveStoryForAudit.sequences)[seqIdx] ||
                currentSequence;
            const auditContinuityBlock = buildScenePlannerContinuityBlock(
                liveStoryForAudit as ContinuityStoryState,
                seqIdx,
                liveSeqForAudit
            );
            const plannedScenesXml = newScenes
                .map(
                    (sc) => `<scene>
  <scene_id>${sc.number}</scene_id>
  <title>${sc.title || ''}</title>
  <pov_character>${sc.pov_character || ''}</pov_character>
  <setting>${sc.setting || ''}</setting>
  <transition_jump>${asString(sc.transition_jump)}</transition_jump>
  <entrance_conditions>${asString(sc.entrance_conditions)}</entrance_conditions>
  <characters_present>${formatSceneCharactersList(sc)}</characters_present>
  <goal>${asString(sc.goal) || asString(sc.objective)}</goal>
  <scene_events>${asString(sc.scene_events) || asString(sc.description)}</scene_events>
  <exit_hook>${asString(sc.exit_hook)}</exit_hook>
</scene>`
                )
                .join('\n');

            const boundaryAuditPrompt = `${auditContinuityBlock}

<planned_sequence_scenes>
${plannedScenesXml}
</planned_sequence_scenes>

<audit_target_sequence>
Audit the planned scenes for Sequence ${asString(liveSeqForAudit.number)}: "${asString(liveSeqForAudit.title)}" (Scenes ${asString(liveSeqForAudit.number)}.1 through ${asString(liveSeqForAudit.number)}.${newScenes.length}; Next Sequence: ${Number(liveSeqForAudit.number) + 1}) strictly for spatial continuity, prior-interaction fidelity, and cross-sequence boundary compliance.
</audit_target_sequence>`;

            const boundaryAuditSysPrompt = `You are a Structural Continuity & Sequence Boundary Auditor. Enforce strict spatial continuity, no duplicate character introductions, and strict anti-preemption between adjacent sequences.

## Input Schema Definition
You will receive the following context blocks:
- <sequence_boundary_and_continuity_context>: Contains <previous_sequence_handoff>, <next_sequence_lookahead_and_boundary_guard>, and <story_so_far_and_active_continuity> (<story_so_far>, <living_character_states>, <continuity_ledger>).
- <planned_sequence_scenes>: The planned <scene> blocks (with <scene_id>, <title>, <pov_character>, <setting>, <transition_jump>, <entrance_conditions>, <characters_present>, <goal>, <scene_events>, <exit_hook>) for the sequence under audit.
- <audit_target_sequence>: Target sequence number, title, scene count, first scene ID, and final scene ID.

CHECKLIST:
1. Entry Alignment (Scene N.1 vs <previous_sequence_handoff>): Does Scene N.1 begin seamlessly from where the previous sequence ended (honoring character locations and prior interactions via <transition_jump> and <entrance_conditions>), without teleporting characters or re-introducing already-met characters as strangers?
2. Intra-Sequence Chain: Does every scene move cleanly from the previous scene's setting and exit_hook into the next?
3. Anti-Preemption & Terminal Exit (All scenes, especially the final scene vs <next_sequence_lookahead_and_boundary_guard>): Do ANY scenes in the target sequence prematurely stage events, destination arrivals, or first-time character introductions reserved for Sequence N+1? Does the final scene conclude in a physical setting and <exit_hook> that delivers the characters to the exact threshold needed by Sequence N+1?

If continuity and boundaries are clean, respond ONLY with:
<continuity_status>PASS</continuity_status>

If ANY spatial contradiction, redundant first-meeting re-introduction, or next-sequence encroachment exists, respond with:
<continuity_status>FAIL</continuity_status>
<audit_summary>Brief description of the exact continuity or boundary issue fixed.</audit_summary>
<corrected_scenes>
  <!-- Include complete <scene>...</scene> blocks ONLY for the scene(s) requiring repair, preserving their exact <scene_id> (e.g. N.last). Preserve all existing fields while fixing <setting>, <transition_jump>, <entrance_conditions>, <characters_present>, <goal>, <scene_events>, and <exit_hook>. -->
</corrected_scenes>`;

            const boundaryAuditRes = await ctx.callAI(
                boundaryAuditPrompt,
                boundaryAuditSysPrompt,
                false,
                'Scene Boundary Continuity Auditor',
                'review'
            );

            const boundaryFailed =
                Boolean(boundaryAuditRes) &&
                /<continuity_status>\s*FAIL\s*<\/continuity_status>/i.test(boundaryAuditRes);
            if (boundaryFailed && getFeatureOptions().reviewFlagOnly) {
                // Review set to Flag: the auditor's summary is logged and the plan is left as it is.
                ctx.logPipelineValidation(
                    `Scene Boundary Continuity Audit (Sequence ${currentSeqNum})`,
                    false,
                    extractTag(boundaryAuditRes, 'audit_summary') || 'The auditor found a boundary continuity problem.',
                    null,
                    {
                        tierName: 'Scene Planner',
                        type: 'scene_boundary_flag',
                        actionTaken: 'Flag only: the planned scenes are kept as written.'
                    }
                );
            } else if (boundaryFailed && /<corrected_scenes>/i.test(boundaryAuditRes)) {
                const correctedSection =
                    extractTag(boundaryAuditRes, 'corrected_scenes') || boundaryAuditRes;
                const correctedParsed = parseSceneBlueprints({
                    rawText: correctedSection,
                    storyToUse,
                    seqIdx,
                    currentSeqNum,
                    allNarrativeModes
                });
                let appliedFixes = 0;
                if (correctedParsed.length > 0) {
                    correctedParsed.forEach((cScene) => {
                        const targetId = String(cScene.parsed_scene_id || '').trim();
                        let matchIdx = targetId
                            ? newScenes.findIndex(
                                  (orig) =>
                                      orig.number === targetId ||
                                      String(orig.number).endsWith(`.${targetId}`)
                              )
                            : -1;
                        if (matchIdx === -1 && correctedParsed.length === newScenes.length) {
                            matchIdx = correctedParsed.indexOf(cScene);
                        }
                        if (matchIdx >= 0 && newScenes[matchIdx]) {
                            const orig = newScenes[matchIdx];
                            const nextSetting = cScene.setting || orig.setting;
                            const nextTransition = cScene.transition_jump || orig.transition_jump;
                            const nextEntrance =
                                cScene.entrance_conditions || orig.entrance_conditions;
                            const nextGoal = cScene.goal || orig.goal;
                            const nextEvents = cScene.scene_events || orig.scene_events;
                            const nextExitHook = cScene.exit_hook || orig.exit_hook;
                            const nextAtm =
                                cScene.atmospheric_overview || orig.atmospheric_overview;
                            const cValShift = asOptionalRecord(cScene.value_shift);
                            const nextValShift =
                                cValShift && cValShift.start_state
                                    ? cScene.value_shift
                                    : orig.value_shift;
                            const nextValShiftRec = asOptionalRecord(nextValShift);
                            const valStr = nextValShiftRec
                                ? asString(nextValShiftRec.start_state)
                                : asString(nextValShift);
                            const cleanRepairCast = (arr: unknown): string[] =>
                                asArray(arr)
                                    .map((x) =>
                                        typeof x === 'string'
                                            ? x.trim()
                                            : asString(asOptionalRecord(x)?.name || x).trim()
                                    )
                                    .filter((x) => x && !isSerializationPlaceholder(x));
                            const repairedCast = cleanRepairCast(cScene.characters_present);
                            const origPresCast = cleanRepairCast(orig.characters_present);
                            const nextCast =
                                repairedCast.length > 0 ? repairedCast : origPresCast;
                            const repairedScene = normalizeSceneBlueprint(
                                {
                                    ...orig,
                                    title:
                                        cScene.title && !/^Scene \d+$/i.test(cScene.title)
                                            ? cScene.title
                                            : orig.title,
                                    pov_character: cScene.pov_character || orig.pov_character,
                                    setting: nextSetting,
                                    transition_jump: nextTransition,
                                    entrance_conditions: nextEntrance,
                                    characters_present: [...nextCast],
                                    goal: nextGoal,
                                    objective: nextGoal,
                                    scene_events: nextEvents,
                                    atmospheric_overview: nextAtm,
                                    value_shift: nextValShift,
                                    exit_hook: nextExitHook,
                                    exit_conditions: nextExitHook || orig.exit_conditions
                                },
                                matchIdx,
                                currentSeqNum,
                                asArray<CastMember>(liveStoryForAudit.cast || storyToUse.cast)
                            ) as SceneBlueprint & Record<string, unknown>;
                            repairedScene.id = orig.id;
                            repairedScene.number = orig.number;
                            repairedScene.description = `**Setting:** ${asString(nextSetting)}${nextTransition ? `\n**Transition Jump:** ${asString(nextTransition)}` : ''}${nextEntrance ? `\n**Entrance Conditions:** ${asString(nextEntrance)}` : ''}\n**Goal:** ${asString(nextGoal)}${nextEvents ? `\n**Scene Events:** ${asString(nextEvents)}` : ''}\n**Value Shift:** ${valStr}\n**Exit Hook:** ${asString(nextExitHook)}${orig.surface_activity ? `\n**Surface Activity:** ${asString(orig.surface_activity)}` : ''}${nextAtm ? `\n**Atmospheric Overview:** ${asString(nextAtm).slice(0, 160)}...` : ''}`;
                            newScenes[matchIdx] = repairedScene;
                            appliedFixes++;
                        }
                    });
                }
                if (appliedFixes > 0) {
                    const auditSummaryText =
                        extractTag(boundaryAuditRes, 'audit_summary') ||
                        `Repaired ${appliedFixes} scene blueprint(s) for cross-sequence boundary continuity.`;
                    ctx.logPipelineValidation(
                        `Scene Boundary Continuity Audit (Sequence ${currentSeqNum})`,
                        true,
                        auditSummaryText,
                        null,
                        {
                            tierName: 'Scene Planner',
                            type: 'scene_boundary_repair',
                            actionTaken: `Surgically updated ${appliedFixes} scene blueprint(s) to enforce sequence entry/exit alignment and anti-preemption.`
                        }
                    );
                }
            } else {
                ctx.logPipelineValidation(
                    `Scene Boundary Continuity Audit (Sequence ${currentSeqNum})`,
                    true,
                    'Planned scenes passed cross-sequence entry, exit, and anti-preemption checks.',
                    null,
                    {
                        tierName: 'Scene Planner',
                        type: 'scene_boundary_pass',
                        actionTaken: 'Sequence boundary continuity verified.'
                    }
                );
            }
        } catch (boundaryAuditErr) {
            console.warn(
                `[Scene Planner] Boundary continuity audit warning for Sequence ${currentSeqNum}:`,
                boundaryAuditErr
            );
        }
    }
}

export interface SceneUpstreamPlaceAuditInput {
    ctx: PipelineRuntimeContext;
    newScenes: Array<SceneBlueprint & Record<string, unknown>>;
    storyToUse: PipelineStory;
    currentSeqNum: number;
    currentSequence: Record<string, unknown>;
}

export async function auditSceneUpstreamPlaceNames(
    input: SceneUpstreamPlaceAuditInput
): Promise<Array<SceneBlueprint & Record<string, unknown>>> {
    const { ctx, storyToUse, currentSeqNum, currentSequence } = input;
    let newScenes = input.newScenes;

    // Upstream Slop & Place Name Audit
    const slopConfig = ctx.getSlopConfig();
    if (
        newScenes.length > 0 &&
        slopConfig?.enableSlopAudit !== false &&
        slopConfig?.enableUpstreamNameAudit !== false
    ) {
        try {
            const liveAuditStory = ctx.getStory() || storyToUse;
            const activeCastForAudit = asArray<CastMember>(liveAuditStory.cast);
            const sceneTextBlob = newScenes
                .map(
                    (sc) =>
                        `${asString(sc.setting)}\n${asString(sc.title)}\n${asString(sc.scene_events)}`
                )
                .join('\n');
            const extractPlacesFn =
                ctx.extractCandidatePlaceNames || domainExtractCandidatePlaceNames;
            const auditFn = ctx.auditEntityNamesAndPlaces || domainAuditEntityNamesAndPlaces;
            const replaceFn =
                ctx.applyCascadingNameReplacements || domainApplyCascadingNameReplacements;

            const seqPlaceCandidates = extractPlacesFn(sceneTextBlob, activeCastForAudit);
            const seqPlaceAudit = auditFn({
                characters: [],
                places: seqPlaceCandidates,
                existingCast: activeCastForAudit,
                slopConfig,
                story: liveAuditStory as Partial<Story>
            });
            if (!seqPlaceAudit.valid && seqPlaceAudit.violations.length > 0) {
                const { renameMap } = await repairBannedEntitiesWithAI(ctx, {
                    violations: seqPlaceAudit.violations,
                    existingNames: activeCastForAudit
                        .map((c) => c.name)
                        .concat(seqPlaceCandidates),
                    storyContext: `${asString(liveAuditStory.concept)}\nSequence ${currentSeqNum}: ${asString(currentSequence.title)}`,
                    story: liveAuditStory
                });
                if (Object.keys(renameMap).length > 0) {
                    const cascadeVal = (v: unknown): unknown => {
                        if (typeof v === 'string') return replaceFn(v, renameMap);
                        if (Array.isArray(v)) {
                            return v.map((x) =>
                                typeof x === 'string' ? replaceFn(x, renameMap) : x
                            );
                        }
                        return v;
                    };
                    newScenes = newScenes.map((sc) => ({
                        ...sc,
                        title: cascadeVal(sc.title) as string,
                        setting: cascadeVal(sc.setting) as string,
                        description: cascadeVal(sc.description) as string,
                        scene_events: cascadeVal(sc.scene_events) as string,
                        objective: cascadeVal(sc.objective) as string,
                        goal: cascadeVal(sc.goal) as string,
                        surface_activity: cascadeVal(sc.surface_activity) as string,
                        the_hinge_moment: cascadeVal(sc.the_hinge_moment) as string,
                        exit_hook: cascadeVal(sc.exit_hook) as string,
                        characters_present: cascadeVal(sc.characters_present) as string[]
                    }));
                    ctx.showToast(
                        `Upstream Place Audit renamed: ${Object.keys(renameMap)
                            .map((k) => `${k} → ${renameMap[k]}`)
                            .join(', ')}`,
                        'info'
                    );
                }
            }
        } catch (seqPlaceAuditErr) {
            console.warn('[generateScenes] Upstream place audit warning:', seqPlaceAuditErr);
        }
    }
    return newScenes;
}
