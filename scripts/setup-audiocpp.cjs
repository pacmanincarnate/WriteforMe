'use strict';

/**
 * Installs the audio.cpp voice server for the folder version of the app (the one started with
 * "Launch EllipsisProse.bat"). "Download Audio Models.bat" runs this after the voice models, so
 * the models never arrive without the program that runs them.
 *
 * It reuses the desktop app's installer (desktop/lib), which downloads from audio.cpp's own
 * GitHub release. The server goes to backends/audiocpp and wave presets rewritten for this PC go
 * to backends/audiocpp-configs; audio-studio-bridge.js picks both up by itself.
 *
 *   node scripts/setup-audiocpp.cjs            install if nothing is installed yet
 *   node scripts/setup-audiocpp.cjs --force    reinstall the latest release
 *   node scripts/setup-audiocpp.cjs --variant cpu|vulkan|cuda
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { AUDIO_MODEL_PACKS, getBackend } = require('../desktop/lib/backends.cjs');
const { installBackend, findInstallLayout, readInstalled } = require('../desktop/lib/install.cjs');
const { writeWaveConfigs } = require('../desktop/lib/audiocppConfig.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');
const SERVER_NAMES = ['audiocpp_server.exe', 'audiocpp.exe', 'audio-server.exe', 'audiocpp_server'];
/** The original developer checkout that audio-studio-bridge.js still looks in first. */
const LEGACY_HOME = 'D:\\AI_Projects\\Audiocpp\\audio.cpp';

const backendsDir = (root) => path.join(root, 'backends');
const configsDir = (root) => path.join(backendsDir(root), 'audiocpp-configs');

/** The server this script installed, or null. */
function localInstall(root = REPO_ROOT) {
    const layout = findInstallLayout('audiocpp', path.join(backendsDir(root), 'audiocpp'));
    if (!layout) return null;
    const record = readInstalled(backendsDir(root)).audiocpp || {};
    return { ...layout, variant: record.variant || 'cuda', tag: record.tag || null };
}

function hasServerIn(dir) {
    return Boolean(dir) && SERVER_NAMES.some((name) => fs.existsSync(path.join(dir, name)));
}

/** A server the user set up themselves, in any place the bridge already looks. */
function userManagedInstall(root = REPO_ROOT, env = process.env) {
    const dirs = [env.ELLIPSISPROSE_AUDIOCPP_DIR, path.join(root, 'audiocpp'), LEGACY_HOME];
    const localCfg = path.join(root, 'backends.local.cmd');
    if (fs.existsSync(localCfg)) {
        const m = fs.readFileSync(localCfg, 'utf8').match(/^\s*set\s+"AUDIOCPP_DIR=([^"]+)"/im);
        if (m) dirs.push(m[1].trim());
    }
    return dirs.find(hasServerIn) || null;
}

/** Rewrites the wave presets so their model paths point at this folder's audiocpp/models. */
function refreshConfigs(root = REPO_ROOT) {
    const install = localInstall(root);
    if (!install) return null;
    const variant = getBackend('audiocpp').variants.find((v) => v.id === install.variant);
    return writeWaveConfigs({
        templatesDir: path.join(root, 'audiocpp'),
        outDir: configsDir(root),
        modelsDir: path.join(root, 'audiocpp', 'models'),
        backend: variant ? variant.backend : 'cuda',
        packs: AUDIO_MODEL_PACKS
    });
}

function detectNvidia() {
    try {
        const res = spawnSync('nvidia-smi', ['-L'], { stdio: 'ignore', timeout: 5000, windowsHide: true });
        return res.status === 0;
    } catch (_) {
        return false;
    }
}

/** Builds to try, best first. A release without the first one falls through to the next. */
function variantOrder({ requested = null, hasNvidia = false } = {}) {
    if (requested) return [requested];
    return hasNvidia ? ['cuda', 'vulkan', 'cpu'] : ['vulkan', 'cpu'];
}

/** Unpacks a .zip with what the system already has: bsdtar on Windows 10+, unzip elsewhere. */
function extractZip(archive, destDir) {
    fs.mkdirSync(destDir, { recursive: true });
    const [cmd, args] = os.platform() === 'win32'
        ? ['tar', ['-xf', archive, '-C', destDir]]
        : ['unzip', ['-q', '-o', archive, '-d', destDir]];
    return new Promise((resolve, reject) => {
        const proc = spawn(cmd, args, { windowsHide: true });
        let err = '';
        proc.stderr.on('data', (d) => { err += d; });
        proc.on('error', reject);
        proc.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}: ${err.trim()}`))));
    });
}

/**
 * Makes sure a voice server is installed. Returns { status, variant?, tag?, binDir?, configDir? }
 * where status is 'installed', 'present' (this script's earlier install) or 'user-managed'.
 */
async function ensureAudioCpp({
    root = REPO_ROOT,
    force = false,
    variant = null,
    env = process.env,
    hasNvidia = detectNvidia(),
    log = () => {},
    onProgress = () => {},
    fetchRelease,
    extractArchive = extractZip
} = {}) {
    if (!force) {
        const existing = localInstall(root);
        if (existing) {
            return { status: 'present', variant: existing.variant, tag: existing.tag, binDir: existing.binDir, configDir: refreshConfigs(root) };
        }
        const own = userManagedInstall(root, env);
        if (own) return { status: 'user-managed', binDir: own };
    }

    const order = variantOrder({ requested: variant, hasNvidia });
    let lastErr = null;
    for (const variantId of order) {
        try {
            const res = await installBackend({
                backendsDir: backendsDir(root),
                backendId: 'audiocpp',
                variantId,
                onProgress,
                extractArchive,
                ...(fetchRelease ? { fetchRelease } : {})
            });
            return {
                status: 'installed',
                variant: variantId,
                tag: res.record.tag,
                binDir: res.layout.binDir,
                configDir: refreshConfigs(root)
            };
        } catch (err) {
            lastErr = err;
            // Only a release that lacks this build is worth another try; a failed download is not.
            if (!/^No asset matching/.test(String(err && err.message))) throw err;
            log(`No ${variantId} build in the latest audio.cpp release.`);
        }
    }
    throw lastErr;
}

function progressPrinter() {
    let last = '';
    return (p) => {
        let line = '';
        if (p.phase === 'release') line = 'Looking up the latest audio.cpp release...';
        else if (p.phase === 'download' && p.total) line = `Downloading ${p.file}: ${Math.floor((p.received / p.total) * 10) * 10}%`;
        else if (p.phase === 'extract') line = `Unpacking ${p.file}...`;
        if (line && line !== last) {
            last = line;
            console.log(line);
        }
    };
}

async function main(argv) {
    const force = argv.includes('--force');
    const vIdx = argv.indexOf('--variant');
    const variant = vIdx >= 0 ? argv[vIdx + 1] : null;
    const res = await ensureAudioCpp({ force, variant, log: console.log, onProgress: progressPrinter() });
    if (res.status === 'user-managed') {
        console.log(`Audio.cpp server already set up in ${res.binDir}. Nothing to install.`);
    } else if (res.status === 'present') {
        console.log(`Audio.cpp server ${res.tag || ''} (${res.variant}) is already installed in ${res.binDir}.`);
    } else {
        console.log(`Installed the Audio.cpp server ${res.tag || ''} (${res.variant}) in ${res.binDir}.`);
        if (res.variant === 'cpu') {
            console.log('This is the CPU build, which is slow for audio drama. Use --variant cuda or vulkan if your graphics card supports it.');
        }
    }
}

if (require.main === module) {
    main(process.argv.slice(2)).catch((err) => {
        console.error(`Could not install the Audio.cpp server: ${err.message}`);
        console.error('You can install it by hand from https://github.com/0xShug0/audio.cpp/releases and put audiocpp_server.exe in the audiocpp folder.');
        process.exit(1);
    });
}

module.exports = { ensureAudioCpp, refreshConfigs, localInstall, userManagedInstall, variantOrder, extractZip, configsDir, backendsDir };
