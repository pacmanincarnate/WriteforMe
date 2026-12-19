/**
 * @module hooks/useReaderDomain
 * Phase 7 composer: the e-book reader slice.
 *
 * Owns `useReaderController` (reader settings, progress storage, chapter
 * model, navigation, HUD, touch gestures, fullscreen) and the `scenesByAct`
 * O(1) act-to-scenes lookup memo. Selection, view and toast surface are
 * re-read from the UI store; audio-coupled refs arrive as params from the
 * shell domain.
 */

import { useMemo } from 'react';
import type { MutableRefObject } from 'react';
import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import { useUiStore } from '@/stores';
import type { SceneBlueprint, Story } from '@/types';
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

    const reader = useReaderController({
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

    // Precompute O(1) act-to-scenes lookup map to eliminate combinatorial DOM bloat
    const scenesByAct = useMemo(() => {
        const map: Record<number, SceneBlueprint[]> = {};
        const acts = params.story?.acts || [];
        const sequences = params.story?.sequences || [];
        acts.forEach((a, aIdx) => {
            const actNum = parseActNumber(a.number, aIdx + 1);
            const list: SceneBlueprint[] = [];
            sequences.forEach((seq, sIdx) => {
                if (parseActNumber(seq.parent_act, actForSequence(sIdx + 1, formOf(params.story))) === actNum) {
                    const seqScenes = params.story?.scenes?.[`${sIdx}`] || [];
                    seqScenes.forEach(sc => list.push(sc));
                }
            });
            map[actNum] = list;
        });
        return map;
    }, [params.story?.acts, params.story?.sequences, params.story?.scenes]);

    return {
        ...reader,
        scenesByAct
    };
}

export type UseReaderDomainResult = ReturnType<typeof useReaderDomain>;