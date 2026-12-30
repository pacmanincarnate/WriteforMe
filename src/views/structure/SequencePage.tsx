/**
 * @module views/structure/SequencePage
 * One sequence and its scenes: what the sequence is about, the rest of its plan, and the scenes.
 */

import {
    ArrowLeft,
    BookOpen,
    Download,
    EditButton,
    EditorialSubNav,
    Feather,
    Headphones,
    Loader2,
    OutlinePlan,
    PLAN_TOUCH,
    Pause,
    RefreshCw,
    type EditorialSubNavProps
} from '@/components';
import { VIEW_LABELS } from '@/config';
import {
    SEQUENCE_PLAN,
    actForSequence,
    formOf,
    parseActNumber,
    readablePlan,
    sequenceQuestion,
    sequenceText
} from '@/domain/story';
import { useOutlineEditing } from '@/hooks';
import { parseMarkdown } from '@/utils';
import { SceneList } from './SceneList';
import type { StructureSequenceItem, StructureViewProps } from './structureViewTypes';

const BUTTON =
    'min-h-11 md:min-h-[2.375rem] px-3 md:px-4 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
const PLAIN = `${BUTTON} bg-surface hover:bg-lift text-ink-800 border border-edge-strong shadow-2xs`;
const MAIN = `${BUTTON} bg-btn hover:bg-btn-hover text-btn-ink shadow-sm`;

export interface SequencePageProps extends StructureViewProps {
    sequence: StructureSequenceItem;
    seqIdx: number;
}

export function SequencePage(props: SequencePageProps) {
    const { view, setView, story, setStory, sequence, seqIdx } = props;
    const editing = useOutlineEditing({
        story,
        setStory,
        openForm: props.openFormModal,
        shownActs: story.acts || []
    });
    const number = sequence.number || seqIdx + 1;
    const act = parseActNumber(sequence.parent_act, actForSequence(number, formOf(story)));
    const scenes = story.scenes?.[String(seqIdx)] || [];
    const isWritten = (sceneIdx: number) => Boolean(props.getSceneProseText(story, seqIdx, sceneIdx));
    const hasSound = (sceneIdx: number) => props.getSceneAudioStatus(seqIdx, sceneIdx).status === 'ready';
    const firstToHear = scenes.findIndex((_, sceneIdx) => isWritten(sceneIdx) || hasSound(sceneIdx));
    const canRead = scenes.some((_, sceneIdx) => isWritten(sceneIdx));
    const canHear = firstToHear !== -1;
    const canSave = canHear || Boolean(props.availableSequenceAudioMap?.[String(seqIdx)]);
    const question = sequenceQuestion(sequence);
    const text = readablePlan(sequenceText(sequence), editing.names.threads);

    const listen = () => {
        if (props.isAnyAudioPlaying) return props.stopAllAudioPlayback();
        props.enterReaderMode(seqIdx, firstToHear);
        setTimeout(() => props.playSceneAudio(seqIdx, firstToHear, { autoplay: true, follow: true }), 80);
    };

    return (
        <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
            <EditorialSubNav
                activeView={view}
                onSelectView={setView}
                story={story as EditorialSubNavProps['story']}
                isInspectorMode={props.isInspectorMode}
                selectedSequence={props.selectedSequence}
                selectedScene={props.selectedScene}
            />
            <div className="bg-surface p-5 sm:p-8 pb-2 sm:pb-3 rounded-2xl border border-edge shadow-sm flex flex-col">
                <button
                    onClick={() => setView('structure')}
                    className="self-start min-h-11 md:min-h-0 max-md:-mt-3 text-xs text-ink-500 flex items-center gap-1.5 hover:text-ink-900 transition-colors font-medium cursor-pointer"
                >
                    <ArrowLeft size={13} /> {VIEW_LABELS.structure}
                </button>
                <div className="md:mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
                    <div className="min-w-0 flex-1 basis-80">
                        <p className="text-xs text-ink-500 break-words">
                            {[`Act ${act}`, `Sequence ${number}`, sequence.sequence_function]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                        <h2 className="mt-1 text-2xl sm:text-3xl font-serif font-bold text-ink-900 flex items-center gap-2 tracking-tight">
                            <span className="min-w-0 break-words">
                                {sequence.title || `Sequence ${number}`}
                            </span>
                            <EditButton
                                title="sequence"
                                about={sequence.title || `Sequence ${number}`}
                                onSave={() => editing.editSequence(seqIdx)}
                                className={PLAN_TOUCH}
                            />
                        </h2>
                        {question && (
                            <p className="mt-2 font-serif italic text-base text-ink-800 break-words">
                                {question}
                            </p>
                        )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={() => props.requestSceneWeaving(seqIdx)}
                            disabled={props.loading}
                            className={scenes.length > 0 ? PLAIN : MAIN}
                        >
                            {scenes.length > 0 ? (
                                <RefreshCw size={13} className="text-gold-ink max-md:hidden" />
                            ) : (
                                <Feather size={13} className="text-btn-accent" />
                            )}
                            {scenes.length > 0 ? 'Re-weave scenes' : 'Weave scenes'}
                        </button>
                        {canSave && (
                            <button
                                type="button"
                                onClick={() => props.handleDownloadSequenceAudio(seqIdx)}
                                disabled={
                                    props.isExportingSequenceAudio ||
                                    props.isExportingSceneAudio ||
                                    props.isExportingStoryAudio
                                }
                                title="Save the sequence as an MP3"
                                className={`${PLAIN} max-md:hidden`}
                            >
                                {props.isExportingSequenceAudio ? (
                                    <Loader2 size={13} className="animate-spin text-gold-ink" />
                                ) : (
                                    <Download size={13} className="text-gold-ink" />
                                )}
                                MP3
                            </button>
                        )}
                        {canHear && (
                            <button type="button" onClick={listen} className={PLAIN}>
                                {props.isAnyAudioPlaying ? (
                                    <Pause size={13} className="fill-current text-gold-ink" />
                                ) : (
                                    <Headphones size={13} className="text-gold-ink" />
                                )}
                                {props.isAnyAudioPlaying ? 'Pause' : 'Listen'}
                            </button>
                        )}
                        {canRead && (
                            <button
                                type="button"
                                onClick={() => props.enterReaderMode(seqIdx, 0)}
                                className={MAIN}
                            >
                                <BookOpen size={13} className="text-btn-accent" /> Read
                            </button>
                        )}
                    </div>
                </div>
                {text && (
                    <div
                        className="mt-4 prose dark:prose-invert max-w-none xl:columns-2 xl:gap-x-10 text-ink-800 font-serif break-words [&>:first-child]:mt-0 [&>:last-child]:mb-0 [&_ul_ul]:pl-0 [&_ul_ul]:-ml-[0.125em] [&_li:not(:has(ul))]:break-inside-avoid [&_p]:break-inside-avoid [&_p]:leading-[1.7]"
                        dangerouslySetInnerHTML={{ __html: parseMarkdown(text) }}
                    />
                )}
                <div className="mt-5 border-t border-edge-soft empty:hidden">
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
            </div>

            <div className="bg-surface rounded-2xl border border-edge shadow-sm overflow-hidden">
                <SceneList {...props} />
            </div>
        </div>
    );
}
