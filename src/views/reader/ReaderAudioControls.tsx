/**
 * @module views/reader/ReaderAudioControls
 * The buttons of the floating audio bar: play, back and forward, scenes, speed, and what reads.
 */

import type { Dispatch, SetStateAction } from 'react';
import {
    ChevronLeft,
    ChevronRight,
    Headphones,
    Loader2,
    Pause,
    Play,
    RotateCcw,
    RotateCw,
    SkipBack,
    SkipForward,
    SlidersHorizontal,
    X
} from '@/components/icons';
import { nextTtsSpeed, READER_AUDIO_KEY_LABELS } from '@/domain/audio';
import type { ReaderAudioPlayerProps } from './readerTypes';

type ReaderAudioControlsProps = Pick<
    ReaderAudioPlayerProps,
    | 'isAuditioningVoice'
    | 'isFollowingAudio'
    | 'playbackSpeed'
    | 'returnToActiveAudio'
    | 'stopTtsPlayback'
    | 'ttsStatus'
    | 'updateReaderSetting'
> & {
    arrowsSeek: boolean;
    backKey: string;
    canStepBack: boolean;
    canStepForward: boolean;
    forwardKey: string;
    hasNextScene: boolean;
    hasPrevScene: boolean;
    isAudioSettingsOpen: boolean;
    isBusy: boolean;
    isStoredAudio: boolean;
    jumpToRelativeScene: (delta: number) => void;
    playingTitle: string;
    setIsAudioSettingsOpen: Dispatch<SetStateAction<boolean>>;
    statusSubtitle: string;
    stepBack: () => void;
    stepForward: () => void;
    togglePlayback: () => void;
};

const STEP =
    'max-md:min-h-11 min-w-8 inline-flex items-center justify-center sm:p-1.5 rounded-lg hover:bg-wash active:scale-95 disabled:opacity-30 transition-all cursor-pointer';

export function ReaderAudioControls({
    isAuditioningVoice = false,
    isFollowingAudio = true,
    playbackSpeed,
    returnToActiveAudio,
    stopTtsPlayback,
    ttsStatus,
    updateReaderSetting,
    arrowsSeek,
    backKey,
    canStepBack,
    canStepForward,
    forwardKey,
    hasNextScene,
    hasPrevScene,
    isAudioSettingsOpen,
    isBusy,
    isStoredAudio,
    jumpToRelativeScene,
    playingTitle,
    setIsAudioSettingsOpen,
    statusSubtitle,
    stepBack,
    stepForward,
    togglePlayback,
}: ReaderAudioControlsProps) {
    return (
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                    <button
                        type="button"
                        onClick={() => jumpToRelativeScene(-1)}
                        disabled={!hasPrevScene}
                        className={STEP}
                        title="Previous scene"
                    >
                        <SkipBack size={14} />
                    </button>

                    <button
                        type="button"
                        onClick={stepBack}
                        disabled={!canStepBack}
                        className={STEP}
                        title={`${isStoredAudio ? 'Back 15 seconds' : 'Previous line'}${backKey}`}
                        aria-keyshortcuts={arrowsSeek ? 'ArrowLeft' : undefined}
                    >
                        {isStoredAudio ? <RotateCcw size={13} /> : <ChevronLeft size={14} />}
                    </button>

                    <button
                        type="button"
                        onClick={togglePlayback}
                        aria-keyshortcuts="Space"
                        className="w-11 h-11 sm:w-8 sm:h-8 rounded-full bg-gold-ink text-surface flex items-center justify-center shadow-sm hover:opacity-90 active:scale-95 transition-all cursor-pointer mx-0.5"
                        title={`${
                            ttsStatus === 'playing'
                                ? 'Pause'
                                : isBusy || isAuditioningVoice
                                  ? 'Stop'
                                  : 'Play'
                        } (${READER_AUDIO_KEY_LABELS.toggle})`}
                    >
                        {isBusy ? (
                            <Loader2 size={15} className="animate-spin" />
                        ) : ttsStatus === 'playing' ? (
                            <Pause size={15} />
                        ) : (
                            <Play size={15} className="ml-0.5" />
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={stepForward}
                        disabled={!canStepForward}
                        className={STEP}
                        title={`${isStoredAudio ? 'Forward 15 seconds' : 'Next line'}${forwardKey}`}
                        aria-keyshortcuts={arrowsSeek ? 'ArrowRight' : undefined}
                    >
                        {isStoredAudio ? <RotateCw size={13} /> : <ChevronRight size={14} />}
                    </button>

                    <button
                        type="button"
                        onClick={() => jumpToRelativeScene(1)}
                        disabled={!hasNextScene}
                        className={STEP}
                        title="Next scene"
                    >
                        <SkipForward size={14} />
                    </button>
                </div>

                <div className="flex-1 min-w-0 px-1 sm:px-2 text-center">
                    <div className="hidden sm:flex text-xs font-serif font-semibold truncate items-center justify-center gap-1.5">
                        <span className="truncate">{playingTitle}</span>
                        {ttsStatus === 'playing' && (
                            <span className="inline-flex items-center gap-0.5 text-gold-ink shrink-0" aria-hidden="true">
                                <span className="reader-tts-wave-bar" />
                                <span className="reader-tts-wave-bar" />
                                <span className="reader-tts-wave-bar" />
                            </span>
                        )}
                    </div>
                    {statusSubtitle && (
                        <div className="hidden sm:block text-xs tabular-nums opacity-75 truncate">
                            {statusSubtitle}
                        </div>
                    )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                    {!isFollowingAudio && returnToActiveAudio && (
                        <button
                            type="button"
                            onClick={returnToActiveAudio}
                            className="max-md:min-h-11 max-md:min-w-8 justify-center px-2 py-1 rounded-full bg-gold-tint hover:border-gold border border-gold-edge text-xs font-bold text-gold-ink flex items-center gap-1 cursor-pointer transition-all shadow-2xs"
                            title="Return to audio"
                            aria-label="Return to audio"
                        >
                            <Headphones size={11} />
                            <span className="hidden sm:inline">Return to audio</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => updateReaderSetting('ttsSpeed', nextTtsSpeed(playbackSpeed))}
                        className="max-md:hidden min-w-[3.25rem] px-2 py-1 rounded-xl bg-wash hover:bg-wash-strong border reader-ui-border text-xs tabular-nums font-bold transition-colors cursor-pointer"
                        title="Playback speed"
                        aria-label={`Playback speed, ${playbackSpeed}×`}
                    >
                        {playbackSpeed}×
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsAudioSettingsOpen((prev) => !prev)}
                        aria-expanded={isAudioSettingsOpen}
                        className={`max-md:min-h-11 min-w-8 inline-flex items-center justify-center sm:p-1.5 rounded-lg transition-colors cursor-pointer border ${
                            isAudioSettingsOpen
                                ? 'bg-gold-tint border-gold-edge text-gold-ink font-bold'
                                : 'hover:bg-wash border-transparent text-ink-500 hover:text-ink-800'
                        }`}
                        title="Scenes and settings"
                    >
                        <SlidersHorizontal size={14} />
                    </button>

                    <button
                        type="button"
                        onClick={stopTtsPlayback}
                        className="max-md:min-h-11 min-w-8 inline-flex items-center justify-center sm:p-1.5 rounded-lg hover:bg-wash text-ink-500 hover:text-ink-800 transition-colors cursor-pointer"
                        title="Close the player"
                    >
                        <X size={14} />
                    </button>
                </div>
            </div>
    );
}
