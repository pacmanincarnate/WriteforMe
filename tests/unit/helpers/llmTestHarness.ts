import { afterEach, beforeEach, vi } from 'vitest';
import { clearOpenRouterRoutingState, setKoboldLoadedModelName } from '@/services/llm';

const originalFetch = globalThis.fetch;

export function registerLlmTestHooks(): void {
    beforeEach(() => {
        clearOpenRouterRoutingState();
        sessionStorage.clear();
        localStorage.clear();
        setKoboldLoadedModelName('');
    });

    afterEach(() => {
        globalThis.fetch = originalFetch;
        clearOpenRouterRoutingState();
        sessionStorage.clear();
        localStorage.clear();
        setKoboldLoadedModelName('');
        vi.restoreAllMocks();
    });
}

export const jsonResponse = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' }
    });
