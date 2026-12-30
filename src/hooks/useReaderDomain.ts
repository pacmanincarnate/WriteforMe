/**
 * @module hooks/useReaderDomain
 * Phase 7 composer: the e-book reader slice.
 *
 * Owns `useReaderController` (reader settings, progress storage, chapter
 * model, navigation, HUD, touch gestures, fullscreen). Selection, view and
 * toast surface are re-read from the UI store; audio-coupled refs arrive as params from the
 * shell domain.
 */

import type { MutableRefObject } from 'react';
import { useUiStore } from '@/stores';
import type { Story } from '@/types';
import { useReaderController } from './useReaderController';

export interface UseReaderDomainParams {
    story: Story;
    activeStoryId: string;
    theme: string;
    ttsStatusRef: MutableRefObject<string>;
    ttsPlayingSceneRef: MutableRefObject<{ seqIdx: number; sceneIdx: number } | null>;
    setIsFollowingAudio: (following: boolean) => void;
    isFollowingAudioRef: MutableRefObject<boolean>;
    setReturnToAudioNonce: (next: number | ((prev: number) => number)) => void;
}

export function useReaderDomain(params: UseReaderDomainParams) {
    const selectedSequence = useUiStore(s => s.selectedSequence);
    const setSelectedSequence = useUiStore(s => s.setSelectedSequence);
    const selectedScene = useUiStore(s => s.selectedScene);
    const setSelectedScene = useUiStore(s => s.setSelectedScene);
    const view = useUiStore(s => s.view);
    const setView = useUiStore(s => s.setView);
    const setIsSidebarOpen = useUiStore(s => s.setIsSidebarOpen);
    const showToast = useUiStore(s => s.showToast);

    return useReaderController({
        activeStoryId: params.activeStoryId,
        story: params.story,
        selectedSequence,
        setSelectedSequence,
        selectedScene,
        setSelectedScene,
        view,
        setView,
        theme: params.theme,
        setIsSidebarOpen,
        showToast,
        ttsStatusRef: params.ttsStatusRef,
        ttsPlayingSceneRef: params.ttsPlayingSceneRef,
        setIsFollowingAudio: params.setIsFollowingAudio,
        isFollowingAudioRef: params.isFollowingAudioRef,
        setReturnToAudioNonce: params.setReturnToAudioNonce
    });
}

export type UseReaderDomainResult = ReturnType<typeof useReaderDomain>;