/**
 * @module hooks/useProseEditor
 * Editing a scene's text by hand. What is typed is saved as the author pauses and when they
 * leave the scene or the page, so there is nothing to lose and no save button. Ending an edit
 * offers Undo, which puts the scene back as it was when the edit began.
 */

import { useEffect, useRef, useState } from 'react';
import { locateScene, proseEntryText, withSceneProseEdited, type SceneEditableStory } from '@/domain/story';
import { storyStore } from '@/services/storage';
import { useOnLeave } from './useOnLeave';

const PAUSE_MS = 800;
/** Someone who types without a pause still has the text saved this often. */
const LONGEST_UNSAVED_MS = 5000;

interface EditableStory extends SceneEditableStory {
    id?: string;
}

export interface UseProseEditorParams<S extends EditableStory> {
    story: S;
    seqIdx: number;
    sceneIdx: number;
    /** Runs the updater at once, as the story store does. */
    setStory: (updater: (prev: S) => S) => void;
    storyRef: { current: S };
    showToast: (
        message: string,
        type?: string,
        options?: { actionLabel?: string; onAction?: () => void }
    ) => void;
}

interface EditSession {
    draft: string;
    /** The text in the story, as far as this editor put it there. */
    saved: string;
    /** The text when the edit began. */
    start: string;
    /** The scene being edited, to find it again when it changes place. */
    scene: unknown;
    /** When the oldest change that is not in the story yet was typed. */
    unsavedSince: number;
}

export type ProseSaveState = 'unchanged' | 'typing' | 'saved' | 'failed';

export interface ProseEditor {
    isEditing: boolean;
    draft: string;
    setDraft: (text: string) => void;
    saveState: ProseSaveState;
    open: (text: string) => void;
    close: () => void;
    /**
     * Puts a finished text in the scene at once. A text that took a while to make names the one it
     * was made `from`: it is refused when the scene has changed since, and it comes with Undo.
     */
    replace: (text: string, from?: string) => void;
}

export function useProseEditor<S extends EditableStory>({
    story,
    seqIdx,
    sceneIdx,
    setStory,
    storyRef,
    showToast
}: UseProseEditorParams<S>): ProseEditor {
    const [session, setSession] = useState<EditSession | null>(null);
    const [isStored, setIsStored] = useState<boolean | null>(null);
    const latestSession = useRef(session);
    latestSession.current = session;
    const scene = story.scenes?.[`${seqIdx}`]?.[sceneIdx];
    const label = `Scene ${String(scene?.number || `${seqIdx + 1}.${sceneIdx + 1}`)}`;
    const storyText = proseEntryText(story.prose?.[`${seqIdx}-${sceneIdx}`]);

    /** False when the scene no longer reads `from`, or another story is open by now. */
    const write = (text: string, options: { from?: string; scene?: unknown } = {}): boolean => {
        let next: S | null = null;
        setStory((prev) => {
            if (prev.id !== story.id) return prev;
            const at = locateScene(prev, seqIdx, sceneIdx, options.scene ?? scene);
            const key = `${seqIdx}-${at}`;
            if (options.from !== undefined && proseEntryText(prev.prose?.[key]) !== options.from) return prev;
            next = withSceneProseEdited(prev, key, text);
            storyRef.current = next;
            return next;
        });
        if (!next) return false;
        if (story.id) {
            storyStore.saveStory(story.id, next).then(
                () => setIsStored(true),
                (err: unknown) => {
                    console.warn(err);
                    setIsStored(false);
                }
            );
        }
        return true;
    };
    /** Says what happened to the scene's text, with the way back; going back can be undone too. */
    const offerReturn = (message: string, actionLabel: string, now: string, before: string): void =>
        showToast(message, 'success', {
            actionLabel,
            onAction: () => {
                if (!write(before, { from: now })) {
                    showToast(`${label} has changed since`, 'warning');
                    return;
                }
                const isUndo = actionLabel === 'Undo';
                offerReturn(isUndo ? `${label} put back` : `${label} saved`, isUndo ? 'Redo' : 'Undo', before, now);
            }
        });
    /** Puts what is typed so far in the story and keeps the box open. */
    const flush = (): void => {
        const now = latestSession.current;
        if (!now || now.draft === now.saved || !now.draft.trim()) return;
        write(now.draft, { scene: now.scene });
        setSession((current) => current && { ...current, saved: now.draft });
    };
    const close = (): void => {
        if (!session) return;
        if (session.draft !== session.saved) write(session.draft, { scene: session.scene });
        if (session.draft !== session.start) {
            offerReturn(`${label} saved`, 'Undo', session.draft, session.start);
        }
        setSession(null);
    };
    useOnLeave(`${story.id}/${seqIdx}-${sceneIdx}`, close);

    useEffect(() => {
        // An emptied box is most often on its way to new text: it is only saved by closing.
        if (!session || session.draft === session.saved || !session.draft.trim()) return;
        const longest = session.unsavedSince + LONGEST_UNSAVED_MS - Date.now();
        const timer = setTimeout(flush, Math.max(0, Math.min(PAUSE_MS, longest)));
        return () => clearTimeout(timer);
    }, [session]);

    const isEditing = session !== null;
    const latestFlush = useRef(flush);
    latestFlush.current = flush;
    useEffect(() => {
        if (!isEditing) return;
        // Closing the tab or switching away from it on a phone may be the last thing the page hears.
        const onHide = (): void => {
            if (document.visibilityState === 'hidden') latestFlush.current();
        };
        const onLeave = (): void => latestFlush.current();
        document.addEventListener('visibilitychange', onHide);
        window.addEventListener('pagehide', onLeave);
        return () => {
            document.removeEventListener('visibilitychange', onHide);
            window.removeEventListener('pagehide', onLeave);
        };
    }, [isEditing]);

    // Something else rewrote the scene while the box was open with nothing unsaved in it: show it.
    useEffect(() => {
        setSession((now) =>
            now && now.draft === now.saved && storyText && storyText !== now.saved
                ? { ...now, draft: storyText, saved: storyText }
                : now
        );
    }, [storyText]);

    const saveState = (): ProseSaveState => {
        if (!session || session.draft === session.start) return 'unchanged';
        if (session.draft !== session.saved) return 'typing';
        if (isStored === false) return 'failed';
        return isStored ? 'saved' : 'typing';
    };

    return {
        isEditing,
        draft: session?.draft ?? '',
        setDraft: (draft) =>
            setSession(
                (now) =>
                    now && {
                        ...now,
                        draft,
                        unsavedSince: now.draft === now.saved ? Date.now() : now.unsavedSince
                    }
            ),
        saveState: saveState(),
        open: (text) => {
            setIsStored(null);
            setSession({ draft: text, saved: text, start: text, scene, unsavedSince: 0 });
        },
        close,
        replace: (text, from) => {
            const typed = latestSession.current;
            if (from === undefined) {
                write(text);
            } else if ((typed && typed.draft !== from) || !write(text, { from })) {
                showToast(`${label} changed meanwhile, so the rewrite was not used`, 'warning');
            } else {
                offerReturn(`${label} saved`, 'Undo', text, from);
            }
        }
    };
}
