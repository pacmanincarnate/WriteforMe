/**
 * @module views/pipeline/PipelineStoryMap
 * The sequences of the story by act, each with the scenes that are written. While the sequences
 * are being planned, those that are ready show here under their own names.
 */

import { CheckCircle2, WorkingMark } from '@/components';
import { actHeading, progressPct, type SequenceProgressItem } from '@/domain/story';
import { PIPELINE_MAP, PIPELINE_TILES, PipelineTile } from './PipelineTile';
import type { PipelineStoryTabProps } from './pipelineTypes';

type PipelineStoryMapProps = Pick<
    PipelineStoryTabProps,
    'story' | 'storyProgress' | 'isStoryRunning' | 'activePipelineWork' | 'setSelectedSequence' | 'setView'
>;

function SequenceTile({
    sequence,
    isWorking,
    onOpen
}: {
    sequence: SequenceProgressItem;
    isWorking: boolean;
    /** Missing while the sequence is not in the outline, so there is nothing to open. */
    onOpen?: () => void;
}) {
    const { number, title, isWoven, writtenScenes, totalScenes } = sequence;
    const isDone = isWoven && writtenScenes >= totalScenes;
    const isPartDone = writtenScenes > 0 && !isDone;
    const scenes = totalScenes === 1 ? 'scene' : 'scenes';
    return (
        <PipelineTile
            title={title ? `${number}. ${title}` : `Sequence ${number}`}
            isWorking={isWorking}
            onPress={onOpen}
            mark={
                isWorking ? (
                    <WorkingMark label="Being worked on now" size={14} />
                ) : (
                    isDone && (
                        <span role="img" aria-label="Written" title="Written" className="shrink-0">
                            <CheckCircle2 size={14} className="text-sage-700" aria-hidden="true" />
                        </span>
                    )
                )
            }
        >
            <span className="block">
                {!isWoven && 'About '}
                {isWoven && isPartDone && `${writtenScenes} of `}
                {totalScenes} {scenes}
            </span>
            {isPartDone && (
                <span className="block w-full h-1 bg-mist-200 rounded-full overflow-hidden">
                    <span
                        className="block h-full rounded-full bg-gold"
                        style={{ width: `${progressPct(writtenScenes, totalScenes)}%` }}
                    />
                </span>
            )}
        </PipelineTile>
    );
}

export function PipelineStoryMap(props: PipelineStoryMapProps) {
    const { story, activePipelineWork } = props;
    const { sequences, seqCount } = props.storyProgress;
    const actNumbers = [...new Set(sequences.map((sequence) => sequence.actNumber))].sort((a, b) => a - b);
    // Numbers alone say nothing, so the map waits for the first name.
    if (seqCount === 0 && !sequences.some((sequence) => sequence.title)) return null;
    const open = (index: number) => {
        props.setSelectedSequence(index);
        props.setView('sequence_dashboard');
    };
    return (
        <section className={PIPELINE_MAP}>
            {actNumbers.map((act) => (
                <div key={act} className="space-y-2.5">
                    <h3 className="font-serif font-bold text-ink-900">
                        {actHeading(act, story.acts?.[act - 1]?.title)}
                    </h3>
                    <div className={PIPELINE_TILES}>
                        {sequences
                            .filter((sequence) => sequence.actNumber === act)
                            .map((sequence) => (
                                <SequenceTile
                                    key={sequence.index}
                                    sequence={sequence}
                                    isWorking={
                                        props.isStoryRunning && activePipelineWork?.seqIdx === sequence.index
                                    }
                                    onOpen={
                                        sequence.index < seqCount ? () => open(sequence.index) : undefined
                                    }
                                />
                            ))}
                    </div>
                </div>
            ))}
        </section>
    );
}
