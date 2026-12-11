/**
 * @module hooks/useStoryDomain
 * Phase 7 composer: the story-content slice of the app shell.
 *
 * Owns the open story and every wiring hook that reads or writes it:
 * selection/hydration bookkeeping (useActiveStory), cover/beat/scene images,
 * the story library, custom narrative modes, .novelignore rules, lore import
 * and browsing, outline expansion and the GESM epistemic editors. Also
 * publishes the story-window globals and holds the late-bound
 * `callAIRef` / `llmKeysRef` bridges the model catalog fills in after it is
 * constructed.
 *
 * Cross-domain values arrive as params; late-declared handlers arrive as
 * arrow thunks so the composer graph stays acyclic.
 */

import { useCallback, useRef } from 'react';
import { publishAppGlobal } from '@/compat/windowBridge';
import { setLiveStoryProviderForAudio } from '@/domain/audio';
import { createDefaultStoryTemplate } from '@/domain/lifecycle';
import type { CallAiFn } from '@/pipeline';
import { storyStore } from '@/services/storage';
import { useUiStore } from '@/stores';
import { useActiveStory } from './useActiveStory';
import { useCustomNarrativeModes } from './useCustomNarrativeModes';
import { useEpistemicEditors } from './useEpistemicEditors';
import { useLoreBrowser } from './useLoreBrowser';
import { useLoreImport } from './useLoreImport';
import { useNovelIgnoreRules } from './useNovelIgnoreRules';
import { useOutlineExpansion } from './useOutlineExpansion';
import { useStoryImages } from './useStoryImages';
import { useStoryLibrary } from './useStoryLibrary';

export interface UseStoryDomainParams {
    setLoading: (loading: boolean) => void;
    setLoadingStep: (step: string) => void;
    /** The distilled world primer is stale once lore sources change. */
    setWorldPrimer: (primer: string | null) => void;
    /**
     * Late-bound ingest handler (the app declares it below this call site).
     * Read when invoked, never at construction.
     */
    ingestLoreBatch: (lore: unknown[], options: Record<string, unknown>) => Promise<unknown[] | null | undefined>;
}

export function useStoryDomain(params: UseStoryDomainParams) {
    const showToast = useUiStore(s => s.showToast);
    const requestConfirm = useUiStore(s => s.requestConfirm);
    const selectedSequence = useUiStore(s => s.selectedSequence);
    const selectedScene = useUiStore(s => s.selectedScene);
    const view = useUiStore(s => s.view);

    const activeStory = useActiveStory();
    const { story, setStory, storyRef, activeStoryId, setActiveStoryId, deletedStoryIdsRef } = activeStory;

    // Late-bound bridges: the model catalog fills these in after it is built.
    const callAIRef = useRef<CallAiFn>(async () => '');
    const llmKeysRef = useRef({ apiKey: '', openRouterKey: '' });
    const getLlmKeys = useCallback(() => llmKeysRef.current, []);

    const images = useStoryImages({
        story,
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
        setStory, showToast,
        saveStory: storyStore?.saveStory ? (id, value) => storyStore.saveStory(id, value) : undefined
    });

    const loreImport = useLoreImport({
        story, setStory,
        setWorldPrimer: params.setWorldPrimer,
        showToast,
        setLoading: params.setLoading,
        setLoadingStep: params.setLoadingStep,
        ingestLoreBatch: params.ingestLoreBatch
    });

    const loreBrowser = useLoreBrowser(story?.lore);

    const outlineExpansion = useOutlineExpansion({ story });

    const epistemic = useEpistemicEditors({ setStory, showToast, requestConfirm });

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
        ...epistemic,
        callAIRef,
        llmKeysRef,
        getLlmKeys
    };
}

export type UseStoryDomainResult = ReturnType<typeof useStoryDomain>;