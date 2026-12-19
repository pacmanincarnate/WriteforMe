/**
 * @module domain/story/beatEditing
 * Pure beat-level story transforms and stale-tracked scene field constants.
 */

import type { CastMember, SceneBlueprint } from '@/types';

export type EditableBeat = Record<string, unknown>;

/** The slice of a story the scene/beat editors read and write. */
export interface SceneEditableStory {
    sequences?: Array<{ number?: number | string; [key: string]: unknown }>;
    scenes?: Record<string, SceneBlueprint[]>;
    beats?: Record<string, EditableBeat[]>;
    prose?: Record<string, unknown>;
    cast?: CastMember[];
    [key: string]: unknown;
}

/** Scene blueprint fields whose manual edit marks already-written prose as stale. */
export const STALE_TRACKED_SCENE_FIELDS = [
    'title',
    'pov_character',
    'setting',
    'scene_type',
    'transition_jump',
    'dominant_narrative_mode',
    'objective',
    'scene_events',
    'value_shift',
    'exit_hook',
    'surface_activity',
    'the_hinge_moment',
    'main_character_heart',
    'other_character_heart',
    'atmospheric_overview',
    'modality_hand',
    'entrance_conditions',
    'exit_conditions',
    'micro_conflict_and_tactic',
    'sensory_palette',
    'scene_pacing_tempo',
    'character_voice_directives',
    'characters_present',
    'epistemic_friction_level',
    'activation_contexts',
    'target_epistemic_deltas',
    'plot_commitments',
    'relationship_changes'
] as const;

export const sequenceNumberOf = (story: SceneEditableStory, seqIdx: number): number =>
    (story.sequences?.[seqIdx]?.number as number | undefined) || seqIdx + 1;

export const str = (value: unknown): string => (typeof value === 'string' ? value : value ? String(value) : '');

// ───────────────────────────── Beats ─────────────────────────────

/**
 * Edits one field of a beat. `action` and `reaction` also rebuild the combined
 * `description` / `action_description` line (`[tactic] action -> reaction`); any other field is
 * treated as free text that replaces the description.
 */
export function applyBeatFieldChange<T extends SceneEditableStory>(
    story: T,
    sceneKey: string,
    beatIdx: number,
    field: string,
    text: string
): T {
    const beats = story.beats || {};
    const beatsList = beats[sceneKey] ? [...beats[sceneKey]] : [];
    if (beatsList[beatIdx]) {
        const updatedBeat: EditableBeat = { ...beatsList[beatIdx] };

        if (field === 'action') {
            updatedBeat.action = text;
            updatedBeat.char_A_action = text;
            const tactic = str(updatedBeat.char_A_tactic || updatedBeat.tactic);
            const reaction = str(updatedBeat.char_B_reaction || updatedBeat.reaction);
            const combined =
                `${tactic ? `[${tactic}] ` : ''}${text}${reaction && reaction !== '—' ? ` -> ${reaction}` : ''}`.trim();
            updatedBeat.description = combined;
            updatedBeat.action_description = combined;
        } else if (field === 'reaction') {
            updatedBeat.reaction = text;
            updatedBeat.char_B_reaction = text;
            const tactic = str(updatedBeat.char_A_tactic || updatedBeat.tactic);
            const action = str(updatedBeat.char_A_action || updatedBeat.action);
            const combined =
                `${tactic ? `[${tactic}] ` : ''}${action}${text && text !== '—' ? ` -> ${text}` : ''}`.trim();
            updatedBeat.description = combined;
            updatedBeat.action_description = combined;
        } else {
            updatedBeat[field] = text;
            updatedBeat.description = text;
            updatedBeat.action_description = text;
            if (!updatedBeat.action) {
                updatedBeat.action = text;
                updatedBeat.char_A_action = text;
            }
        }

        beatsList[beatIdx] = updatedBeat;
    }
    return { ...story, beats: { ...beats, [sceneKey]: beatsList } };
}

/** Inserts an empty dramatic beat after `insertAfterIdx` and renumbers the scene's beats. */
export function insertBeatAfter<T extends SceneEditableStory>(
    story: T,
    sceneKey: string,
    insertAfterIdx: number
): T {
    const beats = story.beats || {};
    const currentBeats = beats[sceneKey] ? [...beats[sceneKey]] : [];
    const newBeat: EditableBeat = {
        number: insertAfterIdx + 2,
        beat_type: 'DRAMATIC',
        action: '',
        reaction: '',
        tactic: '',
        description: '',
        emotional_shift: '',
        valence: 0
    };
    currentBeats.splice(insertAfterIdx + 1, 0, newBeat);
    const renumbered = currentBeats.map((beat, i) => ({ ...beat, number: i + 1 }));
    return { ...story, beats: { ...beats, [sceneKey]: renumbered } };
}

/** Removes a beat (no-op when the index is out of range) and renumbers the rest. */
export function removeBeatAt<T extends SceneEditableStory>(story: T, sceneKey: string, beatIdx: number): T {
    const beats = story.beats || {};
    const currentBeats = beats[sceneKey] ? [...beats[sceneKey]] : [];
    if (currentBeats.length > beatIdx) {
        currentBeats.splice(beatIdx, 1);
    }
    const renumbered = currentBeats.map((beat, i) => ({ ...beat, number: i + 1 }));
    return { ...story, beats: { ...beats, [sceneKey]: renumbered } };
}
