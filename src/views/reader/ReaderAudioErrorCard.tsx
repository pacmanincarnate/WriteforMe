/**
 * @module views/reader/ReaderAudioErrorCard
 * TTS failure recovery card: retry, skip-chunk, and engine-settings deep links.
 */

import { AlertCircle, RefreshCw, Settings, SkipForward, Volume2, X } from '@/components/icons';
import { getHumanReadableTtsError } from '@/domain/audio';
import type { ReaderAudioPlayerProps, ReaderTtsErrorObject } from './readerTypes';

type ReaderAudioErrorCardProps = Pick<
    ReaderAudioPlayerProps,
    | 'ttsError'
    | 'setTtsError'
    | 'ttsQueue'
    | 'ttsCurrentChunkIndex'
    | 'skipTtsChunk'
    | 'showToast'
    | 'audioDramaSettings'
    | 'updateAudioDramaSetting'
    | 'requestChunkAudio'
    | 'setView'
    | 'setSettingsTab'
    | 'playSceneAudio'
> & {
    playingSeq: number;
    playingScIdx: number;
    jumpToRelativeScene: (delta: number) => void;
};

export function ReaderAudioErrorCard({
    ttsError,
    setTtsError,
    ttsQueue,
    ttsCurrentChunkIndex,
    skipTtsChunk,
    showToast,
    audioDramaSettings,
    updateAudioDramaSetting,
    requestChunkAudio,
    setView,
    setSettingsTab,
    playSceneAudio,
    playingSeq,
    playingScIdx,
    jumpToRelativeScene,
}: ReaderAudioErrorCardProps) {
                    const errObj: ReaderTtsErrorObject =
                        typeof ttsError === 'object' && ttsError !== null
                            ? ttsError
                            : getHumanReadableTtsError(
                                  ttsError,
                                  audioDramaSettings?.backend || 'audiocpp'
                              );


    return (
                        <div className="bg-amber-500/10 border border-amber-500/30 text-ink-900 p-2.5 rounded-xl text-left space-y-2 animate-fade-in shadow-xs">
                            <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                    <AlertCircle size={15} className="text-amber-600 shrink-0" />
                                    <span className="text-xs font-bold font-serif text-ink-900 truncate">
                                        {errObj.title}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (setTtsError) setTtsError(null);
                                    }}
                                    className="text-ink-400 hover:text-ink-700 p-0.5 rounded cursor-pointer transition-colors"
                                    title="Dismiss"
                                    aria-label="Dismiss error notice"
                                >
                                    <X size={13} />
                                </button>
                            </div>

                            <p className="text-[0.6875rem] text-ink-600 leading-relaxed font-sans">
                                {errObj.message}
                            </p>

                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {errObj.suggestedAction === 'switch_to_browser' && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (updateAudioDramaSetting)
                                                updateAudioDramaSetting('pipelineTier', 1);
                                            if (setTtsError) setTtsError(null);
                                            if (showToast)
                                                showToast('Switched to Kokoro neural voice', 'info');
                                            if (playSceneAudio)
                                                playSceneAudio(playingSeq, playingScIdx, {
                                                    autoplay: true
                                                });
                                            else if (requestChunkAudio)
                                                requestChunkAudio(ttsCurrentChunkIndex, null, true);
                                        }}
                                        className="px-2.5 py-1 bg-gold text-white text-[0.6875rem] font-bold rounded-lg hover:opacity-90 active:scale-95 transition-all shadow-2xs flex items-center gap-1 cursor-pointer"
                                    >
                                        <Volume2 size={12} /> {errObj.actionLabel || 'Use Kokoro Voice'}
                                    </button>
                                )}

                                {errObj.suggestedAction === 'switch_to_system' && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (updateAudioDramaSetting)
                                                updateAudioDramaSetting('pipelineTier', 0);
                                            if (setTtsError) setTtsError(null);
                                            if (showToast)
                                                showToast('Switched to device native voice', 'info');
                                            if (playSceneAudio)
                                                playSceneAudio(playingSeq, playingScIdx, {
                                                    autoplay: true
                                                });
                                        }}
                                        className="px-2.5 py-1 bg-gold text-white text-[0.6875rem] font-bold rounded-lg hover:opacity-90 active:scale-95 transition-all shadow-2xs flex items-center gap-1 cursor-pointer"
                                    >
                                        <Volume2 size={12} /> {errObj.actionLabel || 'Use Device Voice'}
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={() => {
                                        if (setTtsError) setTtsError(null);
                                        if (skipTtsChunk && ttsQueue.length > 1) skipTtsChunk(1);
                                        else jumpToRelativeScene(1);
                                    }}
                                    className="px-2.5 py-1 bg-surface border border-edge-strong hover:bg-wash text-ink-700 text-[0.6875rem] font-semibold rounded-lg active:scale-95 transition-all cursor-pointer flex items-center gap-1"
                                    title="Skip forward"
                                >
                                    <SkipForward size={12} /> Skip
                                </button>

                                <button
                                    type="button"
                                    onClick={() => {
                                        if (setTtsError) setTtsError(null);
                                        if (requestChunkAudio && ttsQueue.length > 0)
                                            requestChunkAudio(ttsCurrentChunkIndex, null, true);
                                        else if (playSceneAudio)
                                            playSceneAudio(playingSeq, playingScIdx, {
                                                autoplay: true
                                            });
                                    }}
                                    className="px-2.5 py-1 bg-surface border border-edge-strong hover:bg-wash text-ink-700 text-[0.6875rem] font-semibold rounded-lg active:scale-95 transition-all cursor-pointer flex items-center gap-1"
                                    title="Try again"
                                >
                                    <RefreshCw size={12} /> Try Again
                                </button>

                                {errObj.allowSettings && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (setTtsError) setTtsError(null);
                                            setView('settings');
                                            if (setSettingsTab) setSettingsTab('audio_drama');
                                        }}
                                        className="px-2 py-1 text-ink-500 hover:text-ink-800 text-[0.6875rem] font-medium transition-colors cursor-pointer flex items-center gap-1 ml-auto"
                                    >
                                        <Settings size={12} /> Audio Settings
                                    </button>
                                )}
                            </div>
                        </div>
    );
}
