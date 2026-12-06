/**
 * The story forms a story can take. A form is the story's shape: acts, and the sequences in
 * them. The default form is the shape every story had before forms existed.
 * See `docs/STORY_FORMS.md`.
 */
import type { StoryForm } from '@/types';

export const DEFAULT_STORY_FORM_ID = 'eight_sequence';

/** The most acts and sequences a form may have, and the fewest sequences. */
export const STORY_FORM_LIMITS = { maxActs: 5, minSequences: 3, maxSequences: 16 } as const;

/**
 * Three acts and eight sequences, split 2-4-2. The functions and length shares are the ones the
 * planners and length control have always used.
 */
export const DEFAULT_STORY_FORM: StoryForm = {
    id: DEFAULT_STORY_FORM_ID,
    name: 'Eight Sequences',
    version: 1,
    chosen_by: 'default',
    acts: [
        {
            number: 1,
            title: 'Act 1',
            function: 'Setup: the world as it is, the disruption, and the lock-in.',
            sequences: [
                {
                    number: 1,
                    title: 'Status Quo & Inciting Disruption',
                    function: 'Status Quo & Inciting Disruption',
                    role: 'status_quo',
                    weight: 0.1
                },
                {
                    number: 2,
                    title: 'Predicament, Resistance & Lock-In',
                    function: 'Predicament, Resistance & Lock-In',
                    role: 'inciting',
                    weight: 0.11
                }
            ]
        },
        {
            number: 2,
            title: 'Act 2',
            function: 'Confrontation: rising attempts, the midpoint shift, and the lowest point.',
            sequences: [
                {
                    number: 3,
                    title: 'First Attempt & Early Friction',
                    function: 'First Attempt & Early Friction',
                    weight: 0.13
                },
                {
                    number: 4,
                    title: 'Escalating Tests & Midpoint Shift',
                    function: 'Escalating Tests & Midpoint Shift',
                    role: 'midpoint',
                    weight: 0.15
                },
                {
                    number: 5,
                    title: 'Proactive Push & Counter-Pressure',
                    function: 'Proactive Push & Counter-Pressure',
                    weight: 0.13
                },
                {
                    number: 6,
                    title: 'Compounding Fallout & Lowest Point',
                    function: 'Compounding Fallout & Lowest Point',
                    role: 'low_point',
                    weight: 0.14
                }
            ]
        },
        {
            number: 3,
            title: 'Act 3',
            function: 'Resolution: the climax and what is left after it.',
            sequences: [
                {
                    number: 7,
                    title: 'Regroup, Renewed Resolve & Climax Threshold',
                    function: 'Regroup, Renewed Resolve & Climax Threshold',
                    role: 'climax',
                    weight: 0.15
                },
                {
                    number: 8,
                    title: 'Climax & Resonant Resolution',
                    function: 'Climax & Resonant Resolution',
                    role: 'resolution',
                    weight: 0.09
                }
            ]
        }
    ]
};
