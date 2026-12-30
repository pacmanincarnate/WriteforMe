/**
 * @module domain/story/storySteps
 * What a story is made of, in the order it is made, and how far each part is. Counts only: the
 * one percentage of a story is `writtenPct`.
 */

import type { Story } from '@/types';
import type { NovelProgressEstimate } from './novelProgressEstimator';

export interface StoryStep {
    id: 'cast' | 'arc' | 'outline' | 'check';
    label: string;
    state: 'done' | 'started' | 'open';
    /** What there is so far, or '' when the mark in front says it all. */
    detail: string;
    /** The screen that shows it. */
    view: string;
    /** `RunningWork.elementType` of the steps that work on it. */
    madeBy: readonly string[];
}

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

export function describeStorySteps(
    story: Partial<Story>,
    progress: NovelProgressEstimate,
    { isChecked, wantsCheck }: { isChecked: boolean; wantsCheck: boolean }
): StoryStep[] {
    const cast = story.cast?.length || 0;
    const { seqCount, wovenSeqCount, formSeqCount } = progress;
    const steps: StoryStep[] = [
        {
            id: 'cast',
            label: 'Cast and world',
            state: cast > 0 ? 'done' : 'open',
            detail: cast > 0 ? plural(cast, 'character') : '',
            view: 'cast',
            madeBy: ['story', 'lore', 'series', 'character']
        },
        {
            id: 'arc',
            label: 'Story arc',
            state: story.core_thematic_argument ? 'done' : 'open',
            detail: '',
            view: 'dashboard',
            madeBy: ['arc']
        },
        {
            id: 'outline',
            label: 'Outline',
            state: wovenSeqCount >= formSeqCount ? 'done' : story.acts?.length || seqCount ? 'started' : 'open',
            detail:
                wovenSeqCount >= formSeqCount
                    ? plural(progress.totalScenes, 'scene')
                    : seqCount > 0
                      ? `${wovenSeqCount} of ${formSeqCount} sequences have scenes`
                      : '',
            view: 'structure',
            madeBy: ['act', 'sequence']
        }
    ];
    if (wantsCheck || isChecked) {
        steps.push({
            id: 'check',
            label: 'Polish',
            // A scene added after the check makes the story unfinished, and so unchecked, again.
            state: isChecked && progress.writtenPct === 100 ? 'done' : 'open',
            detail: '',
            view: 'editorial',
            madeBy: ['editorial']
        });
    }
    return steps;
}
