/**
 * @module hooks/useTtsPlaybackState
 * Sub-hook region A: latest-value mirrors, playback state, and sync/timer
 * effects (hook positions 1-39), extracted verbatim from useTtsPlayback.
 */

import { useEffect, useRef, useState } from 'react';
import type { HumanReadableTtsError } from '@/domain/audio';
import {
    type TtsPlayingSceneLocation,
    type TtsResolvedSourceMeta,
    type UseTtsPlaybackParams
} from './ttsPlaybackTypes';
import type { SharedTtsQueueItem } from './useVoiceManagement';

type UseTtsPlaybackStateParams = Pick<
    UseTtsPlaybackParams,
    'showToast' | 'getLlmKeys' | 'isAuditioningVoice' | 'ttsStatusRef'
>;

export function useTtsPlaybackState(params: UseTtsPlaybackStateParams) {
    const { showToast, getLlmKeys, isAuditioningVoice, ttsStatusRef } = params;

    const showToastRef = useRef(showToast);
    showToastRef.current = showToast;
    const getLlmKeysRef = useRef(getLlmKeys);
    getLlmKeysRef.current = getLlmKeys;

    const [audioDramaActiveSpeaker, setAudioDramaActiveSpeaker] = useState<string | null>(null);
    const [audioDramaActiveEmotion, setAudioDramaActiveEmotion] = useState<string | null>(null);
    const [isAudioDramaModeActive, setIsAudioDramaModeActive] = useState(false);

    const [audioPlaybackScope, setAudioPlaybackScope] = useState('story');
    const audioPlaybackScopeRef = useRef('story');
    useEffect(() => {
        audioPlaybackScopeRef.current = audioPlaybackScope;
    }, [audioPlaybackScope]);

    const [isPlayingMasterSceneMp3, setIsPlayingMasterSceneMp3] = useState(false);
    const isPlayingMasterSceneMp3Ref = useRef(false);
    useEffect(() => {
        isPlayingMasterSceneMp3Ref.current = isPlayingMasterSceneMp3;
    }, [isPlayingMasterSceneMp3]);
    const currentMasterAudioBlobUrlRef = useRef<string | null>(null);

    const [ttsPlayingScene, setTtsPlayingScene] = useState<TtsPlayingSceneLocation | null>(null);
    const [ttsResolvedSource, setTtsResolvedSource] = useState<TtsResolvedSourceMeta | null>(null);
    const ttsResolvedSourceRef = useRef<TtsResolvedSourceMeta | null>(null);

    const [ttsStatus, setTtsStatus] = useState('idle');
    const isTtsBusyOrPlaying =
        ttsStatus === 'playing' ||
        ttsStatus === 'generating' ||
        ttsStatus === 'loading-library' ||
        ttsStatus === 'loading-model' ||
        ttsStatus === 'initializing-hardware';
    const isAnyAudioPlaying = isTtsBusyOrPlaying || isAuditioningVoice;

    const [ttsProgress, setTtsProgress] = useState(0);
    const [ttsStatusMessage, setTtsStatusMessage] = useState('');
    const [ttsActiveDevice, setTtsActiveDevice] = useState<string | null>(null);
    const [ttsError, setTtsError] = useState<string | HumanReadableTtsError | null>(null);
    const [ttsIsMiniPlayerVisible, setTtsIsMiniPlayerVisible] = useState(false);
    const [ttsQueue, setTtsQueue] = useState<SharedTtsQueueItem[]>([]);
    const [ttsCurrentChunkIndex, setTtsCurrentChunkIndex] = useState(0);
    const [ttsCurrentTime, setTtsCurrentTime] = useState(0);
    const [ttsDuration, setTtsDuration] = useState(0);
    const [ttsGeneratingElapsedSec, setTtsGeneratingElapsedSec] = useState(0);

    const ttsCurrentChunkIndexRef = useRef(0);
    const isAudioDramaModeActiveRef = useRef(false);
    const ttsPendingRequestsRef = useRef(new Set<number>());
    const ttsAbortControllersRef = useRef(new Map<number, AbortController>());
    const ttsSessionIdRef = useRef(0);
    const ttsAutoPlayNextRef = useRef(false);
    const ttsWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const ttsAwaitedChunkRef = useRef<number | null>(null);
    const ttsCadenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        ttsCurrentChunkIndexRef.current = ttsCurrentChunkIndex;
    }, [ttsCurrentChunkIndex]);
    useEffect(() => {
        ttsStatusRef.current = ttsStatus;
    }, [ttsStatus, ttsStatusRef]);
    useEffect(() => {
        isAudioDramaModeActiveRef.current = isAudioDramaModeActive;
    }, [isAudioDramaModeActive]);

    useEffect(() => {
        if (ttsStatus !== 'generating') {
            setTtsGeneratingElapsedSec(0);
            return;
        }
        setTtsGeneratingElapsedSec(0);
        const interval = setInterval(() => {
            setTtsGeneratingElapsedSec((prev) => prev + 1);
        }, 1000);
        return () => clearInterval(interval);
    }, [ttsStatus, ttsCurrentChunkIndex]);

    return {
        showToastRef,
        getLlmKeysRef,
        audioDramaActiveSpeaker,
        setAudioDramaActiveSpeaker,
        audioDramaActiveEmotion,
        setAudioDramaActiveEmotion,
        isAudioDramaModeActive,
        setIsAudioDramaModeActive,
        audioPlaybackScope,
        setAudioPlaybackScope,
        audioPlaybackScopeRef,
        isPlayingMasterSceneMp3,
        setIsPlayingMasterSceneMp3,
        isPlayingMasterSceneMp3Ref,
        currentMasterAudioBlobUrlRef,
        ttsPlayingScene,
        setTtsPlayingScene,
        ttsResolvedSource,
        setTtsResolvedSource,
        ttsResolvedSourceRef,
        ttsStatus,
        setTtsStatus,
        isTtsBusyOrPlaying,
        isAnyAudioPlaying,
        ttsProgress,
        setTtsProgress,
        ttsStatusMessage,
        setTtsStatusMessage,
        ttsActiveDevice,
        setTtsActiveDevice,
        ttsError,
        setTtsError,
        ttsIsMiniPlayerVisible,
        setTtsIsMiniPlayerVisible,
        ttsQueue,
        setTtsQueue,
        ttsCurrentChunkIndex,
        setTtsCurrentChunkIndex,
        ttsCurrentTime,
        setTtsCurrentTime,
        ttsDuration,
        setTtsDuration,
        ttsGeneratingElapsedSec,
        setTtsGeneratingElapsedSec,
        ttsCurrentChunkIndexRef,
        isAudioDramaModeActiveRef,
        ttsPendingRequestsRef,
        ttsAbortControllersRef,
        ttsSessionIdRef,
        ttsAutoPlayNextRef,
        ttsWatchdogRef,
        ttsAwaitedChunkRef,
        ttsCadenceTimerRef,
    };
}
