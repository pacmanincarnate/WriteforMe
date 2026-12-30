/**
 * @module hooks/useStoryEditors
 * Manual editing handlers for the story (Phase 6E-3): the scene and beat editors and the
 * per-story slop allowlist. The story transforms themselves are pure functions in `@/domain`
 * (`story/sceneEditing`, `slop/configEditing`); this hook adds what React owns: selection,
 * confirmation dialogs, toasts and persistence.
 */

import { useRef, type Dispatch, type SetStateAction } from 'react';
import {
    applySceneBlueprintUpdate,
    dismissStaleProse,
    insertSceneAt,
    markProseMoved,
    placeOfScene,
    sceneAsItIs,
    undoSceneMove,
    moveSceneBy,
    removeSceneAt,
    type SceneBlueprintUpdateOptions,
    removeLoreAt,
    type SceneEditableStory
} from '@/domain/story';
import { addStoryAllowlistTerm, removeStoryAllowlistTerm } from '@/domain/slop';
import {
    canonName,
    cloneUnifiedMemory,
    shiftMemoryCoordsAfterSceneDelete,
    statusQuoChange,
    storyMemoryOf
} from '@/domain/memory';
import {
    restorePointStore as defaultRestorePointStore,
    storyStore as defaultStoryStore,
    type RestorePointStore
} from '@/services/storage';

import type { SceneBlueprint } from '@/types';

export type EditorStory = SceneEditableStory & { id?: string; slop_allowlist?: unknown };

type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface UseStoryEditorsParams<TStory extends EditorStory = EditorStory> {
    /** Current story (render state). Used only to read what a confirmation dialog describes. */
    story: TStory;
    /** Applies an update and returns the resulting story synchronously. */
    setStory: (updater: (prev: TStory) => TStory) => TStory;
    selectedSequence: number | null;
    selectedScene: number | null;
    setSelectedSequence: Dispatch<SetStateAction<number | null>>;
    setSelectedScene: Dispatch<SetStateAction<number | null>>;
    showToast: (
        message: string,
        variant?: ToastVariant,
        options?: { actionLabel?: string; onAction?: () => void; goTo?: string; durationMs?: number }
    ) => void;
    requestConfirm: (options: {
        title: string;
        message: string;
        confirmLabel?: string;
        danger?: boolean;
        onConfirm: () => void | Promise<void>;
    }) => void;
    /** Test seam; defaults to the app's story store. */
    storyStoreInstance?: { saveStory: (id: string, data: TStory) => Promise<unknown> };
    /** Test seam; defaults to the app's restore points. */
    restorePointStoreInstance?: Pick<RestorePointStore, 'add'>;
}

export interface UseStoryEditorsResult<TStory extends EditorStory = EditorStory> {
    handleDeleteScene: (seqIdx: number | null | undefined, sceneIdx: number) => void;
    updateSceneBlueprint: (
        seqIdx?: number | null,
        sceneIdx?: number | null,
        fieldUpdates?: Record<string, unknown>,
        options?: SceneBlueprintUpdateOptions
    ) => TStory;
    handleDismissStaleProse: (seqIdx?: number | null, sceneIdx?: number | null) => void;
    handleAddScene: (seqIdx?: number | null, insertAtIdx?: number | null) => void;
    handleMoveScene: (seqIdx: number | null | undefined, fromIdx: number, direction: number) => void;
    /** Lets the slop audit ignore a term in this story only. */
    handleAddStoryAllowlistItem: (term: unknown) => void;
    handleRemoveStoryAllowlistItem: (term: unknown) => void;
    /** Removes a canon entry by ID or legacy lore item by numeric index. */
    handleDeleteLore: (idOrIndex: number | string) => void;
}

export function useStoryEditors<TStory extends EditorStory = EditorStory>({
    story,
    setStory,
    selectedSequence,
    selectedScene,
    setSelectedSequence,
    setSelectedScene,
    showToast,
    requestConfirm,
    storyStoreInstance,
    restorePointStoreInstance
}: UseStoryEditorsParams<TStory>): UseStoryEditorsResult<TStory> {
    const points = restorePointStoreInstance || defaultRestorePointStore;
    const current = useRef(story);
    current.current = story;
    const store = storyStoreInstance || (defaultStoryStore as unknown as NonNullable<typeof storyStoreInstance>);

    const fallbackSequence = (): number => (selectedSequence !== null ? selectedSequence : 0);
    const resolveSequence = (seqIdx: unknown): number =>
        typeof seqIdx === 'number' ? seqIdx : fallbackSequence();
    const resolveScene = (sceneIdx: unknown): number =>
        typeof sceneIdx === 'number' ? sceneIdx : selectedScene !== null ? selectedScene : 0;

    const persist = (updated: TStory | undefined, failureLabel: string): void => {
        if (updated?.id) {
            store.saveStory(updated.id, updated).catch((err) => console.warn(failureLabel, err));
        }
    };

    /** Takes back a scene that was moved or deleted, unless the scenes were changed since. `goTo` is where the version before is kept. */
    const undoSceneChange = (before: TStory, after: TStory, failureLabel: string, goTo?: string): boolean => {
        let undone: TStory | null = null;
        setStory((prev) => (undone = undoSceneMove(prev, before, after)) ?? prev);
        if (undone) persist(undone, failureLabel);
        else if (goTo) showToast('The story has changed since. The scene is still in History', 'warning', { goTo });
        else showToast('The story has changed since', 'warning');
        return Boolean(undone);
    };

    const handleDeleteScene: UseStoryEditorsResult<TStory>['handleDeleteScene'] = (seqIdx, sceneIdx) => {
        const known = sceneAsItIs(story, `${resolveSequence(seqIdx)}-${sceneIdx}`);
        if (!known.scene) return;
        const label = (known.scene as SceneBlueprint).title || `Scene ${sceneIdx + 1}`;

        requestConfirm({
            title: `Delete “${label}”?`,
            message: 'Its plan and its text are deleted, and the scenes after it move up.',
            confirmLabel: 'Delete',
            danger: true,
            onConfirm: async () => {
                const kept = await points
                    .add(String(story.id || ''), current.current as Record<string, unknown>, 'before', `Before deleting “${label}”`)
                    .catch(() => null);
                // Autopilot can have put scenes before it while the question was open.
                const place = placeOfScene(current.current, known);
                if (!place) return;
                const [sIdx, sceneIdx] = place.split('-').map(Number);
                let before: TStory | null = null;
                const without = setStory((prev) => {
                    before = prev;
                    const next = removeSceneAt(prev, sIdx, sceneIdx);
                    const rawMem = (prev as { memory?: import('@/types').UnifiedStoryMemory }).memory;
                    if (rawMem?.version !== 1) return next;
                    const cloned = {
                        ...next,
                        memory: cloneUnifiedMemory(rawMem),
                        epistemic_graph: (prev as { epistemic_graph?: Record<string, unknown> | null }).epistemic_graph
                            ? JSON.parse(JSON.stringify((prev as { epistemic_graph?: Record<string, unknown> | null }).epistemic_graph))
                            : null
                    };
                    shiftMemoryCoordsAfterSceneDelete(cloned as never, sIdx, sceneIdx);
                    return cloned;
                });
                const undo = (): void => {
                    const isBack = undoSceneChange(
                        before as unknown as TStory,
                        without,
                        'Failed bringing a scene back:',
                        kept ? 'dashboard' : undefined
                    );
                    if (isBack) showToast(`“${label}” is back`, 'success');
                };
                showToast(kept ? `“${label}” deleted` : `“${label}” deleted. History had no room to keep it`, 'info', {
                    actionLabel: 'Undo',
                    onAction: undo,
                    ...(kept ? {} : { durationMs: 0 })
                });
            }
        });
    };

    const updateSceneBlueprint: UseStoryEditorsResult<TStory>['updateSceneBlueprint'] = (
        seqIdx,
        sceneIdx,
        fieldUpdates = {},
        options = {}
    ) => {
        const sIdx = resolveSequence(seqIdx);
        const scIdx = resolveScene(sceneIdx);
        const updatedStory = setStory(
            (prev) => applySceneBlueprintUpdate(prev, sIdx, scIdx, fieldUpdates, options).story
        );
        persist(updatedStory, 'Failed saving blueprint update:');
        return updatedStory;
    };

    const handleDismissStaleProse: UseStoryEditorsResult<TStory>['handleDismissStaleProse'] = (
        seqIdx,
        sceneIdx
    ) => {
        const sIdx = resolveSequence(seqIdx);
        const scIdx = resolveScene(sceneIdx);
        const updated = setStory((prev) => dismissStaleProse(prev, sIdx, scIdx));
        persist(updated, 'Failed saving dismissed stale banner:');
    };

    const handleAddScene: UseStoryEditorsResult<TStory>['handleAddScene'] = (seqIdx, insertAtIdx = null) => {
        const sIdx = resolveSequence(seqIdx);
        let resolvedInsertIdx = 0;
        let createdTitle = 'New Scene';

        const updatedStory = setStory((prev) => {
            const result = insertSceneAt(prev, sIdx, insertAtIdx);
            resolvedInsertIdx = result.insertIdx;
            createdTitle = result.title;
            return result.story;
        });

        setSelectedSequence(sIdx);
        setSelectedScene(resolvedInsertIdx);
        persist(updatedStory, 'Failed saving added scene:');
        showToast(`“${createdTitle}” added`, 'success');
    };

    const handleMoveScene: UseStoryEditorsResult<TStory>['handleMoveScene'] = (seqIdx, fromIdx, direction) => {
        const sIdx = resolveSequence(seqIdx);
        const toIdx = fromIdx + direction;
        let movedTitle = '';
        let before: TStory | null = null;

        const updatedStory = setStory((prev) => {
            const result = moveSceneBy(prev, sIdx, fromIdx, direction);
            if (!result.moved) return prev;
            before = prev;
            movedTitle = result.title;
            return markProseMoved(result.story, `${sIdx}-${fromIdx}`, `${sIdx}-${toIdx}`);
        });

        if (!before) return;
        // The open scene stays open, whichever of the two it is.
        const follow = (from: number, to: number) => {
            if (selectedSequence !== sIdx) return;
            if (selectedScene === from) setSelectedScene(to);
            else if (selectedScene === to) setSelectedScene(from);
        };
        follow(fromIdx, toIdx);
        persist(updatedStory, 'Failed saving scene reorder:');
        showToast(`Moved \u201c${movedTitle}\u201d ${direction < 0 ? 'up' : 'down'}`, 'info', {
            actionLabel: 'Undo',
            onAction: () => {
                const isBack = undoSceneChange(before as TStory, updatedStory, 'Failed saving scene reorder:');
                if (isBack && selectedSequence === sIdx) setSelectedScene(selectedScene);
            }
        });
    };

    const handleAddStoryAllowlistItem = (term: unknown): void => {
        const clean = String(term || '').trim();
        if (!clean) return;
        setStory((prev) => {
            const next = addStoryAllowlistTerm(prev, clean);
            if (next !== prev && next.id) store.saveStory(next.id, next).catch(() => undefined);
            return next;
        });
        showToast(`“${clean}” is allowed in this story`, 'info');
    };

    const handleRemoveStoryAllowlistItem = (term: unknown): void => {
        setStory((prev) => {
            const next = removeStoryAllowlistTerm(prev, String(term || ''));
            if (next.id) store.saveStory(next.id, next).catch(() => undefined);
            return next;
        });
    };

    const handleDeleteLore = (idOrIndex: number | string): void => {
        const known =
            typeof idOrIndex === 'string'
                ? storyMemoryOf(story).canon_entries.find((entry) => entry.id === idOrIndex)
                : undefined;
        requestConfirm({
            title: known ? `Delete “${canonName(known)}”?` : 'Delete this fact?',
            message: 'The story no longer keeps to it. What is already written stays as it is.',
            confirmLabel: 'Delete',
            danger: true,
            onConfirm: () => {
                if (typeof idOrIndex === 'string') {
                    setStory((prev) => {
                        const mem = (prev as { memory?: import('@/types').UnifiedStoryMemory }).memory;
                        if (!mem || mem.version !== 1) return prev;
                        const updated = {
                            ...prev,
                            ...statusQuoChange(prev, idOrIndex, null),
                            memory: {
                                ...mem,
                                canon_entries: mem.canon_entries.filter((c) => c.id !== idOrIndex)
                            }
                        };
                        persist(updated, 'Failed saving canon deletion:');
                        return updated;
                    });
                } else {
                    setStory((prev) => removeLoreAt(prev as TStory & { lore?: unknown[] }, idOrIndex));
                }
                showToast('Fact deleted', 'info');
            }
        });
    };

    return {
        handleDeleteScene,
        updateSceneBlueprint,
        handleDismissStaleProse,
        handleAddScene,
        handleMoveScene,
        handleAddStoryAllowlistItem,
        handleRemoveStoryAllowlistItem,
        handleDeleteLore
    };
}
