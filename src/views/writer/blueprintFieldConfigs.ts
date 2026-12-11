/**
 * @module views/writer/blueprintFieldConfigs
 * Static field descriptor lists for the Blueprint view-mode tabs.
 */

import type { WriterCharacterStateFields, WriterSceneRecord } from './writerTypes';

export const sandboxFields: Array<{
    field: keyof Pick<
        WriterSceneRecord,
        'surface_activity' | 'the_hinge_moment' | 'main_character_heart' | 'other_character_heart'
    >;
    label: string;
    accent: string;
    placeholder: string;
}> = [
    {
        field: 'surface_activity',
        label: 'Surface Activity (Physical Action)',
        accent: 'text-ink-500',
        placeholder: 'No surface activity defined yet.'
    },
    {
        field: 'the_hinge_moment',
        label: 'The Hinge Moment (Turning Point)',
        accent: 'text-gold-ink',
        placeholder: 'No hinge moment defined yet.'
    },
    {
        field: 'main_character_heart',
        label: "POV / Main Character's Heart",
        accent: 'text-ink-500',
        placeholder: 'No POV heart subtext defined yet.'
    },
    {
        field: 'other_character_heart',
        label: "Counterpart's Heart",
        accent: 'text-ink-500',
        placeholder: 'No counterpart heart subtext defined yet.'
    }
];

export const craftFields: Array<{
    field: keyof Pick<
        WriterSceneRecord,
        | 'entrance_conditions'
        | 'exit_conditions'
        | 'micro_conflict_and_tactic'
        | 'sensory_palette'
        | 'scene_pacing_tempo'
        | 'character_voice_directives'
    >;
    label: string;
    placeholder: string;
}> = [
    {
        field: 'entrance_conditions',
        label: 'Entrance Conditions',
        placeholder: 'No entrance conditions specified.'
    },
    {
        field: 'exit_conditions',
        label: 'Exit Conditions',
        placeholder: 'No exit conditions specified.'
    },
    {
        field: 'micro_conflict_and_tactic',
        label: 'Micro-Conflict & Tactic',
        placeholder: 'No micro-conflict / tactic specified.'
    },
    {
        field: 'sensory_palette',
        label: 'Sensory Palette (3 Anchors)',
        placeholder: 'No sensory palette anchors specified.'
    },
    {
        field: 'scene_pacing_tempo',
        label: 'Scene Pacing Tempo',
        placeholder: 'No pacing tempo specified.'
    },
    {
        field: 'character_voice_directives',
        label: 'Character Voice Directives',
        placeholder: 'No character voice directives specified.'
    }
];

export const stateFields: Array<{
    key: keyof Pick<
        WriterCharacterStateFields,
        | 'location'
        | 'emotional_state'
        | 'physical_state'
        | 'unresolved_tension'
        | 'holding'
        | 'immediate_objective'
        | 'epistemic_knowledge'
    >;
    label: string;
}> = [
    { key: 'location', label: 'Location' },
    { key: 'emotional_state', label: 'Emotional State' },
    { key: 'physical_state', label: 'Physical State' },
    { key: 'unresolved_tension', label: 'Unresolved Tension' },
    { key: 'holding', label: 'Holding / Props' },
    { key: 'immediate_objective', label: 'Immediate Objective' },
    { key: 'epistemic_knowledge', label: 'Epistemic Knowledge' }
];
