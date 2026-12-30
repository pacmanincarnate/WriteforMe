import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSearchReindex } from '@/hooks';
import { forgetKeyStates } from '@/services/llm';
import { useSettingsStore } from '@/stores';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('reading the facts again for another search service', () => {
    const reindex = vi.fn();
    const before = useSettingsStore.getState();
    let root: Root;
    const start = (settings: Partial<typeof before>) => {
        useSettingsStore.setState(settings);
        function Shell() {
            useSearchReindex(reindex);
            return null;
        }
        root = createRoot(document.createElement('div'));
        act(() => root.render(<Shell />));
    };
    const change = (settings: Partial<typeof before>) => act(() => useSettingsStore.setState(settings));
    const wait = () => act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
    const answerWith = (status: number) =>
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('{}', { status }))
        );

    beforeEach(() => {
        vi.useFakeTimers();
        forgetKeyStates();
        reindex.mockReset();
        answerWith(200);
    });
    afterEach(() => {
        act(() => root.unmount());
        useSettingsStore.setState(before, true);
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('does nothing on a start, and reads once after a change', async () => {
        start({ embeddingProvider: 'gemini', apiKey: 'key' });
        await wait();
        expect(reindex).not.toHaveBeenCalled();
        // Passed over on the way to the last one.
        change({ embeddingProvider: 'codex' });
        change({ embeddingProvider: 'basalt' });
        await wait();
        await wait();
        expect(reindex).toHaveBeenCalledTimes(1);
    });

    it('waits for a key that the service accepts', async () => {
        start({ embeddingProvider: 'gemini', apiKey: 'key', openRouterKey: '' });
        change({ embeddingProvider: 'openrouter' });
        await wait();
        answerWith(401);
        change({ openRouterKey: 'half' });
        await wait();
        expect(reindex).not.toHaveBeenCalled();
        answerWith(200);
        change({ openRouterKey: 'whole' });
        await wait();
        expect(reindex).toHaveBeenCalledTimes(1);
    });

    it('counts the first key as a change, and leaves the built-in model to its own start', async () => {
        start({ embeddingProvider: 'gemini', apiKey: '' });
        change({ apiKey: 'key' });
        await wait();
        expect(reindex).toHaveBeenCalledTimes(1);
        change({ embeddingProvider: 'llamacpp' });
        await wait();
        expect(reindex).toHaveBeenCalledTimes(1);
    });
});
