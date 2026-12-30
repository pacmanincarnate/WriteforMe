/**
 * @module services/llm/keyCheck
 * Asks a cloud service whether it accepts an API key, with a request that costs nothing. The answer
 * is kept until the page is reloaded, so a key is asked about once.
 */

import { CLOUD_API_URLS } from '@/config';
import { fetchWithTimeout } from '@/services/http';
import { PROVIDER_NAMES, type ProviderId } from '@/types';

/** `unreachable` is no answer at all: offline, blocked, or a fault at the service. */
export type KeyState = 'accepted' | 'rejected' | 'unreachable';

export type KeyedService = Extract<ProviderId, 'gemini' | 'openrouter' | 'nanogpt' | 'anthropic'>;

const CHECK_TIMEOUT_MS = 15000;

interface KeyRequest {
    url: string;
    method?: 'POST';
    headers: (key: string) => Record<string, string>;
    /** Statuses that mean the key itself is wrong. */
    rejects: readonly number[];
}

const KEY_REQUESTS: Record<KeyedService, KeyRequest> = {
    gemini: {
        url: `${CLOUD_API_URLS.geminiModels}?pageSize=1`,
        headers: (key) => ({ 'x-goog-api-key': key }),
        // Google answers a wrong key with 400 and a restricted one with 403.
        rejects: [400, 401, 403]
    },
    openrouter: {
        url: CLOUD_API_URLS.openRouterKeyInfo,
        headers: (key) => ({ Authorization: `Bearer ${key}` }),
        rejects: [401, 403]
    },
    nanogpt: {
        url: CLOUD_API_URLS.nanoGptBalance,
        method: 'POST',
        headers: (key) => ({ 'x-api-key': key }),
        rejects: [401, 403]
    },
    anthropic: {
        url: `${CLOUD_API_URLS.anthropicModels}?limit=1`,
        headers: (key) => ({
            'x-api-key': key,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
        }),
        rejects: [401, 403]
    }
};

const answers = new Map<string, KeyState>();
/** Questions still open, so two fields with the same key ask once. */
const open = new Map<string, Promise<KeyState>>();
const answerId = (service: KeyedService, key: string): string => `${service} ${key.trim()}`;

export function isKeyedService(service: unknown): service is KeyedService {
    return typeof service === 'string' && service in KEY_REQUESTS;
}

/** What the service said about this key before, if it was asked. */
export function knownKeyState(service: KeyedService, key: string): KeyState | undefined {
    return answers.get(answerId(service, key));
}

async function askService(service: KeyedService, key: string): Promise<KeyState> {
    const { url, method = 'GET', headers, rejects } = KEY_REQUESTS[service];
    try {
        const response = await fetchWithTimeout(url, { method, headers: headers(key) }, CHECK_TIMEOUT_MS);
        if (response.ok) return 'accepted';
        return rejects.includes(response.status) ? 'rejected' : 'unreachable';
    } catch {
        // The error can carry the request, and with it the key, so it is not logged.
        return 'unreachable';
    }
}

export async function checkServiceKey(service: KeyedService, key: string): Promise<KeyState> {
    const id = answerId(service, key);
    const known = answers.get(id);
    if (known) return known;
    const asked = open.get(id) ?? askService(service, key.trim());
    open.set(id, asked);
    const state = await asked;
    open.delete(id);
    // No answer is asked for again next time.
    if (state !== 'unreachable') answers.set(id, state);
    return state;
}

/** What is wrong with the key, in a few words, or '' when nothing is. */
export function keyProblem(service: KeyedService, state: KeyState | undefined): string {
    if (state === 'rejected') return `${PROVIDER_NAMES[service]} did not accept this key`;
    if (state === 'unreachable') return `${PROVIDER_NAMES[service]} could not be reached`;
    return '';
}

/** Forgets every answer. */
export function forgetKeyStates(): void {
    answers.clear();
}
