import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, waitForAppMount } from '../lib/cdpSession.mjs';

const SUITES_DIR = path.dirname(fileURLToPath(import.meta.url));

// Hosts the app would call for real LLM / embedding / image work. Blocked in pipeline modes so the
// mocked run is hermetic and never depends on (or leaks to) a provider.
export const PIPELINE_BLOCKED_URLS = [
    '*generativelanguage.googleapis.com*',
    '*openrouter.ai*',
    '*nano-gpt.com*',
    '*api.elevenlabs.io*',
    '*://localhost:5001/*',
    '*://127.0.0.1:5001/*',
    '*://localhost:8188/*',
    '*://127.0.0.1:8188/*'
];
const PIPELINE_TARGET_PROSE_SCENES = 2;
const PIPELINE_STAGE_ORDER = [
    'Conceptual Development',
    'Character Developer',
    'Story Arc Agent',
    'Act Agent',
    'Sequence Agent',
    'Scene Agent',
    'Writing Agent',
    'Archivist'
];

/** Installs the scripted LLM (fixtures/mockLlm.js) behind window.__callAIOverride and starts a transcript. */
export async function installPipelineMock(cdp) {
    const mockSource = fs.readFileSync(path.join(SUITES_DIR, '..', 'fixtures', 'mockLlm.js'), 'utf8');
    await cdp.eval(mockSource, false);
    await cdp.eval(`(() => {
        const normalize = (text) => String(text || '')
            .replace(/story_\\d{9,}(?:_[a-z0-9]+)?/g, 'story_ID')
            .replace(/\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?Z?/g, 'ISO_TIME')
            .replace(/\\b\\d{12,}\\b/g, 'EPOCH');
        const hash = (text) => {
            let h = 2166136261;
            for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
            return ('0000000' + h.toString(16)).slice(-8);
        };
        // Returning values just above 0.5 makes sort(() => 0.5 - Math.random()) deterministic across runs/builds.
        let draws = 0;
        Math.random = () => 0.5 + (++draws) * 1e-9;
        window.__goldenTranscript = [];
        window.__goldenPrompts = [];
        window.__callAIOverride = async (prompt, systemPrompt, isJson, logName, role) => {
            if (String(prompt).includes('redrawing the coastline')) window.__goldenBridgeConceptSeen = true;
            const out = await window.__goldenMockLlm(prompt, systemPrompt, isJson, logName);
            const comparable = String(logName || '') === 'Lore Extraction Agent'
                ? String(prompt || '')
                    .replace(/<current_status_quo>[\\s\\S]*?<\\/current_status_quo>/, '<current_status_quo/>')
                    .replace(/<current_lore_topics>[\\s\\S]*?<\\/current_lore_topics>/, '<current_lore_topics/>')
                : prompt;
            const np = normalize(comparable);
            const ns = normalize(systemPrompt);
            window.__goldenPrompts.push({ prompt: np, system: ns });
            window.__goldenTranscript.push({
                logName: String(logName || ''),
                role: String(role || ''),
                isJson: Boolean(isJson),
                promptLen: np.length,
                promptHash: hash(np),
                systemLen: ns.length,
                systemHash: hash(ns),
                outLen: String(out || '').length
            });
            return out;
        };
        return true;
    })()`, false);
}

/**
 * External automation path: `EllipsisProseBridge.startNewStory` (what mcp-server's start_new_story
 * sends) must fill the Setup form AND actually start generation with that concept.
 */
export async function runBridgeStartScenario({ cdp, baseUrl, results, label }) {
    const assert = (name, cond, detail = '') => {
        if (cond) {
            results.passed.push(name);
            console.log(`  [PASS] ${name}`);
        } else {
            results.failed.push({ name, detail });
            console.error(`  [FAIL] ${name}${detail ? ` -> ${detail}` : ''}`);
        }
    };
    await waitForAppMount(cdp, baseUrl);
    await sleep(600);
    await installPipelineMock(cdp);
    const concept = 'A cartographer discovers her maps are redrawing the coastline overnight.';
    const reply = await cdp.eval(`window.EllipsisProseBridge.startNewStory(${JSON.stringify({ title: 'Bridge Started Story', concept, isAutopilot: false })})`, true);
    let seen = { calls: 0, conceptInPrompt: false };
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
        await sleep(300);
        seen = await cdp.eval(`({ calls: window.__goldenTranscript.length, conceptInPrompt: Boolean(window.__goldenBridgeConceptSeen) })`, false);
        if (seen.calls > 0) break;
    }
    assert(`Bridge[${label}]: startNewStory starts generation with the supplied concept`,
        reply && reply.status === 'started' && seen.calls > 0 && seen.conceptInPrompt,
        JSON.stringify({ reply, seen }));
    // Let the run settle so teardown does not race in-flight work.
    for (let i = 0; i < 120; i++) {
        const st = await cdp.eval('window.EllipsisProseBridge.getPipelineStatus()', true);
        if (!st.loading) break;
        await sleep(500);
    }
}

/** Page script: fill the Setup form through the DOM and start Autopilot through its confirm modal. */
export function startAutopilotFromSetupExpr(title, concept) {
    return `(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        window.setView('setup');
        await wait(500);
        const setVal = (el, v) => {
            const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        };
        const field = (name) => document.querySelector('main [aria-label="' + name + '"]');
        const title = field('Title');
        const concept = field('Concept');
        if (!title || !concept) return { ok: false, reason: 'setup fields not found' };
        setVal(title, ${JSON.stringify(title)});
        setVal(concept, ${JSON.stringify(concept)});
        await wait(700);
        const isStart = (b) => /^Start\\s+Autopilot$/i.test((b.innerText || '').trim());
        const startBtn = Array.from(document.querySelectorAll('button')).find((b) => isStart(b) && !b.disabled);
        if (!startBtn) return { ok: false, reason: 'Start Autopilot button not found or disabled' };
        startBtn.click();
        // The confirm modal renders a second "Start Autopilot" button.
        let confirmed = false;
        for (let i = 0; i < 40 && !confirmed; i++) {
            await wait(100);
            const matches = Array.from(document.querySelectorAll('button')).filter(isStart);
            if (matches.length >= 2) { matches[matches.length - 1].click(); confirmed = true; }
        }
        return { ok: confirmed, reason: confirmed ? '' : 'confirm modal did not appear' };
    })()`;
}

/** Page script: switch Continuous Autopilot off and wait for the pipeline to go idle. */
export const STOP_AUTOPILOT_EXPR = `(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        let st = await window.EllipsisProseBridge.getPipelineStatus();
        if (st.continuousAutopilot) window.toggleContinuousAutopilot();
        for (let i = 0; i < 300; i++) {
            await wait(200);
            st = await window.EllipsisProseBridge.getPipelineStatus();
            if (!st.continuousAutopilot && !st.loading) return { idle: true };
        }
        return { idle: false, st };
    })()`;

/**
 * Mocked-LLM end-to-end pipeline scenario. Uses the real UI path (Setup form -> Start Autopilot ->
 * confirm) and the window.__callAIOverride seam, both present in the legacy app and the modular build.
 */
export async function runPipelineScenario({ cdp, exceptions, baseUrl, results, label }) {
    const assert = (name, cond, detail = '') => {
        const full = `${name}`;
        if (cond) {
            results.passed.push(full);
            console.log(`  [PASS] ${full}`);
        } else {
            results.failed.push({ name: full, detail });
            console.error(`  [FAIL] ${full}${detail ? ` -> ${detail}` : ''}`);
        }
    };

    await cdp.send('Network.setBlockedURLs', { urls: PIPELINE_BLOCKED_URLS });
    await waitForAppMount(cdp, baseUrl);
    // Autopilot asks for a key before it starts. The mock answers every call, so any text will do.
    await cdp.eval(`localStorage.setItem('gemini_api_key', 'golden-mock')`, false);
    await waitForAppMount(cdp, baseUrl);
    await sleep(600);

    await installPipelineMock(cdp);

    const started = await cdp.eval(startAutopilotFromSetupExpr('Golden Pipeline Run',
        'A coastal archivist uncovers forged tide ledgers that hide a vanished lighthouse keeper.'), true);
    assert(`Pipeline[${label}]: Setup form starts Autopilot through the confirm modal`, started.ok, JSON.stringify(started));
    if (!started.ok) return { transcript: [], digest: null };

    const proseCountExpr = `(() => {
        const s = window.storyRef.current || {};
        return Object.values(s.prose || {}).filter((p) => p && String(p.final || p.draft || '').trim().length > 0).length;
    })()`;
    let proseScenes = 0;
    let calls = 0;
    const deadline = Date.now() + 240000;
    while (Date.now() < deadline) {
        await sleep(500);
        proseScenes = await cdp.eval(proseCountExpr, false);
        calls = await cdp.eval('window.__goldenTranscript.length', false);
        if (proseScenes >= PIPELINE_TARGET_PROSE_SCENES) break;
        if (calls > 400) break;
    }
    const stopped = await cdp.eval(STOP_AUTOPILOT_EXPR, true);
    assert(`Pipeline[${label}]: Autopilot writes ${PIPELINE_TARGET_PROSE_SCENES} scenes and stops cleanly`,
        proseScenes >= PIPELINE_TARGET_PROSE_SCENES && stopped.idle, JSON.stringify({ proseScenes, calls, stopped }));

    await sleep(800);
    const report = await cdp.eval(`(async () => {
        const s = window.storyRef.current || {};
        const words = (t) => String(t || '').trim().split(/\\s+/).filter(Boolean).length;
        const digestOf = (st) => ({
            title: st.title,
            writingMode: st.writing_mode,
            cast: (st.cast || []).map((c) => c.name),
            acts: (st.acts || []).length,
            sequences: (st.sequences || []).length,
            scenesPerSequence: Object.fromEntries(Object.entries(st.scenes || {}).map(([k, v]) => [k, (v || []).length])),
            sceneTitles: ((st.scenes || {})['0'] || []).map((sc) => sc.title),
            proseWords: Object.fromEntries(Object.entries(st.prose || {}).map(([k, v]) => [k, words(v && (v.final || v.draft))])),
            loreCount: (st.lore || []).length,
            hasStoryArc: Boolean(st.story_arc || st.arc || st.central_conflict || st.logline),
            characterStates: Object.keys(st.character_states || {}).sort()
        });
        const saved = s.id ? await window.storyStore.loadStory(s.id) : null;
        return {
            id: s.id,
            activeId: localStorage.getItem('ellipsisprose_active_story_id'),
            digest: digestOf(s),
            savedDigest: saved ? digestOf(saved) : null,
            transcript: window.__goldenTranscript,
            prompts: window.__goldenPrompts
        };
    })()`, true);

    const { digest, savedDigest, transcript, prompts } = report;
    const names = transcript.map((t) => t.logName);
    const firstIndex = (prefix) => names.findIndex((n) => n.startsWith(prefix));
    const stageIdx = PIPELINE_STAGE_ORDER.map(firstIndex);
    const stagesInOrder = stageIdx.every((idx, i) => idx >= 0 && (i === 0 || idx > stageIdx[i - 1]));
    assert(`Pipeline[${label}]: every pipeline stage runs, in order`, stagesInOrder,
        JSON.stringify(PIPELINE_STAGE_ORDER.map((st, i) => `${st}@${stageIdx[i]}`)));

    const retries = names.filter((n) => /Attempt [2-9]\/|\(Retry \d+\)/.test(n));
    assert(`Pipeline[${label}]: valid agent output is accepted on the first attempt (no retries)`, retries.length === 0,
        JSON.stringify([...new Set(retries)].slice(0, 8)));

    const proseKeys = Object.keys(digest.proseWords || {}).filter((k) => digest.proseWords[k] > 0);
    const writeStarts = names.filter((n) => /^Writing Agent \(Attempt 1\//.test(n)).length;
    assert(`Pipeline[${label}]: written prose is kept (each scene is drafted once, never re-written in a loop)`,
        proseKeys.length >= PIPELINE_TARGET_PROSE_SCENES && writeStarts <= proseKeys.length + 1 && proseKeys.every((k) => digest.proseWords[k] > 200),
        JSON.stringify({ proseWords: digest.proseWords, writeStarts }));

    assert(`Pipeline[${label}]: story bible and structure are populated`,
        digest.title === 'Golden Pipeline Run' && digest.cast.length >= 3 && digest.acts >= 3 && digest.sequences >= 1 && (digest.scenesPerSequence['0'] || 0) >= PIPELINE_TARGET_PROSE_SCENES,
        JSON.stringify(digest));

    assert(`Pipeline[${label}]: generated story is the active story and is persisted identically`,
        Boolean(report.id) && report.id !== 'story_default' && report.activeId === report.id && JSON.stringify(savedDigest) === JSON.stringify(digest),
        JSON.stringify({ id: report.id, activeId: report.activeId, savedDigest }));

    assert(`Pipeline[${label}]: zero uncaught runtime exceptions`, exceptions.length === 0, exceptions.join(' | '));

    return { transcript, digest, prompts };
}

/** Compare two pipeline runs (legacy vs modular). Reports the first divergence. */
export function comparePipelineRuns(legacy, modern, results) {
    const record = (name, cond, detail = '') => {
        if (cond) { results.passed.push(name); console.log(`  [PASS] ${name}`); }
        else { results.failed.push({ name, detail }); console.error(`  [FAIL] ${name}${detail ? ` -> ${detail}` : ''}`); }
    };
    const a = legacy.transcript || [];
    const b = modern.transcript || [];
    const lastArchivist = (t) => t.map((c) => c.logName).lastIndexOf('Archivist');
    const n = Math.min(lastArchivist(a), lastArchivist(b)) + 1;
    let firstNameDiff = -1;
    let firstPromptDiff = -1;
    let promptDiffs = 0;
    for (let i = 0; i < n; i++) {
        if (a[i].logName !== b[i].logName) { firstNameDiff = i; break; }
        if (a[i].promptHash !== b[i].promptHash || a[i].systemHash !== b[i].systemHash) {
            promptDiffs++;
            if (firstPromptDiff < 0) firstPromptDiff = i;
        }
    }
    record('Parity: legacy and modular builds call the same agents in the same order', n > 0 && firstNameDiff < 0,
        firstNameDiff >= 0 ? JSON.stringify({ index: firstNameDiff, legacy: a[firstNameDiff].logName, modular: b[firstNameDiff].logName }) : `compared ${n} calls`);
    record('Parity: legacy and modular builds send byte-identical prompts to every agent', n > 0 && firstNameDiff < 0 && promptDiffs === 0,
        firstPromptDiff >= 0 ? JSON.stringify({ differingCalls: promptDiffs, of: n, first: { index: firstPromptDiff, legacy: a[firstPromptDiff], modular: b[firstPromptDiff] } }) : '');
    const promptDiffList = [];
    if (firstNameDiff < 0) {
        for (let i = 0; i < n; i++) {
            if (a[i].promptHash === b[i].promptHash && a[i].systemHash === b[i].systemHash) continue;
            promptDiffList.push({
                index: i,
                logName: a[i].logName,
                legacy: (legacy.prompts || [])[i] || null,
                modular: (modern.prompts || [])[i] || null
            });
        }
    }
    const lineDiff = (x, y) => {
        const xs = String(x || '').split('\n');
        const ys = String(y || '').split('\n');
        const count = (arr) => arr.reduce((m, l) => m.set(l, (m.get(l) || 0) + 1), new Map());
        const only = (from, other) => {
            const left = count(other);
            return from.filter((l) => { const c = left.get(l) || 0; if (c > 0) { left.set(l, c - 1); return false; } return true; });
        };
        return { onlyLegacy: only(xs, ys), onlyModular: only(ys, xs) };
    };
    const clip = (l) => (l.length > 400 ? `${l.slice(0, 400)}… (+${l.length - 400} chars)` : l);
    for (const d of promptDiffList) {
        for (const field of ['system', 'prompt']) {
            const lx = d.legacy?.[field];
            const mx = d.modular?.[field];
            if (lx === mx) continue;
            const { onlyLegacy, onlyModular } = lineDiff(lx, mx);
            console.log(`  [drift] call ${d.index} ${d.logName} (${field}): legacy ${String(lx || '').length} chars, modular ${String(mx || '').length} chars; ${onlyLegacy.length} line(s) only in legacy, ${onlyModular.length} only in modular`);
            onlyLegacy.slice(0, 8).forEach((l) => console.log(`      - ${clip(l)}`));
            onlyModular.slice(0, 8).forEach((l) => console.log(`      + ${clip(l)}`));
        }
    }
    const strip = (d) => d ? { ...d, proseWords: undefined, characterStates: undefined } : d;
    record('Parity: legacy and modular builds produce the same story structure',
        JSON.stringify(strip(legacy.digest)) === JSON.stringify(strip(modern.digest)),
        JSON.stringify({ legacy: strip(legacy.digest), modular: strip(modern.digest) }));
    return promptDiffList;
}
