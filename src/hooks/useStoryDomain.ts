/**
 * @module hooks/useStoryDomain
 * Phase 7 composer: the story-content slice of the app shell.
 *
 * Owns the open story and every wiring hook that reads or writes it:
 * selection/hydration bookkeeping (useActiveStory), autosave, id assignment,
 * scene/beat editors, cover/beat/scene images, the story library, custom
 * narrative modes, "Never change" rules, lore import and browsing, outline
 * expansion. Also publishes the
 * story-window globals and holds the late-bound `callAIRef` / `llmKeysRef`
 * bridges the model catalog fills in after it is constructed.
 *
 * Cross-domain values arrive as params; late-declared handlers arrive as
 * arrow thunks so the composer graph stays acyclic.
 */

import { useCallback, useMemo, useRef } from 'react';
import { handOff } from '@/compat/shellBoundary';
import { publishAppGlobal } from '@/compat/windowBridge';
import { setLiveStoryProviderForAudio } from '@/domain/audio';
import { createDefaultStoryTemplate, prepareLibraryStorySelection } from '@/domain/lifecycle';
import { migrateLegacyStoryToUnifiedMemory, type LegacyMigratableStory } from '@/domain/memory';
import type { CallAiFn } from '@/pipeline';
import { exportSceneAudioDramaTxt, type StoryExportInput } from '@/services/export';
import { storyStore } from '@/services/storage';
import { useUiStore } from '@/stores';
import type { UnifiedStoryMemory } from '@/types';
import { problemInWords } from '@/utils';
import type { UseReaderControllerResult } from './readerControllerTypes';
import { useActiveStory } from './useActiveStory';
import { useCustomNarrativeModes } from './useCustomNarrativeModes';
import { useLoreBrowser } from './useLoreBrowser';
import { useLoreImport } from './useLoreImport';
import { useNovelIgnoreRules } from './useNovelIgnoreRules';
import { useOutlineExpansion } from './useOutlineExpansion';
import { useEnsureStoryId, useStoryAutosave } from './useStoryAutosave';
import { useStoryEditors } from './useStoryEditors';
import { useStoryImages } from './useStoryImages';
import { useStoryLibrary } from './useStoryLibrary';

export interface UseStoryDomainParams {
    setLoading: (loading: boolean) => void;
    setLoadingStep: (step: string) => void;
    /** The distilled world primer is stale once lore sources change. */
    setWorldPrimer: (primer: string | null) => void;
    /** Late-bound per-story canon embedding sync & auto-primer trigger. */
    syncStoryCanon?: (story: Record<string, unknown>) => Promise<unknown>;
    /**
     * Late-bound reader-mode entry (the reader composer is built below this
     * call site). Read when a library story is opened in the reader.
     */
    enterReaderMode: UseReaderControllerResult['enterReaderMode'];
}

export function useStoryDomain(params: UseStoryDomainParams) {
    const showToast = useUiStore(s => s.showToast);
    const requestConfirm = useUiStore(s => s.requestConfirm);
    const selectedSequence = useUiStore(s => s.selectedSequence);
    const setSelectedSequence = useUiStore(s => s.setSelectedSequence);
    const selectedScene = useUiStore(s => s.selectedScene);
    const setSelectedScene = useUiStore(s => s.setSelectedScene);
    const view = useUiStore(s => s.view);
    const setView = useUiStore(s => s.setView);

    const activeStory = useActiveStory();
    const { story, setStory, storyRef, activeStoryId, setActiveStoryId, deletedStoryIdsRef } = activeStory;

    // Late-bound bridges: the model catalog fills these in after it is built.
    const callAIRef = useRef<CallAiFn>(async () => '');
    const llmKeysRef = useRef({ apiKey: '', openRouterKey: '' });
    const getLlmKeys = useCallback(() => llmKeysRef.current, []);

    const images = useStoryImages({
        story,
        setStory: setStory as never,
        selectedSequence,
        selectedScene,
        getLlmKeys: () => llmKeysRef.current,
        callAI: (...args) => callAIRef.current(...args),
        showToast,
        requestConfirm
    });

    const library = useStoryLibrary({
        getActiveStory: () => storyRef.current || story,
        setStory, activeStoryId, setActiveStoryId, view, deletedStoryIdsRef, showToast, requestConfirm
    });

    const modes = useCustomNarrativeModes({ setStory, showToast, requestConfirm });

    const ignoreRules = useNovelIgnoreRules({
        setStory,
        saveStory: storyStore?.saveStory ? (id, value) => storyStore.saveStory(id, value) : undefined
    });

    const loreImport = useLoreImport({
        story, setStory,
        setWorldPrimer: params.setWorldPrimer,
        showToast,
        setLoading: params.setLoading,
        setLoadingStep: params.setLoadingStep,
        syncStoryCanon: params.syncStoryCanon
    });

    const browsableCanon = useMemo(() => {
        const rawMem = (story as { memory?: UnifiedStoryMemory }).memory;
        const mem =
            rawMem?.version === 1
                ? rawMem
                : migrateLegacyStoryToUnifiedMemory({ ...story } as LegacyMigratableStory);
        return mem.canon_entries
            .filter((c) => c.status === 'active')
            .map((c) => ({ ...c, detail: c.statement }));
    }, [story]);
    const loreBrowser = useLoreBrowser(browsableCanon);

    const outlineExpansion = useOutlineExpansion({ story });

    // Autosave the open story once it has been loaded from storage (Phase 6E-3).
    useStoryAutosave({ story, activeStoryId, hasHydratedStoryRef: activeStory.hasHydratedStoryRef });

    // A story without an id gets one and becomes the active story.
    useEnsureStoryId({ story, setActiveStoryId, setStory });

    // Scene & beat editors (Phase 6E-3): pure transforms live in @/domain/story/sceneEditing.
    const editors = useStoryEditors({
        story,
        setStory,
        selectedSequence,
        selectedScene,
        setSelectedSequence,
        setSelectedScene,
        showToast,
        requestConfirm
    });
    publishAppGlobal('updateSceneBlueprint', editors.updateSceneBlueprint);
    publishAppGlobal('handleAddScene', editors.handleAddScene);
    publishAppGlobal('handleMoveScene', editors.handleMoveScene);

    const updateCharacterStateForScene = (charName: string, stateUpdates: Record<string, unknown> = {}) => {
        if (!charName) return;
        const cleanName = String(charName).trim();
        if (!cleanName) return;

        const updatedStory = setStory(prev => {
            const prevStates: Record<string, Record<string, unknown>> = { ...((prev.character_states as Record<string, Record<string, unknown>> | undefined) || {}) };
            const matchedKey = Object.keys(prevStates).find(k => k.toLowerCase() === cleanName.toLowerCase()) || cleanName;
            const origState = prevStates[matchedKey] || {};
            const nextPatch: Record<string, unknown> = { ...(stateUpdates || {}) };
            if ('physical_state' in nextPatch && !('physical_status' in nextPatch)) {
                nextPatch.physical_status = nextPatch.physical_state;
            } else if ('physical_status' in nextPatch && !('physical_state' in nextPatch)) {
                nextPatch.physical_state = nextPatch.physical_status;
            }
            prevStates[matchedKey] = {
                ...origState,
                name: origState.name || cleanName,
                character: origState.character || cleanName,
                ...nextPatch,
                user_edited: true
            };
            return {
                ...prev,
                character_states: prevStates
            };
        });

        if (updatedStory?.id) {
            storyStore.saveStory(updatedStory.id, updatedStory).catch(err => console.warn("Failed saving character state update:", err));
        }
    };
    publishAppGlobal('updateCharacterStateForScene', updateCharacterStateForScene);

    const copyFullScene = () => {
        const seq = selectedSequence !== null ? selectedSequence : 0;
        const sc = selectedScene !== null ? selectedScene : 0;
        if (!story.scenes || !story.scenes[`${seq}`] || !story.scenes[`${seq}`][sc]) return;
        const scene = story.scenes[`${seq}`][sc];
        const sId = `${seq}-${sc}`;
        let text = `SCENE ${scene.number}: ${(scene.title || "").toUpperCase()}\n\n`;
        const sceneProse = story.prose?.[sId];
        if (sceneProse && typeof sceneProse === 'object' && sceneProse.final) {
            text += sceneProse.final + "\n\n";
        }

        if (story.writing_mode === 'audio_drama') {
            try {
                exportSceneAudioDramaTxt(story as StoryExportInput, seq + 1, sc + 1, text.trim());
                showToast('Script saved', 'success');
            } catch (err) {
                showToast(`The script could not be saved: ${problemInWords(err)}`, 'error');
            }
        } else {
            const textArea = document.createElement("textarea");
            textArea.value = text;
            textArea.style.position = "fixed";
            textArea.style.left = "-9999px";
            document.body.appendChild(textArea);
            textArea.select();
            let isCopied = false;
            try { isCopied = document.execCommand('copy'); } catch { /* Said below. */ }
            document.body.removeChild(textArea);
            if (isCopied) showToast('Text copied');
            else showToast('The text could not be copied', 'error');
        }
    };

    const handleSelectLibraryStory = (targetItem: { id: string; data?: unknown } | null | undefined, targetView = 'dashboard') => {
        if (!targetItem) return;
        const liveInitData = (activeStory.initializingStoryIdRef.current === targetItem.id && activeStory.storySnapshotsByIdRef.current[targetItem.id])
            ? activeStory.storySnapshotsByIdRef.current[targetItem.id]
            : null;
        const targetData = liveInitData || targetItem.data || {};
        if (liveInitData) {
            activeStory.skipNextIdbHydrationIdRef.current = targetItem.id;
        }
        setActiveStoryId(targetItem.id);
        setStory(handOff(prepareLibraryStorySelection(handOff(targetData), targetItem.id)));
        if (targetView === 'reader') {
            params.enterReaderMode(null, null, { id: targetItem.id, story: targetData });
        } else {
            setView(targetView);
        }
    };

    // Story-window globals (the api-contract test scans this file; keep the names).
    publishAppGlobal('createDefaultStoryTemplate', createDefaultStoryTemplate);
    publishAppGlobal('hasHydratedStory', activeStory.hasHydratedStoryRef);
    publishAppGlobal('storyRef', storyRef);
    setLiveStoryProviderForAudio(() => storyRef.current);
    publishAppGlobal('setStory', setStory);

    return {
        ...activeStory,
        ...images,
        ...library,
        ...modes,
        ...ignoreRules,
        ...loreImport,
        ...loreBrowser,
        ...outlineExpansion,
        ...editors,
        updateCharacterStateForScene,
        copyFullScene,
        handleSelectLibraryStory,
        callAIRef,
        llmKeysRef,
        getLlmKeys
    };
}

export type UseStoryDomainResult = ReturnType<typeof useStoryDomain>;