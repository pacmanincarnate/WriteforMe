/**
 * @module components/cards/SceneRowActions
 * Right-hand action column: prose/audio playback, download, move, add, and delete controls.
 */

import {
    ChevronDown,
    ChevronUp,
    Download,
    Edit3,
    Loader2,
    Pause,
    Play,
    Plus,
    Trash2
} from '@/components/icons';
import type { SceneRowProps } from './SceneRow';

type SceneRowActionsProps = Pick<
    SceneRowProps,
    | 'sceneIdx'
    | 'seqIdx'
    | 'totalScenes'
    | 'onMoveScene'
    | 'onAddSceneAfter'
    | 'handleDeleteScene'
    | 'handleDownloadSceneAudio'
    | 'isExportingSceneAudio'
    | 'hasProse'
    | 'availableSceneAudioMap'
    | 'playStoredOrLiveSceneAudio'
    | 'getSceneAudioStatus'
    | 'isAnyAudioPlaying'
    | 'stopAllAudioPlayback'
> & {
    openWriter: (idx: number) => void;
    isStructure: boolean;
};

export function SceneRowActions({
    sceneIdx: si,
    seqIdx,
    totalScenes = 1,
    onMoveScene,
    onAddSceneAfter,
    handleDeleteScene,
    handleDownloadSceneAudio,
    isExportingSceneAudio,
    hasProse,
    availableSceneAudioMap = {},
    playStoredOrLiveSceneAudio,
    getSceneAudioStatus,
    isAnyAudioPlaying = false,
    stopAllAudioPlayback,
    openWriter,
    isStructure,
}: SceneRowActionsProps) {
    return (
                <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 self-end xl:self-auto shrink-0">
                    {hasProse &&
                        (() => {
                            const rawAudioStatus =
                                typeof getSceneAudioStatus === 'function'
                                    ? getSceneAudioStatus(seqIdx, si)
                                    : availableSceneAudioMap?.[`${seqIdx}-${si}`]
                                      ? 'ready'
                                      : 'none';
                            const audioStatus =
                                typeof rawAudioStatus === 'string'
                                    ? rawAudioStatus
                                    : rawAudioStatus?.status || 'none';
                            const hasSaved = audioStatus !== 'none';
                            const isStale = audioStatus === 'stale';
                            return (
                                <div className="flex items-center gap-1.5">
                                    {playStoredOrLiveSceneAudio && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                isAnyAudioPlaying && stopAllAudioPlayback
                                                    ? stopAllAudioPlayback()
                                                    : playStoredOrLiveSceneAudio(seqIdx, si, {
                                                          enterReader: true,
                                                          syncView: true
                                                      })
                                            }
                                            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer border ${
                                                isAnyAudioPlaying
                                                    ? 'bg-gold-tint hover:bg-gold-tint/80 border-gold-edge text-gold-ink'
                                                    : isStale
                                                      ? 'bg-amber-50/90 hover:bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-950/30 dark:border-amber-700/60 dark:text-amber-300'
                                                      : hasSaved
                                                        ? 'bg-sage-tint hover:bg-sage-tint-strong border-sage-edge text-sage-800'
                                                        : 'bg-surface hover:bg-lift border-edge-strong text-ink-700 hover:text-ink-900'
                                            }`}
                                            title={
                                                isAnyAudioPlaying
                                                    ? 'Pause / Stop playing audio'
                                                    : isStale
                                                      ? 'Listen in Reader (saved audio is outdated — prose changed)'
                                                      : hasSaved
                                                        ? 'Listen in Reader (saved offline MP3 ready)'
                                                        : 'Listen in Reader'
                                            }
                                        >
                                            {isAnyAudioPlaying ? (
                                                <Pause
                                                    size={12}
                                                    className="fill-current text-gold-ink"
                                                />
                                            ) : (
                                                <Play
                                                    size={12}
                                                    className={`fill-current ${
                                                        isStale
                                                            ? 'text-amber-600'
                                                            : hasSaved
                                                              ? 'text-sage-700'
                                                              : 'text-gold-ink'
                                                    }`}
                                                />
                                            )}
                                            <span className="hidden sm:inline text-[0.6875rem]">
                                                {isAnyAudioPlaying ? 'Pause' : 'Listen'}
                                            </span>
                                        </button>
                                    )}
                                    {handleDownloadSceneAudio && (
                                        <button
                                            type="button"
                                            onClick={() => handleDownloadSceneAudio(seqIdx, si)}
                                            disabled={isExportingSceneAudio}
                                            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-2xs hover:shadow-xs transition-all disabled:opacity-40 cursor-pointer border ${
                                                isStale
                                                    ? 'bg-amber-50/90 hover:bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-950/30 dark:border-amber-700/60 dark:text-amber-300'
                                                    : hasSaved
                                                      ? 'bg-sage-tint hover:bg-sage-tint-strong border-sage-edge text-sage-800'
                                                      : 'bg-surface hover:bg-lift border-edge-strong text-ink-600 hover:text-ink-900'
                                            }`}
                                            title={
                                                isStale
                                                    ? 'Download saved MP3 (prose changed since generation — regenerate in Writer to update)'
                                                    : hasSaved
                                                      ? 'Download saved Scene MP3'
                                                      : 'Generate & Download Scene MP3'
                                            }
                                        >
                                            {isExportingSceneAudio ? (
                                                <Loader2
                                                    size={12}
                                                    className="animate-spin text-gold-ink"
                                                />
                                            ) : (
                                                <Download
                                                    size={12}
                                                    className={
                                                        isStale
                                                            ? 'text-amber-600'
                                                            : hasSaved
                                                              ? 'text-sage-700'
                                                              : 'text-gold-ink'
                                                    }
                                                />
                                            )}
                                            <span className="text-[0.6875rem] font-mono">
                                                {isStale ? 'MP3 ↻' : hasSaved ? 'MP3 ✓' : 'MP3'}
                                            </span>
                                        </button>
                                    )}
                                </div>
                            );
                        })()}
                    {onMoveScene && (
                        <div className="inline-flex items-center rounded-xl border border-edge-strong bg-surface overflow-hidden">
                            <button
                                type="button"
                                onClick={() => onMoveScene(seqIdx, si, -1)}
                                disabled={si === 0}
                                className="p-1.5 text-ink-500 hover:text-ink-900 hover:bg-lift disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                title="Move Scene Up"
                            >
                                <ChevronUp size={13} />
                            </button>
                            <button
                                type="button"
                                onClick={() => onMoveScene(seqIdx, si, 1)}
                                disabled={si >= totalScenes - 1}
                                className="p-1.5 text-ink-500 hover:text-ink-900 hover:bg-lift disabled:opacity-30 disabled:cursor-not-allowed transition-colors border-l border-edge cursor-pointer"
                                title="Move Scene Down"
                            >
                                <ChevronDown size={13} />
                            </button>
                        </div>
                    )}
                    {onAddSceneAfter && (
                        <button
                            type="button"
                            onClick={() => onAddSceneAfter(seqIdx, si + 1)}
                            className="p-1.5 text-ink-600 hover:text-gold-ink bg-surface hover:bg-gold-tint/30 border border-edge-strong rounded-xl transition-colors cursor-pointer"
                            title="Insert Scene Below"
                        >
                            <Plus size={14} />
                        </button>
                    )}
                    <button
                        onClick={() => openWriter(si)}
                        className={
                            isStructure
                                ? 'text-ink-800 hover:text-ink-900 flex items-center gap-1.5 bg-surface border border-edge-strong hover:border-edge-300 px-3 py-1.5 rounded-xl text-xs font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer'
                                : 'bg-surface hover:bg-lift border border-edge-strong text-ink-800 px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-2xs hover:shadow-xs transition-all flex items-center gap-1.5 cursor-pointer'
                        }
                        title="Write Scene"
                    >
                        <Edit3 size={13} className="text-gold-ink" /> Write
                    </button>
                    <button
                        onClick={() => handleDeleteScene(seqIdx, si)}
                        className="text-ink-400 hover:text-blush-600 p-1.5 rounded-lg hover:bg-blush-tint transition-colors cursor-pointer"
                        title="Delete Scene"
                    >
                        <Trash2 size={15} />
                    </button>
                </div>
    );
}
