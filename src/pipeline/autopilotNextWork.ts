/**
 * @module pipeline/autopilotNextWork
 * What a story still needs, in the order Autopilot does it. The runner does the first thing
 * named here, and the question before a run is worded from it.
 */

import { VIEW_LABELS } from '@/config';
import { isCreationUnfinished, proseEntryText, sceneNumber, sequenceTitle, storyActCount, storySequenceCount } from '@/domain/story';
import type { Story } from '@/types';
import { asArray, asOptionalRecord, asRecord, asString, type PipelineStory } from './context';
import { sequenceNeedsPlanning } from './sceneFill';

export type AutopilotWork =
    | { kind: 'bible' | 'arc' | 'acts' | 'sequences' | 'check' | 'done' }
    /** An outline that lost sequences: they are put back blank, then planned like the others. */
    | { kind: 'missingSequences' }
    | { kind: 'scenes'; seqIdx: number }
    | { kind: 'prose'; seqIdx: number; sceneIdx: number };

export const scenesOf = (story: PipelineStory, seqIdx: number): unknown[] =>
    asArray(asRecord(story.scenes)[`${seqIdx}`]);

const isSceneWritten = (story: PipelineStory, seqIdx: number, sceneIdx: number): boolean =>
    Boolean(proseEntryText(asRecord(story.prose)[`${seqIdx}-${sceneIdx}`]).trim());

/** Scenes that are in the outline and have no text yet. */
export function plannedScenesLeft(story: PipelineStory): number {
    return asArray(story.sequences).reduce<number>(
        (left, _, seqIdx) =>
            left + scenesOf(story, seqIdx).filter((_scene, i) => !isSceneWritten(story, seqIdx, i)).length,
        0
    );
}

/** Whether the check over the finished story has been done. */
export const isStoryChecked = (story: PipelineStory): boolean =>
    Boolean(asOptionalRecord(story.editorial_harness)?.autopilotCompleted);

/** The first thing the story still needs. `wantsCheck` is the setting for polishing the finished story. */
export function nextAutopilotWork(story: PipelineStory, wantsCheck: boolean): AutopilotWork {
    const sequences = asArray(story.sequences);
    const hasBible = Boolean(
        story.status_quo ||
            asArray(story.cast).length > 0 ||
            story.starting_value_state ||
            asArray(story.acts).length > 0 ||
            sequences.length > 0
    );
    // A creation that was stopped is finished first: its world and interviews are read by all that follows.
    if (!hasBible || isCreationUnfinished(story as Partial<Story>)) return { kind: 'bible' };
    if (!story.core_thematic_argument) return { kind: 'arc' };
    if (sequences.length === 0) {
        return { kind: asArray(story.acts).length >= storyActCount(story) ? 'sequences' : 'acts' };
    }
    if (sequences.length < storySequenceCount(story)) return { kind: 'missingSequences' };

    for (let seqIdx = 0; seqIdx < sequences.length; seqIdx++) {
        const scenes = scenesOf(story, seqIdx);
        const sceneIdx = scenes.findIndex((_, i) => !isSceneWritten(story, seqIdx, i));
        if (scenes.length === 0 || (sceneIdx >= 0 && sequenceNeedsPlanning(story, seqIdx))) {
            return { kind: 'scenes', seqIdx };
        }
        if (sceneIdx >= 0) return { kind: 'prose', seqIdx, sceneIdx };
    }
    return { kind: wantsCheck && !isStoryChecked(story) ? 'check' : 'done' };
}

export interface NextWorkText {
    /** What Autopilot would make now, as a name: "Scene 2.1, Lantern at Pier Four". */
    title: string;
    /** Where it happens, for the button that opens it. Same words as `RunningWork.elementType`. */
    elementType: 'story' | 'arc' | 'act' | 'sequence' | 'scene' | 'editorial';
    seqIdx?: number;
    sceneIdx?: number;
}

const named = (what: string, title: unknown): string => (title ? `${what}, ${asString(title)}` : what);

/** The next thing to be made, in the author's words, or null when nothing is left. */
export function describeNextWork(story: PipelineStory, wantsCheck: boolean): NextWorkText | null {
    const work = nextAutopilotWork(story, wantsCheck);
    switch (work.kind) {
        case 'bible':
            return { title: 'Cast and world', elementType: 'story' };
        case 'arc':
            return { title: 'Story arc', elementType: 'arc' };
        case 'acts':
            return { title: 'Acts', elementType: 'act' };
        case 'sequences':
        case 'missingSequences':
            return { title: 'Sequences', elementType: 'act' };
        case 'scenes': {
            const sequence = asRecord(asArray(story.sequences)[work.seqIdx]);
            const title = named(
                `Scenes of Sequence ${sequence.number || work.seqIdx + 1}`,
                sequenceTitle(sequence.title)
            );
            return { title, elementType: 'sequence', seqIdx: work.seqIdx };
        }
        case 'prose': {
            const { seqIdx, sceneIdx } = work;
            const title = asRecord(scenesOf(story, seqIdx)[sceneIdx]).title;
            const number = sceneNumber(story as Parameters<typeof sceneNumber>[0], {
                sequence: seqIdx,
                scene: sceneIdx
            });
            return { title: named(`Scene ${number}`, title), elementType: 'scene', seqIdx, sceneIdx };
        }
        case 'check':
            return { title: VIEW_LABELS.editorial, elementType: 'editorial' };
        case 'done':
            return null;
    }
}
