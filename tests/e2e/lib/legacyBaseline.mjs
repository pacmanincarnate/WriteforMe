import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const LEGACY_BASELINE_REL = 'scratch/legacy_baseline_index.html';
// Last commit of the single-file app: the commit refactor/modular-architecture was branched from.
const DEFAULT_LEGACY_BASELINE_REF = 'fd3b70f4ace06b8f8757ed5efee5287ab808ca1a';

const LEGACY_SITE_REL = 'scratch/legacy_site';
// Static files the pre-refactor page loads from next to index.html. They used to sit at the repo
// root; the modular build keeps its own copies in public/, so the legacy site is rebuilt from git.
const LEGACY_STATIC_FILES = [
    'sw.js', 'manifest.webmanifest', 'ELPIcon2.jpg', 'apple-touch-icon.png', 'favicon.ico',
    'favicon-16x16.png', 'favicon-32x32.png', 'icon-192.png', 'icon-512.png',
    'icon-maskable-192.png', 'icon-maskable-512.png'
];

/**
 * Make sure scratch/legacy_baseline_index.html exists and return its repo-relative path.
 * Resolution order: existing scratch file -> LEGACY_BASELINE_PATH -> `git show <ref>:index.html`.
 */
export function ensureLegacyBaseline() {
    const target = path.join(ROOT_DIR, LEGACY_BASELINE_REL);
    if (fs.existsSync(target)) return LEGACY_BASELINE_REL;
    fs.mkdirSync(path.dirname(target), { recursive: true });

    if (process.env.LEGACY_BASELINE_PATH) {
        const src = path.resolve(process.env.LEGACY_BASELINE_PATH);
        if (!fs.existsSync(src)) throw new Error(`LEGACY_BASELINE_PATH does not exist: ${src}`);
        fs.copyFileSync(src, target);
        return LEGACY_BASELINE_REL;
    }

    const ref = process.env.LEGACY_BASELINE_REF || DEFAULT_LEGACY_BASELINE_REF;
    const git = (args) => spawnSync('git', args, { cwd: ROOT_DIR, maxBuffer: 256 * 1024 * 1024 });
    let shown = git(['show', `${ref}:index.html`]);
    if (shown.status !== 0) {
        // Shallow clones (CI default) may not have the baseline commit yet.
        git(['fetch', '--depth', '1', 'origin', ref]);
        shown = git(['show', `${ref}:index.html`]);
    }
    if (shown.status !== 0 || !shown.stdout || shown.stdout.length < 100000) {
        throw new Error(
            `Legacy baseline unavailable: could not read index.html at git ref ${ref}. ` +
            `Place the pre-refactor index.html at ${LEGACY_BASELINE_REL} or set LEGACY_BASELINE_PATH.`
        );
    }
    fs.writeFileSync(target, shown.stdout);
    console.log(`[golden] Extracted legacy baseline from git ref ${ref.slice(0, 12)} -> ${LEGACY_BASELINE_REL}`);
    return LEGACY_BASELINE_REL;
}

/**
 * Builds a servable copy of the pre-refactor app (index.html plus its service worker, manifest and
 * icons at the baseline ref) and returns its directory. Serve it with indexFile 'index.html'.
 */
export function ensureLegacySite() {
    const indexRel = ensureLegacyBaseline();
    const siteDir = path.join(ROOT_DIR, LEGACY_SITE_REL);
    fs.mkdirSync(siteDir, { recursive: true });
    fs.copyFileSync(path.join(ROOT_DIR, indexRel), path.join(siteDir, 'index.html'));
    const ref = process.env.LEGACY_BASELINE_REF || DEFAULT_LEGACY_BASELINE_REF;
    for (const file of LEGACY_STATIC_FILES) {
        const target = path.join(siteDir, file);
        if (fs.existsSync(target)) continue;
        const shown = spawnSync('git', ['show', `${ref}:${file}`], { cwd: ROOT_DIR, maxBuffer: 64 * 1024 * 1024 });
        if (shown.status === 0 && shown.stdout && shown.stdout.length > 0) {
            fs.writeFileSync(target, shown.stdout);
        } else if (file !== 'sw.js' && fs.existsSync(path.join(ROOT_DIR, 'public', file))) {
            // No git history for the baseline (LEGACY_BASELINE_PATH): icons are unchanged, the old worker is not available.
            fs.copyFileSync(path.join(ROOT_DIR, 'public', file), target);
        }
    }
    return siteDir;
}
