/**
 * @module domain/story/customNarrativeModes
 * Rules for the author's own narrative modes (Lenses in Settings): id normalisation, draft
 * validation, and cascading a renamed mode id through a story's scene blueprints.
 */

import { NARRATIVE_MODES, type NarrativeModeDefinition } from '@/config';
import type { SceneBlueprint } from '@/types';

export type CustomNarrativeModes = Record<string, NarrativeModeDefinition>;

export interface CustomModeDraft {
    id: string;
    context: string;
    prompt: string;
    icon: string;
}

export type CustomModeValidation =
    | { ok: true; mode: NarrativeModeDefinition }
    | { ok: false; error: string };

/** A lens name as its id: `Dark cyberpunk` is `DARK_CYBERPUNK`. Anything but `A-Z`, digits and `_` is stripped. */
export function normalizeCustomModeId(rawId: string): string {
    return String(rawId || '')
        .toUpperCase()
        .replace(/[\s_]+/g, '_')
        .replace(/[^A-Z0-9_]/g, '')
        .replace(/^_|_$/g, '');
}

/**
 * Validates the Settings form for a custom mode. `editingModeId` is the id being edited (null
 * when adding); an edit may keep its own id but may not take another custom mode's, and no
 * custom mode may shadow a built-in one.
 */
export function validateCustomModeDraft(
    draft: CustomModeDraft,
    customModes: CustomNarrativeModes,
    editingModeId: string | null
): CustomModeValidation {
    const id = normalizeCustomModeId(draft.id);
    if (!id) return { ok: false, error: 'The lens needs a name' };
    if (NARRATIVE_MODES[id]) {
        return { ok: false, error: 'A built-in lens has this name' };
    }
    if (editingModeId) {
        if (id !== editingModeId && customModes[id]) {
            return { ok: false, error: 'Another lens has this name' };
        }
    } else if (customModes[id]) {
        return { ok: false, error: 'Another lens has this name' };
    }
    if (!draft.context.trim()) {
        return { ok: false, error: 'Say when to use the lens' };
    }
    if (!draft.prompt.trim()) {
        return { ok: false, error: 'Say how scenes are written in it' };
    }
    return {
        ok: true,
        mode: { id, context: draft.context.trim(), prompt: draft.prompt.trim(), icon: draft.icon }
    };
}

/** Replaces a custom mode, dropping `previousId` when the mode was renamed. */
export function upsertCustomMode(
    customModes: CustomNarrativeModes,
    mode: NarrativeModeDefinition,
    previousId: string | null = null
): CustomNarrativeModes {
    const next = { ...customModes };
    if (previousId && previousId !== mode.id) delete next[previousId];
    next[mode.id] = mode;
    return next;
}

export function removeCustomMode(customModes: CustomNarrativeModes, modeId: string): CustomNarrativeModes {
    const next = { ...customModes };
    delete next[modeId];
    return next;
}

/**
 * Points every scene that used narrative mode `fromId` at `toId`. Returns the same story when no
 * scene used it (or the story has no scenes).
 */
export function renameNarrativeModeInScenes<T extends { scenes?: Record<string, SceneBlueprint[]> }>(
    story: T,
    fromId: string,
    toId: string
): T {
    if (!story || !story.scenes) return story;
    let changed = false;
    const updatedScenes: Record<string, SceneBlueprint[]> = {};
    Object.keys(story.scenes).forEach((seqKey) => {
        const sceneList = (story.scenes as Record<string, SceneBlueprint[]>)[seqKey];
        if (Array.isArray(sceneList)) {
            updatedScenes[seqKey] = sceneList.map((scene) => {
                if (scene && scene.dominant_narrative_mode === fromId) {
                    changed = true;
                    return { ...scene, dominant_narrative_mode: toId };
                }
                return scene;
            });
        } else {
            updatedScenes[seqKey] = sceneList;
        }
    });
    return changed ? { ...story, scenes: updatedScenes } : story;
}
