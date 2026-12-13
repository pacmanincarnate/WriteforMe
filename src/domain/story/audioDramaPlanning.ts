/**
 * @module domain/story/audioDramaPlanning
 * Pure helpers for humanizing story-format labels and emitting stage-specific
 * Audio Drama craft guidance strictly when `writing_mode === 'audio_drama'`.
 */

import { LENGTH_CONTROL } from './bookLengthSpecs';

export type AudioDramaPlanningStage =
    | 'concept'
    | 'form'
    | 'interview'
    | 'arc'
    | 'act'
    | 'sequence'
    | 'scene';

const STAGE_GUIDANCE: Record<AudioDramaPlanningStage, string> = {
    concept:
        'This story is a full-cast Audio Drama script performed aloud. Frame <synthesized_authorial_persona> as an audio dramatist and showrunner; write <genre_pacing_and_dialogue_rules> for dialogue-driven acoustic theater (roughly 75%–90% spoken character dialogue, concise cohesive Narrator staging only for spatial transitions and major physical action, and focused 2–4 voice scenes); shape <sensory_directive> around ambient soundscapes, vocal proximity, and audible physical movement; shape <syntactic_rhythm> around natural spoken breath-units and sharply distinct speaker cadences so blind listeners recognize every voice by ear; and give characters audible or vocalizable habits rather than silent visual tics.',
    form:
        'This story is a full-cast Audio Drama script heard aloud in real time. Favor forms with crisp spoken turning points, tight scene-level encounters, and clean momentum that play vividly through dialogue rather than extended silent introspection.',
    interview:
        'This character will be performed aloud in a full-cast Audio Drama. Give them a distinct spoken cadence, vocabulary, and conversational habit (such as interruption, dry brevity, persuasive warmth, or deflection) so a listener with eyes closed immediately distinguishes them from the rest of the cast. Pair physical mannerisms with audible or vocalizable cues.',
    arc:
        'This story is a full-cast Audio Drama script. Design the inciting incident, active counter-force moves, twists, payoffs, and pre-reveal clues so they play aloud through spoken confrontations, overheard slips, urgent exchanges, and audible physical stakes rather than silent visual clues or solitary interior epiphanies.',
    act:
        'This story is a full-cast Audio Drama script. Shape each act’s thread knots, setups, clues, and turning points around live spoken confrontations, high-stakes conversations, and audible physical action so listeners follow every shift by ear.',
    sequence:
        'This story is a full-cast Audio Drama script. Build each sequence around active multi-character encounters (typically 2–4 voices per scene), audible clues, and spoken friction so dramatic turns land through voice and dialogue rather than long silent solo stretches.',
    scene:
        'This story is a full-cast Audio Drama script. Keep active speakers per scene focused (ideally 2–4 distinct voices; minimize solo scenes and anchor any solo scene in motivated speech, comms, or audible physical stakes), give <staging_and_atmosphere> vivid acoustic texture (ambient sound, room acoustics, vocal distance), and stage <scene_events>, clues, and turning points through spoken friction and audible action rather than silent visual pantomime.'
};

/** Returns true strictly when the story is configured as an Audio Drama script. */
export function isAudioDramaStory(
    story: { writing_mode?: unknown } | null | undefined
): boolean {
    return story?.writing_mode === 'audio_drama';
}

/** Formats a raw `book_type` enum into plain editorial prose. */
export function formatBookTypeLabel(bookType: unknown): string {
    const raw = typeof bookType === 'string' ? bookType.trim() : '';
    if (!raw) return 'Novel';
    const known = LENGTH_CONTROL.BOOK_TYPES[raw]?.label;
    if (known) return known;
    return raw
        .toLowerCase()
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

/** Formats a raw `writing_mode` enum into plain editorial prose without leaking raw enum tokens. */
export function formatWritingModeLabel(writingMode: unknown): string {
    if (writingMode === 'audio_drama') return 'Audio Drama script';
    if (writingMode === 'full_cast') return 'Full-Cast Novel';
    return 'Novel';
}

const CORNER_LABELS: Record<string, string> = {
    MAIN_CHARACTER: 'Protagonist',
    THE_CHALLENGER: 'Challenger',
    THE_COMFORTER: 'Comforter',
    THE_WARNING: 'Warning'
};

/** Formats a raw `corner_role` enum into plain editorial prose. */
export function humanizeCornerRoleLabel(rawRole: unknown): string {
    const raw = typeof rawRole === 'string' ? rawRole.trim() : '';
    if (!raw) return '';
    const mapped = CORNER_LABELS[raw.toUpperCase()];
    if (mapped) return mapped;
    return raw
        .toLowerCase()
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

/**
 * Emits `<audio_drama_format>` guidance for the given planning stage when
 * `writing_mode === 'audio_drama'`, and `''` in standard `novel` and `full_cast` modes.
 */
export function formatAudioDramaPlanningBlock(
    story: { writing_mode?: unknown } | null | undefined,
    stage: AudioDramaPlanningStage
): string {
    if (!isAudioDramaStory(story)) return '';
    return `<audio_drama_format>\n${STAGE_GUIDANCE[stage]}\n</audio_drama_format>`;
}
