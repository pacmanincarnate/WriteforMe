/**
 * The story forms a story can take. A form is the story's shape: acts, and the sequences in
 * them. The default form is the shape every story had before forms existed.
 * See `docs/STORY_FORMS.md`.
 */
import type { StoryForm } from '@/types';

/** What the app calls a story's shape wherever it is named. */
export const STORY_FORM_TITLE = 'Story form';

export const DEFAULT_STORY_FORM_ID = 'eight_sequence';

/** The most acts and sequences a form may have, and the fewest sequences. */
export const STORY_FORM_LIMITS = { maxActs: 5, minSequences: 3, maxSequences: 16 } as const;

/** Short forms with this many sequences or fewer (and no active secrets) plan in a single pass. */
export const SHORT_FORM_SINGLE_PASS_MAX = 5;

/** Maximum sequences planned in any act or sub-act batch on multi-act stories. */
export const MAX_SEQUENCES_PER_BATCH = 3;

/** The most sequences any single sequence-planner call may emit (5 for compact short forms, <=3 when batched). */
export const SEQUENCES_PER_PLANNER_CALL = SHORT_FORM_SINGLE_PASS_MAX;

/**
 * Three acts and eight sequences, split 2-4-2. The functions and length shares are the ones the
 * planners and length control have always used.
 */
export const DEFAULT_STORY_FORM: StoryForm = {
    id: DEFAULT_STORY_FORM_ID,
    name: 'Eight Sequences',
    version: 1,
    chosen_by: 'default',
    description:
        'A novel in even stretches, each with a small arc of its own. Good when a long story needs steady momentum.',
    acts: [
        {
            number: 1,
            title: 'Setup & The Inciting Shift',
            label: 'Setup',
            function: 'Setup: the world as it is, the disruption, and the lock-in.',
            sequences: [
                {
                    number: 1,
                    title: 'Status Quo & Inciting Disruption',
                    function: 'Status Quo & Inciting Disruption',
                    guidance:
                        'Run a self-contained opening mini-arc with a concrete everyday pursuit, live interaction with people in the lead’s normal world, a visible hairline crack, and grounded foreshadowing or setup before an oblique disruption intrudes sideways.',
                    summary: 'Ordinary life, and the first sign that it will not last.',
                    role: 'status_quo',
                    weight: 0.1
                },
                {
                    number: 2,
                    title: 'Predicament, Resistance & Lock-In',
                    function: 'Predicament, Resistance & Lock-In',
                    guidance:
                        'Drive active, intelligent resistance that narrows options until an earned, costly lock-in choice crosses the threshold.',
                    summary: 'The lead resists, runs out of options and commits.',
                    role: 'inciting',
                    weight: 0.11
                }
            ]
        },
        {
            number: 2,
            title: 'Confrontation, The Midpoint Shift & Core Test',
            label: 'Confrontation',
            function: 'Confrontation: rising attempts, the midpoint shift, and the core test.',
            sequences: [
                {
                    number: 3,
                    title: 'First Attempt & Early Friction',
                    function: 'First Attempt & Early Friction',
                    guidance:
                        'Chain scenes with tight "therefore/but" causal momentum, independent ally agendas, and a smart initial push that wins partial traction while exposing deeper new-territory rules.',
                    summary: 'A first attempt that gains ground while revealing deeper rules.',
                    weight: 0.13
                },
                {
                    number: 4,
                    title: 'Escalating Tests & Midpoint Shift',
                    function: 'Escalating Tests & Midpoint Shift',
                    guidance:
                        'Entangle B-story bonds with external stakes, carve out earned contrast before the turn, and pivot on a Midpoint discovery, commitment, or reversal that retroactively recontextualizes earlier details.',
                    summary: 'Harder tests, then a turn that changes what the story is about.',
                    role: 'midpoint',
                    weight: 0.15
                },
                {
                    number: 5,
                    title: 'Proactive Push & Counter-Pressure',
                    function: 'Proactive Push & Counter-Pressure',
                    guidance:
                        'Pit proactive effort against observant, adaptive counter-pressure, yielding mixed or consequential wins that introduce a real personal, relational, or tactical trade-off.',
                    summary: 'The lead pushes forward and the opposition adapts.',
                    weight: 0.13
                },
                {
                    number: 6,
                    title: 'Compounding Fallout & Core Impasse',
                    function: 'Compounding Fallout & Core Impasse',
                    guidance:
                        'Root the turning setback or impasse in the opening blind spot coming due, conveyed through concrete specifics scaled cleanly to the story’s genre rather than melodrama.',
                    summary: 'Earlier choices converge into a defining impasse.',
                    role: 'low_point',
                    weight: 0.14
                }
            ]
        },
        {
            number: 3,
            title: 'Climax, Synthesis & Transformed Equilibrium',
            label: 'Resolution',
            function: 'Resolution: the climax and what is left after it.',
            sequences: [
                {
                    number: 7,
                    title: 'Regroup, Fresh Clarity & Climax Threshold',
                    function: 'Regroup, Fresh Clarity & Climax Threshold',
                    guidance:
                        'Open with earned self-recognition, assemble the final push strictly from established tools and bonds, and introduce a live threshold complication that demands improvisation.',
                    summary: 'The lead regroups and reaches the final confrontation.',
                    role: 'climax',
                    weight: 0.15
                },
                {
                    number: 8,
                    title: 'Climax & Resonant Resolution',
                    function: 'Climax & Resonant Resolution',
                    guidance:
                        'Deliver thematic proof through a defining choice in the story’s native currency, honor a lived-in aftermath matched to the book’s emotional register, and close on a quiet structural echo of the opening sequence.',
                    summary: 'The climax, and the changed life after it.',
                    role: 'resolution',
                    weight: 0.09
                }
            ]
        }
    ]
};
