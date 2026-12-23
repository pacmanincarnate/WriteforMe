/**
 * @module hooks/useStoryHydration
 * Loads the active story from storage at startup and whenever the active story id changes
 * (Phase 6E-3, persistence half), and remembers the active id across sessions.
 *
 * Startup has two recoveries: if the saved active story is missing or blank, the most recent
 * story with content is opened instead; if nothing is stored at all, a blank default story is
 * created and the Setup view shown. Record preparation is in `@/domain/lifecycle/hydration`.
 */

import { useEffect } from 'react';
import type { MutableRefObject } from 'react';
import { STORAGE_KEYS } from '@/config';
import {
    createDefaultStoryTemplate,
    hydrateFallbackStory,
    hydrateStoredStory,
    isBlankStory,
    pickRecoverableStory,
    pickStartupFallbackStory
} from '@/domain/lifecycle';
import { syncCanonEmbeddings } from '@/services/rag';
import { storyStore } from '@/services/storage';
import type { UnifiedStoryMemory } from '@/types';
import { safeLocalStorageSet } from '@/utils';

type StoredStory = Record<string, unknown>;

/** Values the load needs that the caller declares after this hook; read when the effect runs. */
export interface StoryHydrationLateDeps {
    setWorldPrimer: (primer: string | null) => void;
    vectorStore: MutableRefObject<unknown>;
    embeddingService: MutableRefObject<{ isConfigured: () => boolean; getProviderLabel: () => string } | null>;
    ragIndexRevision?: MutableRefObject<number>;
    refreshLibrary: () => unknown;
    setView: (view: string) => void;
    view: string;
}

export interface UseStoryHydrationParams {
    activeStoryId: string;
    setActiveStoryId: (id: string) => void;
    setStory: (story: StoredStory) => unknown;
    /** True until the first load finishes; only the first load may fall back to another story. */
    isInitialMountRef: MutableRefObject<boolean>;
    /** Set once the open story reflects storage; autosave waits for it. */
    hasHydratedStoryRef: MutableRefObject<boolean>;
    /** When it equals the new active id, the story was already put in state and the load is skipped once. */
    skipNextIdbHydrationIdRef: MutableRefObject<string | null>;
    getLateDeps: () => StoryHydrationLateDeps;
    /** Test seam; defaults to the app's story store. */
    store?: Pick<typeof storyStore, 'loadStory' | 'listStories' | 'saveStory'>;
}

export const ACTIVE_STORY_STORAGE_KEY = STORAGE_KEYS.activeStoryId;

export function useStoryHydration({
    activeStoryId,
    setActiveStoryId,
    setStory,
    isInitialMountRef,
    hasHydratedStoryRef,
    skipNextIdbHydrationIdRef,
    getLateDeps,
    store = storyStore
}: UseStoryHydrationParams): void {
    useEffect(() => {
        safeLocalStorageSet(ACTIVE_STORY_STORAGE_KEY, activeStoryId);
    }, [activeStoryId]);

    useEffect(() => {
        let isMounted = true;
        let loreSyncTimer: ReturnType<typeof setTimeout> | undefined;
        const cleanup = (): void => {
            isMounted = false;
            clearTimeout(loreSyncTimer);
        };

        if (skipNextIdbHydrationIdRef.current && skipNextIdbHydrationIdRef.current === activeStoryId) {
            skipNextIdbHydrationIdRef.current = null;
            isInitialMountRef.current = false;
            hasHydratedStoryRef.current = true;
            return cleanup;
        }
        hasHydratedStoryRef.current = false;
        const deps = getLateDeps();

        /** Lazily syncs per-story canon embeddings via hash-stamped records (no global clear). */
        const scheduleLoreSync = (storyId: string, memory: UnifiedStoryMemory | undefined): void => {
            if (!memory || memory.version !== 1 || memory.canon_entries.length === 0) return;
            const startRev = deps.ragIndexRevision?.current;
            loreSyncTimer = setTimeout(async () => {
                if (!isMounted) return;
                if (deps.ragIndexRevision && deps.ragIndexRevision.current !== startRev) return;
                try {
                    const service = deps.embeddingService.current;
                    const vecStore = deps.vectorStore.current;
                    if (!service?.isConfigured() || !vecStore) return;
                    await syncCanonEmbeddings(
                        storyId,
                        memory.canon_entries,
                        memory.entities,
                        service as never,
                        vecStore as never,
                        {
                            isCurrent: () =>
                                isMounted &&
                                (!deps.ragIndexRevision || deps.ragIndexRevision.current === startRev)
                        }
                    );
                } catch (loreSyncErr) {
                    console.warn('[RAG] canon sync stopped:', loreSyncErr);
                }
            }, 0);
        };

        const loadActiveStory = async (): Promise<void> => {
            // No active id: a new story is being set up; keep the fresh template.
            if (!activeStoryId) return;
            try {
                const wasInitialMount = isInitialMountRef.current;
                let resolvedId = activeStoryId;
                let stored = await store.loadStory(activeStoryId);
                if (!isMounted) return;

                if (wasInitialMount && isBlankStory(stored)) {
                    const recovered = pickRecoverableStory(await store.listStories());
                    if (!isMounted) return;
                    if (recovered) {
                        resolvedId = recovered.id;
                        stored = recovered.data as StoredStory;
                        if (resolvedId !== activeStoryId) {
                            skipNextIdbHydrationIdRef.current = resolvedId;
                            setActiveStoryId(resolvedId);
                        }
                        console.log(
                            `[StoryStore] Recovered non-empty story '${resolvedId}' on startup instead of blank '${activeStoryId}'.`
                        );
                    }
                }

                if (stored) {
                    isInitialMountRef.current = false;
                    const hydrated = hydrateStoredStory(stored, resolvedId);
                    setStory(hydrated.story);
                    deps.setWorldPrimer(hydrated.worldPrimer as string | null);
                    hasHydratedStoryRef.current = true;
                    console.log(`Loaded active story '${resolvedId}' from storage.`);

                    // Defer canon embedding sync until hydration has returned and the story can render.
                    const hydratedMem = (hydrated.story as { memory?: UnifiedStoryMemory }).memory;
                    if (hydratedMem?.version === 1 && deps.vectorStore.current) {
                        scheduleLoreSync(resolvedId, hydratedMem);
                    }

                    if (deps.view === 'library') deps.refreshLibrary();
                } else if (wasInitialMount) {
                    // The saved id does not exist. Only the first load falls back to another story.
                    isInitialMountRef.current = false;
                    const fallback = pickStartupFallbackStory(await store.listStories());
                    if (!isMounted) return;
                    if (fallback) {
                        const hydrated = hydrateFallbackStory(fallback);
                        skipNextIdbHydrationIdRef.current = fallback.id;
                        setActiveStoryId(fallback.id);
                        setStory(hydrated.story);
                        deps.setWorldPrimer(hydrated.worldPrimer as string | null);
                        hasHydratedStoryRef.current = true;
                        const fallbackMem = (hydrated.story as { memory?: UnifiedStoryMemory }).memory;
                        if (fallbackMem?.version === 1 && deps.vectorStore.current) {
                            scheduleLoreSync(fallback.id, fallbackMem);
                        }
                    } else {
                        const defaultStory = createDefaultStoryTemplate('story_default') as unknown as StoredStory;
                        await store.saveStory('story_default', defaultStory);
                        setActiveStoryId('story_default');
                        setStory(defaultStory);
                        deps.setWorldPrimer(null);
                        hasHydratedStoryRef.current = true;
                        deps.setView('setup');
                    }

                    if (deps.view === 'library') deps.refreshLibrary();
                }
            } catch (e) {
                console.error('Failed to load active story from storage:', e);
            }
        };
        void loadActiveStory();
        return cleanup;
        // Runs on story switches only; everything else is read fresh through refs and getLateDeps.
    }, [activeStoryId]);
}
