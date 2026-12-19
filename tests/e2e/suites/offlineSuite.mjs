import { sleep, waitForAppMount } from '../lib/cdpSession.mjs';

/**
 * Offline support (service worker built from src/sw.ts). Runs after the core suite, on the same
 * browser profile, so the story the suite saved is still in IndexedDB. The server is stopped for
 * real (no network emulation), the page is reloaded, and the app has to come up from the precache
 * with the user's data intact. `stopServer` leaves nothing listening on the port.
 */
export async function runOfflineSuite({ cdp, exceptions, baseUrl, stopServer, results }) {
    const assert = (name, cond, detail = '') => {
        if (cond) {
            results.passed.push(name);
            console.log(`  [PASS] ${name}`);
        } else {
            results.failed.push({ name, detail });
            console.error(`  [FAIL] ${name}${detail ? ' -> ' + detail : ''}`);
        }
    };

    await waitForAppMount(cdp, baseUrl);
    let sw = null;
    for (let i = 0; i < 40; i++) {
        sw = await cdp.eval(`(async () => {
            const reg = await navigator.serviceWorker.getRegistration();
            const names = await caches.keys();
            const precacheName = names.find((n) => n.startsWith('workbox-precache'));
            const precached = precacheName ? (await (await caches.open(precacheName)).keys()).map((r) => r.url) : [];
            const stories = await window.storyStore.listStories();
            return {
                active: Boolean(reg && reg.active && reg.active.state === 'activated'),
                controlled: Boolean(navigator.serviceWorker.controller),
                script: reg && reg.active ? reg.active.scriptURL : '',
                scope: reg ? reg.scope : '',
                cacheNames: names,
                precachedCount: precached.length,
                hasIndex: precached.some((u) => u.includes('index.html')),
                storyIds: stories.map((st) => st.id).sort()
            };
        })()`, true);
        if (sw.active && sw.controlled && sw.precachedCount >= 15) break;
        await sleep(500);
    }
    assert('Offline: service worker is active, controls the page and is scoped to the app path',
        sw.active && sw.controlled && sw.script === baseUrl + 'sw.js' && sw.scope === baseUrl, JSON.stringify({ ...sw, storyIds: undefined }));
    assert('Offline: every built file is precached and no legacy cache is left behind',
        sw.precachedCount >= 15 && sw.hasIndex && !sw.cacheNames.some((n) => n.startsWith('ellipsisprose-static-')),
        JSON.stringify({ precachedCount: sw.precachedCount, cacheNames: sw.cacheNames }));

    await stopServer();
    const exceptionsBefore = exceptions.length;
    let offlineState = null;
    let offlineError = '';
    try {
        offlineState = await waitForAppMount(cdp, baseUrl);
    } catch (err) {
        offlineError = String(err && err.message ? err.message : err);
    }
    assert('Offline: app boots from the precache with the server stopped',
        Boolean(offlineState) && offlineState.rootLen > 2000 && offlineState.promptCount >= 59, offlineError || JSON.stringify(offlineState));

    const after = offlineState
        ? await cdp.eval(`(async () => {
            const stories = await window.storyStore.listStories();
            return { storyIds: stories.map((st) => st.id).sort(), activeId: localStorage.getItem('ellipsisprose_active_story_id') };
        })()`, true)
        : { storyIds: [], activeId: null };
    assert('Offline: stories and settings in the browser are untouched by the worker',
        sw.storyIds.length > 0 && JSON.stringify(after.storyIds) === JSON.stringify(sw.storyIds) && Boolean(after.activeId),
        JSON.stringify({ before: sw.storyIds, after }));
    assert('Offline: no uncaught exceptions while offline', exceptions.length === exceptionsBefore, exceptions.slice(exceptionsBefore).join(' | '));
}
