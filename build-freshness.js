'use strict';

/**
 * Tells launch.js whether dist/ is older than the code it was built from, so a pull followed by
 * a normal launch rebuilds instead of serving the previous build.
 */

const fs = require('fs');
const path = require('path');

/** Everything `npm run build` reads. A change to any of these makes the build stale. */
const BUILD_INPUTS = [
    'src',
    'public',
    'index.html',
    'package.json',
    'package-lock.json',
    'vite.config.ts',
    'tailwind.config.ts',
    'postcss.config.cjs',
    'tsconfig.json'
];

/** The newest modification time under a file or folder, or 0 when it does not exist. */
function newestMtime(target) {
    let stat;
    try {
        stat = fs.statSync(target);
    } catch {
        return 0;
    }
    if (!stat.isDirectory()) return stat.mtimeMs;
    let newest = 0;
    for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        newest = Math.max(newest, newestMtime(path.join(target, entry.name)));
    }
    return newest;
}

/**
 * Why the build in `rootDir` must be made again, or null when it is current.
 * @returns {'missing' | 'stale' | null}
 */
function buildStaleReason(rootDir) {
    const builtAt = newestMtime(path.join(rootDir, 'dist', 'index.html'));
    if (!builtAt) return 'missing';
    const changedAt = Math.max(...BUILD_INPUTS.map((input) => newestMtime(path.join(rootDir, input))));
    return changedAt > builtAt ? 'stale' : null;
}

module.exports = { BUILD_INPUTS, buildStaleReason, newestMtime };
