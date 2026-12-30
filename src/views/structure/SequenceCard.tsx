/**
 * @module views/structure/SequenceCard
 * One sequence on the Outline. Closed, it is what the sequence is about; open, it adds the whole
 * text, the rest of the plan and the scenes.
 */

import { ChevronRight, Download, EditButton, Loader2, OutlinePlan, PLAN_TOUCH } from '@/components';
import { SEQUENCE_PLAN, readablePlan, sequenceQuestion, sequenceText } from '@/domain/story';
import type { OutlineEditing } from '@/hooks';
import { parseMarkdown } from '@/utils';
import { SceneList, type SceneListProps } from './SceneList';
import type { StructureViewProps } from './structureViewTypes';

const QUIET_BUTTON =
    'min-h-11 md:min-h-0 flex items-center gap-1.5 bg-surface hover:bg-wash border border-edge-strong text-ink-700 px-3.5 py-1.5 rounded-xl font-bold text-xs shadow-2xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

export type SequenceCardProps = SceneListProps &
    Pick<
        StructureViewProps,
        | 'expandedSequences'
        | 'toggleSequence'
        | 'loading'
        | 'getSceneProseText'
        | 'availableSequenceAudioMap'
        | 'isExportingSequenceAudio'
        | 'isExportingStoryAudio'
        | 'handleDownloadSequenceAudio'
        | 'requestSceneWeaving'
        | 'openFormModal'
        | 'requestConfirm'
    > & { editing: OutlineEditing };

export function SequenceCard(props: SequenceCardProps) {
    const { story, sequence, seqIdx, editing, loading } = props;
    const number = sequence.number || seqIdx + 1;
    const scenes = story.scenes?.[String(seqIdx)] || [];
    const isOpen = Boolean(props.expandedSequences[seqIdx]);
    const toggle = () => props.toggleSequence(seqIdx);
    const question = sequenceQuestion(sequence);
    const text = readablePlan(sequenceText(sequence), editing.names.threads);
    const hasAudioToSave =
        Boolean(props.availableSequenceAudioMap?.[String(seqIdx)]) ||
        scenes.some(
            (_, sceneIdx) =>
                props.getSceneProseText(story, seqIdx, sceneIdx) ||
                props.getSceneAudioStatus(seqIdx, sceneIdx).status === 'ready'
        );
    const quiet = [
        `Sequence ${number}`,
        sequence.sequence_function,
        scenes.length > 0 && `${scenes.length} ${scenes.length === 1 ? 'scene' : 'scenes'}`
    ].filter(Boolean);

    return (
        <div className={`border-l-4 ${isOpen ? 'bg-surface border-gold' : 'bg-inset border-transparent'}`}>
            <div
                // The click that ends a selection of the text is not a request to fold it.
                onClick={() => !window.getSelection()?.toString() && toggle()}
                className={`p-4 sm:p-5 cursor-pointer flex flex-col xl:flex-row xl:justify-between xl:items-start gap-3 ${isOpen ? '' : 'hover:bg-lift transition-colors'}`}
            >
                <div className="flex items-start gap-2 sm:gap-3 flex-1 min-w-0">
                    <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-label={`Sequence ${number}: ${sequence.title || ''}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            toggle();
                        }}
                        className="shrink-0 mt-4 p-1 max-md:-m-1 max-md:mt-2.5 max-md:p-3 max-md:-ml-3 rounded-lg text-ink-400 hover:text-ink-800 hover:bg-wash transition-colors cursor-pointer"
                    >
                        <ChevronRight
                            size={17}
                            className={`transition-transform ${isOpen ? 'rotate-90' : ''}`}
                        />
                    </button>
                    <div className="flex-1 min-w-0">
                        <p className="text-xs text-ink-500 break-words">{quiet.join(' · ')}</p>
                        <h4 className="mt-0.5 font-serif font-bold text-lg text-ink-900 flex items-center gap-2">
                            <span className="min-w-0 break-words">
                                {sequence.title || `Sequence ${number}`}
                            </span>
                            <EditButton
                                title="sequence"
                                about={sequence.title || `Sequence ${number}`}
                                onSave={() => editing.editSequence(seqIdx)}
                                className={PLAN_TOUCH}
                            />
                        </h4>
                        {question && (
                            <p className="mt-1 font-serif italic text-sm text-ink-800 break-words">
                                {question}
                            </p>
                        )}
                        {text && (
                            <div
                                className={`mt-2 prose max-w-none font-serif text-ink-700 break-words [&_p]:!text-sm [&_p]:!leading-relaxed [&>:last-child]:!mb-0 ${isOpen ? '' : 'line-clamp-3 [&_p]:!mb-0'}`}
                                dangerouslySetInnerHTML={{ __html: parseMarkdown(text) }}
                            />
                        )}
                    </div>
                </div>
                <div
                    className="flex items-center gap-2 shrink-0 self-end xl:self-start"
                    onClick={(e) => e.stopPropagation()}
                >
                    {hasAudioToSave && (
                        <button
                            type="button"
                            onClick={() => props.handleDownloadSequenceAudio(seqIdx)}
                            disabled={
                                props.isExportingSequenceAudio ||
                                props.isExportingSceneAudio ||
                                props.isExportingStoryAudio
                            }
                            title="Save the sequence as an MP3"
                            className={QUIET_BUTTON}
                        >
                            {props.isExportingSequenceAudio ? (
                                <Loader2 size={12} className="animate-spin text-gold-ink" />
                            ) : (
                                <Download size={12} className="text-gold-ink" />
                            )}
                            MP3
                        </button>
                    )}
                    {scenes.length === 0 && (
                        <button
                            type="button"
                            onClick={() => props.requestSceneWeaving(seqIdx)}
                            disabled={loading}
                            className={QUIET_BUTTON}
                        >
                            Weave scenes
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => {
                            props.setSelectedSequence(seqIdx);
                            props.setView('sequence_dashboard');
                        }}
                        aria-label={`Open ${sequence.title || `Sequence ${number}`}`}
                        className={QUIET_BUTTON}
                    >
                        Open
                    </button>
                </div>
            </div>

            {isOpen && (
                <>
                    <div className="px-4 sm:px-5 sm:pl-[3.5625rem]">
                        <OutlinePlan
                            parts={SEQUENCE_PLAN}
                            plan={sequence}
                            about={`Sequence ${number}`}
                            names={editing.names}
                            onChange={(change) => editing.changeSequence(seqIdx, change)}
                            openEditModal={props.openEditModal}
                            openForm={props.openFormModal}
                            askFirst={props.requestConfirm}
                        />
                    </div>
                    <div className="border-t border-edge">
                        <SceneList {...props} />
                    </div>
                </>
            )}
        </div>
    );
}
