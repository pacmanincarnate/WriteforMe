/**
 * @module hooks/ttsSceneAudio
 * Scene-audio entry extracted from useTtsPlayback: stored-vs-live scene
 * playback with cue timelines, scene skipping, and stored/live dispatch.
 */

import { SILENT_WAV_DATA_URI } from '@/config';
import { buildEstimatedCueTimeline } from '@/domain/audio';
import { audioStore } from '@/services/storage';
import {
    getTtsWindow,
    type AdvanceToNextAudioSceneFn,
    type PlaySceneAudioFn,
    type PlaySceneAudioOptions,
    type PlayStoredOrLiveSceneAudioFn,
    type SkipAudioSceneFn,
    type StartTtsFromProseFn,
    type TtsPlaybackSharedState,
    type TtsPlayingSceneLocation,
    type TtsResolvedSourceMeta
} from './ttsPlaybackTypes';
import type { SharedTtsQueueItem } from './useVoiceManagement';

export const createPlaySceneAudio = (
    shared: TtsPlaybackSharedState,
    siblings: {
        startTtsFromProse: StartTtsFromProseFn;
        advanceToNextAudioScene: AdvanceToNextAudioSceneFn;
    }
): PlaySceneAudioFn => {
    const {
        abortPendingTtsRequests, audioDramaSettings, audioDramaSettingsRef, clearTtsWatchdog,
        currentMasterAudioBlobUrlRef, getSceneProseText, isFollowingAudioRef, isPlayingMasterSceneMp3Ref,
        isStoredSceneAudioFresh, jumpToReaderScene, readerSettingsRef, selectedScene,
        selectedSequence, setAudioDramaActiveEmotion, setAudioDramaActiveSpeaker, setIsAudioDramaModeActiveAndRef,
        setIsFollowingAudio, setIsPlayingMasterSceneMp3, setTtsCurrentChunkIndexAndRef, setTtsCurrentTime,
        setTtsDuration, setTtsError, setTtsIsMiniPlayerVisible, setTtsPlayingScene,
        setTtsQueueAndRef, setTtsResolvedSource, setTtsStatusAndRef, setTtsStatusMessage,
        showToastRef, stopAuditionPlayback, story, storyRef,
        ttsAudioRef, ttsCadenceTimerRef, ttsCurrentChunkIndexRef, ttsPendingRequestsRef,
        ttsPlayingSceneRef, ttsQueueRef, ttsResolvedSourceRef, ttsSessionIdRef,
        ttsWorkerRef, unlockBrowserAudioElement, viewRef, startTtsFromProse,
        advanceToNextAudioScene,
    } = { ...shared, ...siblings };
    const playSceneAudio = async (
        targetSeq: number | null = selectedSequence,
        targetScene: number | null = selectedScene,
        opts: PlaySceneAudioOptions = {}
    ): Promise<void> => {
        stopAuditionPlayback();
        const sSeq = Number(targetSeq ?? 0);
        const sSc = Number(targetScene ?? 0);
        const sId = `${sSeq}-${sSc}`;
        const follow = opts?.follow !== false;
        const autoplay = opts?.autoplay !== false;

        if (ttsCadenceTimerRef.current) {
            clearTimeout(ttsCadenceTimerRef.current);
            ttsCadenceTimerRef.current = null;
        }

        unlockBrowserAudioElement();

        const myPlaySession = ttsSessionIdRef.current + 1;
        ttsSessionIdRef.current = myPlaySession;
        abortPendingTtsRequests();

        const nextLoc: TtsPlayingSceneLocation = { seqIdx: sSeq, sceneIdx: sSc };
        ttsPlayingSceneRef.current = nextLoc;
        setTtsPlayingScene(nextLoc);

        if (follow) {
            isFollowingAudioRef.current = true;
            setIsFollowingAudio(true);
            if (
                viewRef.current === 'reader' &&
                (sSeq !== selectedSequence || sSc !== selectedScene)
            ) {
                jumpToReaderScene(sSeq, sSc, 'next', true);
            }
        }

        const win = getTtsWindow();
        const activeAudioStore = win.audioStore || audioStore;
        const currentStory = storyRef.current || story || null;
        const liveProseForCheck = getSceneProseText(currentStory, sSeq, sSc);
        let storedRecord = null;
        try {
            if (activeAudioStore && currentStory?.id) {
                const candidateRecord = await activeAudioStore.getSceneAudio(
                    currentStory.id,
                    sSeq,
                    sSc
                );
                if (candidateRecord && candidateRecord.blob) {
                    const freshness = isStoredSceneAudioFresh(
                        candidateRecord,
                        liveProseForCheck,
                        currentStory,
                        audioDramaSettingsRef.current || audioDramaSettings
                    );
                    if (freshness.fresh) {
                        storedRecord = candidateRecord;
                    } else {
                        console.log(
                            `[Audio Playback] Bypassing stale stored scene audio for Scene ${sSeq + 1}.${sSc + 1} (reason: ${freshness.reason}); synthesizing with updated voice/prose.`
                        );
                    }
                }
            }
        } catch (e) {
            console.warn('Failed to check AudioStore for scene audio:', e);
        }
        if (myPlaySession !== ttsSessionIdRef.current) return;

        if (storedRecord && storedRecord.blob) {
            if (opts?.isAutoAdvance && opts?.prevSourceMode === 'live') {
                showToastRef.current(
                    `Switched back to saved audio for Scene ${sSeq + 1}.${sSc + 1}`,
                    'info',
                    { durationMs: 4500 }
                );
            }

            if (currentMasterAudioBlobUrlRef.current) {
                try {
                    URL.revokeObjectURL(currentMasterAudioBlobUrlRef.current);
                } catch {
                    // Ignore revoke failure
                }
                currentMasterAudioBlobUrlRef.current = null;
            }
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                try {
                    window.speechSynthesis.cancel();
                } catch {
                    // Ignore cancel failure
                }
            }
            if (ttsWorkerRef.current) {
                try {
                    ttsWorkerRef.current.postMessage({ type: 'clear' });
                } catch {
                    // Ignore worker clear failure
                }
            }
            clearTtsWatchdog();
            ttsQueueRef.current.forEach((c) => {
                if (c.audioUrl) {
                    try {
                        URL.revokeObjectURL(c.audioUrl);
                    } catch {
                        // Ignore revoke failure
                    }
                }
            });
            ttsPendingRequestsRef.current.clear();

            const proseText = getSceneProseText(currentStory, sSeq, sSc);
            const isDramaStory = currentStory?.writing_mode === 'audio_drama';
            let timelineWasEstimated = !(
                Array.isArray(storedRecord.cueTimeline) && storedRecord.cueTimeline.length > 0
            );
            const cueBuilder = win.buildEstimatedCueTimeline || buildEstimatedCueTimeline;
            const rawTimeline = timelineWasEstimated
                ? cueBuilder(proseText, storedRecord.durationSec || 60, isDramaStory)
                : (storedRecord.cueTimeline as Array<Record<string, unknown>>);

            const cueQueue: SharedTtsQueueItem[] = (rawTimeline || []).map((cue) => ({
                ...cue,
                seqIdx: sSeq,
                sceneIdx: sSc,
                engine: 'stored_mp3',
                speaker: typeof cue.speaker === 'string' ? cue.speaker : undefined
            }));

            setIsPlayingMasterSceneMp3(true);
            isPlayingMasterSceneMp3Ref.current = true;
            setIsAudioDramaModeActiveAndRef(isDramaStory);

            const srcMeta: TtsResolvedSourceMeta = {
                mode: 'stored',
                tier: null,
                backend: 'stored_mp3',
                engineLabel: 'Saved Audio',
                sceneKey: sId
            };
            ttsResolvedSourceRef.current = srcMeta;
            setTtsResolvedSource(srcMeta);

            setTtsQueueAndRef(cueQueue);
            setTtsCurrentChunkIndexAndRef(0);
            setTtsCurrentTime(0);
            setTtsDuration(storedRecord.durationSec || 0);
            setTtsIsMiniPlayerVisible(true);
            setTtsError(null);
            setTtsStatusMessage('');
            setAudioDramaActiveSpeaker(null);
            setAudioDramaActiveEmotion(null);

            const blobUrl = URL.createObjectURL(storedRecord.blob);
            currentMasterAudioBlobUrlRef.current = blobUrl;

            let audio = ttsAudioRef.current;
            if (!audio) {
                audio = new Audio();
                audio.preload = 'auto';
                ttsAudioRef.current = audio;
            }

            audio.loop = false;
            const activeSpeed =
                readerSettingsRef.current?.ttsSpeed || win._ellipsisTtsPlaybackRate || 1.0;
            audio.playbackRate = Number(activeSpeed) || 1.0;
            audio.src = blobUrl;

            audio.onloadedmetadata = () => {
                if (myPlaySession !== ttsSessionIdRef.current) return;
                if (Number.isFinite(audio.duration) && audio.duration > 0) {
                    setTtsDuration(audio.duration);
                    if (
                        timelineWasEstimated &&
                        Array.isArray(ttsQueueRef.current) &&
                        ttsQueueRef.current.length > 0
                    ) {
                        timelineWasEstimated = false;
                        const estTotal =
                            ttsQueueRef.current[ttsQueueRef.current.length - 1]?.endSec || 60;
                        if (estTotal > 0) {
                            const scale = audio.duration / estTotal;
                            const rescaled = ttsQueueRef.current.map((item) => ({
                                ...item,
                                startSec: Number(((item.startSec || 0) * scale).toFixed(2)),
                                endSec: Number(((item.endSec || 0) * scale).toFixed(2))
                            }));
                            setTtsQueueAndRef(rescaled);
                        }
                    }
                }
            };

            audio.ontimeupdate = () => {
                if (myPlaySession !== ttsSessionIdRef.current) return;
                const t = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
                setTtsCurrentTime(t);
                if (Number.isFinite(audio.duration) && audio.duration > 0) {
                    setTtsDuration(audio.duration);
                }
                const q = ttsQueueRef.current;
                if (q && q.length > 0 && q[0]?.startSec !== undefined) {
                    let lo = 0;
                    let hi = q.length - 1;
                    let best = 0;
                    while (lo <= hi) {
                        const mid = (lo + hi) >> 1;
                        if ((q[mid].startSec ?? 0) <= t + 0.05) {
                            best = mid;
                            lo = mid + 1;
                        } else {
                            hi = mid - 1;
                        }
                    }
                    if (best !== ttsCurrentChunkIndexRef.current) {
                        setTtsCurrentChunkIndexAndRef(best);
                    }
                }
            };

            audio.onended = () => {
                if (myPlaySession !== ttsSessionIdRef.current) return;
                if (currentMasterAudioBlobUrlRef.current) {
                    try {
                        URL.revokeObjectURL(currentMasterAudioBlobUrlRef.current);
                    } catch {
                        // Ignore revoke failure
                    }
                    currentMasterAudioBlobUrlRef.current = null;
                }
                advanceToNextAudioScene(sSeq, sSc, 'stored');
            };

            audio.onerror = (e) => {
                if (myPlaySession !== ttsSessionIdRef.current) return;
                if (
                    !audio.src ||
                    audio.src === 'about:blank' ||
                    audio.src === window.location.href ||
                    audio.src === SILENT_WAV_DATA_URI
                ) {
                    return;
                }
                console.error(
                    'Master MP3 playback error:',
                    JSON.stringify({
                        code: audio.error?.code,
                        message: audio.error?.message,
                        readyState: audio.readyState,
                        networkState: audio.networkState
                    }),
                    e
                );
                setIsPlayingMasterSceneMp3(false);
                isPlayingMasterSceneMp3Ref.current = false;
                setTtsStatusAndRef('error');
                setTtsError({
                    type: 'PLAYBACK_ERROR',
                    title: 'Playback Error',
                    message: 'Failed to play saved scene audio.',
                    suggestedAction: 'skip_line',
                    actionLabel: 'Skip',
                    secondaryAction: 'close',
                    secondaryLabel: 'Close',
                    allowSettings: false
                });
            };

            if (autoplay) {
                setTtsStatusAndRef('playing');
                audio
                    .play()
                    .then(() => {
                        win._ellipsisAudioUnlocked = true;
                        if (myPlaySession === ttsSessionIdRef.current) {
                            setTtsStatusAndRef('playing');
                        }
                    })
                    .catch((err: unknown) => {
                        console.warn('audio.play() paused/interrupted:', err);
                        if (myPlaySession === ttsSessionIdRef.current) {
                            setTtsStatusAndRef('paused');
                        }
                    });
            } else {
                setTtsStatusAndRef('paused');
            }
            return;
        }

        setIsPlayingMasterSceneMp3(false);
        isPlayingMasterSceneMp3Ref.current = false;
        const proseText = getSceneProseText(currentStory, sSeq, sSc);
        if (proseText) {
            await startTtsFromProse(proseText, 0, {
                seqIdx: sSeq,
                sceneIdx: sSc,
                isAutoAdvance: Boolean(opts?.isAutoAdvance),
                prevSourceMode: opts?.prevSourceMode || null
            });
        } else if (opts?.isAutoAdvance) {
            advanceToNextAudioScene(sSeq, sSc, opts?.prevSourceMode || null);
        } else {
            showToastRef.current('No audio or drafted prose found for this scene.', 'warning');
        }
    };

    return playSceneAudio;
};

export const createSkipAudioScene = (
    shared: TtsPlaybackSharedState,
    siblings: {
        playSceneAudio: PlaySceneAudioFn;
    }
): SkipAudioSceneFn => {
    const {
        availableSceneAudioMapRef, flatStoryScenesRef, getSceneProseText, selectedScene,
        selectedSequence, story, storyRef, ttsPlayingSceneRef,
        playSceneAudio,
    } = { ...shared, ...siblings };
    const skipAudioScene = (delta: number) => {
        const currentStory = storyRef.current || story || null;
        const audioMap = availableSceneAudioMapRef.current || {};
        const playable = (flatStoryScenesRef.current || []).filter((sc) =>
            Boolean(
                getSceneProseText(currentStory, sc.seqIdx, sc.sceneIdx) ||
                    audioMap[`${sc.seqIdx}-${sc.sceneIdx}`]
            )
        );
        if (!playable.length) return;
        const activeLoc = ttsPlayingSceneRef.current || {
            seqIdx: selectedSequence ?? 0,
            sceneIdx: selectedScene ?? 0
        };
        let baseIdx = playable.findIndex(
            (sc) =>
                sc.seqIdx === Number(activeLoc.seqIdx) && sc.sceneIdx === Number(activeLoc.sceneIdx)
        );
        if (baseIdx < 0) baseIdx = 0;
        const target = playable[baseIdx + delta];
        if (!target) return;
        void playSceneAudio(target.seqIdx, target.sceneIdx, { autoplay: true, follow: true });
    };

    return skipAudioScene;
};

export const createPlayStoredOrLiveSceneAudio = (
    shared: TtsPlaybackSharedState,
    siblings: {
        playSceneAudio: PlaySceneAudioFn;
    }
): PlayStoredOrLiveSceneAudioFn => {
    const {
        enterReaderMode, selectedScene, selectedSequence, playSceneAudio,
    } = { ...shared, ...siblings };
    const playStoredOrLiveSceneAudio = async (
        targetSeq: number | null = selectedSequence,
        targetScene: number | null = selectedScene,
        scopeOrOpts: PlaySceneAudioOptions | null = null
    ): Promise<void> => {
        const opts = scopeOrOpts && typeof scopeOrOpts === 'object' ? scopeOrOpts : {};
        if (opts.enterReader) {
            enterReaderMode(Number(targetSeq ?? 0), Number(targetScene ?? 0));
        }
        return playSceneAudio(Number(targetSeq ?? 0), Number(targetScene ?? 0), {
            autoplay: opts.autoplay !== false,
            follow: opts.follow !== false
        });
    };

    return playStoredOrLiveSceneAudio;
};
