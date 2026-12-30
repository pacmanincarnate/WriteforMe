/**
 * @module views/pipeline/PipelineStoryHero
 * How much of the story is written, what runs now or comes next, and the one button that moves it on.
 */

import { BookOpen, Feather, Square } from '@/components';
import { VIEW_LABELS } from '@/config';
import { describeWrittenScenes } from '@/domain/story';
import { HERO_BUTTON, HERO_STOP_BUTTON, PipelineHero } from './PipelineHero';
import type { PipelineStoryTabProps } from './pipelineTypes';

type PipelineStoryHeroProps = Pick<
    PipelineStoryTabProps,
    | 'runningText'
    | 'isStoryRunning'
    | 'activePipelineWork'
    | 'continuousAutopilot'
    | 'storyProgress'
    | 'isAudioAutopilotRunning'
    | 'openWork'
    | 'handleAutopilot'
    | 'enterReaderMode'
>;

export function PipelineStoryHero(props: PipelineStoryHeroProps) {
    const { runningText, activePipelineWork, storyProgress } = props;
    const { writtenPct, writtenScenes, wordsWritten, targetWords, nextUp } = storyProgress;
    const work = runningText ? activePipelineWork : nextUp;
    const title = runningText
        ? [runningText.title, activePipelineWork?.sceneTitle].filter(Boolean).join(', ')
        : nextUp?.title;
    const target = writtenPct < 100 ? ` of ${targetWords.toLocaleString()}` : '';

    return (
        <PipelineHero
            progress={
                writtenScenes > 0
                    ? {
                          pct: writtenPct,
                          text: `written · ${describeWrittenScenes(storyProgress)}`,
                          amount: `${wordsWritten.toLocaleString()}${target} words`
                      }
                    : undefined
            }
            when={title ? (runningText ? 'Now' : 'Next') : undefined}
            title={title || 'Finished'}
            onOpen={title && work ? () => props.openWork(work) : undefined}
        >
            {!title ? (
                <button type="button" onClick={() => props.enterReaderMode()} className={HERO_BUTTON}>
                    <BookOpen size={14} className="text-btn-accent" />
                    Open {VIEW_LABELS.reader}
                </button>
            ) : props.continuousAutopilot ? (
                <button
                    type="button"
                    onClick={() => void props.handleAutopilot()}
                    className={HERO_STOP_BUTTON}
                >
                    <Square size={11} className="fill-current" />
                    Stop Autopilot
                </button>
            ) : (
                // One step on its own, or a run that is stopping: the header has its Stop.
                !props.isStoryRunning && (
                    <button
                        type="button"
                        onClick={() => void props.handleAutopilot()}
                        disabled={props.isAudioAutopilotRunning}
                        className={HERO_BUTTON}
                    >
                        <Feather size={14} className="text-btn-accent" />
                        Start Autopilot
                    </button>
                )
            )}
        </PipelineHero>
    );
}
