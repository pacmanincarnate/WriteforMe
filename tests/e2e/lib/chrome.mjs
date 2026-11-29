/**
 * Finds the Chrome the browser suites drive. Shared by the golden suite and the overflow audit.
 *
 *   CHROME_PATH   Chrome/Chromium executable. When unset, common install locations for Windows,
 *                 macOS and Linux are probed.
 *   CHROME_FLAGS  Extra space-separated flags. --no-sandbox is added automatically when running
 *                 as root or under CI.
 */

import fs from 'node:fs';
import path from 'node:path';

export function resolveChromePath() {
    if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
    const candidates = [];
    if (process.platform === 'win32') {
        for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
            if (!base) continue;
            candidates.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
            candidates.push(path.join(base, 'Chromium', 'Application', 'chrome.exe'));
            candidates.push(path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
        }
        candidates.push('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
    } else if (process.platform === 'darwin') {
        candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
        candidates.push('/Applications/Chromium.app/Contents/MacOS/Chromium');
        candidates.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
    } else {
        const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];
        for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
            if (!dir) continue;
            for (const name of names) candidates.push(path.join(dir, name));
        }
    }
    const found = candidates.find((c) => fs.existsSync(c));
    // Fall back to the historical default so the "not found" error names a concrete path.
    return found || candidates[0] || 'chrome';
}

export function resolveChromeFlags() {
    const flags = String(process.env.CHROME_FLAGS || '').split(/\s+/).filter(Boolean);
    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    // Chrome's sandbox cannot start as root, and CI Linux runners restrict unprivileged user namespaces.
    if ((isRoot || (process.env.CI && process.platform === 'linux')) && !flags.includes('--no-sandbox')) {
        flags.push('--no-sandbox');
    }
    return flags;
}
