/**
 * @module views/reader/ReaderTopHud
 * Top floating HUD: chapter breadcrumb menu, audio status, playback, fullscreen, and appearance toggles.
 */

import {
    ArrowLeft,
    Headphones,
    List,
    Loader2,
    Maximize2,
    Minimize2,
    Moon,
    Pause,
    Square,
    Sun,
    Type
} from '@/components/icons';
import { VIEW_LABELS } from '@/config';
import { chapterHeading } from '@/domain/story';
import type { ReaderChapterEntry, ReaderViewProps } from './readerTypes';

type ReaderTopHudProps = Pick<
    ReaderViewProps,
    | 'availableSceneAudioMap'
    | 'getSceneAudioStatus'
    | 'isAppearanceOpen'
    | 'isAuditioningVoice'
    | 'isFullscreen'
    | 'isReaderHudVisible'
    | 'isTocOpen'
    | 'readerPageIndex'
    | 'readerSettings'
    | 'saveReadingProgress'
    | 'selectedScene'
    | 'selectedSequence'
    | 'setIsAppearanceOpen'
    | 'setIsTocOpen'
    | 'setView'
    | 'stopAllAudioPlayback'
    | 'story'
    | 'toggleFullscreen'
    | 'toggleTtsPlayPause'
    | 'ttsGeneratingElapsedSec'
    | 'ttsPlayingScene'
    | 'ttsProgress'
    | 'ttsStatus'
    | 'updateReaderSetting'
    | 'visibleScrollChapter'
    | 'visibleScrollSceneRef'
> & {
    activeChapterIdx: number;
    displayChapter: ReaderChapterEntry | null;
};

export function ReaderTopHud({
    availableSceneAudioMap = {},
    getSceneAudioStatus,
    isAppearanceOpen,
    isAuditioningVoice = false,
    isFullscreen,
    isReaderHudVisible,
    isTocOpen,
    readerPageIndex,
    readerSettings,
    saveReadingProgress,
    selectedScene,
    selectedSequence,
    setIsAppearanceOpen,
    setIsTocOpen,
    setView,
    stopAllAudioPlayback,
    story,
    toggleFullscreen,
    toggleTtsPlayPause,
    ttsGeneratingElapsedSec = 0,
    ttsPlayingScene,
    ttsProgress,
    ttsStatus,
    updateReaderSetting,
    visibleScrollChapter = 0,
    visibleScrollSceneRef,
    activeChapterIdx,
    displayChapter,
}: ReaderTopHudProps) {
    return (
            <div
                className={`fixed top-0 inset-x-0 z-30 transition-all duration-300 ${
                    isReaderHudVisible
                        ? 'opacity-100 translate-y-0'
                        : 'opacity-0 -translate-y-full pointer-events-none'
                }`}
            >
                <div
                    className="mx-auto max-w-4xl px-3 sm:px-6 pt-[max(1.25rem,calc(env(safe-area-inset-top,0px)+0.5rem))] pb-2.5 flex items-center justify-between gap-2 backdrop-blur-md reader-ui-bg border-b reader-ui-border rounded-b-2xl shadow-sm"
                    style={{
                        paddingLeft: 'max(0.75rem, calc(env(safe-area-inset-left, 0px) + 0.5rem))',
                        paddingRight: 'max(0.75rem, calc(env(safe-area-inset-right, 0px) + 0.5rem))'
                    }}
                >
                    <div className="flex items-center gap-1.5">
                        <button
                            onClick={() => {
                                saveReadingProgress(activeChapterIdx, 0, readerPageIndex);
                                setView('writer');
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-xl reader-ui-card text-xs font-semibold hover:opacity-80 active:scale-95 transition-all shadow-2xs cursor-pointer border"
                            title={VIEW_LABELS.writer}
                        >
                            <ArrowLeft size={14} />
                            <span className="hidden sm:inline">{VIEW_LABELS.writer}</span>
                        </button>

                        <button
                            onClick={() => {
                                setIsTocOpen(true);
                                setIsAppearanceOpen(false);
                            }}
                            className={`flex items-center gap-1 px-3 py-1.5 rounded-xl reader-ui-card text-xs font-semibold hover:opacity-80 active:scale-95 transition-all shadow-2xs cursor-pointer border ${
                                isTocOpen ? 'ring-2 ring-gold' : ''
                            }`}
                            title="Contents (T)"
                        >
                            <List size={14} />
                            <span className="hidden sm:inline">Contents</span>
                        </button>
                    </div>

                    <div className="text-center truncate px-2 max-w-[11.25rem] sm:max-w-[20rem]">
                        <span className="text-xs font-bold opacity-70 block truncate">
                            {displayChapter
                                ? chapterHeading(displayChapter.chapterNumber, displayChapter.title)
                                : story.title || 'Manuscript'}
                        </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                        {(() => {
                            const btnSeq =
                                ttsStatus === 'playing' || ttsStatus === 'paused'
                                    ? (ttsPlayingScene?.seqIdx ?? activeChapterIdx)
                                    : readerSettings.readingMode === 'scroll'
                                      ? visibleScrollChapter
                                      : (selectedSequence ?? 0);
                            const btnSc =
                                ttsStatus === 'playing' || ttsStatus === 'paused'
                                    ? (ttsPlayingScene?.sceneIdx ?? (selectedScene || 0))
                                    : readerSettings.readingMode === 'scroll'
                                      ? (visibleScrollSceneRef?.current?.sceneIdx ?? 0)
                                      : (selectedScene || 0);
                            const btnAudioStatus = getSceneAudioStatus
                                ? getSceneAudioStatus(btnSeq, btnSc)
                                : {
                                      status: availableSceneAudioMap?.[`${btnSeq}-${btnSc}`]
                                          ? 'ready'
                                          : 'none'
                                  };
                            const hasSavedForBtn = btnAudioStatus?.status === 'ready';
                            const isBusy =
                                ttsStatus === 'loading-library' ||
                                ttsStatus === 'loading-model' ||
                                ttsStatus === 'generating';
                            const isPlayer =
                                isBusy || isAuditioningVoice || ['playing', 'paused'].includes(ttsStatus);
                            if (!isPlayer && displayChapter?.hasAnyProse === false) return null;
                            return (
                                <button
                                    onClick={() =>
                                        isAuditioningVoice && stopAllAudioPlayback
                                            ? stopAllAudioPlayback()
                                            : toggleTtsPlayPause()
                                    }
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl reader-ui-card text-xs font-bold hover:opacity-80 active:scale-95 transition-all shadow-2xs cursor-pointer border ${
                                        ttsStatus === 'playing' || isAuditioningVoice
                                            ? 'ring-2 ring-gold'
                                            : isBusy
                                              ? 'border-gold'
                                              : ''
                                    }`}
                                    title={
                                        ttsStatus === 'playing'
                                            ? 'Pause'
                                            : isAuditioningVoice
                                              ? 'Stop the sample'
                                              : ttsStatus === 'paused'
                                                ? 'Go on listening'
                                                : isBusy
                                                  ? `Preparing the voice${ttsProgress > 0 && ttsProgress < 100 ? `, ${ttsProgress}%` : ''}`
                                                  : hasSavedForBtn
                                                    ? 'Listen to the recording'
                                                    : 'Listen'
                                    }
                                >
                                    {isBusy ? (
                                        <Loader2 size={14} className="animate-spin text-gold" />
                                    ) : ttsStatus === 'playing' ? (
                                        <Pause size={14} className="text-gold fill-current" />
                                    ) : isAuditioningVoice ? (
                                        <Square size={12} className="text-gold fill-current" />
                                    ) : (
                                        <Headphones size={14} />
                                    )}
                                    <span className="hidden sm:inline text-xs tabular-nums font-bold">
                                        {ttsStatus === 'playing'
                                            ? 'Pause'
                                            : isAuditioningVoice
                                              ? 'Stop'
                                              : ttsStatus === 'paused'
                                                ? 'Paused'
                                                : ttsStatus === 'generating'
                                                  ? `Preparing${
                                                        ttsGeneratingElapsedSec > 0
                                                            ? ` (${ttsGeneratingElapsedSec}s)`
                                                            : '…'
                                                    }`
                                                  : 'Listen'}
                                    </span>
                                    {hasSavedForBtn && !isBusy && (
                                        <span
                                            className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                                            title="Recorded"
                                        />
                                    )}
                                    {(ttsStatus === 'loading-library' ||
                                        ttsStatus === 'loading-model') && (
                                        <span className="text-xs tabular-nums text-gold-ink">
                                            {ttsProgress}%
                                        </span>
                                    )}
                                </button>
                            );
                        })()}

                        <button
                            onClick={() => {
                                setIsAppearanceOpen((prev) => !prev);
                                setIsTocOpen(false);
                            }}
                            className={`flex items-center gap-1 px-3 py-1.5 rounded-xl reader-ui-card text-xs font-bold hover:opacity-80 active:scale-95 transition-all shadow-2xs cursor-pointer border ${
                                isAppearanceOpen ? 'ring-2 ring-gold' : ''
                            }`}
                            title="Typography & Appearance (A)"
                        >
                            <Type size={14} />
                            <span>Aa</span>
                        </button>

                        <button
                            onClick={() => {
                                const themes = ['light', 'sepia', 'dark', 'oled'];
                                const currIdx = themes.indexOf(readerSettings.readerTheme);
                                const nextTheme = themes[(currIdx + 1) % themes.length];
                                updateReaderSetting('readerTheme', nextTheme);
                            }}
                            className="p-1.5 rounded-xl reader-ui-card text-xs font-semibold hover:opacity-80 active:scale-95 transition-all shadow-2xs cursor-pointer border"
                            title={`Theme: ${readerSettings.readerTheme} (Click to change)`}
                        >
                            {readerSettings.readerTheme === 'dark' ||
                            readerSettings.readerTheme === 'oled' ? (
                                <Sun size={15} />
                            ) : (
                                <Moon size={15} />
                            )}
                        </button>

                        <button
                            onClick={toggleFullscreen}
                            className="p-1.5 rounded-xl reader-ui-card text-xs font-semibold hover:opacity-80 active:scale-95 transition-all shadow-2xs cursor-pointer hidden sm:flex border"
                            title="Toggle Fullscreen"
                        >
                            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                        </button>
                    </div>
                </div>
            </div>
    );
}
