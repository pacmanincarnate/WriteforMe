/**
 * @module stores/useSceneWritingStore
 * The scene that is being written: the text so far, and the draft a stopped step
 * left behind. Kept only while the app is open; the scene's text itself is in the story.
 */

import { create } from 'zustand';

export interface SceneWritingState {
    /** "0-2" for a scene, "0" while a sequence's scenes are planned, null when neither. */
    sceneKey: string | null;
    /** '' until the first draft is in. */
    draft: string;
    /** A draft that was still being checked when its step ended without saving it. */
    leftDraft: { sceneKey: string; text: string } | null;
    setSceneKey: (key: string | null) => void;
    /** '' once the scene is saved, so that nothing is left behind. */
    setDraft: (text: string) => void;
    clearLeftDraft: () => void;
}

export const useSceneWritingStore = create<SceneWritingState>((set) => ({
    sceneKey: null,
    draft: '',
    leftDraft: null,
    setSceneKey: (key) =>
        set((state) => {
            if (key === state.sceneKey) return state;
            const left =
                state.sceneKey && state.draft ? { sceneKey: state.sceneKey, text: state.draft } : state.leftDraft;
            return {
                sceneKey: key,
                draft: '',
                leftDraft: left?.sceneKey === key ? null : left
            };
        }),
    setDraft: (text) => set({ draft: text }),
    clearLeftDraft: () => set({ leftDraft: null })
}));
