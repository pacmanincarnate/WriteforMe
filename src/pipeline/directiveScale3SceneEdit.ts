/**
 * @module pipeline/directiveScale3SceneEdit
 * Directive Scale 3 scene-edit handler: MODIFY_SCENE (including cascade diff calculation).
 */

import {
    canonicalizeModalityHand,
    normalizeSceneBlueprint,
    parseValueShiftInput,
    resolveSceneCastFields
} from '@/domain/story';
import type { CastMember, SceneBlueprint } from '@/types';
import { asArray, asOptionalRecord, asRecord, asString, type PipelineStory } from './context';
import type {
    DirectiveActionHandlerResult,
    DirectiveActionParams
} from './directiveExecutorTypes';

export async function runScale3SceneEditAction(
    params: DirectiveActionParams
): Promise<DirectiveActionHandlerResult> {
    const {
        ctx,
        action,
        actionNum,
        totalActions,
        seqIdx,
        sceneIdx,
        sceneKey,
        sId,
        details,
        planActions,
        actionIndex,
        logMessage
    } = params;
    let story: PipelineStory = params.currentStory;
    let resultMessage: string;
    let cascadeInstructions = '';

    if (action.action_type === 'MODIFY_SCENE') {
        const scenesMap = asRecord(story.scenes);
        const seqScenes = [...asArray<Record<string, unknown>>(scenesMap[sceneKey])];
        if (seqScenes[sceneIdx]) {
            const origScene = seqScenes[sceneIdx];
            const scene: Record<string, unknown> = { ...origScene };
            if (details.title !== undefined && details.title !== '') {
                scene.title = details.title;
            }
            if (details.objective !== undefined) {
                scene.objective = details.objective;
                scene.goal = details.objective;
            }
            if (details.scene_type) scene.scene_type = details.scene_type;

            const modeToUse = details.dominant_narrative_mode || details.mode_override;
            if (modeToUse) scene.dominant_narrative_mode = modeToUse;

            [
                'pov_character',
                'setting',
                'scene_events',
                'atmospheric_overview',
                'surface_activity',
                'main_character_heart',
                'other_character_heart',
                'the_hinge_moment',
                'exit_hook',
                'transition_jump',
                'entrance_conditions',
                'exit_conditions',
                'micro_conflict_and_tactic',
                'sensory_palette',
                'scene_pacing_tempo',
                'character_voice_directives',
                'epistemic_friction_level',
                'activation_contexts'
            ].forEach((field) => {
                if (details[field] !== undefined) scene[field] = details[field];
            });

            if (details.modality_hand !== undefined) {
                scene.modality_hand = canonicalizeModalityHand(
                    details.modality_hand,
                    asArray<string>(origScene.modality_hand)
                );
            }
            if (details.value_shift !== undefined) {
                scene.value_shift = parseValueShiftInput(details.value_shift);
            }
            if (details.plot_commitments !== undefined) {
                scene.plot_commitments = Array.isArray(details.plot_commitments)
                    ? details.plot_commitments
                    : typeof details.plot_commitments === 'string'
                      ? details.plot_commitments
                            .split(';')
                            .map((s) => s.trim())
                            .filter(Boolean)
                      : [];
            }
            const rawPresent =
                details.characters_present !== undefined
                    ? details.characters_present
                    : details.cast_names;
            if (rawPresent !== undefined) {
                const resolvedCast = resolveSceneCastFields(
                    rawPresent,
                    asArray<CastMember>(story.cast)
                );
                scene.characters_present = resolvedCast.characters_present;
                scene.cast_ids = resolvedCast.cast_ids;
            }
            if (
                details.description !== undefined &&
                details.description !== '' &&
                !details.scene_events &&
                !scene.scene_events
            ) {
                scene.scene_events = details.description;
            }

            const seqObj = asOptionalRecord(asArray(story.sequences)[seqIdx]);
            const sequenceNum = Number(seqObj?.number || seqIdx + 1);
            const normalizedScene = normalizeSceneBlueprint(
                scene as SceneBlueprint & Record<string, unknown>,
                sceneIdx,
                sequenceNum,
                asArray<CastMember>(story.cast)
            ) as unknown as Record<string, unknown>;
            normalizedScene.id = origScene.id || `${sequenceNum}.${sceneIdx + 1}`;
            normalizedScene.number =
                origScene.number || `${sequenceNum}.${sceneIdx + 1}`;

            const blueprintDiffFields = [
                'title',
                'pov_character',
                'setting',
                'dominant_narrative_mode',
                'scene_type',
                'transition_jump',
                'entrance_conditions',
                'exit_conditions',
                'objective',
                'scene_events',
                'atmospheric_overview',
                'modality_hand',
                'micro_conflict_and_tactic',
                'sensory_palette',
                'scene_pacing_tempo',
                'character_voice_directives',
                'surface_activity',
                'main_character_heart',
                'other_character_heart',
                'the_hinge_moment',
                'value_shift',
                'exit_hook',
                'characters_present',
                'plot_commitments'
            ].filter(
                (field) =>
                    JSON.stringify(normalizedScene[field] ?? '') !==
                    JSON.stringify(origScene[field] ?? '')
            );

            const hasExplicitProseActionLater = planActions
                .slice(actionIndex + 1)
                .some((nextAct) => {
                    const nextSeq = parseInt(
                        String(
                            nextAct.target_sequence_idx ?? nextAct.target_seq_idx ?? 0
                        ),
                        10
                    );
                    const nextScene = parseInt(
                        String(nextAct.target_scene_idx ?? 0),
                        10
                    );
                    return (
                        `${nextSeq}-${nextScene}` === sId &&
                        [
                            'SURGICAL_PATCH_PROSE',
                            'LINE_EDIT_PROSE',
                            'REWRITE_PROSE'
                        ].includes(nextAct.action_type)
                    );
                });

            const currentSceneProseFinal = asString(
                asOptionalRecord(asRecord(story.prose)[sId])?.final
            );
            if (
                blueprintDiffFields.length > 0 &&
                currentSceneProseFinal &&
                !hasExplicitProseActionLater
            ) {
                cascadeInstructions = `Modify Scene ${seqIdx + 1}.${sceneIdx + 1} prose to reflect these updated Scene Blueprint fields:\n${JSON.stringify(
                    blueprintDiffFields.map((field) => ({
                        field,
                        before: origScene[field] ?? '',
                        after: normalizedScene[field]
                    })),
                    null,
                    2
                )}`;
            }

            seqScenes[sceneIdx] = normalizedScene;
            story = {
                ...story,
                scenes: { ...scenesMap, [sceneKey]: seqScenes }
            };
            ctx.setStory(story);
            resultMessage = `Modified Scene ${seqIdx + 1}.${sceneIdx + 1} ("${asString(normalizedScene.title)}") blueprint.`;
            logMessage(
                `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
                'success'
            );
        } else {
            throw new Error(
                `Scene at index ${sceneIdx} in Sequence ${seqIdx + 1} not found.`
            );
        }
    } else {
        return { handled: false, story };
    }

    return { handled: true, story, resultMessage, cascadeInstructions };
}
