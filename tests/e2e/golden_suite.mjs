/**
 * EllipsisProse Permanent Golden Regression E2E Test Suite
 *
 * Pure Node.js + Chrome DevTools Protocol (zero third-party runtime deps).
 * Thin CLI runner dispatching across tests/e2e/suites/*.mjs.
 *
 * Modes:
 *   --mode legacy | local | subpath | singlefile | upgrade | pipeline | pipeline-legacy | pipeline-parity | live
 * Optional:
 *   --screenshots <dir>  Capture light/dark desktop (1440x900) & mobile (390x844) PNGs
 *   --out <file>         pipeline/live modes: write the run transcript as JSON
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getFreePort, launchChromeSession, waitForAppMount } from './lib/cdpSession.mjs';
import { startLocalAppServer, startStaticHttpServer } from './lib/httpServers.mjs';
import { ensureLegacySite } from './lib/legacyBaseline.mjs';
import { buildSeedFixtureScript } from './lib/seedFixture.mjs';
import { createLiveLlm, liveConfigFromEnv, startLiveRelay } from './liveLlm.mjs';
import { runCoreSuite } from './suites/coreSuite.mjs';
import { runOfflineSuite } from './suites/offlineSuite.mjs';
import { comparePipelineRuns, runBridgeStartScenario, runPipelineScenario } from './suites/pipelineSuite.mjs';
import { createScriptedLlm, runLiveScenarios } from './suites/liveSuite.mjs';
import { runUpgradeScenario } from './suites/upgradeSuite.mjs';

export { buildSeedFixtureScript };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
// Full page loads performed by runCoreSuite (initial mount, post-seed reload, and two reloads in persistenceEditorSuite).
const CORE_SUITE_PAGE_LOADS = 4;

function parseArgs(argv) {
    const opts = { mode: 'local', screenshots: '', out: '' };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--mode' && argv[i + 1]) opts.mode = argv[++i];
        else if (argv[i] === '--screenshots' && argv[i + 1]) opts.screenshots = path.resolve(argv[++i]);
        else if (argv[i] === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    }
    return opts;
}

async function runMode(opts) {
    const results = { mode: opts.mode, passed: [], failed: [] };
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'ellipsis-golden-'));
    const userDataDir = path.join(tmpBase, 'chrome-prof');
    const dataDir = path.join(tmpBase, 'vault-data');
    fs.mkdirSync(dataDir, { recursive: true });

    let server = null;
    let session = null;

    try {
        const port = await getFreePort();
        const cdpPort = await getFreePort();

        if (opts.mode === 'legacy') {
            server = await startStaticHttpServer({ port, staticDir: ensureLegacySite(), indexFile: 'index.html' });
            session = await launchChromeSession(userDataDir, cdpPort);
            await runCoreSuite({ ...session, baseUrl: `http://127.0.0.1:${port}/`, screenshotDir: opts.screenshots, results, isLegacy: true });
        } else if (opts.mode === 'local') {
            const distDir = path.join(ROOT_DIR, 'dist');
            if (!fs.existsSync(path.join(distDir, 'index.html'))) {
                throw new Error('dist/index.html missing — run npm run build first');
            }
            server = await startLocalAppServer({ port, staticDir: distDir, dataDir });
            session = await launchChromeSession(userDataDir, cdpPort);
            await runCoreSuite({ ...session, baseUrl: `http://127.0.0.1:${port}/`, screenshotDir: opts.screenshots, results, isLegacy: false });
            await runOfflineSuite({ ...session, baseUrl: `http://127.0.0.1:${port}/`, stopServer: () => server.close(), results });
        } else if (opts.mode === 'subpath') {
            const distDir = path.join(ROOT_DIR, 'dist');
            if (!fs.existsSync(path.join(distDir, 'index.html'))) {
                throw new Error('dist/index.html missing — run npm run build first');
            }
            server = await startStaticHttpServer({ port, mountPrefix: '/WriteforMe/', staticDir: distDir, indexFile: 'index.html' });
            session = await launchChromeSession(userDataDir, cdpPort);
            await runCoreSuite({ ...session, baseUrl: `http://127.0.0.1:${port}/WriteforMe/`, screenshotDir: opts.screenshots, results, isLegacy: false });
            const nonStatusApi404s = session.api404Responses.filter((r) => !String(r.url || '').endsWith('/api/storage/status'));
            const api404CheckName = 'Subpath mode emits at most 1 /api/storage/status probe per load and 0 other /api/storage/* 404s';
            if (session.api404Responses.length <= CORE_SUITE_PAGE_LOADS && nonStatusApi404s.length === 0) {
                results.passed.push(api404CheckName);
                console.log(`  [PASS] ${api404CheckName} (observed ${session.api404Responses.length} status probe(s))`);
            } else {
                const detail = `observed ${session.api404Responses.length} total (${nonStatusApi404s.length} non-status): ${JSON.stringify(session.api404Responses.slice(0, 5))}`;
                results.failed.push({ name: api404CheckName, detail });
                console.error(`  [FAIL] ${api404CheckName} -> ${detail}`);
            }
            await runOfflineSuite({ ...session, baseUrl: `http://127.0.0.1:${port}/WriteforMe/`, stopServer: () => server.close(), results });
        } else if (opts.mode === 'singlefile') {
            const sfDir = path.join(ROOT_DIR, 'dist-singlefile');
            const sfFile = path.join(sfDir, 'EllipsisProse-portable.html');
            if (!fs.existsSync(sfFile)) {
                throw new Error('dist-singlefile/EllipsisProse-portable.html missing — run npm run build:singlefile first');
            }
            server = await startStaticHttpServer({ port, staticDir: sfDir, indexFile: 'EllipsisProse-portable.html' });
            session = await launchChromeSession(userDataDir, cdpPort);
            await runCoreSuite({ ...session, baseUrl: `http://127.0.0.1:${port}/`, screenshotDir: opts.screenshots, results, isLegacy: false });

            const fileState = await waitForAppMount(session.cdp, pathToFileURL(sfFile).href);
            if (fileState.rootLen > 2000 && fileState.promptCount >= 59 && session.exceptions.length === 0) {
                results.passed.push('Singlefile direct file:/// boot mounts cleanly with all prompts');
                console.log('  [PASS] Singlefile direct file:/// boot mounts cleanly with all prompts');
            } else {
                results.failed.push({ name: 'Singlefile direct file:/// boot', detail: JSON.stringify(fileState) });
                console.error('  [FAIL] Singlefile direct file:/// boot');
            }
        } else if (opts.mode === 'pipeline' || opts.mode === 'pipeline-legacy' || opts.mode === 'pipeline-parity') {
            const distDir = path.join(ROOT_DIR, 'dist');
            const runOn = async (label) => {
                const runPort = await getFreePort();
                const runCdpPort = await getFreePort();
                const profile = path.join(tmpBase, `chrome-prof-${label}`);
                if (label === 'legacy') {
                    server = await startStaticHttpServer({ port: runPort, staticDir: ensureLegacySite(), indexFile: 'index.html' });
                } else {
                    if (!fs.existsSync(path.join(distDir, 'index.html'))) throw new Error('dist/index.html missing — run npm run build first');
                    server = await startStaticHttpServer({ port: runPort, staticDir: distDir, indexFile: 'index.html' });
                }
                session = await launchChromeSession(profile, runCdpPort);
                const run = await runPipelineScenario({ ...session, baseUrl: `http://127.0.0.1:${runPort}/`, results, label });
                await runBridgeStartScenario({ ...session, baseUrl: `http://127.0.0.1:${runPort}/`, results, label });
                await session.close();
                session = null;
                await server.close();
                server = null;
                return run;
            };
            const runs = {};
            if (opts.mode !== 'pipeline') runs.legacy = await runOn('legacy');
            if (opts.mode !== 'pipeline-legacy') runs.modular = await runOn('modular');
            const promptDiffs = opts.mode === 'pipeline-parity' ? comparePipelineRuns(runs.legacy, runs.modular, results) : undefined;
            if (opts.out) {
                const report = {};
                for (const [label, run] of Object.entries(runs)) report[label] = { transcript: run.transcript, digest: run.digest };
                if (promptDiffs) report.promptDiffs = promptDiffs;
                fs.mkdirSync(path.dirname(opts.out), { recursive: true });
                fs.writeFileSync(opts.out, JSON.stringify(report, null, 2));
                console.log(`[golden] Wrote pipeline transcript -> ${opts.out}`);
            }
        } else if (opts.mode === 'live') {
            const scripted = process.env.LIVE_LLM_SCRIPTED === '1';
            const config = liveConfigFromEnv();
            if (!scripted && !config.hasCredentials) {
                console.log('[live] SKIPPED: ANTHROPIC_API_KEY is not set. Nothing was run.');
                console.log('\n=== GOLDEN SUITE SUMMARY [live] ===\nSkipped: no ANTHROPIC_API_KEY');
                return;
            }
            const distDir = path.join(ROOT_DIR, 'dist');
            if (!fs.existsSync(path.join(distDir, 'index.html'))) throw new Error('dist/index.html missing — run npm run build first');
            const llm = scripted ? createScriptedLlm() : createLiveLlm(config);
            console.log(scripted
                ? '[live] Using the scripted model (LIVE_LLM_SCRIPTED=1): no network, no cost.'
                : `[live] Model ${config.model}, effort ${config.effort}, at most ${config.maxCalls} calls. This spends real API credit.`);
            server = await startStaticHttpServer({ port, staticDir: distDir, indexFile: 'index.html' });
            const relay = await startLiveRelay({ llm, allowedOrigin: `http://127.0.0.1:${port}` });
            try {
                session = await launchChromeSession(userDataDir, cdpPort);
                const timeoutMs = (Number.parseInt(process.env.LIVE_LLM_TIMEOUT_MINUTES || '', 10) || 30) * 60000;
                const run = await runLiveScenarios({ ...session, baseUrl: `http://127.0.0.1:${port}/`, results, relay, llm, timeoutMs });
                const u = llm.usage;
                console.log(`[live] Usage: ${u.calls} model calls, ${u.inputTokens.toLocaleString()} input tokens, ${u.outputTokens.toLocaleString()} output tokens`
                    + `${u.truncated ? `, ${u.truncated} hit the output cap` : ''}${u.refusals ? `, ${u.refusals} declined` : ''}`);
                if (opts.out && run) {
                    fs.mkdirSync(path.dirname(opts.out), { recursive: true });
                    fs.writeFileSync(opts.out, JSON.stringify({ model: llm.config.model, usage: u, ...run }, null, 2));
                    console.log(`[golden] Wrote live transcript -> ${opts.out}`);
                }
            } finally {
                await relay.close();
            }
        } else if (opts.mode === 'upgrade') {
            await runUpgradeScenario({ rootDir: ROOT_DIR, port, cdpPort, userDataDir, results });
        } else {
            throw new Error(`Unknown mode: ${opts.mode}`);
        }
    } finally {
        if (session) await session.close();
        if (server) await server.close();
        try { fs.rmSync(tmpBase, { recursive: true, force: true }); } catch (_) {}
    }

    console.log(`\n=== GOLDEN SUITE SUMMARY [${opts.mode}] ===`);
    console.log(`Passed: ${results.passed.length} | Failed: ${results.failed.length}`);
    if (results.failed.length > 0) {
        console.error('Failures:', JSON.stringify(results.failed, null, 2));
        process.exit(1);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
    const opts = parseArgs(process.argv.slice(2));
    console.log(`Running EllipsisProse Golden Suite (mode=${opts.mode})...`);
    runMode(opts).catch((err) => {
        console.error('[GOLDEN SUITE FATAL]:', err);
        process.exit(1);
    });
}
