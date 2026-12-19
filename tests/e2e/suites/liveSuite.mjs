import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { sleep, waitForAppMount } from '../lib/cdpSession.mjs';
import { liveOverrideSource } from '../liveLlm.mjs';
import { PIPELINE_BLOCKED_URLS, STOP_AUTOPILOT_EXPR, startAutopilotFromSetupExpr } from './pipelineSuite.mjs';

const SUITES_DIR = path.dirname(fileURLToPath(import.meta.url));
const LIVE_LORE_SAMPLE = `The city of Vessmark stands on stilts above the Grey Fen. Its Lamplighters' Guild, led by Guildmaster Orla Teague, keeps the marsh-gas lamps burning and decides who may cross the causeways after dark. Twenty years ago the Fen Court was dissolved after the Drowning of the Low Quarter, and the guild has governed in its place ever since. Smugglers called reedmen move salt and letters through the unlit channels.`;
const LIVE_STAGE_ORDER = ['Conceptual Development', 'Character Developer', 'Story Arc Agent', 'Act Agent', 'Sequence Agent', 'Scene Agent', 'Writing Agent'];
const LIVE_TARGET_PROSE_SCENES = 1;

/**
 * Live-model scenarios: the real UI paths with a real model answering. Assertions are structural
 * (did each stage produce something the next stage could use), never about the wording.
 */
export async function runLiveScenarios({ cdp, exceptions, baseUrl, results, relay, llm, timeoutMs }) {
    const assert = (name, cond, detail = '') => {
        if (cond) {
            results.passed.push(name);
            console.log(`  [PASS] ${name}`);
        } else {
            results.failed.push({ name, detail });
            console.error(`  [FAIL] ${name}${detail ? ` -> ${detail}` : ''}`);
        }
    };
    const words = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;

    let hello = '';
    let helloError = '';
    try {
        hello = await llm.complete({ prompt: 'Reply with the single word READY.', systemPrompt: '', isJson: false, logName: 'Live connection check' });
    } catch (error) {
        helloError = error.message;
    }
    assert(`Live: the model answers (${llm.config?.model || 'scripted'})`, /ready/i.test(hello), helloError || hello.slice(0, 120));
    if (!/ready/i.test(hello)) return;

    await cdp.send('Network.setBlockedURLs', { urls: PIPELINE_BLOCKED_URLS });
    await waitForAppMount(cdp, baseUrl);
    await sleep(600);
    await cdp.eval(liveOverrideSource(relay.url), false);

    const lore = await cdp.eval(`(async () => {
        try {
            const primer = await window.distillLore(${JSON.stringify(LIVE_LORE_SAMPLE)});
            return { primer: String(primer || ''), errors: window.__goldenLiveErrors.slice() };
        } catch (e) { return { primer: '', errors: [String(e && e.message || e)] }; }
    })()`, true);
    assert('Live: lore distillation returns a world primer that keeps the source names',
        words(lore.primer) >= 20 && /Vessmark|Teague|Lamplighter/i.test(lore.primer),
        JSON.stringify({ words: words(lore.primer), errors: lore.errors, sample: lore.primer.slice(0, 160) }));

    await cdp.eval('window.__goldenLiveTranscript.length = 0; window.__goldenLiveErrors.length = 0;', false);
    const started = await cdp.eval(startAutopilotFromSetupExpr('Live Model Run',
        'A lamplighter in a marsh city finds that someone is putting out the causeway lamps one by one. Keep it a short story.'), true);
    assert('Live: Setup form starts Autopilot through the confirm modal', started.ok, JSON.stringify(started));
    if (!started.ok) return;

    const proseCountExpr = `(() => {
        const s = window.storyRef.current || {};
        return Object.values(s.prose || {}).filter((p) => p && String(p.final || p.draft || '').trim().length > 0).length;
    })()`;
    let proseScenes = 0;
    let lastName = '';
    let fatal = '';
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        await sleep(2000);
        proseScenes = await cdp.eval(proseCountExpr, false);
        const progress = await cdp.eval(`(() => {
            const t = window.__goldenLiveTranscript;
            return { calls: t.length, last: t.length ? t[t.length - 1].logName : '', errors: window.__goldenLiveErrors.slice(-3) };
        })()`, false);
        if (progress.last && progress.last !== lastName) {
            lastName = progress.last;
            console.log(`  [live] call ${progress.calls}: ${lastName}`);
        }
        if (proseScenes >= LIVE_TARGET_PROSE_SCENES) break;
        const hardStop = progress.errors.find((e) => /\(401\)|\(403\)|\(404\)|LIVE_LLM_MAX_CALLS/.test(e));
        if (hardStop) { fatal = hardStop; break; }
    }
    const stopped = await cdp.eval(STOP_AUTOPILOT_EXPR, true);
    assert(`Live: Autopilot writes ${LIVE_TARGET_PROSE_SCENES} scene with a real model and stops cleanly`,
        proseScenes >= LIVE_TARGET_PROSE_SCENES && stopped.idle,
        JSON.stringify({ proseScenes, lastCall: lastName, fatal, stopped, timedOut: Date.now() >= deadline }));

    await sleep(800);
    const report = await cdp.eval(`(async () => {
        const s = window.storyRef.current || {};
        const words = (t) => String(t || '').trim().split(/\\s+/).filter(Boolean).length;
        const digestOf = (st) => ({
            title: st.title,
            cast: (st.cast || []).map((c) => c.name),
            acts: (st.acts || []).length,
            sequences: (st.sequences || []).length,
            scenes: Object.values(st.scenes || {}).reduce((n, v) => n + (v || []).length, 0),
            proseWords: Object.fromEntries(Object.entries(st.prose || {}).map(([k, v]) => [k, words(v && (v.final || v.draft))]))
        });
        const saved = s.id ? await window.storyStore.loadStory(s.id) : null;
        return {
            id: s.id,
            activeId: localStorage.getItem('ellipsisprose_active_story_id'),
            digest: digestOf(s),
            savedDigest: saved ? digestOf(saved) : null,
            transcript: window.__goldenLiveTranscript.map((t) => ({ logName: t.logName, ms: t.ms, chars: t.chars, error: t.error })),
            errors: window.__goldenLiveErrors.slice()
        };
    })()`, true);
    const { digest, savedDigest, transcript } = report;
    const names = transcript.map((t) => t.logName);
    const stageIdx = LIVE_STAGE_ORDER.map((prefix) => names.findIndex((n) => n.startsWith(prefix)));
    assert('Live: every pipeline stage runs, in order',
        stageIdx.every((idx, i) => idx >= 0 && (i === 0 || idx > stageIdx[i - 1])),
        JSON.stringify(LIVE_STAGE_ORDER.map((st, i) => `${st}@${stageIdx[i]}`)));

    assert('Live: real model output parses into a story bible and structure',
        digest.cast.length >= 1 && digest.cast.every((n) => String(n || '').trim()) && digest.acts >= 1 && digest.sequences >= 1 && digest.scenes >= 1,
        JSON.stringify(digest));

    const written = Object.values(digest.proseWords || {}).filter((n) => n > 0);
    assert('Live: the written scene is real prose (150+ words, no leftover tags)',
        written.length >= 1 && written.every((n) => n >= 150)
            && !/<\/?(prose_text|polished_prose|draft_prose)>/.test(await cdp.eval(`(() => {
                const s = window.storyRef.current || {};
                return Object.values(s.prose || {}).map((p) => String((p && (p.final || p.draft)) || '')).join('\\n');
            })()`, false)),
        JSON.stringify(digest.proseWords));

    assert('Live: the generated story is the active story and is saved',
        Boolean(report.id) && report.id !== 'story_default' && report.activeId === report.id
            && Boolean(savedDigest) && savedDigest.cast.length === digest.cast.length && savedDigest.scenes === digest.scenes,
        JSON.stringify({ id: report.id, activeId: report.activeId, savedDigest }));

    assert('Live: zero uncaught runtime exceptions', exceptions.length === 0, exceptions.join(' | '));

    const retries = names.filter((n) => /Attempt [2-9]\/|\(Retry \d+\)/.test(n)).length;
    console.log(`  [live] ${names.length} agent calls, ${retries} retries, ${report.errors.length} failed calls`);
    return { digest, transcript };
}

/** A stand-in for the live model so the live plumbing can be exercised without a key or network. */
export function createScriptedLlm() {
    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(SUITES_DIR, '..', 'fixtures', 'mockLlm.js'), 'utf8'), sandbox);
    const usage = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, refusals: 0, truncated: 0 };
    return {
        usage,
        config: { model: 'scripted' },
        complete: async ({ prompt, systemPrompt, isJson, logName }) => {
            usage.calls += 1;
            if (logName === 'Live connection check') return 'READY';
            if (/^Lore Distiller/.test(String(logName))) return `World primer. ${String(prompt).slice(-600)}`;
            return String(await sandbox.window.__goldenMockLlm(prompt, systemPrompt, isJson, logName));
        }
    };
}
