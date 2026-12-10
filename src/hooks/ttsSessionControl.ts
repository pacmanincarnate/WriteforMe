/**
 * @module hooks/ttsSessionControl
 * Session lifecycle extracted from useTtsPlayback: prose-to-queue TTS
 * session start and voice switching.
 */

import type { Dispatch, SetStateAction } from 'react';
import { KOKORO_VOICES, STORAGE_KEYS } from '@/config';
import {
    chunkAudioDramaTurns,
    chunkAudioDramaTurnsLineByLine,
    chunkNovelProseForDrama3,
    chunkNovelProseForDrama3LineByLine,
    chunkProseForTts,
    getDeterministicVoiceSeed,
    parseAudioDramaScript,
    sceneAudioText
} from '@/domain/audio';
import { ensureAudioDramaVoicesRegistered } from '@/services/audio';
import { isMobileDevice } from '@/services/browser';
import {
    getTtsWindow,
    type ChangeTtsVoiceFn,
    type GetOrCreateTtsWorkerFn,
    type InitTtsEngineFn,
    type PrimeLookaheadBufferFn,
    type RequestChunkAudioFn,
    type ResolveLiveTtsTierFn,
    type SpeakChunkWithSpeechSynthesisFn,
    type StartTtsFromProseFn,
    type StartTtsSceneOverride,
    type TtsPlaybackSharedState,
    type TtsPlayingSceneLocation,
    type TtsResolvedSourceMeta
} from './ttsPlaybackTypes';
import type { AudioStoryRecord, SharedTtsQueueItem } from './useVoiceManagement';

export const createStartTtsFromProse = (
    shared: TtsPlaybackSharedState,
    siblings: {
        speakChunkWithSpeechSynthesis: SpeakChunkWithSpeechSynthesisFn;
        getOrCreateTtsWorker: GetOrCreateTtsWorkerFn;
        initTtsEngine: InitTtsEngineFn;
        resolveLiveTtsTier: ResolveLiveTtsTierFn;
        requestChunkAudio: RequestChunkAudioFn;
        primeLookaheadBuffer: PrimeLookaheadBufferFn;
    }
): StartTtsFromProseFn => {
    const {
        abortPendingTtsRequests, clearTtsWatchdog, currentMasterAudioBlobUrlRef, isPlayingMasterSceneMp3Ref,
        selectedScene, selectedSequence, setAudioDramaActiveEmotion, setAudioDramaActiveSpeaker,
        setIsAudioDramaModeActiveAndRef, setIsPlayingMasterSceneMp3, setStory, setTtsActiveDevice,
        setTtsCurrentChunkIndexAndRef, setTtsCurrentTime, setTtsDuration, setTtsError,
        setTtsIsMiniPlayerVisible, setTtsPlayingScene, setTtsQueueAndRef, setTtsResolvedSource,
        setTtsStatusAndRef, setTtsStatusMessage, showToastRef, stopAuditionPlayback,
        story, storyRef, ttsAudioRef, ttsAutoPlayNextRef,
        ttsCadenceTimerRef, ttsPendingRequestsRef, ttsPlayingSceneRef, ttsQueueRef,
        ttsResolvedSourceRef, ttsSessionIdRef, ttsStatusRef, ttsWorkerRef,
        unlockBrowserAudioElement, speakChunkWithSpeechSynthesis, getOrCreateTtsWorker, initTtsEngine,
        resolveLiveTtsTier, requestChunkAudio, primeLookaheadBuffer,
    } = { ...shared, ...siblings };
    const startTtsFromProse = async (
        proseText: string | Record<string, unknown>,
        startChunkIdx = 0,
        sceneOverride: StartTtsSceneOverride | null = null
    ): Promise<void> => {
        unlockBrowserAudioElement();
        stopAuditionPlayback();

        if (!proseText) {
            showToastRef.current(
                "This scene doesn't have any text written yet. Write or generate prose first to listen.",
                'info'
            );
            return;
        }
        let textToUse: unknown = proseText;
        if (typeof textToUse === 'object' && textToUse !== null) {
            const rec = textToUse as Record<string, unknown>;
            textToUse = rec.final || rec.draft || rec.text || rec.content || '';
        }
        if (typeof textToUse !== 'string' || !textToUse.trim()) {
            showToastRef.current(
                "This scene doesn't have any text written yet. Write or generate prose first to listen.",
                'info'
            );
            return;
        }

        const win = getTtsWindow();
        const targetSeq =
            typeof sceneOverride?.seqIdx === 'number'
                ? sceneOverride.seqIdx
                : (selectedSequence ?? 0);
        const targetSc =
            typeof sceneOverride?.sceneIdx === 'number'
                ? sceneOverride.sceneIdx
                : (selectedScene ?? 0);
        textToUse = sceneAudioText(storyRef.current || story || null, targetSeq, targetSc, textToUse);
        const myReqToken = ttsSessionIdRef.current + 1;
        ttsSessionIdRef.current = myReqToken;
        abortPendingTtsRequests();

        const resolved = sceneOverride?.resolvedTierInfo || (await resolveLiveTtsTier());
        if (myReqToken !== ttsSessionIdRef.current) return;

        if (sceneOverride?.isAutoAdvance && sceneOverride?.prevSourceMode === 'stored') {
            showToastRef.current(
                `Saved audio ended — continuing with live ${resolved.engineLabel} narration`,
                'info',
                { durationMs: 5500 }
            );
        } else if (
            resolved.demotedFrom !== null &&
            resolved.demotedFrom !== resolved.tier &&
            !sceneOverride?.suppressDemoteToast
        ) {
            showToastRef.current(
                `${resolved.demotedFromLabel} unavailable — using ${resolved.engineLabel}`,
                'info',
                { durationMs: 4500 }
            );
        }

        const currentStory = storyRef.current || story || null;
        const parsedDrama = parseAudioDramaScript(textToUse, {
            collapseNarrator: resolved.backend === 'breeze'
        }) as unknown as SharedTtsQueueItem[];
        const hasExplicitCharacterDialogue =
            parsedDrama &&
            parsedDrama.some((c) => c.speaker && c.speaker.toLowerCase() !== 'narrator');
        const isDrama =
            currentStory?.writing_mode === 'audio_drama' ||
            (hasExplicitCharacterDialogue && parsedDrama.length >= 2);
        const sceneSeed = getDeterministicVoiceSeed(`scene_${targetSeq}_${targetSc}`, currentStory);

        let chunks: SharedTtsQueueItem[];
        let turnsForVoiceRegistration: SharedTtsQueueItem[] = parsedDrama;
        if (isDrama && parsedDrama && parsedDrama.length > 0) {
            if (resolved.tier >= 3) {
                const rawTurns = parseAudioDramaScript(textToUse, {
                    raw: true,
                    collapseNarrator: false
                }) as unknown as SharedTtsQueueItem[];
                const baseTurns =
                    rawTurns && rawTurns.length > 0 ? rawTurns : parsedDrama;
                turnsForVoiceRegistration = baseTurns;
                chunks = (
                    resolved.tier === 3
                        ? chunkAudioDramaTurnsLineByLine(baseTurns as unknown as never[], {
                              sceneSeed
                          })
                        : chunkAudioDramaTurns(baseTurns as unknown as never[], {
                              maxSpeakersPerChunk: 4,
                              sceneSeed
                          })
                ) as unknown as SharedTtsQueueItem[];
            } else {
                chunks = parsedDrama;
            }
            setIsAudioDramaModeActiveAndRef(true);
        } else {
            if (resolved.tier === 4) {
                const chunker = win.chunkNovelProseForDrama3 || chunkNovelProseForDrama3;
                chunks = chunker(textToUse, { sceneSeed }) as unknown as SharedTtsQueueItem[];
                turnsForVoiceRegistration = chunks.flatMap((c) =>
                    Array.isArray(c.turns) ? (c.turns as SharedTtsQueueItem[]) : [c]
                );
            } else if (resolved.tier === 3) {
                chunks = chunkNovelProseForDrama3LineByLine(textToUse, {
                    sceneSeed
                }) as unknown as SharedTtsQueueItem[];
                turnsForVoiceRegistration = chunks.flatMap((c) =>
                    Array.isArray(c.turns) ? (c.turns as SharedTtsQueueItem[]) : [c]
                );
            } else if (resolved.tier === 2) {
                chunks = chunkProseForTts(textToUse).map((c) => ({
                    ...c,
                    speaker: 'Narrator',
                    spokenText: c.text
                }));
                turnsForVoiceRegistration = chunks;
            } else {
                chunks = chunkProseForTts(textToUse).map((c) => ({ ...c }));
            }
            setIsAudioDramaModeActiveAndRef(false);
        }

        if (!chunks || chunks.length === 0) return;

        chunks = chunks.map((c) => ({
            ...c,
            seqIdx: targetSeq,
            sceneIdx: targetSc,
            resolvedTier: resolved.tier,
            resolvedBackend: resolved.backend
        }));

        if (ttsCadenceTimerRef.current) {
            clearTimeout(ttsCadenceTimerRef.current);
            ttsCadenceTimerRef.current = null;
        }
        if (currentMasterAudioBlobUrlRef.current) {
            try {
                URL.revokeObjectURL(currentMasterAudioBlobUrlRef.current);
            } catch {
                // Ignore revoke failure
            }
            currentMasterAudioBlobUrlRef.current = null;
        }
        setIsPlayingMasterSceneMp3(false);
        isPlayingMasterSceneMp3Ref.current = false;
        if (ttsAudioRef.current) {
            ttsAudioRef.current.pause();
            if (!isMobileDevice()) {
                try {
                    ttsAudioRef.current.removeAttribute('src');
                } catch {
                    // Ignore removeAttribute failure
                }
            }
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
                    // Ignore revoke error
                }
            }
        });
        ttsPendingRequestsRef.current.clear();

        const sourceMeta: TtsResolvedSourceMeta = {
            mode: 'live',
            tier: resolved.tier,
            backend: resolved.backend,
            engineLabel: resolved.engineLabel,
            sceneKey: `${targetSeq}-${targetSc}`
        };
        ttsResolvedSourceRef.current = sourceMeta;
        setTtsResolvedSource(sourceMeta);

        const playingLoc: TtsPlayingSceneLocation = { seqIdx: targetSeq, sceneIdx: targetSc };
        ttsPlayingSceneRef.current = playingLoc;
        setTtsPlayingScene(playingLoc);

        const clampedStartIdx = Math.max(0, Math.min(chunks.length - 1, startChunkIdx || 0));
        setTtsQueueAndRef(chunks);
        setTtsCurrentChunkIndexAndRef(clampedStartIdx);
        setTtsCurrentTime(0);
        setTtsDuration(0);
        setTtsIsMiniPlayerVisible(true);
        setTtsError(null);

        if (isDrama || resolved.tier >= 2) {
            const latestForReg = storyRef.current || currentStory;
            if (latestForReg) {
                const registeredStory = ensureAudioDramaVoicesRegistered(
                    turnsForVoiceRegistration as unknown as never[],
                    latestForReg,
                    setStory as Dispatch<SetStateAction<AudioStoryRecord>>
                );
                if (registeredStory && storyRef.current === latestForReg) {
                    storyRef.current = registeredStory as AudioStoryRecord;
                }
            }
        }

        if (resolved.tier === 0) {
            setTtsStatusAndRef('playing');
            setTtsActiveDevice('system');
            setTtsStatusMessage('Using Device Voice');
            speakChunkWithSpeechSynthesis(clampedStartIdx);
            return;
        }

        const firstChunk = chunks[clampedStartIdx] || chunks[0];
        setAudioDramaActiveSpeaker(firstChunk?.speaker || null);
        setAudioDramaActiveEmotion(
            firstChunk?.engine === 'drama3_multi' && firstChunk?.turns
                ? `~${firstChunk.estimatedDurationSec || 60}s \u2022 ${firstChunk.turns.length} lines`
                : firstChunk?.emotion || null
        );
        setTtsActiveDevice(resolved.backend);
        setTtsStatusAndRef('generating');
        ttsAutoPlayNextRef.current = true;

        if (resolved.tier === 1) {
            if (!isDrama && isMobileDevice() && !win._ellipsisTtsMobileWarned) {
                win._ellipsisTtsMobileWarned = true;
                showToastRef.current(
                    'Kokoro TTS uses an ~85MB neural model. Fast Wi-Fi recommended on mobile.',
                    'info'
                );
            }
            getOrCreateTtsWorker();
            if (!isDrama) {
                if (!win._ellipsisKokoroModelReady && ttsStatusRef.current !== 'ready') {
                    setTtsStatusMessage('Initializing neural voice...');
                    void initTtsEngine();
                } else {
                    setTtsStatusMessage('Synthesizing audio...');
                    requestChunkAudio(clampedStartIdx, chunks);
                    primeLookaheadBuffer(clampedStartIdx, chunks);
                }
                return;
            }
        }

        requestChunkAudio(clampedStartIdx, chunks);
    };

    return startTtsFromProse;
};

export const createChangeTtsVoice = (
    shared: TtsPlaybackSharedState,
    siblings: {
        speakChunkWithSpeechSynthesis: SpeakChunkWithSpeechSynthesisFn;
        primeLookaheadBuffer: PrimeLookaheadBufferFn;
    }
): ChangeTtsVoiceFn => {
    const {
        clearTtsWatchdog, setTtsActiveDevice, setTtsQueueAndRef, showToastRef,
        ttsAudioRef, ttsCurrentChunkIndexRef, ttsPendingRequestsRef, ttsQueueRef,
        ttsStatusRef, ttsWorkerRef, updateReaderSetting, speakChunkWithSpeechSynthesis,
        primeLookaheadBuffer,
    } = { ...shared, ...siblings };
    const changeTtsVoice = (newVoiceId: string) => {
        updateReaderSetting('ttsVoice', newVoiceId);
        const voiceObj = KOKORO_VOICES.find((v) => v.id === newVoiceId) || KOKORO_VOICES[0];
        showToastRef.current(`Voice set to ${voiceObj.shortName || voiceObj.name}`);

        if (
            newVoiceId !== 'system_native' &&
            typeof window !== 'undefined' &&
            window.localStorage
        ) {
            window.localStorage.setItem(STORAGE_KEYS.kokoroOptIn, 'true');
        }

        clearTtsWatchdog();
        if (newVoiceId === 'system_native') {
            if (ttsAudioRef.current) ttsAudioRef.current.pause();
            if (ttsWorkerRef.current) {
                try {
                    ttsWorkerRef.current.postMessage({ type: 'clear' });
                } catch {
                    // Ignore worker clear failure
                }
            }
            ttsPendingRequestsRef.current.clear();
            setTtsActiveDevice('system');
            if (ttsStatusRef.current === 'playing') {
                speakChunkWithSpeechSynthesis(ttsCurrentChunkIndexRef.current);
            }
            return;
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
        ttsPendingRequestsRef.current.clear();

        setTtsQueueAndRef((prev) => {
            if (!prev || prev.length === 0) return prev;
            return prev.map((chunk, idx) => {
                if (
                    idx === ttsCurrentChunkIndexRef.current &&
                    ttsStatusRef.current === 'playing'
                ) {
                    return chunk;
                }
                if (chunk.audioUrl) {
                    try {
                        URL.revokeObjectURL(chunk.audioUrl);
                    } catch {
                        // Ignore revoke failure
                    }
                }
                return {
                    ...chunk,
                    status: 'idle',
                    audioUrl: undefined,
                    duration: 0
                };
            });
        });

        setTimeout(() => {
            if (
                ttsQueueRef.current &&
                ttsQueueRef.current.length > 0 &&
                !isMobileDevice()
            ) {
                primeLookaheadBuffer(ttsCurrentChunkIndexRef.current);
            }
        }, 50);
    };

    return changeTtsVoice;
};
