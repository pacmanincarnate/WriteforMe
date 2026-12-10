/**
 * @module hooks/ttsPlaybackFlow
 * Playback-flow control extracted from useTtsPlayback: play/pause toggling
 * and scene-to-scene audio advancement.
 */

import { SILENT_WAV_DATA_URI } from '@/config';
import {
    type AdvanceToNextAudioSceneFn,
    type PlayAudioChunkFn,
    type SpeakChunkWithSpeechSynthesisFn,
    type StopTtsPlaybackFn,
    type ToggleTtsPlayPauseFn,
    type TtsPlaybackSharedState
} from './ttsPlaybackTypes';
import type { FlatReaderSceneItem } from './useReaderController';

export const createToggleTtsPlayPause = (
    shared: TtsPlaybackSharedState,
    siblings: {
        speakChunkWithSpeechSynthesis: SpeakChunkWithSpeechSynthesisFn;
        playAudioChunk: PlayAudioChunkFn;
        stopTtsPlayback: StopTtsPlaybackFn;
    }
): ToggleTtsPlayPauseFn => {
    const {
        isAuditioningVoice, isPlayingMasterSceneMp3Ref, playSceneAudioFnRef, readerSettingsRef,
        selectedScene, selectedSequence, setTtsError, setTtsStatusAndRef,
        showToastRef, stopAuditionPlayback, ttsAudioRef, ttsAutoPlayNextRef,
        ttsCadenceTimerRef, ttsCurrentChunkIndexRef, ttsQueueRef, ttsResolvedSourceRef,
        ttsStatus, unlockBrowserAudioElement, viewRef, visibleScrollSceneRef,
        speakChunkWithSpeechSynthesis, playAudioChunk, stopTtsPlayback,
    } = { ...shared, ...siblings };
    const toggleTtsPlayPause = (proseOverride: string | null = null) => {
        unlockBrowserAudioElement();

        if (isAuditioningVoice) {
            stopAuditionPlayback();
            stopTtsPlayback();
            return;
        }

        if (ttsStatus === 'playing') {
            if (ttsCadenceTimerRef.current) {
                clearTimeout(ttsCadenceTimerRef.current);
                ttsCadenceTimerRef.current = null;
            }
            ttsAutoPlayNextRef.current = false;
            if (
                ttsResolvedSourceRef.current?.backend === 'system' &&
                typeof window !== 'undefined' &&
                'speechSynthesis' in window
            ) {
                try {
                    window.speechSynthesis.pause();
                } catch {
                    // Ignore pause errors
                }
            }
            if (ttsAudioRef.current) ttsAudioRef.current.pause();
            setTtsStatusAndRef('paused');
            return;
        }

        if (ttsStatus === 'paused') {
            if (
                ttsResolvedSourceRef.current?.backend === 'system' &&
                typeof window !== 'undefined' &&
                'speechSynthesis' in window
            ) {
                try {
                    if (window.speechSynthesis.paused) {
                        window.speechSynthesis.resume();
                        setTtsStatusAndRef('playing');
                        return;
                    }
                } catch {
                    // Fallback below
                }
                speakChunkWithSpeechSynthesis(ttsCurrentChunkIndexRef.current);
                return;
            }

            const audioEl = ttsAudioRef.current;
            if (isPlayingMasterSceneMp3Ref.current && audioEl) {
                audioEl
                    .play()
                    .then(() => {
                        setTtsStatusAndRef('playing');
                    })
                    .catch(() => {});
                return;
            }

            const canResumeCurrentAudio =
                audioEl &&
                audioEl.src &&
                audioEl.src !== SILENT_WAV_DATA_URI &&
                !audioEl.ended &&
                audioEl.currentTime > 0 &&
                (!audioEl.duration || audioEl.currentTime < audioEl.duration);

            if (canResumeCurrentAudio) {
                audioEl
                    .play()
                    .then(() => {
                        setTtsStatusAndRef('playing');
                    })
                    .catch(() => {
                        playAudioChunk(ttsCurrentChunkIndexRef.current);
                    });
            } else {
                playAudioChunk(ttsCurrentChunkIndexRef.current);
            }
            return;
        }

        if (
            ttsStatus === 'error' &&
            ttsQueueRef.current &&
            ttsQueueRef.current.length > 0 &&
            !proseOverride
        ) {
            setTtsError(null);
            playAudioChunk(ttsCurrentChunkIndexRef.current);
            return;
        }

        if (
            ttsStatus === 'loading-library' ||
            ttsStatus === 'loading-model' ||
            ttsStatus === 'generating'
        ) {
            stopTtsPlayback();
            showToastRef.current('Playback canceled');
            return;
        }

        let targetSeq = selectedSequence ?? 0;
        let targetSc = selectedScene ?? 0;
        if (
            viewRef.current === 'reader' &&
            readerSettingsRef.current?.readingMode === 'scroll' &&
            visibleScrollSceneRef.current
        ) {
            targetSeq = visibleScrollSceneRef.current.seqIdx ?? targetSeq;
            targetSc = visibleScrollSceneRef.current.sceneIdx ?? targetSc;
        }
        void playSceneAudioFnRef.current(targetSeq, targetSc, { autoplay: true, follow: true });
    };

    return toggleTtsPlayPause;
};

export const createAdvanceToNextAudioScene = (shared: TtsPlaybackSharedState): AdvanceToNextAudioSceneFn => {
    const {
        availableSceneAudioMapRef, flatStoryScenesRef, getSceneProseText, isFollowingAudioRef,
        isPlayingMasterSceneMp3Ref, playSceneAudioFnRef, setAudioDramaActiveEmotion, setAudioDramaActiveSpeaker,
        setIsPlayingMasterSceneMp3, setTtsCurrentTime, setTtsStatusAndRef, setTtsStatusMessage,
        story, storyRef, ttsCadenceTimerRef,
    } = shared;
    const advanceToNextAudioScene = (
        fromSeq: number,
        fromScene: number,
        prevSourceMode: string | null = null
    ) => {
        const flatList = flatStoryScenesRef.current || [];
        const audioMap = availableSceneAudioMapRef.current || {};
        const currentStory = storyRef.current || story || null;
        const curIdx = flatList.findIndex(
            (s) => s.seqIdx === Number(fromSeq) && s.sceneIdx === Number(fromScene)
        );

        let nextFlatItem: FlatReaderSceneItem | null = null;
        if (curIdx >= 0) {
            for (let i = curIdx + 1; i < flatList.length; i++) {
                const it = flatList[i];
                const nextId = `${it.seqIdx}-${it.sceneIdx}`;
                if (getSceneProseText(currentStory, it.seqIdx, it.sceneIdx) || audioMap[nextId]) {
                    nextFlatItem = it;
                    break;
                }
            }
        }

        if (nextFlatItem) {
            setTtsStatusMessage(
                `Next: Scene ${nextFlatItem.seqIdx + 1}.${nextFlatItem.sceneIdx + 1}...`
            );
            if (ttsCadenceTimerRef.current) clearTimeout(ttsCadenceTimerRef.current);
            ttsCadenceTimerRef.current = setTimeout(() => {
                ttsCadenceTimerRef.current = null;
                if (nextFlatItem) {
                    void playSceneAudioFnRef.current(
                        nextFlatItem.seqIdx,
                        nextFlatItem.sceneIdx,
                        {
                            autoplay: true,
                            follow: isFollowingAudioRef.current,
                            isAutoAdvance: true,
                            prevSourceMode
                        }
                    );
                }
            }, 1200);
        } else {
            setIsPlayingMasterSceneMp3(false);
            isPlayingMasterSceneMp3Ref.current = false;
            setTtsStatusAndRef('ready');
            setTtsStatusMessage('Finished listening');
            setTtsCurrentTime(0);
            setAudioDramaActiveSpeaker(null);
            setAudioDramaActiveEmotion(null);
        }
    };

    return advanceToNextAudioScene;
};
