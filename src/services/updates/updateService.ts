/**
 * @module services/updates/updateService
 * Skipped-update persistence, cache-clearing hard-reload helper, and the public
 * updates surface (types + web checker re-exported).
 */

import { STORAGE_KEYS } from '@/config';

export * from './updateTypes';
export * from './updateWebChecker';
/** Reads the update key the user previously chose to skip. */
export function getSkippedUpdateKey(): string {
    try {
        return localStorage.getItem(STORAGE_KEYS.skippedUpdateKey) || '';
    } catch {
        return '';
    }
}

/** Persists a skipped update key so the modal does not reopen for that version/build automatically. */
export function setSkippedUpdateKey(key: string): void {
    try {
        if (key) localStorage.setItem(STORAGE_KEYS.skippedUpdateKey, key);
        else localStorage.removeItem(STORAGE_KEYS.skippedUpdateKey);
    } catch {
        // Ignore storage restrictions
    }
}

/**
 * Clears EllipsisProse & Workbox service-worker caches (leaving IndexedDB and localStorage
 * stories/settings untouched), activates any waiting service worker, primes the HTTP cache,
 * and performs a hard-reload navigation.
 */
export async function performHardReloadUpdate(): Promise<void> {
    if (typeof window === 'undefined') return;

    if ('caches' in window && typeof window.caches?.keys === 'function') {
        try {
            const cacheNames = await window.caches.keys();
            await Promise.all(
                cacheNames
                    .filter(
                        (name) =>
                            name.startsWith('workbox-precache-') ||
                            name.startsWith('ellipsisprose-')
                    )
                    .map((name) => window.caches.delete(name))
            );
        } catch {
            // Ignore cache storage errors
        }
    }

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(
                regs.map(async (reg) => {
                    try {
                        await reg.update();
                    } catch {
                        // Ignore update errors
                    }
                    if (reg.waiting) {
                        try {
                            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                        } catch {
                            // Ignore postMessage errors
                        }
                    }
                })
            );
        } catch {
            // Ignore SW registration errors
        }
    }

    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('_ep_updated');

    if (typeof fetch === 'function') {
        try {
            await fetch(cleanUrl.toString(), {
                cache: 'reload',
                credentials: 'same-origin'
            });
        } catch {
            // Best-effort cache refresh
        }
    }

    const reloadUrl = new URL(cleanUrl.toString());
    reloadUrl.searchParams.set('_ep_updated', String(Date.now()));
    window.location.replace(reloadUrl.toString());
}
