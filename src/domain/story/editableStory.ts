/**
 * @module domain/story/editableStory
 * The slice of a story that the scene editors read and write, and which planned fields the text of
 * a scene depends on.
 */

import type { CastMember, SceneBlueprint } from '@/types';

export type EditableBeat = Record<string, unknown>;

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
    'target_epistemic_deltas',
    'active_thread_ids',
    'thread_storylines',
    'thread_weaving_notes',
    'plot_commitments',
    'relationship_changes'
] as const;

export const sequenceNumberOf = (story: SceneEditableStory, seqIdx: number): number =>
    (story.sequences?.[seqIdx]?.number as number | undefined) || seqIdx + 1;

export const str = (value: unknown): string => (typeof value === 'string' ? value : value ? String(value) : '');
