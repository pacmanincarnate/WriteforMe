/**
 * @module config/pipelineSteps
 * The steps a story is made in, in the writer's words, and which step a logged call belongs to.
 * The ids are stored in logs, so a step keeps its id and a new one gets the next free number.
 * See `docs/STORY_STEPS.md`.
 */

import { VIEW_LABELS } from './modelPresets';
import { STORY_FORM_TITLE } from './storyForms';

export interface PipelineStep {
    id: number;
    title: string;
    /** One plain sentence: what this step does for the story. */
    summary: string;
    iconName: string;
    /** The calls that check and repair what the step made. */
    check?: { id: number; title: string };
}

export interface PipelineStepGroup {
    title: string;
    steps: readonly PipelineStep[];
}

export const PIPELINE_STEP_GROUPS: readonly PipelineStepGroup[] = [
    {
        title: 'The idea',
        steps: [
            { id: 7, title: 'World notes', summary: 'Sums up the world notes you add, or builds a world you ask for.', iconName: 'globe' },
            { id: 1, title: 'Concept', summary: 'Turns your idea into a premise, a cast and the basics of the world.', iconName: 'book-open' },
            { id: 23, title: STORY_FORM_TITLE, summary: 'Picks the shape of the story, such as Mystery or Romance, when you leave it open.', iconName: 'columns-3' },
            { id: 2, title: 'Interviews', summary: 'Interviews each character to find their voice, wants and flaws.', iconName: 'users' },
            { id: 3, title: 'Story arc', summary: 'Maps where the story starts and ends and who changes, and checks that it holds together.', iconName: 'git-branch', check: { id: 4, title: 'Story arc check' } }
        ]
    },
    {
        title: VIEW_LABELS.structure,
        steps: [
            { id: 5, title: 'Acts', summary: 'Splits the story into acts with turning points, and checks that each one is earned.', iconName: 'layers', check: { id: 6, title: 'Act check' } },
            { id: 9, title: 'Sequences', summary: 'Breaks the acts into sequences, each with a question to answer and a hook to end on.', iconName: 'book', check: { id: 10, title: 'Sequence check' } },
            { id: 11, title: 'Scene plans', summary: 'Plans who is in each scene and what happens, and checks that one follows from the other.', iconName: 'film', check: { id: 12, title: 'Scene plan check' } }
        ]
    },
    {
        title: 'Text',
        steps: [
            { id: 18, title: 'Writing', summary: 'Writes a scene, compares it with its plan and the story so far, and repairs what is off.', iconName: 'feather', check: { id: 19, title: 'Text check' } },
            { id: 20, title: VIEW_LABELS.inspector, summary: 'Notes what changed for the cast, the world and open threads, for later scenes.', iconName: 'save' },
            { id: 21, title: VIEW_LABELS.editorial, summary: 'Reads the whole story cold, marks weak spots and revises them.', iconName: 'scale' }
        ]
    },
    {
        title: 'When you ask for it',
        steps: [
            { id: 25, title: VIEW_LABELS.directive, summary: 'Plans a change you ask for, makes it and checks what it touches.', iconName: 'edit-3' },
            { id: 26, title: 'Pictures', summary: 'Describes a cover, a portrait or a scene for the image generator.', iconName: 'image' },
            { id: 22, title: 'Audio', summary: 'Reads the story aloud with a separate voice for each character.', iconName: 'volume-2' }
        ]
    }
];

const TITLES = new Map(
    PIPELINE_STEP_GROUPS.flatMap(({ steps }) => steps)
        .flatMap((step) => (step.check ? [step, step.check] : [step]))
        .map(({ id, title }) => [id, title] as const)
);

/** What a step is called, or nothing for a call that belongs to none. */
export const pipelineStepTitle = (id: unknown): string | undefined => TITLES.get(Number(id));

/** What the steps that are checked and repaired produce, by the name their calls have in the log. */
const WORK_OF_TIER: Record<string, string> = {
    'Story Arc Agent': 'the story arc',
    'Act Agent': 'the acts',
    'Sequence Agent': 'the sequences',
    'Scene Agent': 'the scene plan',
    'Writing Agent': 'the scene',
    'Bridge Generator Agent': 'the added scene',
    'Continuity Bridge Agent': 'the check for gaps between scenes',
    'Character Record Keeper': 'the character record'
};

/** For a sentence about it: "Kept the acts as written". */
export const tierWork = (tierName: string): string =>
    WORK_OF_TIER[tierName] || (/compressor/i.test(tierName) ? 'the summary' : 'the text');

/** By the name of a call in the log. The first that matches wins, so a check comes before what it checks. */
const STEP_OF_CALL: ReadonlyArray<readonly [number, RegExp]> = [
    [21, /editorial harness/i],
    [25, /^directive/i],
    [26, /image prompt|portrait prompt/i],
    [22, /audio|voice director|performance tagger/i],
    [7, /world builder|world primer|^lore /i],
    [1, /conceptual|^series (architect|lead|book)/i],
    [2, /character develop/i],
    [4, /story arc.*(review|repair)|surgical editor \(story arc/i],
    [3, /story arc/i],
    [23, /story form/i],
    [6, /act (agent|planner) (review|repair)|surgical editor \(act /i],
    [5, /act (agent|planner)|bookends destination/i],
    [10, /sequence agent (review|repair)|surgical editor \(sequence agent/i],
    [9, /sequence agent|bookends/i],
    [12, /scene agent (review|repair)|surgical editor \(scene agent/i],
    [11, /scene agent|scene filler/i],
    [20, /archivist|compressor|record keeper|epistemic/i],
    [19, /review|repair|auditor|continuity|surgical|slop|polish|bridge|secret leak|dead character|stock names|entity name|repeated phrase|value shift/i],
    [18, /writing agent|character lines|passage rewrite/i]
];

export function mapLogNameToStepId(name: string | null | undefined): number | null {
    return STEP_OF_CALL.find(([, pattern]) => pattern.test(name || ''))?.[0] ?? null;
}
