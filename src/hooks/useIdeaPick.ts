/**
 * @module hooks/useIdeaPick
 * Fills New Story from a story idea. What was typed before comes back with Undo.
 */

import { useEffect, useRef } from 'react';
import type { PremiseStyleSeed } from '@/domain/story';
import { useUiStore } from '@/stores';

export interface StoryStart {
    title: string;
    concept: string;
    authorNote: string;
    styleSeed?: PremiseStyleSeed | null;
}

const isSame = (a: StoryStart, b: StoryStart): boolean =>
    a.title === b.title && a.concept === b.concept && a.authorNote === b.authorNote;

export function useIdeaPick(typed: StoryStart, fill: (start: StoryStart) => void): (idea: StoryStart) => void {
    const latest = useRef(typed);
    useEffect(() => {
        latest.current = typed;
    });
    return (idea) => {
        const before = typed;
        const { showToast } = useUiStore.getState();
        fill(idea);
        if (!before.title.trim() && !before.concept.trim() && !before.authorNote.trim()) return;
        showToast('The idea replaced your text', 'info', {
            actionLabel: 'Undo',
            onAction: () => {
                if (isSame(latest.current, idea)) fill(before);
                else showToast('Your text has changed since', 'warning');
            }
        });
    };
}
