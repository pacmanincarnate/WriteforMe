/**
 * @module pipeline/prosePreDraftSetup
 * Applies Continuity Bridge revised-blueprint patches without overwriting user edits,
 * extracts existing prose/beats, and pre-fetches active cast profiles (Step 1).
 */

import { getDeterministicVoiceSeed, type AudioStoryLike } from '@/domain/audio';
import { isCastFieldLocked, shouldIncludeCharacterInterview } from '@/domain/cast';
import { getSceneActiveCast, type ActiveCastMember } from '@/domain/story';
import type { CastMember, SceneBlueprint } from '@/types';
import { safeJsonStringify } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { getCharacterDetails } from './continuityPipeline';

/** Detects leaked Chain-of-Thought or meta-reasoning inside `<revised_blueprint>` fields. */
export function isBridgeMetaReasoning(txt: string): boolean {
    const clean = String(txt || '').trim();
    if (!clean) return false;
    return (
        /^(?:this\s+(?:bridging\s+)?scene\s+(?:serves|is|resolves|functions|establishes)|given\s+the\s+blueprint|the\s+blueprint\s+is\s+retained|this\s+scene\s+resolves|the\s+goal\s+is\s+to\s+resolve|resolves\s+continuity|no\s+changes?\s+(?:are\s+)?needed|return\s+(?:the\s+)?original|i\s+(?:must|need\s+to|will|should)\s+(?:reconcile|adjust|update|bridge|resolve)|reconciling\s+the\s+blueprint|no\s+bridge\s+(?:scene\s+)?is\s+needed)/i.test(
            clean
        ) ||
        /\b(?:blueprint(?:'s|’s)?\s+(?:time\s+jump|setting|entrance|events)|contradicts\s+the\s+previous\s+scene|per\s+the\s+continuity\s+(?:audit|handoff|bridge)|must\s+be\s+adjusted\s+to\s+match)\b/i.test(
            clean
        )
    );
}

const MAX_TRANSITION_JUMP_WORDS = 45;

export function applyRevisedBlueprintFields(args: {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    scene: Record<string, unknown>;
    seq: number;
    s: number;
    continuityResultXML: string;
    initialSceneSetting: string;
    initialSceneTransitionJump: string;
    initialSceneEntrance: string;
    initialSceneEvents: string;
    initialSceneObj: string;
}): Record<string, unknown> {
    const {
        ctx,
        storyToUse,
        seq,
        s,
        continuityResultXML,
        initialSceneSetting,
        initialSceneTransitionJump,
        initialSceneEntrance,
        initialSceneEvents,
        initialSceneObj
    } = args;
    let scene = args.scene;

    const revisedBlockMatch = continuityResultXML.match(
        /<revised_blueprint(?:\s+[^>]*)?>([\s\S]*?)<\/revised_blueprint>/i
    );
    const revisedXML = revisedBlockMatch ? revisedBlockMatch[1] : continuityResultXML;

    let newSetting: string | null = null;
    let newTransitionJump: string | null = null;
    let newEntranceConditions: string | null = null;
    let newSceneEvents: string | null = null;
    let newGoal: string | null = null;

    const settingMatch = revisedXML.match(/<setting>([\s\S]*?)<\/setting>/i);
    if (settingMatch && settingMatch[1]) {
        const candidateSetting = settingMatch[1].trim();
        if (
            candidateSetting.length > 2 &&
            candidateSetting !== asString(scene.setting) &&
            !isBridgeMetaReasoning(candidateSetting)
        ) {
            newSetting = candidateSetting;
            scene.setting = candidateSetting;
        }
    }

    const tjMatch = revisedXML.match(/<transition_jump>([\s\S]*?)<\/transition_jump>/i);
    if (tjMatch && tjMatch[1]) {
        const candidateTJ = tjMatch[1].trim();
        const wordCount = candidateTJ.split(/\s+/).filter(Boolean).length;
        if (
            candidateTJ.length > 2 &&
            wordCount <= MAX_TRANSITION_JUMP_WORDS &&
            candidateTJ !== asString(scene.transition_jump) &&
            !isBridgeMetaReasoning(candidateTJ)
        ) {
            newTransitionJump = candidateTJ;
            scene.transition_jump = candidateTJ;
        }
    }

    const entMatch = revisedXML.match(
        /<entrance_conditions>([\s\S]*?)<\/entrance_conditions>/i
    );
    if (entMatch && entMatch[1]) {
        const candidateEnt = entMatch[1].trim();
        if (
            candidateEnt.length > 5 &&
            candidateEnt !== asString(scene.entrance_conditions) &&
            !isBridgeMetaReasoning(candidateEnt)
        ) {
            newEntranceConditions = candidateEnt;
            scene.entrance_conditions = candidateEnt;
        }
    }

    const evMatch = revisedXML.match(/<scene_events>([\s\S]*?)<\/scene_events>/i);
    if (evMatch && evMatch[1]) {
        const candidateEv = evMatch[1].trim();
        if (
            candidateEv.length > 10 &&
            candidateEv !== asString(scene.scene_events) &&
            !isBridgeMetaReasoning(candidateEv)
        ) {
            newSceneEvents = candidateEv;
            scene.scene_events = candidateEv;
        }
    }

    const goalMatch = revisedXML.match(/<goal>([\s\S]*?)<\/goal>/i);
    if (
        goalMatch &&
        goalMatch[1] &&
        goalMatch[1].trim() !== asString(scene.objective || scene.goal)
    ) {
        const candidateGoal = goalMatch[1].trim();
        if (candidateGoal.length > 5 && !isBridgeMetaReasoning(candidateGoal)) {
            newGoal = candidateGoal;
            scene.objective = candidateGoal;
            scene.goal = candidateGoal;
        }
    }

    if (newSetting || newTransitionJump || newEntranceConditions || newSceneEvents || newGoal) {
        const updatedBlueprintStory = ctx.setStory((prev) => {
            const prevSeqScenes = [
                ...asArray<Record<string, unknown>>(asRecord(prev.scenes)[`${seq}`])
            ];
            if (prevSeqScenes[s]) {
                const currentSc = prevSeqScenes[s];
                const userEditedSetting = asString(currentSc.setting) !== initialSceneSetting;
                const userEditedTJ =
                    asString(currentSc.transition_jump) !== initialSceneTransitionJump;
                const userEditedEnt =
                    asString(currentSc.entrance_conditions) !== initialSceneEntrance;
                const userEditedEv = asString(currentSc.scene_events) !== initialSceneEvents;
                const userEditedObj = asString(currentSc.objective) !== initialSceneObj;
                prevSeqScenes[s] = {
                    ...currentSc,
                    ...(newSetting && !userEditedSetting ? { setting: newSetting } : {}),
                    ...(newTransitionJump && !userEditedTJ
                        ? { transition_jump: newTransitionJump }
                        : {}),
                    ...(newEntranceConditions && !userEditedEnt
                        ? { entrance_conditions: newEntranceConditions }
                        : {}),
                    ...(newSceneEvents && !userEditedEv
                        ? { scene_events: newSceneEvents }
                        : {}),
                    ...(newGoal && !userEditedObj
                        ? { objective: newGoal, goal: newGoal }
                        : {})
                };
                scene = prevSeqScenes[s];
            }
            return {
                ...prev,
                scenes: {
                    ...asRecord(prev.scenes),
                    [`${seq}`]: prevSeqScenes
                }
            };
        });
        storyToUse.scenes = updatedBlueprintStory.scenes;
    }

    return scene;
}

export async function prepareSceneDraftInputs(args: {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    scene: Record<string, unknown>;
    seq: number;
    s: number;
    forceFullRewrite: boolean;
}): Promise<{
    sId: string;
    beats: unknown[];
    existingProseText: string;
    existingCritique: string;
    mutableCast: Array<CastMember & Record<string, unknown>>;
    activeCast: Array<ActiveCastMember & Record<string, unknown>>;
}> {
    const { ctx, storyToUse, scene, seq, s, forceFullRewrite } = args;
    const sId = `${seq}-${s}`;
    const beatsMap = asRecord(storyToUse.beats);
    const beats = asArray(beatsMap[sId] || beatsMap[`${sId}-0`]);

    const currentProseMap = asRecord(storyToUse.prose);
    const rawExistingProseEntry = currentProseMap[sId] || currentProseMap[`${seq}-0-${s}`] || null;
    let existingProseText = '';
    let existingCritique = '';
    if (!forceFullRewrite && rawExistingProseEntry) {
        if (typeof rawExistingProseEntry === 'string') {
            existingProseText = rawExistingProseEntry.trim();
        } else {
            const entryRec = asRecord(rawExistingProseEntry);
            existingProseText = asString(entryRec.final || entryRec.prose || entryRec.draft).trim();
            existingCritique = asString(entryRec.critique).trim();
        }
    }

    // STEP 1: Character Profile Pre-fetching
    let castWasUpdated = false;
    const mutableCast =
        (JSON.parse(safeJsonStringify(storyToUse.cast || [])) as Array<
            CastMember & Record<string, unknown>
        >) || [];
    const activeCast = getSceneActiveCast(
        scene as SceneBlueprint & Record<string, unknown>,
        mutableCast as Array<ActiveCastMember>
    ) as Array<ActiveCastMember & Record<string, unknown>>;

    if (asString(storyToUse.writing_mode) === 'audio_drama') {
        activeCast.push({
            name: 'Narrator',
            voice_seed: getDeterministicVoiceSeed('Narrator', storyToUse as AudioStoryLike),
            details: {
                deep_profile:
                    'The omnipresent Narrator of this audio drama. Responsible for setting the scene, bridging dialogue, describing physical actions, and establishing atmosphere aloud.'
            }
        });
    }

    for (const ch of activeCast) {
        const chDetails = asOptionalRecord(ch?.details);
        if (
            ch &&
            ch.name &&
            ch.name !== 'Narrator' &&
            !chDetails?.deep_profile &&
            shouldIncludeCharacterInterview(storyToUse as Record<string, unknown>, ch, seq, s)
        ) {
            ctx.setLoadingStep(`Interviewing ${ch.name}`);
            await getCharacterDetails(ctx, ch.name, mutableCast);
            castWasUpdated = true;
        }
    }
    if (castWasUpdated) {
        ctx.setStory((prev) => {
            const nextCast = asArray<CastMember & Record<string, unknown>>(prev.cast).map((pc) => {
                const updatedCh = mutableCast.find((mc) => mc.name === pc.name);
                if (!updatedCh) return pc;
                const pcDetails = asRecord(pc.details);
                const updDetails = asRecord(updatedCh.details);
                const resolvedRefText = isCastFieldLocked(prev, pc as CastMember, 'reference_text')
                    ? pc.reference_text
                    : updatedCh.reference_text || pc.reference_text;
                return {
                    ...pc,
                    voice_sample: pc.voice_sample || updatedCh.voice_sample,
                    ...(resolvedRefText ? { reference_text: resolvedRefText } : {}),
                    vocal_cadence: isCastFieldLocked(prev, pc as CastMember, 'vocal_cadence')
                        ? pc.vocal_cadence
                        : updatedCh.vocal_cadence || pc.vocal_cadence,
                    core_desire: isCastFieldLocked(prev, pc as CastMember, 'core_desire')
                        ? pc.core_desire
                        : pc.core_desire || updatedCh.core_desire,
                    details: {
                        ...pcDetails,
                        history: asString(pcDetails.history) || asString(updDetails.history),
                        deep_profile:
                            asString(pcDetails.deep_profile) || asString(updDetails.deep_profile)
                    }
                };
            });
            return { ...prev, cast: nextCast };
        });
    }
    return {
        sId,
        beats,
        existingProseText,
        existingCritique,
        mutableCast,
        activeCast
    };
}
