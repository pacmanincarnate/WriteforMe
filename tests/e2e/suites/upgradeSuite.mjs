import fs from 'node:fs';
import path from 'node:path';
import { getFreePort, launchChromeSession, sleep, waitForAppMount } from '../lib/cdpSession.mjs';
import { startStaticHttpServer } from '../lib/httpServers.mjs';
import { ensureLegacySite } from '../lib/legacyBaseline.mjs';
import { buildSeedFixtureScript } from '../lib/seedFixture.mjs';

export async function runUpgradeScenario({ rootDir, port, cdpPort, userDataDir, results }) {
    const legacySiteDir = ensureLegacySite();
    const distDir = path.join(rootDir, 'dist');
    if (!fs.existsSync(path.join(distDir, 'index.html'))) throw new Error('dist/index.html missing');

    let server = null;
    let session = null;
    try {
        // Step A: Boot legacy app on fixed origin & seed IDB + localStorage via real app APIs
        server = await startStaticHttpServer({ port, staticDir: legacySiteDir, indexFile: 'index.html' });
        session = await launchChromeSession(userDataDir, cdpPort);
        const originUrl = `http://127.0.0.1:${port}/`;
        await waitForAppMount(session.cdp, originUrl);
        await session.cdp.eval(buildSeedFixtureScript(), true);
        await session.cdp.eval(`window.EllipsisProseBridge.setModelConfig({ provider: 'gemini', apiKey: 'AIzaGoldenTestKey12345' })`, true);
        await waitForAppMount(session.cdp, originUrl);
        await sleep(800);
        // The old hand-written worker installs here; the new build has to take over from it below.
        let legacyWorker = { registered: false, cacheNames: [] };
        for (let i = 0; i < 20; i++) {
            legacyWorker = await session.cdp.eval(`(async () => {
                const reg = await navigator.serviceWorker.getRegistration();
                return { registered: Boolean(reg && reg.active), cacheNames: await caches.keys() };
            })()`, true);
            if (legacyWorker.registered && legacyWorker.cacheNames.some((n) => n.startsWith('ellipsisprose-static-'))) break;
            await sleep(500);
        }
        // Navigate to about:blank so Chrome flushes LevelDB localStorage cleanly before process exit
        await session.cdp.send('Page.navigate', { url: 'about:blank' });
        await sleep(500);
        await session.close();
        session = null;
        await server.close();
        server = null;

        // Step B: Start Vite dist/ on the EXACT SAME origin & Chrome profile
        const cdpPort2 = await getFreePort();
        server = await startStaticHttpServer({ port, staticDir: distDir, indexFile: 'index.html' });
        session = await launchChromeSession(userDataDir, cdpPort2);
        await waitForAppMount(session.cdp, originUrl);
        await sleep(700);

        const upgraded = await session.cdp.eval(`(async () => {
            const story = await window.storyStore.loadStory('golden_story_1');
            const logs = await window.logStore.loadLogs('golden_story_1').catch(() => []);
            return {
                activeId: localStorage.getItem('ellipsisprose_active_story_id'),
                geminiKey: localStorage.getItem('gemini_api_key'),
                slopCfg: localStorage.getItem('ellipsisprose_slop_config_v1'),
                storyTitle: story?.title,
                worldPrimer: story?.world_primer,
                proseLen: story?.prose?.['0-0']?.final?.length || 0,
                castLen: story?.cast?.length || 0,
                logsLen: Array.isArray(logs) ? logs.length : 0,
                uiHasTitle: document.body.innerText.includes('The Salt Clock')
            };
        })()`, true);

        const ok = upgraded.activeId === 'golden_story_1'
            && upgraded.geminiKey === 'AIzaGoldenTestKey12345'
            && Boolean(upgraded.slopCfg)
            && upgraded.storyTitle === 'The Salt Clock'
            && upgraded.worldPrimer?.includes('Oakhaven')
            && upgraded.proseLen > 100
            && upgraded.castLen === 2
            && upgraded.uiHasTitle
            && session.exceptions.length === 0;

        if (ok) {
            results.passed.push('Upgrade migration preserves 100% IDB + localStorage user data');
            console.log('  [PASS] Upgrade migration preserves 100% IDB + localStorage user data');
        } else {
            results.failed.push({ name: 'Upgrade migration', detail: JSON.stringify(upgraded) });
            console.error('  [FAIL] Upgrade migration ->', upgraded);
        }

        let takeover = null;
        for (let i = 0; i < 40; i++) {
            takeover = await session.cdp.eval(`(async () => {
                const reg = await navigator.serviceWorker.getRegistration();
                const names = await caches.keys();
                const precacheName = names.find((n) => n.startsWith('workbox-precache'));
                return {
                    active: Boolean(reg && reg.active && reg.active.state === 'activated'),
                    cacheNames: names,
                    precachedCount: precacheName ? (await (await caches.open(precacheName)).keys()).length : 0,
                    storyTitle: (await window.storyStore.loadStory('golden_story_1'))?.title
                };
            })()`, true);
            if (takeover.active && takeover.precachedCount >= 15 && !takeover.cacheNames.some((n) => n.startsWith('ellipsisprose-static-'))) break;
            await sleep(500);
        }
        const hadLegacyCache = legacyWorker.registered && legacyWorker.cacheNames.some((n) => n.startsWith('ellipsisprose-static-'));
        const takeoverName = 'Upgrade: new service worker replaces the old one, removes its cache and leaves user data alone';
        const takeoverOk = hadLegacyCache && takeover.active && takeover.precachedCount >= 15
            && !takeover.cacheNames.some((n) => n.startsWith('ellipsisprose-static-'))
            && takeover.storyTitle === 'The Salt Clock';
        if (takeoverOk) {
            results.passed.push(takeoverName);
            console.log(`  [PASS] ${takeoverName}`);
        } else {
            const detail = JSON.stringify({ legacyWorker, takeover });
            results.failed.push({ name: takeoverName, detail });
            console.error(`  [FAIL] ${takeoverName} -> ${detail}`);
        }
    } finally {
        if (session) await session.close();
        if (server) await server.close();
    }
}
