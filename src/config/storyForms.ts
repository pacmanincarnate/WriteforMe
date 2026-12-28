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

/**
 * The most sequences the sequence planner writes in one reply. A longer form is planned one act
 * per call, so no reply has to hold more than a model can finish.
 */
export const SEQUENCES_PER_PLANNER_CALL = 8;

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
            title: 'Confrontation, The Midpoint Shift & Dark Night',
            label: 'Confrontation',
            function: 'Confrontation: rising attempts, the midpoint shift, and the lowest point.',
            sequences: [
                {
                    number: 3,
                    title: 'First Attempt & Early Friction',
                    function: 'First Attempt & Early Friction',
                    guidance:
                        'Chain scenes with tight "therefore/but" causal momentum, productive ally friction, and competent failure against deeper new-territory rules.',
                    summary: 'A first attempt that meets more than expected.',
                    weight: 0.13
                },
                {
                    number: 4,
                    title: 'Escalating Tests & Midpoint Shift',
                    function: 'Escalating Tests & Midpoint Shift',
                    guidance:
                        'Entangle B-story bonds with external stakes, carve out earned contrast before the turn, and pivot on a Midpoint that retroactively recontextualizes earlier details.',
                    summary: 'Harder tests, then a turn that changes what the story is about.',
                    role: 'midpoint',
                    weight: 0.15
                },
                {
                    number: 5,
                    title: 'Proactive Push & Counter-Pressure',
                    function: 'Proactive Push & Counter-Pressure',
                    guidance:
                        'Pit proactive effort against observant, adaptive opposition, yielding pyrrhic victories that accumulate moral or relational debt.',
                    summary: 'The lead pushes forward and the opposition pushes back.',
                    weight: 0.13
                },
                {
                    number: 6,
                    title: 'Compounding Fallout & Lowest Point',
                    function: 'Compounding Fallout & Lowest Point',
                    guidance:
                        'Anchor rock bottom in tragic irony (the opening flaw coming due) and understated devastation through quiet concrete specifics rather than despair monologues.',
                    summary: 'The costs pile up to the lowest point.',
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
                    title: 'Regroup, Renewed Resolve & Climax Threshold',
                    function: 'Regroup, Renewed Resolve & Climax Threshold',
                    guidance:
                        'Open with reluctant, costly clarity, assemble the rally strictly from earned resources/bonds, and break the plan at the threshold to force improvisation.',
                    summary: 'The lead regroups and reaches the final confrontation.',
                    role: 'climax',
                    weight: 0.15
                },
                {
                    number: 8,
                    title: 'Climax & Resonant Resolution',
                    function: 'Climax & Resonant Resolution',
                    guidance:
                        'Deliver thematic proof through sacrifice or restraint, honor a textured bittersweet aftermath, and close on a quiet structural echo of the opening sequence.',
                    summary: 'The climax, and the changed life after it.',
                    role: 'resolution',
                    weight: 0.09
                }
            ]
        }
    ]
};
