/**
 * @module views/writer/WriterSceneActions
 * The scene's number and title, and what can be done with the scene. Only what works for it now is listed.
 */

import type { ReactNode } from 'react';
import {
    BookOpen,
    ChevronDown,
    Copy,
    Download,
    Feather,
    Headphones,
    Image,
    InlineChoiceField,
    Loader2,
    Mic,
    Pause,
    Play,
    RefreshCw,
    Scale,
    Square
} from '@/components';
import { useAudioStore } from '@/stores';
import type { WriterSceneRecord, WriterViewProps } from './writerTypes';

type WriterSceneActionsProps = WriterViewProps & {
    currentScene: WriterSceneRecord;
    sceneNumber: string;
    writerBeatKey: string;
    hasSceneProse: boolean;
    selectedSequence: number;
    selectedScene: number;
};

const BUTTON =
    'min-h-11 md:min-h-[2.375rem] px-4 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50';
const PLAIN = `${BUTTON} bg-surface hover:bg-lift aria-expanded:bg-wash border border-edge-strong text-ink-800`;
const MAIN = `${BUTTON} bg-btn hover:bg-btn-hover text-btn-ink shadow-sm`;
const MENU =
    'absolute top-full mt-1.5 inset-x-0 sm:right-auto sm:w-60 lg:left-auto lg:right-0 z-40 bg-surface border border-edge-strong rounded-2xl p-1.5 shadow-xl animate-fade-in';

interface ActionRowProps {
    icon: ReactNode;
    label: string;
    /** Says so when what the row leads to is behind the text. */
    isOld?: boolean;
    isBusy?: boolean;
    disabled?: boolean;
    onClick: () => void;
}

function ActionRow({ icon, label, isOld, isBusy, disabled, onClick }: ActionRowProps) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled || isBusy}
            className="w-full min-h-11 md:min-h-9 px-3 py-2 rounded-xl text-left text-xs font-semibold text-ink-800 hover:bg-wash flex items-center gap-2.5 disabled:opacity-45 cursor-pointer"
        >
            <span aria-hidden="true" className="shrink-0 text-ink-500">
                {isBusy ? <Loader2 size={14} className="animate-spin text-gold-ink" /> : icon}
            </span>
            <span className="flex-1 min-w-0">{label}</span>
            {isOld && <span className="shrink-0 font-bold text-ember-700">Out of date</span>}
        </button>
    );
}

export function WriterSceneActions(props: WriterSceneActionsProps) {
    const { story, loading, currentScene, hasSceneProse, selectedSequence, selectedScene } = props;
    const { activeSceneDropdown, setActiveSceneDropdown, isAnyAudioPlaying } = props;
    const place = [selectedSequence, selectedScene] as const;
    const audio = props.getSceneAudioStatus(...place).status;
    const hasAudio = audio !== 'none';
    const isRecording = props.isExportingSceneAudio || props.isRegeneratingSceneAudio;
    const recording = useAudioStore((state) =>
        state.audioJobs.find(({ sceneKey }) => sceneKey === props.writerBeatKey)
    );
    const isDrama = story.writing_mode === 'audio_drama';
    const prose = story.prose?.[props.writerBeatKey];
    const isMemoryOld = Boolean(prose && typeof prose === 'object' && prose.memory_stale);
    const pictureKey = `scene_${props.writerBeatKey}`;
    const isTextOpen = props.sceneWorkspaceTab === 'manuscript' || props.isSceneSplitView;

    const toggle = (menu: string) => setActiveSceneDropdown((open) => (open === menu ? null : menu));
    /** Closes the menu, then does it. */
    const run = (action: () => unknown) => () => {
        setActiveSceneDropdown(null);
        void action();
    };
    const write = () =>
        props.handleAutoGenerateScene(selectedSequence, selectedScene, { forceFullRewrite: hasSceneProse });
    const illustrate = () => props.generateSceneImage(...place);
    const listen = () => {
        if (isAnyAudioPlaying) return props.stopAllAudioPlayback();
        props.enterReaderMode(...place);
        setTimeout(() => props.playSceneAudio(...place, { autoplay: true, follow: true }), 80);
    };

    return (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <h2 className="min-w-0 flex-1 basis-80 text-2xl sm:text-3xl font-serif font-bold text-ink-900 tracking-tight flex items-baseline gap-2.5">
                <span className="shrink-0 font-normal text-ink-500 tabular-nums">{props.sceneNumber}</span>
                <InlineChoiceField
                    label="Scene title"
                    value={currentScene.title || ''}
                    placeholder="No title"
                    onCommit={(title) =>
                        props.updateSceneBlueprint(selectedSequence, selectedScene, { title })
                    }
                    className="px-1 -mx-1"
                />
            </h2>

            <div className="scene-action-tiles-wrap relative flex flex-wrap items-center gap-2">
                {hasSceneProse && (
                    <div className="sm:relative">
                        <button
                            type="button"
                            onClick={() => toggle('write')}
                            aria-expanded={activeSceneDropdown === 'write'}
                            className={PLAIN}
                        >
                            More <ChevronDown size={13} aria-hidden="true" className="text-ink-500" />
                        </button>
                        {activeSceneDropdown === 'write' && (
                            <div className={MENU}>
                                <ActionRow
                                    icon={<Feather size={14} />}
                                    label="Write again"
                                    disabled={loading}
                                    onClick={run(write)}
                                />
                                <ActionRow
                                    icon={<Scale size={14} />}
                                    label="Polish this scene"
                                    onClick={run(() => {
                                        props.setEditorialScopeSceneId(
                                            `sc_${selectedSequence}_${selectedScene}`
                                        );
                                        props.setView('editorial');
                                    })}
                                />
                                <ActionRow
                                    icon={<Image size={14} />}
                                    label={props.loadedImages[pictureKey] ? 'Illustrate again' : 'Illustrate'}
                                    isBusy={props.loadingImages[pictureKey]}
                                    disabled={loading}
                                    onClick={run(illustrate)}
                                />
                                {props.handleRearchiveSceneMemory && (
                                    <ActionRow
                                        icon={<RefreshCw size={14} />}
                                        label="Update Memory"
                                        isOld={isMemoryOld}
                                        disabled={loading}
                                        onClick={run(() =>
                                            props.handleRearchiveSceneMemory?.(
                                                selectedSequence,
                                                selectedScene
                                            )
                                        )}
                                    />
                                )}
                                <ActionRow
                                    icon={isDrama ? <Download size={14} /> : <Copy size={14} />}
                                    label={isDrama ? 'Save the script' : 'Copy the text'}
                                    onClick={run(props.copyFullScene)}
                                />
                            </div>
                        )}
                    </div>
                )}
                {(hasSceneProse || hasAudio) && (
                    <div className="sm:relative">
                        <button
                            type="button"
                            onClick={() => toggle('audio')}
                            aria-expanded={activeSceneDropdown === 'audio'}
                            className={PLAIN}
                        >
                            <Headphones size={13} aria-hidden="true" className="text-gold-ink" />
                            Audio <ChevronDown size={13} aria-hidden="true" className="text-ink-500" />
                        </button>
                        {activeSceneDropdown === 'audio' && (
                            <div className={MENU}>
                                <ActionRow
                                    icon={isAnyAudioPlaying ? <Pause size={14} /> : <Play size={14} />}
                                    label={isAnyAudioPlaying ? 'Pause' : 'Listen'}
                                    onClick={run(listen)}
                                />
                                {recording && (
                                    <ActionRow
                                        icon={<Square size={14} />}
                                        label={recording.isStopping ? 'Stopping' : 'Stop recording'}
                                        disabled={recording.isStopping}
                                        onClick={run(recording.stop)}
                                    />
                                )}
                                {hasSceneProse && !recording && (
                                    <>
                                        <ActionRow
                                            icon={<Download size={14} />}
                                            label="Save as MP3"
                                            isOld={audio === 'stale'}
                                            disabled={isRecording}
                                            onClick={run(() => props.handleDownloadSceneAudio(...place))}
                                        />
                                        <ActionRow
                                            icon={<RefreshCw size={14} />}
                                            label={hasAudio ? 'Record again' : 'Record'}
                                            disabled={isRecording || isAnyAudioPlaying}
                                            onClick={run(() => props.handleRegenerateSceneAudio(...place))}
                                        />
                                    </>
                                )}
                                {hasSceneProse && (isDrama || story.writing_mode === 'full_cast') && (
                                    <ActionRow
                                        icon={<Mic size={14} />}
                                        label="Direct the voices"
                                        isBusy={props.isDirectingVoices}
                                        disabled={loading}
                                        onClick={run(() =>
                                            props.handleDirectSceneVoices(selectedSequence, selectedScene)
                                        )}
                                    />
                                )}
                            </div>
                        )}
                    </div>
                )}
                {hasSceneProse && (
                    <button
                        type="button"
                        onClick={run(() => props.enterReaderMode(selectedSequence, selectedScene))}
                        className={MAIN}
                    >
                        <BookOpen size={13} aria-hidden="true" className="text-btn-accent" /> Read
                    </button>
                )}
                {/* Beside the text, "Write scene" stands where the text will be. */}
                {!hasSceneProse && !isTextOpen && (
                    <button type="button" onClick={write} disabled={loading} className={MAIN}>
                        <Feather size={13} aria-hidden="true" className="text-btn-accent" /> Write scene
                    </button>
                )}
            </div>
        </div>
    );
}
