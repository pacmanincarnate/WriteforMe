/**
 * @module services/http/basaltProxy
 * Routes loopback Basalt / local OpenAI-compatible HTTP requests through server.js's
 * `/api/basalt-proxy` endpoint when the local EllipsisProse server is available, avoiding
 * browser CORS blocks from local servers (such as Basalt) that omit CORS headers.
 */

import { probeLocalVaultAvailability } from '@/services/storage';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export const BASALT_PROXY_PREFIX = '/api/basalt-proxy';

/** True when `rawUrl` is an `http://` loopback endpoint eligible for the local proxy. */
export function isLoopbackHttpUrl(rawUrl: string): boolean {
    try {
        const parsed = new URL(String(rawUrl || '').trim());
        return parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
    } catch {
        return false;
    }
}

/**
 * Resolves the fetch URL for a Basalt API path (e.g. `/v1/models`, `/v1/chat/completions`,
 * `/v1/embeddings`). Uses the same-origin `/api/basalt-proxy` bridge when `server.js` is
 * serving the app and the target is a loopback HTTP URL; otherwise falls back to direct fetch.
 */
export async function resolveBasaltRequestUrl(
    baseUrl: string,
    apiPath: string
): Promise<string> {
    const cleanBase = String(baseUrl || '')
        .trim()
        .replace(/\/+$/, '')
        .replace(/\/v1\/?$/i, '');
    const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
    const directUrl = `${cleanBase}${cleanPath}`;

    if (!isLoopbackHttpUrl(cleanBase)) {
        return directUrl;
    }

    const hasLocalServer = await probeLocalVaultAvailability();
    if (!hasLocalServer) {
        return directUrl;
    }

    return `${BASALT_PROXY_PREFIX}${cleanPath}?target=${encodeURIComponent(cleanBase)}`;
}
