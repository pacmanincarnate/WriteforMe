/**
 * @module pipeline/directiveScale3SceneLayout
 * Directive Scale 3 scene-layout handlers: ADD_SCENE, DELETE_SCENE, and MOVE_SCENE.
 */

import { STRUCTURAL_MODALITIES } from '@/config';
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

export async function runScale3SceneLayoutAction(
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
        details,
        logMessage,
        rekeyResultScenes
    } = params;
    let story: PipelineStory = params.currentStory;
    let resultMessage = '';

    if (action.action_type === 'ADD_SCENE') {
        const scenesMap = asRecord(story.scenes);
        const seqScenes = [...asArray<Record<string, unknown>>(scenesMap[sceneKey])];
        const rawInsertIdx =
            details.insert_at_idx !== undefined && details.insert_at_idx !== ''
                ? parseInt(String(details.insert_at_idx), 10)
                : seqScenes.length;
        const insertIdx = Number.isFinite(rawInsertIdx)
            ? Math.max(0, Math.min(seqScenes.length, rawInsertIdx))
            : seqScenes.length;

        const nextBeats = { ...asRecord(story.beats) };
        const nextProse = { ...asRecord(story.prose) };
        const numScenes = seqScenes.length;

        for (let idx = numScenes - 1; idx >= insertIdx; idx--) {
            const oldKey = `${seqIdx}-${idx}`;
            const newKey = `${seqIdx}-${idx + 1}`;
            if (nextBeats[oldKey]) {
                nextBeats[newKey] = nextBeats[oldKey];
                delete nextBeats[oldKey];
            }
            if (nextProse[oldKey]) {
                nextProse[newKey] = nextProse[oldKey];
                delete nextProse[oldKey];
            }
        }

        const seqObj = asOptionalRecord(asArray(story.sequences)[seqIdx]);
        const sequenceNum = Number(seqObj?.number || seqIdx + 1);
        const newSceneNum = `${sequenceNum}.${insertIdx + 1}`;
        const resolvedCast = resolveSceneCastFields(
            details.characters_present ?? details.cast_names ?? '',
            asArray<CastMember>(story.cast)
        );
        const parsedValueShift = parseValueShiftInput(details.value_shift);
        const prevHand =
            insertIdx > 0 ? asArray<string>(seqScenes[insertIdx - 1]?.modality_hand) : [];
        const allModalities = Object.values(STRUCTURAL_MODALITIES || {}).map(
            (m) => m.name
        );
        const defaultHand = allModalities
            .filter((m) => !prevHand.includes(m))
            .slice(0, 3);
        const modalityHand = canonicalizeModalityHand(
            details.modality_hand,
            defaultHand
        );

        const newSceneDraft: Record<string, unknown> = {
            id: newSceneNum,
            number: newSceneNum,
            title: asString(details.title) || 'New Scene',
            pov_character:
                asString(details.pov_character) ||
                resolvedCast.characters_present[0] ||
                '',
            setting: asString(details.setting),
            goal: asString(details.objective),
            objective: asString(details.objective),
            scene_events: asString(details.scene_events || details.description),
            atmospheric_overview: asString(details.atmospheric_overview),
            modality_hand: modalityHand,
            surface_activity: asString(details.surface_activity),
            main_character_heart: asString(details.main_character_heart),
            other_character_heart: asString(details.other_character_heart),
            the_hinge_moment: asString(details.the_hinge_moment),
            exit_hook: asString(details.exit_hook),
            micro_conflict_and_tactic: asString(details.micro_conflict_and_tactic),
            sensory_palette: asString(details.sensory_palette),
            scene_pacing_tempo: asString(details.scene_pacing_tempo),
            character_voice_directives: asString(details.character_voice_directives),
            epistemic_friction_level:
                asString(details.epistemic_friction_level) || 'MODERATE',
            activation_contexts: asString(details.activation_contexts),
            entrance_conditions: asString(details.entrance_conditions),
            exit_conditions: asString(details.exit_conditions),
            scene_type:
                asString(details.scene_type) ||
                (insertIdx % 2 === 0 ? 'PROACTIVE' : 'REACTIVE'),
            transition_jump:
                asString(details.transition_jump) ||
                (insertIdx === 0
                    ? 'Sequence opening'
                    : 'Seamless temporal/spatial continuation'),
            dominant_narrative_mode:
                asString(details.dominant_narrative_mode || details.mode_override) ||
                'BASELINE_NEUTRAL',
            cast_ids: resolvedCast.cast_ids,
            characters_present: resolvedCast.characters_present,
            thread_ids: ['T1'],
            active_thread_ids: ['T1'],
            value_shift: parsedValueShift,
            relationship_shifts: [],
            relationship_changes: [],
            state_changes_introduced: []
        };
        if (details.plot_commitments) {
            newSceneDraft.plot_commitments = Array.isArray(details.plot_commitments)
                ? details.plot_commitments
                : String(details.plot_commitments)
                      .split(';')
                      .map((s) => s.trim())
                      .filter(Boolean);
        }
        const newScene = normalizeSceneBlueprint(
            newSceneDraft as SceneBlueprint & Record<string, unknown>,
            insertIdx,
            sequenceNum,
            asArray<CastMember>(story.cast)
        ) as unknown as Record<string, unknown>;

        seqScenes.splice(insertIdx, 0, newScene);
        seqScenes.forEach((sc, idx) => {
            sc.id = `${sequenceNum}.${idx + 1}`;
            sc.number = sc.id;
        });

        story = {
            ...story,
            scenes: { ...scenesMap, [sceneKey]: seqScenes },
            beats: nextBeats,
            prose: nextProse
        };
        rekeyResultScenes((key) => {
            const [seq, scene] = key.split('-').map(Number);
            return seq === seqIdx && scene >= insertIdx ? `${seq}-${scene + 1}` : key;
        });
        resultMessage = `Added Scene ${sequenceNum}.${insertIdx + 1} ("${asString(newScene.title)}").`;
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else if (action.action_type === 'DELETE_SCENE') {
        const scenesMap = asRecord(story.scenes);
        const seqScenes = [...asArray<Record<string, unknown>>(scenesMap[sceneKey])];

        if (seqScenes[sceneIdx]) {
            const deletedSceneTitle = asString(seqScenes[sceneIdx].title);
            const nextBeats = { ...asRecord(story.beats) };
            const nextProse = { ...asRecord(story.prose) };
            const numScenes = seqScenes.length;

            const delKey = `${seqIdx}-${sceneIdx}`;
            delete nextBeats[delKey];
            delete nextProse[delKey];

            for (let idx = sceneIdx + 1; idx < numScenes; idx++) {
                const oldKey = `${seqIdx}-${idx}`;
                const newKey = `${seqIdx}-${idx - 1}`;
                if (nextBeats[oldKey]) {
                    nextBeats[newKey] = nextBeats[oldKey];
                    delete nextBeats[oldKey];
                }
                if (nextProse[oldKey]) {
                    nextProse[newKey] = nextProse[oldKey];
                    delete nextProse[oldKey];
                }
            }

            seqScenes.splice(sceneIdx, 1);
            const seqObj = asOptionalRecord(asArray(story.sequences)[seqIdx]);
            const sequenceNum = Number(seqObj?.number || seqIdx + 1);
            seqScenes.forEach((sc, idx) => {
                sc.id = `${sequenceNum}.${idx + 1}`;
                sc.number = sc.id;
            });

            story = {
                ...story,
                scenes: { ...scenesMap, [sceneKey]: seqScenes },
                beats: nextBeats,
                prose: nextProse
            };
            rekeyResultScenes((key) => {
                const [seq, scene] = key.split('-').map(Number);
                return seq !== seqIdx
                    ? key
                    : scene === sceneIdx
                      ? null
                      : scene > sceneIdx
                        ? `${seq}-${scene - 1}`
                        : key;
            });
            ctx.setStory(story);
            logMessage(
                `[Action ${actionNum}/${totalActions}] Success: Deleted Scene "${deletedSceneTitle}" at index ${sceneIdx}.`,
                'success'
            );
        } else {
            throw new Error(
                `Scene at index ${sceneIdx} in Sequence ${seqIdx + 1} not found.`
            );
        }
    } else if (action.action_type === 'MOVE_SCENE') {
        const destinations = [
            action.to_sequence_idx,
            details.to_sequence_idx,
            details.target_sequence_idx,
            details.target_seq_idx
        ];
        if (
            destinations.some(
                (idx) =>
                    idx !== undefined &&
                    idx !== null &&
                    idx !== '' &&
                    Number(idx) !== seqIdx
            ) ||
            !/^\d+$/.test(String(details.to_idx ?? ''))
        ) {
            throw new Error('MOVE_SCENE only supports moves within a sequence');
        }
        const toIdx = Number(details.to_idx);
        const scenesMap = asRecord(story.scenes);
        const seqScenes = asArray<Record<string, unknown>>(scenesMap[sceneKey]);
        if (!seqScenes[sceneIdx] || toIdx >= seqScenes.length) {
            throw new Error(
                'MOVE_SCENE source and destination must be existing scenes in the sequence.'
            );
        }
        const order = seqScenes.map((_, idx) => idx);
        order.splice(toIdx, 0, order.splice(sceneIdx, 1)[0]);
        const currentBeats = asRecord(story.beats);
        const currentProse = asRecord(story.prose);
        const nextBeats = { ...currentBeats };
        const nextProse = { ...currentProse };
        const seqObj = asOptionalRecord(asArray(story.sequences)[seqIdx]);
        const sequenceNum = Number(seqObj?.number || seqIdx + 1);
        const scenes = order.map((oldIdx, newIdx) => {
            const oldKey = `${seqIdx}-${oldIdx}`;
            const newKey = `${seqIdx}-${newIdx}`;
            delete nextBeats[newKey];
            delete nextProse[newKey];
            if (Object.prototype.hasOwnProperty.call(currentBeats, oldKey)) {
                nextBeats[newKey] = currentBeats[oldKey];
            }
            if (Object.prototype.hasOwnProperty.call(currentProse, oldKey)) {
                nextProse[newKey] = currentProse[oldKey];
            }
            return {
                ...seqScenes[oldIdx],
                id: `${sequenceNum}.${newIdx + 1}`,
                number: `${sequenceNum}.${newIdx + 1}`
            };
        });
        story = {
            ...story,
            scenes: { ...scenesMap, [sceneKey]: scenes },
            beats: nextBeats,
            prose: nextProse
        };
        rekeyResultScenes((key) => {
            const [seq, scene] = key.split('-').map(Number);
            return seq === seqIdx ? `${seq}-${order.indexOf(scene)}` : key;
        });
        resultMessage = `Moved Scene ${sceneIdx + 1} to position ${toIdx + 1} in Sequence ${seqIdx + 1}.`;
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else {
        return { handled: false, story };
    }

    return { handled: true, story, resultMessage };
}
