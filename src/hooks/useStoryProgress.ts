/**
 * @module hooks/useStoryProgress
 * What Live Progress shows about a story: how much is written, what it is made of so far, and
 * what Autopilot would do next.
 */

import { useMemo } from 'react';
import {
    computeNovelProgressEstimate,
    describeStorySteps,
    type NovelProgressEstimate,
    type StoryStep
} from '@/domain/story';
import type { PipelineStory } from '@/pipeline';
import { describeNextWork, isStoryChecked, type NextWorkText } from '@/pipeline/autopilotNextWork';
import type { Story } from '@/types';

export interface StoryProgress extends NovelProgressEstimate {
    steps: StoryStep[];
    /** Null when nothing is left to do. */
    nextUp: NextWorkText | null;
}

export function useStoryProgress(story: Story, wantsCheck: boolean): StoryProgress {
    return useMemo(() => {
        const progress = computeNovelProgressEstimate(story);
        const planned = story as unknown as PipelineStory;
        return {
            ...progress,
            steps: describeStorySteps(story, progress, { isChecked: isStoryChecked(planned), wantsCheck }),
            nextUp: describeNextWork(planned, wantsCheck)
        };
    }, [story, wantsCheck]);
}
