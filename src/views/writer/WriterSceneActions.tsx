/**
 * @module views/writer/WriterSceneActions
 * Director card row 2: scene title plus write, audio, and read action tiles with their popovers.
 */

import { BookOpen, ChevronDown, Download, Feather, FileText, Headphones, Image, InlineChoiceField, Loader2, Mic, Pause, Play, RefreshCw, Scale } from '@/components';
import type { WriterSceneRecord, WriterViewProps } from './writerTypes';

type WriterSceneActionsProps = Pick<
    WriterViewProps,
    | 'setView'
    | 'story'
    | 'activeSceneDropdown'
    | 'setActiveSceneDropdown'
    | 'loading'
    | 'loadingImages'
    | 'loadedImages'
    | 'isExportingSceneAudio'
    | 'isRegeneratingSceneAudio'
    | 'isDirectingVoices'
    | 'isAnyAudioPlaying'
    | 'isRunningEditorialHarness'
    | 'getSceneAudioStatus'
    | 'updateSceneBlueprint'
    | 'handleAutoGenerateScene'
    | 'handleDownloadSceneAudio'
    | 'handleRegenerateSceneAudio'
    | 'handleDirectSceneVoices'
    | 'handleRearchiveSceneMemory'
    | 'generateSceneImage'
    | 'copyFullScene'
    | 'enterReaderMode'
    | 'playSceneAudio'
    | 'stopAllAudioPlayback'
    | 'runAutonomousEditorialHarness'
    | 'setEditorialScopeSceneId'
> & {
    currentScene: WriterSceneRecord;
    writerBeatKey: string;
    hasSceneProse: boolean;
    selectedSequence: number;
    selectedScene: number;
};

export function WriterSceneActions({
    setView,
    story,
    activeSceneDropdown,
    setActiveSceneDropdown,
    loading,
    loadingImages,
    loadedImages,
    isExportingSceneAudio,
    isRegeneratingSceneAudio,
    isDirectingVoices,
    isAnyAudioPlaying,
    isRunningEditorialHarness,
    getSceneAudioStatus,
    updateSceneBlueprint,
    handleAutoGenerateScene,
    handleDownloadSceneAudio,
    handleRegenerateSceneAudio,
    handleDirectSceneVoices,
    handleRearchiveSceneMemory,
    generateSceneImage,
    copyFullScene,
    enterReaderMode,
    playSceneAudio,
    stopAllAudioPlayback,
    runAutonomousEditorialHarness,
    setEditorialScopeSceneId,
    currentScene,
    writerBeatKey,
    hasSceneProse,
    selectedSequence,
    selectedScene,
}: WriterSceneActionsProps) {
    const writerAudioState = getSceneAudioStatus(selectedSequence, selectedScene);
    const hasSavedAudio = writerAudioState.status !== 'none';

    return (
        <>
                {/* Row 2: Title Left + 3 Square High-Priority Action Tiles Right (Write | Audio | Read) */}
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 pb-3.5 border-b border-edge">
                    <h2 className="text-2xl sm:text-3xl font-serif font-bold text-ink-900 tracking-tight min-w-0 flex-1">
                        <InlineChoiceField
                            label="Scene title"
                            value={currentScene.title || ''}
                            placeholder={`Scene ${selectedScene + 1}`}
                            onCommit={(val) =>
                                updateSceneBlueprint(selectedSequence, selectedScene, { title: val })
                            }
                            className="px-1 -mx-1"
                        />
                    </h2>

                    <div className="scene-action-tiles-wrap relative grid grid-cols-3 gap-2 w-full lg:w-[16.5rem] shrink-0">
                        {/* 1. Write Menu Tile (includes Re-Write, Run Editor, Illustrate, Export) */}
                        <button
                            type="button"
                            onClick={() => setActiveSceneDropdown((prev) => (prev === 'write' ? null : 'write'))}
                            className="h-[3.5rem] rounded-xl bg-gold-tint hover:bg-gold/25 border border-gold-edge text-gold-ink flex flex-col items-center justify-center gap-1 transition-all cursor-pointer active:scale-95"
                            title="Write prose, run editorial review, illustrate, or export"
                        >
                            <Feather size={16} className="w-4 h-4 text-gold-ink" />
                            <span className="text-[0.6875rem] font-bold inline-flex items-center gap-0.5">
                                <span>Write</span>
                                <ChevronDown size={11} className="w-3 h-3 opacity-75" />
                            </span>
                        </button>

                        {/* 2. Audio Menu Tile */}
                        <button
                            type="button"
                            onClick={() => setActiveSceneDropdown((prev) => (prev === 'audio' ? null : 'audio'))}
                            className="relative h-[3.5rem] rounded-xl bg-inset hover:bg-lift border border-edge-strong text-ink-900 flex flex-col items-center justify-center gap-1 transition-all cursor-pointer active:scale-95"
                            title="Listen, download MP3, regenerate audio, or direct voices"
                        >
                            {writerAudioState.status !== 'none' && (
                                <span
                                    className={`absolute top-1.5 right-2 w-1.5 h-1.5 rounded-full ${
                                        writerAudioState.status === 'ready' ? 'bg-emerald-500' : 'bg-amber-500'
                                    }`}
                                    title={
                                        writerAudioState.status === 'ready'
                                            ? 'Saved offline audio ready'
                                            : 'Saved audio outdated vs edited text'
                                    }
                                />
                            )}
                            <Headphones
                                size={16}
                                className={`w-4 h-4 ${
                                    writerAudioState.status === 'ready'
                                        ? 'text-sage-600'
                                        : writerAudioState.status === 'stale'
                                          ? 'text-amber-500'
                                          : 'text-ink-700'
                                }`}
                            />
                            <span className="text-[0.6875rem] font-bold inline-flex items-center gap-0.5">
                                <span>Audio</span>
                                <ChevronDown size={11} className="w-3 h-3 opacity-75" />
                            </span>
                        </button>

                        {/* 3. Read Direct Tile */}
                        <button
                            type="button"
                            onClick={() => {
                                setActiveSceneDropdown(null);
                                enterReaderMode(selectedSequence, selectedScene);
                            }}
                            className="h-[3.5rem] rounded-xl bg-inset hover:bg-lift border border-edge-strong text-ink-900 flex flex-col items-center justify-center gap-1 transition-all cursor-pointer active:scale-95"
                            title="Read this scene in Ebook Reader Mode"
                        >
                            <BookOpen size={16} className="w-4 h-4 text-ink-700" />
                            <span className="text-[0.6875rem] font-bold">Read</span>
                        </button>

                        {/* Write Popover */}
                        {activeSceneDropdown === 'write' && (
                            <div className="absolute left-0 top-[3.875rem] w-56 z-40 bg-surface border border-edge-strong rounded-2xl p-1.5 shadow-xl space-y-0.5 animate-fade-in">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setActiveSceneDropdown(null);
                                        handleAutoGenerateScene(selectedSequence, selectedScene, {
                                            forceFullRewrite: hasSceneProse
                                        });
                                    }}
                                    disabled={loading}
                                    className="w-full px-3 py-2 rounded-xl text-left text-xs font-bold text-ink-900 hover:bg-wash flex items-center gap-2.5 disabled:opacity-45 cursor-pointer"
                                >
                                    <Feather size={14} className="w-3.5 h-3.5 text-gold-ink shrink-0" />
                                    <span>{hasSceneProse ? 'Re-Write Prose' : 'Write Prose'}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!hasSceneProse) return;
                                        setActiveSceneDropdown(null);
                                        const targetId = `sc_${selectedSequence}_${selectedScene}`;
                                        setEditorialScopeSceneId(targetId);
                                        setView('editorial');
                                        runAutonomousEditorialHarness({
                                            mode: 'full_pipeline',
                                            scopeSceneId: targetId
                                        });
                                    }}
                                    disabled={!hasSceneProse || loading || isRunningEditorialHarness}
                                    className="w-full px-3 py-2 rounded-xl text-left text-xs font-bold text-ink-900 hover:bg-wash flex items-center gap-2.5 disabled:opacity-40 cursor-pointer"
                                    title={
                                        hasSceneProse
                                            ? 'Run 5-Phase Editorial Review & 3-Wave Surgical Revision'
                                            : 'Write scene prose first to run editor'
                                    }
                                >
                                    <Scale size={14} className="w-3.5 h-3.5 text-gold-ink shrink-0" />
                                    <span>Run 5-Phase Editor</span>
                                </button>
                                {handleRearchiveSceneMemory && hasSceneProse && (() => {
                                    const pEntry = story?.prose?.[writerBeatKey];
                                    const isMemStale = Boolean(pEntry && typeof pEntry === 'object' && pEntry.memory_stale);
                                    return (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setActiveSceneDropdown(null);
                                                void handleRearchiveSceneMemory(selectedSequence, selectedScene);
                                            }}
                                            disabled={loading}
                                            className="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-ink-800 hover:bg-wash flex items-center justify-between gap-2 disabled:opacity-40 cursor-pointer"
                                        >
                                            <span className="flex items-center gap-2.5">
                                                <RefreshCw size={14} className="w-3.5 h-3.5 text-ink-500 shrink-0" />
                                                <span>Re-archive Memory</span>
                                            </span>
                                            {isMemStale && (
                                                <span className="font-mono text-[0.625rem] font-bold text-amber-600 whitespace-nowrap shrink-0">
                                                    STALE ↻
                                                </span>
                                            )}
                                        </button>
                                    );
                                })()}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setActiveSceneDropdown(null);
                                        generateSceneImage(selectedSequence, selectedScene);
                                    }}
                                    disabled={Boolean(loadingImages[`scene_${writerBeatKey}`] || loading)}
                                    className="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-ink-800 hover:bg-wash flex items-center gap-2.5 disabled:opacity-45 cursor-pointer"
                                >
                                    {loadingImages[`scene_${writerBeatKey}`] ? (
                                        <Loader2 size={14} className="w-3.5 h-3.5 animate-spin text-gold-ink shrink-0" />
                                    ) : (
                                        <Image size={14} className="w-3.5 h-3.5 text-ink-500 shrink-0" />
                                    )}
                                    <span>
                                        {loadedImages[`scene_${writerBeatKey}`]
                                            ? 'Re-Illustrate Scene'
                                            : 'Illustrate Scene'}
                                    </span>
                                </button>
                                <div className="my-1 border-t border-edge" />
                                <button
                                    type="button"
                                    onClick={() => {
                                        setActiveSceneDropdown(null);
                                        copyFullScene();
                                    }}
                                    className="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-ink-800 hover:bg-wash flex items-center gap-2.5 cursor-pointer"
                                >
                                    <FileText size={14} className="w-3.5 h-3.5 text-ink-500 shrink-0" />
                                    <span>
                                        {story?.writing_mode === 'audio_drama'
                                            ? 'Export Drama Script'
                                            : 'Export Scene'}
                                    </span>
                                </button>
                            </div>
                        )}

                        {/* Audio Popover. Centred by margin: animate-fade-in owns `transform`, so a translate is ignored. */}
                        {activeSceneDropdown === 'audio' && (
                            <div className="absolute inset-x-0 mx-auto top-[3.875rem] w-56 max-w-full z-40 bg-surface border border-edge-strong rounded-2xl p-1.5 shadow-xl space-y-0.5 animate-fade-in">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setActiveSceneDropdown(null);
                                        if (isAnyAudioPlaying) {
                                            stopAllAudioPlayback();
                                            return;
                                        }
                                        if (!hasSceneProse && !hasSavedAudio) return;
                                        const seq = selectedSequence !== null ? selectedSequence : 0;
                                        const sc = selectedScene !== null ? selectedScene : 0;
                                        enterReaderMode(seq, sc);
                                        setTimeout(() => playSceneAudio(seq, sc, { autoplay: true, follow: true }), 80);
                                    }}
                                    disabled={!isAnyAudioPlaying && !hasSceneProse && !hasSavedAudio}
                                    className="w-full px-3 py-2 rounded-xl text-left text-xs font-bold text-ink-900 hover:bg-wash flex items-center gap-2.5 disabled:opacity-40 cursor-pointer"
                                >
                                    {isAnyAudioPlaying ? (
                                        <>
                                            <Pause
                                                size={14}
                                                className="w-3.5 h-3.5 text-gold-ink fill-current shrink-0"
                                            />
                                            <span>Pause Audio</span>
                                        </>
                                    ) : (
                                        <>
                                            <Play size={14} className="w-3.5 h-3.5 text-sage-600 shrink-0" />
                                            <span>
                                                {story?.writing_mode === 'audio_drama' ? 'Play Drama' : 'Listen Live'}
                                            </span>
                                        </>
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setActiveSceneDropdown(null);
                                        handleDownloadSceneAudio(selectedSequence, selectedScene);
                                    }}
                                    disabled={!hasSceneProse || isExportingSceneAudio || isRegeneratingSceneAudio}
                                    className="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-ink-800 hover:bg-wash flex items-center justify-between gap-2 disabled:opacity-40 cursor-pointer"
                                >
                                    <span className="flex items-center gap-2.5">
                                        {isExportingSceneAudio ? (
                                            <Loader2
                                                size={14}
                                                className="w-3.5 h-3.5 animate-spin text-gold-ink shrink-0"
                                            />
                                        ) : (
                                            <Download size={14} className="w-3.5 h-3.5 text-ink-500 shrink-0" />
                                        )}
                                        <span>Download MP3</span>
                                    </span>
                                    {writerAudioState.status === 'ready' && (
                                        <span className="font-mono text-[0.625rem] font-bold text-sage-700 whitespace-nowrap shrink-0">READY ✓</span>
                                    )}
                                    {writerAudioState.status === 'stale' && (
                                        <span className="font-mono text-[0.625rem] font-bold text-amber-600 whitespace-nowrap shrink-0">
                                            STALE ↻
                                        </span>
                                    )}
                                </button>
                                {hasSceneProse && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setActiveSceneDropdown(null);
                                            handleRegenerateSceneAudio(selectedSequence, selectedScene);
                                        }}
                                        disabled={isExportingSceneAudio || isRegeneratingSceneAudio || isAnyAudioPlaying}
                                        className="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-ink-800 hover:bg-wash flex items-center gap-2.5 disabled:opacity-40 cursor-pointer"
                                    >
                                        {isRegeneratingSceneAudio ? (
                                            <Loader2
                                                size={14}
                                                className="w-3.5 h-3.5 animate-spin text-gold-ink shrink-0"
                                            />
                                        ) : (
                                            <RefreshCw size={14} className="w-3.5 h-3.5 text-ink-500 shrink-0" />
                                        )}
                                        <span>Regen Audio</span>
                                    </button>
                                )}
                                {(story?.writing_mode === 'audio_drama' || story?.writing_mode === 'full_cast') &&
                                    hasSceneProse && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setActiveSceneDropdown(null);
                                            handleDirectSceneVoices(selectedSequence, selectedScene);
                                        }}
                                        disabled={loading || isDirectingVoices}
                                        className="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-ink-800 hover:bg-wash flex items-center gap-2.5 disabled:opacity-40 cursor-pointer"
                                    >
                                        {isDirectingVoices ? (
                                            <Loader2
                                                size={14}
                                                className="w-3.5 h-3.5 animate-spin text-gold-ink shrink-0"
                                            />
                                        ) : (
                                            <Mic size={14} className="w-3.5 h-3.5 text-ink-500 shrink-0" />
                                        )}
                                        <span>{isDirectingVoices ? 'Directing...' : 'Direct Voices'}</span>
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                </div>

        </>
    );
}
