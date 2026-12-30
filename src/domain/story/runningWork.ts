/**
 * @module domain/story/runningWork
 * What is running, in the author's words. A step says what it works on (`RunningWork`) and, as
 * it goes, what it is doing now (`loadingStep`). Which agent runs, and its attempt number, is in
 * the Author's Log.
 */

export type RunningWorkKind =
    | 'story'
    | 'lore'
    | 'series'
    | 'arc'
    | 'character'
    | 'act'
    | 'sequence'
    | 'scene'
    | 'editorial'
    | 'plan'
    | 'change';

/** The part of the story a step works on, as the step itself says it. */
export interface RunningWork {
    /** Which of the five parts of making a story: concept, cast, structure, scenes, editing. */
    phase?: number;
    elementType?: RunningWorkKind | string;
    actNumber?: number;
    /** Set when the step is about one sequence and not all of them. */
    seqNumber?: number;
    seqTitle?: string;
    seqIdx?: number;
    sceneLabel?: string;
    sceneTitle?: string;
    sceneIdx?: number;
    /** True when the scene had text before this step. */
    isRewrite?: boolean;
    /** True when the step only reads and lists what it finds. */
    isReview?: boolean;
    characterName?: string;
    itemIndex?: number;
    itemTotal?: number;
    title?: string;
    [key: string]: unknown;
}

export interface RunningWorkText {
    /** What is being made: "Writing scene 1.3". */
    title: string;
    /** What is happening to it now, or '' when that adds nothing. */
    detail: string;
}

function titleOf(work: RunningWork): string {
    switch (work.elementType) {
        case 'story':
            return 'Creating the cast and world';
        case 'lore':
            return 'Reading the world notes';
        case 'series':
            return 'Planning the series';
        case 'arc':
            return 'Planning the story arc';
        case 'character':
            return work.characterName ? `Interviewing ${work.characterName}` : 'Interviewing the cast';
        case 'act':
            return 'Planning the acts';
        case 'sequence':
            return work.seqNumber
                ? `Planning Sequence ${work.seqNumber}`
                : 'Planning the sequences';
        case 'scene':
            return `${work.isRewrite ? 'Rewriting' : 'Writing'} scene ${work.sceneLabel || ''}`.trim();
        case 'editorial':
            return work.isReview ? 'Reviewing the story' : 'Polishing the story';
        case 'plan':
            return 'Planning the change';
        case 'change':
            return 'Making the change';
        default:
            return '';
    }
}

export function describeRunningWork(loadingStep: string, work: RunningWork | null | undefined): RunningWorkText {
    const now = loadingStep.trim();
    const title = (work && titleOf(work)) || now || 'Working';
    return { title, detail: now === title ? '' : now };
}
