'use strict';

const http = require('http');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const PORTS = require('../src/config/ports.json');

const ROOT_DIR = path.resolve(__dirname, '..');

// The desktop app (desktop/main.cjs) runs this bridge from a read-only install folder, so it
// points the voice cache and the wave presets at the user's data folder with these variables.
const CACHE_DIR = process.env.ELLIPSISPROSE_BRIDGE_CACHE_DIR
    ? path.resolve(process.env.ELLIPSISPROSE_BRIDGE_CACHE_DIR)
    : path.join(ROOT_DIR, 'cache', 'voices');

/**
 * A server installed by "Download Audio Models.bat" (scripts/setup-audiocpp.cjs): the program
 * under backends/audiocpp, with wave presets rewritten for this PC beside it. Null when absent.
 */
function findLocalInstall() {
    const configDir = path.join(ROOT_DIR, 'backends', 'audiocpp-configs');
    if (!fs.existsSync(path.join(configDir, 'config_wave1_breeze.json'))) return null;
    const names = ['audiocpp_server.exe', 'audiocpp_server'];
    const walk = (dir, depth) => {
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return null; }
        for (const e of entries) {
            if (e.isFile() && names.includes(e.name)) return dir;
        }
        if (depth <= 0) return null;
        for (const e of entries) {
            const hit = e.isDirectory() ? walk(path.join(dir, e.name), depth - 1) : null;
            if (hit) return hit;
        }
        return null;
    };
    const binDir = walk(path.join(ROOT_DIR, 'backends', 'audiocpp'), 4);
    return binDir ? { binDir, configDir } : null;
}

const LOCAL_INSTALL = findLocalInstall();
const AUDIOCPP_CONFIGS_DIR = process.env.ELLIPSISPROSE_AUDIOCPP_CONFIG_DIR
    ? path.resolve(process.env.ELLIPSISPROSE_AUDIOCPP_CONFIG_DIR)
    : LOCAL_INSTALL
        ? LOCAL_INSTALL.configDir
        : path.join(ROOT_DIR, 'audiocpp');
const RUNTIME_WAVE2_CONFIG_PATH = path.join(path.dirname(CACHE_DIR), 'runtime_wave2_drama3.json');
const DRAMA3_LOG_FILE = process.env.ELLIPSISPROSE_DRAMA3_LOG_FILE
    ? path.resolve(process.env.ELLIPSISPROSE_DRAMA3_LOG_FILE)
    : process.env.ELLIPSISPROSE_BRIDGE_CACHE_DIR
        ? path.join(path.dirname(CACHE_DIR), 'drama3-requests.jsonl')
        : path.join(ROOT_DIR, 'Logs', 'drama3-requests.jsonl');
const LEGACY_AUDIOCPP_HOME = 'D:\\AI_Projects\\Audiocpp\\audio.cpp';

/** Working folder for the daemon: an explicit override, the original dev checkout, or the binary's folder. */
function resolveDaemonCwd(binPath) {
    if (process.env.ELLIPSISPROSE_AUDIOCPP_CWD) return process.env.ELLIPSISPROSE_AUDIOCPP_CWD;
    if (fs.existsSync(LEGACY_AUDIOCPP_HOME)) return LEGACY_AUDIOCPP_HOME;
    return path.dirname(binPath);
}

const settings = {
    port: Number(process.env.AUDIO_STUDIO_BRIDGE_PORT || PORTS.audioStudioBridge),
    daemonPort: Number(process.env.AUDIOCPP_PORT || PORTS.audioCpp),
    bind: process.env.AUDIO_STUDIO_BRIDGE_BIND || '127.0.0.1',
    swapMode: process.env.AUDIO_STUDIO_SWAP_MODE || 'patternA', // 'patternA' | 'patternB'
    audiocppDir: process.env.ELLIPSISPROSE_AUDIOCPP_DIR || '',
    audiocppBin: '',
    idleUnloadSec: Number(process.env.AUDIO_STUDIO_IDLE_UNLOAD_SEC || 0)
};

for (let i = 2; i < process.argv.length; i += 2) {
    const key = process.argv[i].replace(/^--/, '');
    const val = process.argv[i + 1];
    if (key === 'port') settings.port = Number(val);
    else if (key === 'daemon-port') settings.daemonPort = Number(val);
    else if (key === 'bind') settings.bind = val;
    else if (key === 'swap-mode') settings.swapMode = val;
    else if (key === 'audiocpp-dir') settings.audiocppDir = val;
    else if (key === 'audiocpp-bin') settings.audiocppBin = val;
    else if (key === 'idle-unload-sec') settings.idleUnloadSec = Number(val) || 0;
}

function resolveLocalCfgDir() {
    const localCfgPath = path.join(ROOT_DIR, 'backends.local.cmd');
    if (fs.existsSync(localCfgPath)) {
        try {
            const lines = fs.readFileSync(localCfgPath, 'utf8').split('\n');
            for (const line of lines) {
                const match = line.match(/^\s*set\s+"AUDIOCPP_DIR=([^"]+)"/i);
                if (match && match[1]) return match[1].trim();
            }
        } catch (_) {}
    }
    return '';
}

const AUDIOCPP_NOT_INSTALLED = process.env.ELLIPSISPROSE_AUDIOCPP_CONFIG_DIR
    ? 'The Audio.cpp voice server is not installed. Install audio.cpp in the Backends window.'
    : 'The Audio.cpp voice server is not installed. Run "Download Audio Models.bat" to install it.';

function findAudioCppExecutable() {
    if (settings.audiocppBin && fs.existsSync(settings.audiocppBin)) {
        return settings.audiocppBin;
    }

    const candidateDirs = [
        settings.audiocppDir,
        resolveLocalCfgDir(),
        LOCAL_INSTALL ? LOCAL_INSTALL.binDir : '',
        'D:\\AI_Projects\\Audiocpp\\audio.cpp\\build\\windows-cuda-release\\bin',
        'D:\\AI_Projects\\Audiocpp\\audio.cpp',
        'D:\\AI_Projects\\Audiocpp\\audio.cpp\\build',
        path.join(ROOT_DIR, 'audiocpp'),
        'C:\\audiocpp',
        'D:\\audiocpp',
        path.join(os.homedir(), 'audiocpp')
    ].filter(Boolean);

    const binNames = os.platform() === 'win32'
        ? ['audiocpp_server.exe', 'audiocpp.exe', 'audio-server.exe']
        : ['audiocpp_server', 'audiocpp', 'audio-server'];

    for (const dir of candidateDirs) {
        for (const b of binNames) {
            const candidate = path.join(dir, b);
            if (fs.existsSync(candidate)) return candidate;
        }
    }

    try {
        const whichCmd = os.platform() === 'win32' ? 'where audiocpp_server' : 'which audiocpp_server';
        const result = execSync(whichCmd, { stdio: ['pipe', 'pipe', 'ignore'], encoding: 'utf8' }).trim();
        const firstLine = result.split(/\r?\n/)[0];
        if (firstLine && fs.existsSync(firstLine)) return firstLine;
    } catch (_) {}

    return null;
}

const WAVE_CONFIGS = {
    1: path.join(AUDIOCPP_CONFIGS_DIR, 'config_wave1_breeze.json'),
    2: path.join(AUDIOCPP_CONFIGS_DIR, 'config_wave2_drama3.json'),
    3: path.join(AUDIOCPP_CONFIGS_DIR, 'config_wave3_verifier.json'),
    4: path.join(AUDIOCPP_CONFIGS_DIR, 'config_wave4_music.json')
};

const WAVE_MODEL_IDS = {
    1: 'breeze-tts',
    2: 'drama-3',
    3: 'whisper_verifier',
    4: 'ace-step'
};

const state = {
    activeWave: null,
    activeModel: null,
    activeModelBytes: 0,
    activeProc: null,
    procStartTime: null,
    activeStoryPrefix: '',
    activeWave2RequestedSig: null,
    activeOffload: null,
    inFlightRequests: 0,
    lastActivityAt: Date.now(),
    cudaWarmupSuppressed: 0,
    cudaWarmupFirstLogged: false,
    cudaGraphReuseSuppressed: 0,
    logRing: [],
    drama3RequestRing: [],
    swapMode: settings.swapMode,
    perfStats: {
        last: null,
        recent: [],
        avgRealtimeX: null,
        avgRtf: null
    }
};

function pushLog(msg) {
    const entry = `[${new Date().toISOString()}] ${msg}`;
    state.logRing.push(entry);
    if (state.logRing.length > 500) state.logRing.shift();
    console.log(entry);
}

/**
 * Splits child daemon stdout/stderr chunks into lines and throttles repetitive
 * CUDA graph warmup noise so voice calibration logs remain visible in /logs.
 */
function logDaemonStreamChunk(streamLabel, chunk) {
    const rawLines = String(chunk).split(/\r?\n/);
    for (const rawLine of rawLines) {
        const line = rawLine.trim();
        if (!line) continue;
        // Resident hybrid mode emits "CUDA Graph id N reused" ~36 times per generated frame; drop cleanly
        if (/cuda graph id \d+ reused/i.test(line)) {
            state.cudaGraphReuseSuppressed = (state.cudaGraphReuseSuppressed || 0) + 1;
            continue;
        }
        if (/cuda graph warmup complete/i.test(line)) {
            if (!state.cudaWarmupFirstLogged) {
                state.cudaWarmupFirstLogged = true;
                pushLog(`[audiocpp ${streamLabel}] ${line}`);
            } else {
                state.cudaWarmupSuppressed = (state.cudaWarmupSuppressed || 0) + 1;
                if (state.cudaWarmupSuppressed % 100 === 0) {
                    pushLog(`[audiocpp ${streamLabel}] (${state.cudaWarmupSuppressed} repetitive CUDA graph warmup messages suppressed)`);
                }
            }
            continue;
        }
        if (state.cudaWarmupSuppressed > 0) {
            pushLog(`[audiocpp ${streamLabel}] (suppressed ${state.cudaWarmupSuppressed} repetitive CUDA graph warmup messages)`);
            state.cudaWarmupSuppressed = 0;
        }
        pushLog(`[audiocpp ${streamLabel}] ${line}`);
    }
}

const proxyAgent = new http.Agent({
    keepAlive: true,
    maxSockets: 64,
    keepAliveMsecs: 15000
});

function setCorsHeaders(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
}

function sendJson(res, statusCode, data) {
    if (res.headersSent || res.writableEnded) return;
    setCorsHeaders(res);
    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data, null, 2));
}

function readJsonBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        req.on('data', c => chunks.push(c));
        req.on('end', () => {
            try {
                const raw = Buffer.concat(chunks).toString('utf8');
                resolve(raw.trim() ? JSON.parse(raw) : {});
            } catch (_) {
                resolve({});
            }
        });
        req.on('error', reject);
    });
}

module.exports = {
    ROOT_DIR,
    CACHE_DIR,
    AUDIOCPP_CONFIGS_DIR,
    RUNTIME_WAVE2_CONFIG_PATH,
    DRAMA3_LOG_FILE,
    LEGACY_AUDIOCPP_HOME,
    AUDIOCPP_NOT_INSTALLED,
    WAVE_CONFIGS,
    WAVE_MODEL_IDS,
    settings,
    state,
    proxyAgent,
    resolveDaemonCwd,
    findAudioCppExecutable,
    pushLog,
    logDaemonStreamChunk,
    setCorsHeaders,
    sendJson,
    readJsonBody
};
