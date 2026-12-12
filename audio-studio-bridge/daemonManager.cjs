'use strict';

const http = require('http');
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');
const {
    LEGACY_AUDIOCPP_HOME,
    AUDIOCPP_NOT_INSTALLED,
    WAVE_CONFIGS,
    WAVE_MODEL_IDS,
    settings,
    state,
    resolveDaemonCwd,
    findAudioCppExecutable,
    pushLog,
    logDaemonStreamChunk
} = require('./bridgeState.cjs');
const {
    normalizeWave2Overrides,
    resolveWave2RuntimeConfig,
    estimateWaveModelBytes
} = require('./wave2Offload.cjs');
const { postDaemonJson } = require('./drama3VqCache.cjs');

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

function isPortListening(port) {
    return new Promise(resolve => {
        const client = net.createConnection({ port, host: '127.0.0.1' })
            .on('connect', () => {
                client.destroy();
                resolve(true);
            })
            .on('error', () => {
                resolve(false);
            });
    });
}

async function waitForPortClosed(port, timeoutMs = 10000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        const listening = await isPortListening(port);
        if (!listening) return true;
        await sleep(200);
    }
    return false;
}

function pollHealth(url, timeoutMs = 120000) {
    return new Promise((resolve, reject) => {
        const started = Date.now();
        const check = () => {
            const req = http.get(url, res => {
                res.resume();
                if (res.statusCode >= 200 && res.statusCode < 400) {
                    resolve(true);
                } else if (res.statusCode === 404) {
                    reject(new Error('Daemon health check returned status 404'));
                } else if (Date.now() - started > timeoutMs) {
                    reject(new Error(`Daemon health check timed out with status ${res.statusCode}`));
                } else {
                    setTimeout(check, 250);
                }
            });
            req.on('error', () => {
                if (Date.now() - started > timeoutMs) {
                    reject(new Error(`Daemon health check timed out after ${timeoutMs}ms`));
                } else {
                    setTimeout(check, 250);
                }
            });
            req.setTimeout(2000, () => req.destroy());
        };
        check();
    });
}

function queryGpuVramStatus() {
    try {
        const out = execSync(
            'nvidia-smi --query-gpu=name,memory.total,memory.used,memory.free --format=csv,noheader,nounits',
            { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 2500 }
        ).trim();
        const firstLine = out.split(/\r?\n/)[0];
        if (!firstLine) return null;
        const parts = firstLine.split(',').map(s => s.trim());
        if (parts.length < 4) return null;
        return {
            gpu: parts[0],
            total_mb: Number(parts[1]),
            used_mb: Number(parts[2]),
            free_mb: Number(parts[3])
        };
    } catch (_) {
        return null;
    }
}

async function stopActiveDaemon() {
    if (state.activeProc) {
        const pid = state.activeProc.pid;
        pushLog(`Terminating active Audio.cpp daemon (PID ${pid})...`);
        try {
            if (os.platform() === 'win32') {
                execSync(`taskkill /F /T /PID ${pid}`, { stdio: 'ignore' });
            } else {
                state.activeProc.kill('SIGTERM');
            }
        } catch (_) {}
        state.activeProc = null;
    }

    // Ensure no orphaned Audio.cpp server processes (from earlier runs or other waves) remain holding VRAM
    if (os.platform() === 'win32') {
        for (const exeName of ['audiocpp_server.exe', 'audiocpp.exe', 'audio-server.exe']) {
            try {
                execSync(`taskkill /F /IM ${exeName}`, { stdio: 'ignore', timeout: 3000 });
            } catch (_) {}
        }
    }

    state.activeWave = null;
    state.activeModel = null;
    state.activeModelBytes = 0;
    state.procStartTime = null;
    state.activeWave2RequestedSig = null;
    state.activeOffload = null;

    const closed = await waitForPortClosed(settings.daemonPort, 10000);
    if (!closed) {
        pushLog(`Warning: Port ${settings.daemonPort} remained busy after termination`);
    } else {
        pushLog(`Port ${settings.daemonPort} released successfully.`);
        // Give CUDA/WDDM a brief moment to reclaim freed VRAM before spawning the next model
        await sleep(400);
    }
}

async function activateWave(waveNumber, overrides = {}) {
    const wave = Number(waveNumber);
    if (![1, 2, 3, 4].includes(wave)) {
        throw new Error(`Invalid wave number: ${waveNumber}. Expected 1, 2, 3, or 4.`);
    }

    state.lastActivityAt = Date.now();

    if (settings.swapMode === 'patternB') {
        // Pattern B: single persistent daemon with LRU swap
        state.activeWave = wave;
        state.activeModel = WAVE_MODEL_IDS[wave];
        state.activeModelBytes = estimateWaveModelBytes(wave, WAVE_CONFIGS[wave], findAudioCppExecutable());
        return {
            status: 'ok',
            active_wave: wave,
            active_model: state.activeModel,
            active_model_bytes: state.activeModelBytes,
            active_model_mb: Math.round(state.activeModelBytes / (1024 * 1024)),
            mode: 'patternB'
        };
    }

    const { norm: wave2Norm, sig: wave2Sig } = normalizeWave2Overrides(overrides);

    // Pattern A: child process manager
    const daemonAlive = await isPortListening(settings.daemonPort);
    if (state.activeWave === wave && daemonAlive) {
        const wave2Changed = wave === 2 && (wave2Norm.forceRestart || (state.activeWave2RequestedSig !== null && wave2Sig !== state.activeWave2RequestedSig));
        if (!wave2Changed) {
            return {
                status: 'ok',
                active_wave: wave,
                active_model: state.activeModel,
                active_model_bytes: state.activeModelBytes,
                active_model_mb: Math.round(state.activeModelBytes / (1024 * 1024)),
                already_active: true,
                offload: state.activeOffload
            };
        }
        pushLog(`[Offload] Wave 2 settings changed (${wave2Norm.offloadProfile}); restarting Drama-3 daemon cleanly...`);
    }

    await stopActiveDaemon();

    const vramBefore = queryGpuVramStatus();
    if (vramBefore) {
        pushLog(`[GPU] ${vramBefore.gpu}: ${vramBefore.free_mb} MiB free / ${vramBefore.total_mb} MiB total (${vramBefore.used_mb} MiB used by other apps)`);
        if (wave === 2 && vramBefore.free_mb < 8500) {
            pushLog(`[GPU Warning] Only ${vramBefore.free_mb} MiB VRAM free before starting Drama-3. Close other GPU-resident models (e.g. LM Studio, Ollama, Koboldcpp) if synthesis slows down.`);
        }
    }

    const bin = findAudioCppExecutable();
    if (!bin) {
        throw new Error(AUDIOCPP_NOT_INSTALLED);
    }

    let configFile = WAVE_CONFIGS[wave];
    if (!fs.existsSync(configFile)) {
        throw new Error(`Configuration preset not found: ${configFile}`);
    }

    let resolvedOffload = null;
    if (wave === 2) {
        const resolved = resolveWave2RuntimeConfig(configFile, wave2Norm, vramBefore);
        configFile = resolved.configPath;
        resolvedOffload = resolved.offloadSummary;
        pushLog(
            `[Offload] Wave 2 (${resolvedOffload.mode}, run=${resolvedOffload.run_mode}, profile=${resolvedOffload.profile}): ` +
            (resolvedOffload.disk_experts
                ? `disk_experts=true, pin=${resolvedOffload.pin_experts}, cache_slots=${resolvedOffload.expert_cache_size}/256`
                : `GPU_layers=${resolvedOffload.gpu_expert_layers}/40, CPU_layers=${resolvedOffload.cpu_expert_layers}/40`) +
            `, codec=${resolvedOffload.codec_backend}, ctx=${resolvedOffload.context_length}, threads=${resolvedOffload.threads}`
        );
    }

    state.cudaWarmupSuppressed = 0;
    state.cudaWarmupFirstLogged = false;
    state.cudaGraphReuseSuppressed = 0;
    pushLog(`Spawning Audio.cpp Wave ${wave} daemon (${WAVE_MODEL_IDS[wave]}) using ${bin}...`);
    const args = ['--config', configFile];
    const modelSpecsDir = path.join(LEGACY_AUDIOCPP_HOME, 'model_specs');
    if (fs.existsSync(modelSpecsDir)) {
        args.push('--model-spec-override', modelSpecsDir);
    }
    const proc = spawn(bin, args, {
        cwd: resolveDaemonCwd(bin),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
    });

    proc.stdout.on('data', d => logDaemonStreamChunk('stdout', d));
    proc.stderr.on('data', d => logDaemonStreamChunk('stderr', d));

    proc.on('exit', (code, signal) => {
        pushLog(`Audio.cpp daemon exited with code ${code}, signal ${signal}`);
        if (state.activeProc === proc) {
            state.activeProc = null;
            state.activeWave = null;
            state.activeModel = null;
            state.activeWave2RequestedSig = null;
            state.activeOffload = null;
        }
    });

    state.activeProc = proc;
    state.activeWave = wave;
    state.activeModel = WAVE_MODEL_IDS[wave];
    state.activeModelBytes = estimateWaveModelBytes(wave, configFile, bin);
    state.procStartTime = Date.now();
    state.activeWave2RequestedSig = wave === 2 ? wave2Sig : null;
    state.activeOffload = resolvedOffload;

    const healthUrl = `http://127.0.0.1:${settings.daemonPort}/health`;
    pushLog(`Polling health at ${healthUrl}...`);
    try {
        await pollHealth(healthUrl, 120000);
        pushLog(`Audio.cpp Wave ${wave} daemon is healthy and ready.`);
    } catch (e) {
        pushLog(`Health check failed: ${e.message}. Testing fallback /v1/health endpoint...`);
        try {
            await pollHealth(`http://127.0.0.1:${settings.daemonPort}/v1/health`, 10000);
            pushLog(`Audio.cpp Wave ${wave} daemon responded on fallback endpoint.`);
        } catch (e2) {
            await stopActiveDaemon();
            throw new Error(`Failed to activate Wave ${wave} daemon: ${e.message}`);
        }
    }

    return {
        status: 'ok',
        active_wave: wave,
        active_model: state.activeModel,
        active_model_bytes: state.activeModelBytes,
        active_model_mb: Math.round(state.activeModelBytes / (1024 * 1024)),
        pid: proc.pid,
        offload: state.activeOffload
    };
}

async function deactivateWave({ force = false } = {}) {
    if (state.inFlightRequests > 0 && !force) {
        const deadline = Date.now() + 3000;
        while (state.inFlightRequests > 0 && Date.now() < deadline) {
            await sleep(100);
        }
        if (state.inFlightRequests > 0) {
            return {
                busy: true,
                status: 'busy',
                in_flight_requests: state.inFlightRequests
            };
        }
    }

    if (settings.swapMode === 'patternB') {
        try {
            await postDaemonJson('/v1/tasks/unload_models', {}, 10000);
        } catch (err) {
            pushLog(`[Deactivate] Pattern B unload_models notice: ${err.message}`);
        }
        state.activeWave = null;
        state.activeModel = null;
        state.activeModelBytes = 0;
        state.activeWave2RequestedSig = null;
        state.activeOffload = null;
    } else {
        await stopActiveDaemon();
    }

    return {
        status: 'ok',
        unloaded: true,
        active_wave: null,
        active_model: null,
        active_model_bytes: 0,
        gpu_vram: queryGpuVramStatus()
    };
}

module.exports = {
    isPortListening,
    queryGpuVramStatus,
    stopActiveDaemon,
    activateWave,
    deactivateWave
};
