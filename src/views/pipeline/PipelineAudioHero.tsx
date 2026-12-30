/**
 * @module views/pipeline/PipelineAudioHero
 * How much of the written story is recorded, which scene is next, and the button that starts,
 * stops or queues Audio Autopilot.
 */

import { BookOpen, Headphones, Square } from '@/components';
import { VIEW_LABELS } from '@/config';
import { describeRecording, formatAudioDuration, type AudioScene } from '@/domain/story';
import { HERO_BUTTON, HERO_STOP_BUTTON, PipelineHero, type PipelineHeroProps } from './PipelineHero';
import type { PipelineAudioTabProps } from './pipelineTypes';

type PipelineAudioHeroProps = Pick<
    PipelineAudioTabProps,
    | 'audioProgress'
    | 'audioRun'
    | 'isAudioAutopilotRunning'
    | 'isAudioAutopilotQueued'
    | 'isStoryRunning'
    | 'continuousAutopilot'
    | 'handleToggleAudioAutopilot'
    | 'enterReaderMode'
    | 'openScene'
>;

const sceneName = ({ number, title }: AudioScene): string => `Scene ${number}${title ? `, ${title}` : ''}`;

const WHY_AGAIN: Partial<Record<AudioScene['state'], string>> = {
    text_changed: 'The text has changed since it was recorded',
    voice_changed: 'A voice has changed since it was recorded'
};

export function PipelineAudioHero(props: PipelineAudioHeroProps) {
    const { audioProgress, audioRun, openScene } = props;
    const { pct, barPct, writtenScenes, readyScenes, seconds, sequences, next } = audioProgress;
    const isDone = writtenScenes > 0 && readyScenes === writtenScenes;

    const nowOrNext = (): Pick<PipelineHeroProps, 'when' | 'title' | 'detail' | 'onOpen'> => {
        if (props.isAudioAutopilotRunning) {
            const scene = sequences
                .flatMap(({ scenes }) => scenes)
                .find(({ state }) => state === 'recording');
            if (!scene) return { when: 'Now', title: 'Looking for scenes to record' };
            return {
                when: 'Now',
                title: sceneName(scene),
                detail: describeRecording(audioRun),
                onOpen: () => openScene(scene)
            };
        }
        if (props.isAudioAutopilotQueued) return { title: 'Starts when Autopilot finishes' };
        if (isDone) return { title: 'Every written scene is recorded' };
        if (!next) return { title: 'No scene is written yet' };
        return {
            when: 'Next',
            title: sceneName(next),
            detail: next.problem || WHY_AGAIN[next.state],
            onOpen: () => openScene(next)
        };
    };

    return (
        <PipelineHero
            progress={
                readyScenes > 0 || props.isAudioAutopilotRunning
                    ? {
                          pct,
                          barPct,
                          text: `recorded · ${readyScenes} of ${writtenScenes} written ${writtenScenes === 1 ? 'scene' : 'scenes'}`,
                          amount: `${formatAudioDuration(seconds)} of audio`
                      }
                    : undefined
            }
            {...nowOrNext()}
        >
            {props.isAudioAutopilotRunning || props.isAudioAutopilotQueued ? (
                <button type="button" onClick={props.handleToggleAudioAutopilot} className={HERO_STOP_BUTTON}>
                    <Square size={11} className="fill-current" />
                    {props.isAudioAutopilotRunning ? 'Stop Audio Autopilot' : 'Cancel'}
                </button>
            ) : isDone && !props.continuousAutopilot ? (
                <button type="button" onClick={() => props.enterReaderMode()} className={HERO_BUTTON}>
                    <BookOpen size={14} className="text-btn-accent" />
                    Open {VIEW_LABELS.reader}
                </button>
            ) : (
                <button
                    type="button"
                    onClick={props.handleToggleAudioAutopilot}
                    disabled={!props.continuousAutopilot && (props.isStoryRunning || writtenScenes === 0)}
                    className={HERO_BUTTON}
                >
                    <Headphones size={14} className="text-btn-accent" />
                    {props.continuousAutopilot ? 'Record when Autopilot finishes' : 'Start Audio Autopilot'}
                </button>
            )}
        </PipelineHero>
    );
}
