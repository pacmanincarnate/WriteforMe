/**
 * @module views/pipeline/PipelineAudioMap
 * The written scenes by sequence and what recording each has. One that is ready plays from here;
 * any other opens its page.
 */

import { CheckCircle2, ChevronRight, Play, Square, WorkingMark } from '@/components';
import { formatAudioDuration, sequenceHeading, type AudioScene, type AudioSequence } from '@/domain/story';
import { PIPELINE_MAP, PIPELINE_TILES, PipelineTile } from './PipelineTile';
import type { PipelineAudioTabProps } from './pipelineTypes';

type PipelineAudioMapProps = Pick<
    PipelineAudioTabProps,
    'audioProgress' | 'playingScene' | 'playSceneAudio' | 'stopAllAudioPlayback' | 'openScene'
>;

const STATES: Record<Exclude<AudioScene['state'], 'ready'>, { text: string; colour: string }> = {
    recording: { text: 'Recording', colour: '' },
    failed: { text: 'Failed', colour: 'text-blush-700 font-bold' },
    text_changed: { text: 'Text has changed', colour: 'text-ember-800 font-bold' },
    voice_changed: { text: 'Voice has changed', colour: 'text-ember-800 font-bold' },
    open: { text: 'Not recorded', colour: '' }
};

const MARK = 'mt-1 shrink-0 text-ink-600';

function SequenceName({ sequence }: { sequence: AudioSequence }) {
    const { scenes } = sequence;
    const ready = scenes.filter(({ state }) => state === 'ready').length;
    return (
        <div className="flex items-baseline justify-between gap-3">
            <h3 className="min-w-0 font-serif font-bold text-ink-900 break-words">
                {sequenceHeading(sequence.number, sequence.title)}
            </h3>
            {ready === scenes.length ? (
                <span role="img" aria-label="Recorded" title="Recorded" className="shrink-0 self-center">
                    <CheckCircle2 size={14} className="text-sage-700" aria-hidden="true" />
                </span>
            ) : (
                <span className="shrink-0 text-sm text-ink-600 tabular-nums">
                    {ready} of {scenes.length}
                </span>
            )}
        </div>
    );
}

export function PipelineAudioMap(props: PipelineAudioMapProps) {
    const { audioProgress, playingScene } = props;
    if (audioProgress.sequences.length === 0) return null;

    const tile = (scene: AudioScene) => {
        const { seqIdx, sceneIdx, number, title, state, seconds } = scene;
        const isPlaying = playingScene?.seqIdx === seqIdx && playingScene.sceneIdx === sceneIdx;
        const press = () => {
            if (isPlaying) props.stopAllAudioPlayback();
            else if (state === 'ready') {
                void props.playSceneAudio(seqIdx, sceneIdx, { autoplay: true, follow: false });
            } else props.openScene(scene);
        };
        const [action, mark] = isPlaying
            ? ['Stop', <Square key="stop" size={12} className={`${MARK} fill-current`} aria-hidden="true" />]
            : state === 'ready'
              ? [
                    'Listen',
                    <Play key="play" size={12} className={`${MARK} fill-current`} aria-hidden="true" />
                ]
              : [
                    'Open the scene',
                    state === 'recording' ? (
                        <WorkingMark key="working" label="Recording now" size={14} />
                    ) : (
                        <ChevronRight key="open" size={14} className={MARK} aria-hidden="true" />
                    )
                ];
        return (
            <PipelineTile
                key={`${seqIdx}-${sceneIdx}`}
                title={`${number} ${title}`.trim()}
                action={action}
                mark={mark}
                isWorking={state === 'recording' || isPlaying}
                onPress={press}
            >
                {state === 'ready' ? (
                    formatAudioDuration(seconds)
                ) : (
                    <span className={STATES[state].colour}>{STATES[state].text}</span>
                )}
            </PipelineTile>
        );
    };

    return (
        <section className={PIPELINE_MAP}>
            {audioProgress.sequences.map((sequence) => (
                <div key={sequence.index} className="space-y-2.5">
                    <SequenceName sequence={sequence} />
                    <div className={PIPELINE_TILES}>{sequence.scenes.map(tile)}</div>
                </div>
            ))}
        </section>
    );
}
