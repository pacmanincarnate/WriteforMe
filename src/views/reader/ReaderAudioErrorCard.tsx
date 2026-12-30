/**
 * @module views/reader/ReaderAudioErrorCard
 * Shown when a line has no voice: let another voice read, skip the line, try again, or open the
 * audio settings.
 */

import { AlertCircle, X } from '@/components/icons';
import type { ReaderAudioPlayerProps } from './readerTypes';

type ReaderAudioErrorCardProps = Pick<
    ReaderAudioPlayerProps,
    | 'ttsError'
    | 'setTtsError'
    | 'ttsQueue'
    | 'ttsCurrentChunkIndex'
    | 'skipTtsChunk'
    | 'showToast'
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

const BUTTON =
    'min-h-11 md:min-h-0 px-2.5 py-1 text-xs rounded-lg flex items-center cursor-pointer active:scale-95 transition-all';
const PRIMARY = `${BUTTON} bg-btn text-btn-ink font-bold hover:bg-btn-hover shadow-2xs`;
const SECONDARY = `${BUTTON} bg-surface border border-edge-strong hover:bg-wash text-ink-700 font-semibold`;

export function ReaderAudioErrorCard({
    ttsError,
    setTtsError,
    ttsQueue,
    ttsCurrentChunkIndex,
    skipTtsChunk,
    showToast,
    updateAudioDramaSetting,
    requestChunkAudio,
    setView,
    setSettingsTab,
    playSceneAudio,
    playingSeq,
    playingScIdx,
    jumpToRelativeScene,
}: ReaderAudioErrorCardProps) {
    if (!ttsError) return null;

    const close = () => setTtsError?.(null);
    const readScene = () => playSceneAudio?.(playingSeq, playingScIdx, { autoplay: true });
    const letRead = (tier: 0 | 1) => {
        updateAudioDramaSetting?.('pipelineTier', tier);
        close();
        showToast?.(`${tier === 1 ? 'Kokoro' : 'The voice of this device'} reads from here on`, 'info');
        if (playSceneAudio) readScene();
        else if (tier === 1) requestChunkAudio?.(ttsCurrentChunkIndex, null, true);
    };

    return (
        <div role="alert" className="bg-ember-tint border border-ember-edge text-ink-900 p-2.5 rounded-xl text-left space-y-2 animate-fade-in shadow-xs">
            <div className="flex items-start gap-1.5">
                <AlertCircle size={15} aria-hidden="true" className="text-ember-700 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-xs font-bold text-ink-900">{ttsError.title}</p>
                    <p className="text-xs text-ink-600 leading-relaxed">{ttsError.message}</p>
                </div>
                <button
                    type="button"
                    onClick={close}
                    className="shrink-0 flex items-center justify-center max-md:min-w-11 max-md:min-h-11 max-md:-m-2.5 p-0.5 rounded text-ink-500 hover:text-ink-700 cursor-pointer transition-colors"
                    title="Dismiss"
                    aria-label="Dismiss"
                >
                    <X size={13} />
                </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
                {ttsError.suggestedAction === 'switch_to_browser' && (
                    <button type="button" onClick={() => letRead(1)} className={PRIMARY}>
                        Let Kokoro read
                    </button>
                )}
                {ttsError.suggestedAction === 'switch_to_system' && (
                    <button type="button" onClick={() => letRead(0)} className={PRIMARY}>
                        Let the device read
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => {
                        close();
                        if (requestChunkAudio && ttsQueue.length > 0) requestChunkAudio(ttsCurrentChunkIndex, null, true);
                        else readScene();
                    }}
                    className={SECONDARY}
                >
                    Try again
                </button>
                <button
                    type="button"
                    onClick={() => {
                        close();
                        if (skipTtsChunk && ttsQueue.length > 1) skipTtsChunk(1);
                        else jumpToRelativeScene(1);
                    }}
                    className={SECONDARY}
                >
                    Skip
                </button>
                {ttsError.allowSettings && (
                    <button
                        type="button"
                        onClick={() => {
                            close();
                            setView('settings');
                            setSettingsTab?.('audio_drama');
                        }}
                        className={`${BUTTON} ml-auto text-ink-600 hover:text-ink-900 font-medium`}
                    >
                        Audio settings
                    </button>
                )}
            </div>
        </div>
    );
}
