/**
 * @module hooks/useSceneChanges
 * The Writer's Edits switch: whether the text the author changed in a scene is kept marked.
 * A scene has changes once a passage edit, rewrite or the full editor has replaced what was
 * written for it (`before_edits` on its prose entry, see `withSceneProseEdited`). The choice is
 * remembered across scenes and sessions; E flips it when no text box has the key.
 */

import { useEffect, useMemo } from 'react';
import { sceneChangedSpans } from '@/domain/editing';
import { usePersistedBoolean } from './usePersistedBoolean';

export const SCENE_CHANGES_KEY = 'e';
const STORAGE_KEY = 'ellipsisprose_writer_show_changes';

export interface SceneChanges {
    /** True when this scene has changes to show; the switch is offered only then. */
    available: boolean;
    shown: boolean;
    toggle: () => void;
    /** The spans of the scene's text to mark, or null while the switch is off. */
    spans: { start: number; end: number }[] | null;
}

export function useSceneChanges(beforeEdits: unknown, text: string): SceneChanges {
    const [shown, setShown] = usePersistedBoolean(STORAGE_KEY, false, 'Edits');
    const all = useMemo(
        () => (typeof beforeEdits === 'string' ? sceneChangedSpans(beforeEdits, text) : null),
        [beforeEdits, text]
    );
    const available = all !== null;

    useEffect(() => {
        if (!available) return;
        const onKey = (e: KeyboardEvent): void => {
            if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
            if (e.key.toLowerCase() !== SCENE_CHANGES_KEY) return;
            const el = e.target instanceof HTMLElement ? e.target : null;
            if (el?.matches('input, textarea, select, [contenteditable="true"]')) return;
            e.preventDefault();
            setShown((on) => !on);
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [available, setShown]);

    return { available, shown: available && shown, toggle: () => setShown((on) => !on), spans: shown ? all : null };
}
