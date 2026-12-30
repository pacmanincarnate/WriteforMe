/**
 * @module hooks/useSceneToShow
 * Keeps Scene Studio on a scene that exists. The picked scene is remembered between visits, so it
 * can be one of another story, or gone; then the next scene to write opens instead, or the outline
 * while there are no scenes. A scene opens on its text once it has any, or as it is being written.
 */

import { useEffect, useRef } from 'react';
import { hasStoryStarted } from '@/domain/lifecycle';
import { isSceneWritten, sceneAt, sceneToOpen } from '@/domain/story';
import { useSceneWritingStore } from '@/stores';
import type { Story } from '@/types';

export interface SceneToShowParams {
    story: Story;
    activeStoryId: string | null;
    view: string;
    selectedSequence: number | null;
    selectedScene: number | null;
    setSelectedSequence: (sequence: number | null) => void;
    setSelectedScene: (scene: number | null) => void;
    setSceneWorkspaceTab: (tab: string) => void;
    setView: (view: string) => void;
}

export function useSceneToShow({
    story,
    activeStoryId,
    view,
    selectedSequence,
    selectedScene,
    setSelectedSequence,
    setSelectedScene,
    setSceneWorkspaceTab,
    setView
}: SceneToShowParams): void {
    const storyShown = useRef(activeStoryId);
    useEffect(() => {
        if (storyShown.current === activeStoryId) return;
        storyShown.current = activeStoryId;
        // The Reading Room picks its own place as it opens.
        if (view === 'reader') return;
        setSelectedSequence(null);
        setSelectedScene(null);
    }, [activeStoryId]);

    const isShown = Boolean(sceneAt(story, selectedSequence, selectedScene));
    // Until the stored story has loaded there is nothing to compare with.
    const isLost =
        hasStoryStarted(story) &&
        (view === 'writer'
            ? !isShown
            : view === 'sequence_dashboard' && !story.sequences?.[selectedSequence ?? -1]);
    useEffect(() => {
        if (!isLost) return;
        const place = view === 'writer' ? sceneToOpen(story) : null;
        if (!place) {
            setView('structure');
            return;
        }
        setSelectedSequence(place.sequence);
        setSelectedScene(place.scene);
    }, [isLost, view]);

    const sceneKey = view === 'writer' && isShown ? `${selectedSequence}-${selectedScene}` : '';
    const isWriting = useSceneWritingStore((s) => s.sceneKey) === sceneKey && sceneKey !== '';
    const lastKey = useRef('');
    useEffect(() => {
        if (!sceneKey) return;
        const isOpened = lastKey.current !== sceneKey;
        lastKey.current = sceneKey;
        if (!isOpened && !isWriting) return;
        const isWritten = isSceneWritten(story, {
            sequence: selectedSequence ?? 0,
            scene: selectedScene ?? 0
        });
        setSceneWorkspaceTab(isWritten || isWriting ? 'manuscript' : 'blueprint');
    }, [sceneKey, isWriting]);
}
