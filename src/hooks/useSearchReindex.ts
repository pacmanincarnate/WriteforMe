/**
 * @module hooks/useSearchReindex
 * Keeps the search by meaning complete when the author gives it another service: vectors of two
 * services cannot be compared, so the facts of the open story are read again with the new one.
 * Other stories catch up when they are opened (`useStoryHydration`), and the built-in model does so
 * once it runs (`useLocalEmbeddingReindex`).
 */

import { useEffect, useRef } from 'react';
import { checkServiceKey, isKeyedService } from '@/services/llm';
import { resetLocalEmbeddingReadyState } from '@/services/rag';
import { useSettingsStore, type SettingsStore } from '@/stores';

/** Long enough to pass over a service on the way to another, or to finish typing a key. */
const PAUSE_MS = 1500;
const BUILT_IN = 'llamacpp';

/** The key of the service the search is on, or '' when it has none or needs none. */
function searchKey(settings: SettingsStore): string {
    const keys: Record<string, string> = {
        gemini: settings.apiKey,
        openrouter: settings.openRouterKey,
        nanogpt: settings.nanoGptKey
    };
    return (keys[settings.embeddingProvider] || '').trim();
}

export function useSearchReindex(reindex: () => unknown): void {
    const service = useSettingsStore((s) => s.embeddingProvider);
    const key = useSettingsStore(searchKey);
    // Without a key nothing was read yet, so the first key that works counts as a change.
    const indexedWith = useRef(isKeyedService(service) && !key ? '' : service);
    const reindexRef = useRef(reindex);
    reindexRef.current = reindex;

    useEffect(() => {
        if (service === indexedWith.current) return;
        if (service === BUILT_IN) {
            indexedWith.current = service;
            return;
        }
        if (isKeyedService(service) && !key) return;
        let isCurrent = true;
        const timer = setTimeout(async () => {
            if (isKeyedService(service) && (await checkServiceKey(service, key)) !== 'accepted') return;
            if (!isCurrent) return;
            // Going back to the built-in model has to read the facts again too.
            if (indexedWith.current === BUILT_IN) resetLocalEmbeddingReadyState();
            indexedWith.current = service;
            try {
                await reindexRef.current();
            } catch (error) {
                console.warn('[search] reading the facts again stopped:', error);
            }
        }, PAUSE_MS);
        return () => {
            isCurrent = false;
            clearTimeout(timer);
        };
    }, [service, key]);
}
