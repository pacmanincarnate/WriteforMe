/**
 * @module config/narrationPresets
 * The point of view and tense a story is told in. Stored on `story.style.pov` and
 * `story.style.tense`; the Writer and the reviewer are sent both with every scene.
 */

import type { ChoiceOption } from './castPresets';

export const NARRATION_POV_OPTIONS: ChoiceOption[] = [
    { value: 'First Person', label: 'First person' },
    { value: 'Third Person, Close', label: 'Close third' },
    { value: 'Third Person, Omniscient', label: 'Omniscient' }
];

export const NARRATION_TENSE_OPTIONS: ChoiceOption[] = [
    { value: 'Past Tense', label: 'Past tense' },
    { value: 'Present Tense', label: 'Present tense' }
];

/** What a story with nothing stored is told in. Every story written before the pickers used these. */
export const NARRATION_FALLBACK = { pov: 'Third Person, Close', tense: 'Present Tense' } as const;

/** What the Writer is told each point of view means, so the choice changes the prose and not just a label. */
export const NARRATION_POV_DIRECTIVES: Record<string, string> = {
    'First Person':
        "First Person: the scene's POV character narrates as \"I\". Nothing is told that this character does not perceive, know or guess.",
    'Third Person, Close':
        "Third Person, Close: he/she/they, limited to the scene's POV character's perceptions and thoughts.",
    'Third Person, Omniscient':
        'Third Person, Omniscient: a narrator who may tell what any character present thinks and what none of them knows. The single-focalizer limits elsewhere in these instructions do not apply; secrets the story is keeping from the reader still do.'
};
