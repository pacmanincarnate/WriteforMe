/**
 * Overflow audit: does anything roll off the page, and can all of it be read?
 *
 * Opens every screen of the built app with a story full of long names
 * (tests/e2e/fixtures/longStory.mjs), at a desktop and a phone width, and fails when a piece of
 * text, an image or a control is cut off, pokes out of its box, or needs a sideways scroll to be
 * reached. What counts is in tests/e2e/lib/findOverflow.mjs. At the first width it also fails on
 * text that is too small or too faint, in light and in dark: tests/e2e/lib/readableText.mjs.
 *
 *   npm run test:overflow                         against dist/ (run `npm run build` first)
 *   npm run test:overflow -- --url http://localhost:5173    against a running dev server
 *   npm run test:overflow -- --screens structure,cast       only these screens
 *   npm run test:overflow -- --screenshots scratch/overflow save a PNG of every screen it checks
 *
 *   npm run test:overflow -- --widen 0                      turn off the font allowance (below)
 *   npm run test:overflow -- --scale 125                    every width at this Interface size
 *   npm run test:overflow -- --widths 1024,1279             these window widths instead
 *
 * Text is set 0.05em wider per letter than the app draws it. Fonts differ from machine to machine
 * (the CI runner's are wider than a Mac's), and a row that fits with a pixel to spare here is a
 * row that rolls off somewhere else.
 *
 * Chrome is found the same way as for the golden suite (CHROME_PATH, CHROME_FLAGS).
 */

import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { resolveChromeFlags, resolveChromePath } from './lib/chrome.mjs';
import { findOverflow } from './lib/findOverflow.mjs';
import { findUnreadableText } from './lib/readableText.mjs';
import { LONG_LOG_ENTRIES, LONG_STORY_ID, buildLongStory, buildShelfStories } from './fixtures/longStory.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * `scale` is the Interface size setting (Settings > Appearance), in percent. Growing the
 * interface lays the page out like a narrower window, so the large sizes are checked too, and a
 * laptop width sits between the tablet and desktop layouts.
 */
const VIEWPORTS = [
    { id: 'desktop', width: 1375, height: 900, themes: ['light', 'dark'] },
    { id: 'laptop', width: 1100, height: 800 },
    { id: 'tablet', width: 820, height: 1180 },
    { id: 'phone', width: 390, height: 844 },
    { id: 'desktop at 150%', width: 1375, height: 900, scale: 150 },
    { id: 'tablet at 150%', width: 820, height: 1180, scale: 150 }
];

/** Runs in the page: opens the first scene from the sidebar, so the Writer has a scene to show. */
function openFirstScene() {
    const row = [...document.querySelectorAll('button')].find((b) => /^\s*1\.1\b/.test(b.textContent));
    if (!row) throw new Error('No scene to open in the sidebar');
    row.click();
}

/** Runs in the page: opens the first sequence's page from the Outline, by the button on its card. */
async function openFirstSequence() {
    const painted = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.setView('structure');
    await painted();
    // The Outline keeps the act that was looked at last.
    document.querySelector('main .act-node-btn')?.click();
    await painted();
    const card = document.querySelector('main button[aria-label^="Sequence 1:"]')?.closest('.border-l-4');
    const button = [...(card?.querySelectorAll('button') || [])].find((b) => b.textContent.trim() === 'Open');
    if (!button) throw new Error('No sequence to open on the Outline');
    button.click();
}

/** Runs in the page: unfolds More Options on New Story. */
function openMoreOptions() {
    document.querySelector('main details summary')?.click();
}

/** Runs in the page: opens every group on Settings > Prompts and the first text of each. */
async function openPrompts() {
    const painted = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const folded = () => [...document.querySelectorAll('main section button[aria-expanded="false"]')];
    [...document.querySelectorAll('main h2 + nav > button')].find((b) => b.textContent.trim() === 'Prompts').click();
    await painted();
    const groups = folded();
    groups.forEach((group) => group.click());
    await painted();
    const opened = (group) => document.getElementById(group.getAttribute('aria-controls'));
    groups.forEach((group) => opened(group).querySelector('button').click());
}

/** Runs in the page: opens every voice of the story and the Audio.cpp group on Settings > Audio. */
async function openVoices() {
    const painted = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    [...document.querySelectorAll('main h2 + nav > button')].find((b) => b.textContent.trim() === 'Audio').click();
    await painted();
    document.querySelectorAll('main section button[aria-expanded="false"]').forEach((row) => row.click());
}

/** Runs in the page: opens the first character of the cast. */
function openFirstCharacter() {
    document.querySelector('main .character-card button[aria-label^="Open"]').click();
}

/**
 * One entry per screen. `view` is the id `setView` takes. `before` runs in the page once the
 * screen is up. `each` names controls to click one at a time (tabs, mostly), auditing after each
 * click, so every tab's content is checked. `open` names controls that open a menu or a window,
 * audited while it is open.
 */
const SCREENS = [
    { view: 'library' },
    { view: 'setup', before: openMoreOptions, open: ['[data-testid="story-form-trigger"]', '[data-testid="story-idea-trigger"]'] },
    { view: 'dashboard', open: '[data-testid="export-menu-trigger"]' },
    { view: 'cast' },
    { view: 'cast', before: openFirstCharacter, each: '.character-reader [role="tab"]' },
    { view: 'relationships' },
    { view: 'lore' },
    { view: 'inspector' },
    { view: 'structure', each: '.act-node-btn' },
    { view: 'board' },
    { view: 'sequence_dashboard', before: openFirstSequence },
    { view: 'writer', before: openFirstScene },
    { view: 'directive' },
    { view: 'editorial' },
    { view: 'pipeline' },
    { view: 'reader' },
    { view: 'logs', open: [1, 2, 3, 4].map((row) => `[data-testid="log-entries"] li:nth-child(${row}) button`) },
    { view: 'settings', each: 'main h2 + nav > button' },
    { view: 'settings', before: openPrompts },
    { view: 'settings', before: openVoices }
];

function parseArgs(argv) {
    const opts = { url: null, screens: null, screenshots: null, widen: 0.05, scale: 100 };
    for (let i = 0; i < argv.length; i += 1) {
        const [flag, inline] = argv[i].split('=');
        const value = () => (inline !== undefined ? inline : argv[++i]);
        if (flag === '--url') opts.url = value();
        else if (flag === '--screens') opts.screens = new Set(value().split(',').map((s) => s.trim()));
        else if (flag === '--screenshots') opts.screenshots = path.resolve(value());
        else if (flag === '--widen') opts.widen = Number(value());
        else if (flag === '--scale') opts.scale = Number(value());
        else if (flag === '--widths') opts.widths = value().split(',').map(Number);
        else throw new Error(`Unknown option ${argv[i]}`);
    }
    return opts;
}

function getFreePort() {
    return new Promise((resolve, reject) => {
        const probe = net.createServer();
        probe.on('error', reject);
        probe.listen(0, '127.0.0.1', () => {
            const { port } = probe.address();
            probe.close(() => resolve(port));
        });
    });
}

/** Serves dist/ through server.js with a throwaway data folder, like the golden suite does. */
async function startAppServer() {
    const staticDir = path.join(ROOT_DIR, 'dist');
    if (!fs.existsSync(path.join(staticDir, 'index.html'))) {
        throw new Error('dist/ is missing. Run `npm run build` first, or pass --url.');
    }
    const port = await getFreePort();
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'overflow-audit-'));
    const proc = spawn(process.execPath, [path.join(ROOT_DIR, 'server.js')], {
        cwd: ROOT_DIR,
        env: { ...process.env, PORT: String(port), STATIC_DIR: staticDir, ELLIPSIS_DATA_DIR: dataDir },
        stdio: 'ignore'
    });
    const url = `http://127.0.0.1:${port}/`;
    for (let attempt = 0; attempt < 50; attempt += 1) {
        try {
            if ((await fetch(url)).ok) {
                return {
                    url,
                    close: () => {
                        proc.kill();
                        fs.rmSync(dataDir, { recursive: true, force: true });
                    }
                };
            }
        } catch (_) {
            /* not up yet */
        }
        await new Promise((r) => setTimeout(r, 200));
    }
    proc.kill();
    throw new Error(`server.js did not start on port ${port}`);
}

async function waitForApp(page) {
    await page.waitForFunction(() => typeof window.setView === 'function' && window.storyStore, null, {
        timeout: 30000
    });
}

async function seed(page) {
    await page.evaluate(
        async ({ story, shelf, logs, storyId }) => {
            for (const book of shelf) await window.storyStore.saveStory(book.id, book);
            await window.storyStore.saveStory(storyId, story);
            await window.logStore.saveLogs(storyId, logs);
            localStorage.setItem('ellipsisprose_active_story_id', storyId);
        },
        { story: buildLongStory(), shelf: buildShelfStories(), logs: LONG_LOG_ENTRIES, storyId: LONG_STORY_ID }
    );
    await page.reload();
    await waitForApp(page);
}

/** Lets fonts, entrance animations and debounced layout (the cover title) finish. */
async function settle(page) {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(900);
}

async function auditViewport(browser, baseUrl, viewport, opts) {
    const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        reducedMotion: 'reduce',
        serviceWorkers: 'block'
    });
    const page = await context.newPage();
    if (opts.widen > 0) {
        // Inherited from body, so a label with its own tracking keeps it.
        await page.addInitScript((em) => {
            const widen = () => {
                const style = document.createElement('style');
                style.textContent = `body { letter-spacing: ${em}em; }`;
                document.head.appendChild(style);
            };
            if (document.head) widen();
            else document.addEventListener('DOMContentLoaded', widen);
        }, opts.widen);
    }
    const scale = viewport.scale || opts.scale;
    if (scale !== 100) {
        await page.addInitScript((value) => localStorage.setItem('ellipsisprose_ui_scale', String(value)), scale);
    }
    await page.goto(baseUrl);
    await waitForApp(page);
    await seed(page);

    const failures = [];
    let checked = 0;
    const audit = async (label) => {
        await settle(page);
        const { findings } = await page.evaluate(findOverflow);
        for (const theme of viewport.themes || []) {
            await page.evaluate(showTheme, theme);
            const unread = await page.evaluate(findUnreadableText);
            findings.push(...unread.map((text) => ({ ...text, kind: 'unreadable', box: `${theme}|${text.owner}` })));
        }
        if (viewport.themes) await page.evaluate(showTheme, 'light');
        checked += 1;
        if (opts.screenshots) {
            fs.mkdirSync(opts.screenshots, { recursive: true });
            const file = `${viewport.id.replace(/[^a-z0-9]+/gi, '-')}-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
            await page.screenshot({ path: path.join(opts.screenshots, file) });
        }
        if (findings.length) failures.push({ label, findings });
    };

    for (const screen of SCREENS) {
        if (opts.screens && !opts.screens.has(screen.view)) continue;
        await page.evaluate((view) => window.setView(view), screen.view);
        if (screen.before) await page.evaluate(screen.before);
        await audit(screen.view);
        // Sections that start folded hold names too: open them all and look again.
        const unfolded = await page.evaluate(() => {
            const closed = [...document.querySelectorAll('main details:not([open])')];
            closed.forEach((section) => (section.open = true));
            return closed.length;
        });
        if (unfolded) await audit(`${screen.view} / unfolded`);
        if (screen.open) {
            const openers = Array.isArray(screen.open) ? screen.open : [screen.open];
            for (const [idx, selector] of openers.entries()) {
                await page.locator(selector).first().click();
                await audit(`${screen.view} / menu${openers.length > 1 ? ` ${idx + 1}` : ''}`);
                await page.keyboard.press('Escape');
            }
        }
        if (!screen.each) continue;
        const count = await page.locator(screen.each).count();
        for (let i = 1; i < count; i += 1) {
            const control = page.locator(screen.each).nth(i);
            const name = ((await control.innerText()) || `#${i + 1}`).replace(/\s+/g, ' ').trim().slice(0, 28);
            await control.click();
            await audit(`${screen.view} / ${name}`);
        }
    }
    await context.close();
    return { failures, checked };
}

const KIND_TEXT = {
    clipped: 'cut off, no ellipsis',
    scrolls: 'needs a sideways scroll',
    spills: 'pokes out of its box',
    'off-page': 'runs past the edge of the window',
    'page-scrolls': 'the whole page scrolls sideways',
    squeezed: 'squeezed into a column this wide'
};

/** Runs in the page. Colours are taken after they have changed, so nothing may fade over. */
function showTheme(theme) {
    if (!document.getElementById('no-fade')) {
        const style = document.createElement('style');
        style.id = 'no-fade';
        style.textContent = '* { transition: none !important; }';
        document.head.appendChild(style);
    }
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.setAttribute('data-theme', theme);
}

/** One line per box: a tab bar that scrolls is one problem, not one per tab. */
function groupByBox(findings) {
    const groups = new Map();
    for (const f of findings) {
        const key = `${f.kind}|${f.box}`;
        const group = groups.get(key);
        if (!group) groups.set(key, { ...f, count: 1 });
        else {
            group.count += 1;
            group.by = Math.max(group.by, f.by);
        }
    }
    return [...groups.values()];
}

async function main() {
    const opts = parseArgs(process.argv.slice(2));
    const server = opts.url ? null : await startAppServer();
    const baseUrl = opts.url || server.url;
    const browser = await chromium.launch({ executablePath: resolveChromePath(), args: resolveChromeFlags() });
    let failed = 0;
    let failedScreens = 0;
    let checked = 0;
    try {
        const viewports = opts.widths
            ? opts.widths.map((width, at) => ({ id: `w${width}`, width, height: 900, themes: at ? [] : ['light', 'dark'] }))
            : VIEWPORTS;
        for (const viewport of viewports) {
            const result = await auditViewport(browser, baseUrl, viewport, opts);
            checked += result.checked;
            failedScreens += result.failures.length;
            for (const { label, findings } of result.failures) {
                const groups = groupByBox(findings);
                failed += groups.length;
                console.error(`\n  [FAIL] ${label} at ${viewport.id} (${viewport.width}px)`);
                for (const g of groups) {
                    if (g.kind === 'unreadable') {
                        const size = g.isSmall ? `${g.size} px, under 12` : `contrast ${g.ratio} to 1`;
                        console.error(`    hard to read (${size}, ${g.box.split('|')[0]}): "${g.words}"`);
                        console.error(`      element: ${g.owner}`);
                        continue;
                    }
                    const more = g.count > 1 ? ` (and ${g.count - 1} more in the same box)` : '';
                    const amount = g.kind === 'squeezed' ? `(${g.by}px)` : `by ${g.by}px`;
                    console.error(`    ${KIND_TEXT[g.kind]} ${amount}: "${g.text}"${more}`);
                    console.error(`      element: ${g.owner}`);
                    console.error(`      leaves:  ${g.box}`);
                }
            }
        }
    } finally {
        await browser.close();
        server?.close();
    }
    console.log(`\n=== OVERFLOW AUDIT SUMMARY ===`);
    console.log(`Passed: ${checked - failedScreens} | Failed: ${failed}`);
    if (failed) {
        console.error(
            'Fix the layout (wrap, truncate with an ellipsis, or shrink). If a box is meant to scroll or clip,\n' +
                'mark it data-overflow-ok="<why>". See docs/TESTING.md.'
        );
        process.exit(1);
    }
}

main().catch((err) => {
    console.error('[OVERFLOW AUDIT FATAL]:', err);
    process.exit(1);
});
