/**
 * @module views/reader/ReaderAudioControls
 * Floating audio bar transport: play/pause, scene step, speed cycle, voice audition, and status readout.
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
                        className="p-2 sm:p-1.5 rounded-lg hover:bg-wash active:scale-95 disabled:opacity-30 transition-all cursor-pointer"
                        title="Previous Scene"
                    >
                        <SkipBack size={14} />
                    </button>

                    <button
                        type="button"
                        onClick={stepBack}
                        disabled={!canStepBack}
                        className="p-2 sm:p-1.5 rounded-lg hover:bg-wash active:scale-95 disabled:opacity-30 transition-all cursor-pointer"
                        title={`${isStoredAudio ? 'Rewind 15s' : 'Previous line'}${backKey}`}
                        aria-keyshortcuts={arrowsSeek ? 'ArrowLeft' : undefined}
                    >
                        {isStoredAudio ? <RotateCcw size={13} /> : <ChevronLeft size={14} />}
                    </button>

                    <button
                        type="button"
                        onClick={togglePlayback}
                        aria-keyshortcuts="Space"
                        className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-gold text-white flex items-center justify-center shadow-sm hover:opacity-90 active:scale-95 transition-all cursor-pointer mx-0.5"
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
                        className="p-2 sm:p-1.5 rounded-lg hover:bg-wash active:scale-95 disabled:opacity-30 transition-all cursor-pointer"
                        title={`${isStoredAudio ? 'Forward 15s' : 'Next line'}${forwardKey}`}
                        aria-keyshortcuts={arrowsSeek ? 'ArrowRight' : undefined}
                    >
                        {isStoredAudio ? <RotateCw size={13} /> : <ChevronRight size={14} />}
                    </button>

                    <button
                        type="button"
                        onClick={() => jumpToRelativeScene(1)}
                        disabled={!hasNextScene}
                        className="p-2 sm:p-1.5 rounded-lg hover:bg-wash active:scale-95 disabled:opacity-30 transition-all cursor-pointer"
                        title="Next Scene (Fast-Forward)"
                    >
                        <SkipForward size={14} />
                    </button>
                </div>

                <div className="flex-1 min-w-0 px-1 sm:px-2 text-center">
                    <div className="hidden sm:flex text-[0.6875rem] font-serif font-semibold truncate items-center justify-center gap-1.5">
                        <span className="truncate">{playingTitle}</span>
                        {ttsStatus === 'playing' && (
                            <span
                                className="inline-flex items-center gap-0.5 text-gold-ink shrink-0"
                                aria-hidden="true"
                            >
                                <span className="reader-tts-wave-bar" />
                                <span className="reader-tts-wave-bar" />
                                <span className="reader-tts-wave-bar" />
                            </span>
                        )}
                    </div>
                    <div className="hidden sm:block text-[0.625rem] font-mono opacity-65 truncate">
                        {statusSubtitle}
                    </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                    {!isFollowingAudio && returnToActiveAudio && (
                        <button
                            type="button"
                            onClick={returnToActiveAudio}
                            className="px-2 py-1 rounded-full bg-gold-tint hover:bg-gold-tint/80 border border-gold-edge text-[0.65625rem] font-mono font-bold text-gold-ink flex items-center gap-1 cursor-pointer transition-all shadow-2xs"
                            title="Return to audio"
                            aria-label="Return to audio"
                        >
                            <Headphones size={11} />
                            <span className="hidden sm:inline">Return to audio</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() =>
                            updateReaderSetting('ttsSpeed', nextTtsSpeed(playbackSpeed))
                        }
                        className="min-w-[3.25rem] px-2 py-1 rounded-xl bg-wash hover:bg-wash-strong border reader-ui-border text-[0.6875rem] font-mono font-bold tabular-nums transition-colors cursor-pointer"
                        title="Playback speed"
                        aria-label={`Playback speed, ${playbackSpeed}×`}
                    >
                        {playbackSpeed}×
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsAudioSettingsOpen((prev) => !prev)}
                        aria-expanded={isAudioSettingsOpen}
                        className={`p-2 sm:p-1.5 rounded-lg transition-colors cursor-pointer border ${
                            isAudioSettingsOpen
                                ? 'bg-gold-tint border-gold-edge text-gold-ink font-bold'
                                : 'hover:bg-wash border-transparent text-ink-500 hover:text-ink-800'
                        }`}
                        title="Jump to scene & audio controls"
                    >
                        <SlidersHorizontal size={14} />
                    </button>

                    <button
                        type="button"
                        onClick={stopTtsPlayback}
                        className="p-2 sm:p-1.5 rounded-lg hover:bg-wash text-ink-400 hover:text-ink-800 transition-colors cursor-pointer"
                        title="Close Audio Player"
                    >
                        <X size={14} />
                    </button>
                </div>
            </div>
    );
}
