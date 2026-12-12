'use strict';

const fs = require('fs');
const path = require('path');
const {
    ROOT_DIR,
    AUDIOCPP_CONFIGS_DIR,
    RUNTIME_WAVE2_CONFIG_PATH,
    LEGACY_AUDIOCPP_HOME,
    WAVE_CONFIGS,
    pushLog
} = require('./bridgeState.cjs');

const WAVE_DEFAULT_BYTES = {
    1: 5_400_000_000,
    2: 23_000_000_000,
    3: 155_000_000,
    4: 10_700_000_000
};

function normalizeWave2Overrides(raw = {}) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const profileRaw = String(src.offloadProfile || src.profile || 'auto').trim().toLowerCase();
    const offloadProfile = ['auto', 'resident_hybrid', 'pinned_cache', 'custom'].includes(profileRaw)
        ? profileRaw
        : 'auto';
    const runModeRaw = String(src.runMode || src.mode || 'streaming').trim().toLowerCase();
    const runMode = (runModeRaw === 'offline' || runModeRaw === 'streaming') ? runModeRaw : 'streaming';
    const norm = {
        offloadProfile,
        runMode,
        cpuExpertLayers: (src.cpuExpertLayers !== undefined && src.cpuExpertLayers !== null && src.cpuExpertLayers !== '')
            ? Math.max(0, Math.min(40, Math.round(Number(src.cpuExpertLayers))))
            : null,
        diskExperts: (typeof src.diskExperts === 'boolean') ? src.diskExperts : null,
        pinExperts: (typeof src.pinExperts === 'boolean') ? src.pinExperts : null,
        expertCacheSize: (src.expertCacheSize !== undefined && src.expertCacheSize !== null && src.expertCacheSize !== '')
            ? Math.max(8, Math.min(256, Math.round(Number(src.expertCacheSize))))
            : null,
        codecBackend: (src.codecBackend === 'cpu' || src.codecBackend === 'same') ? src.codecBackend : null,
        contextLength: (src.contextLength !== undefined && src.contextLength !== null && Number.isFinite(Number(src.contextLength)))
            ? Math.max(2048, Math.min(32768, Math.round(Number(src.contextLength))))
            : null,
        threads: (src.threads !== undefined && src.threads !== null && Number.isFinite(Number(src.threads)))
            ? Math.max(1, Math.min(32, Math.round(Number(src.threads))))
            : null,
        ggufFile: typeof src.ggufFile === 'string' && src.ggufFile.trim() ? src.ggufFile.trim() : null,
        forceRestart: Boolean(src.forceRestart)
    };
    const sig = JSON.stringify({
        offloadProfile: norm.offloadProfile,
        runMode: norm.runMode,
        cpuExpertLayers: norm.cpuExpertLayers,
        diskExperts: norm.diskExperts,
        pinExperts: norm.pinExperts,
        expertCacheSize: norm.expertCacheSize,
        codecBackend: norm.codecBackend,
        contextLength: norm.contextLength,
        threads: norm.threads,
        ggufFile: norm.ggufFile
    });
    return { norm, sig };
}

function resolveWave2RuntimeConfig(baseCfgPath, overridesNorm, vramStatus) {
    const cfg = JSON.parse(fs.readFileSync(baseCfgPath, 'utf8'));
    const models = Array.isArray(cfg.models) ? cfg.models : [];
    const primaryOpts = (models[0] && models[0].session_options) || {};

    if (overridesNorm.ggufFile) {
        const defaultDrama3Dir = (models[0] && models[0].path && path.isAbsolute(models[0].path))
            ? path.dirname(models[0].path)
            : path.join(LEGACY_AUDIOCPP_HOME, 'models', 'Drama-3-GGUF');
        const candidate = path.isAbsolute(overridesNorm.ggufFile)
            ? overridesNorm.ggufFile
            : path.join(defaultDrama3Dir, overridesNorm.ggufFile);
        if (fs.existsSync(candidate)) {
            for (const m of models) m.path = candidate;
        }
    }

    const activePath = String((models[0] && models[0].path) || '').toLowerCase();
    let expertLayerMb = 432.0;
    if (activePath.includes('q2_k')) expertLayerMb = 252.0;
    else if (activePath.includes('q3_k')) expertLayerMb = 330.0;
    const baseReductionMb = activePath.includes('backbone-4bit') ? 1150 : 0;

    const baseCtx = parseInt(primaryOpts['fish_drama3.context_length'], 10);
    const contextLength = overridesNorm.contextLength || (Number.isFinite(baseCtx) ? baseCtx : 8192);
    const threads = overridesNorm.threads || Number(cfg.threads) || 6;
    cfg.threads = threads;

    const baseCodec = primaryOpts['fish_drama3.codec_backend'] === 'cpu' ? 'cpu' : 'same';
    let codecBackend = overridesNorm.codecBackend || baseCodec;
    let diskExperts = primaryOpts['fish_drama3.disk_experts'] === 'true';
    let pinExperts = primaryOpts['fish_drama3.pin_experts'] === 'true';
    let cpuExpertLayers = Number.isFinite(parseInt(primaryOpts['fish_drama3.cpu_expert_layers'], 10))
        ? parseInt(primaryOpts['fish_drama3.cpu_expert_layers'], 10)
        : 0;
    let expertCacheSize = Number.isFinite(parseInt(primaryOpts['fish_drama3.expert_cache_size'], 10))
        ? parseInt(primaryOpts['fish_drama3.expert_cache_size'], 10)
        : 44;

    const freeMb = Number(vramStatus?.free_mb) || 0;
    const kvMb = Math.round(606 * (contextLength / 8192));
    const computeSafeMinCpuLayers = (targetCodec) => {
        if (freeMb <= 0) return null;
        const baseVramMb = (targetCodec === 'cpu' ? 5310 : 6150) + kvMb - baseReductionMb;
        const safetyMarginMb = 1000;
        const availForExperts = Math.max(0, freeMb - baseVramMb - safetyMarginMb);
        const maxGpuLayers = Math.min(40, Math.max(0, Math.floor(availForExperts / expertLayerMb)));
        return 40 - maxGpuLayers;
    };
    const computeSafeMaxSlots = (targetCodec) => {
        if (freeMb <= 0) return null;
        const baseVramMb = (targetCodec === 'cpu' ? 5350 : 6650) + kvMb - baseReductionMb;
        const availForCache = Math.max(0, freeMb - baseVramMb - 1000);
        const mbPerSlotAllLayers = (40 * expertLayerMb) / 256;
        return Math.max(8, Math.min(256, Math.floor(availForCache / mbPerSlotAllLayers)));
    };

    const profile = overridesNorm.offloadProfile || 'auto';
    if (profile === 'pinned_cache') {
        diskExperts = true;
        pinExperts = overridesNorm.pinExperts !== null ? overridesNorm.pinExperts : true;
        cpuExpertLayers = 0;
        const desiredSlots = overridesNorm.expertCacheSize !== null ? overridesNorm.expertCacheSize : expertCacheSize;
        const maxSafeSlots = computeSafeMaxSlots(codecBackend);
        expertCacheSize = maxSafeSlots !== null
            ? Math.max(8, Math.min(desiredSlots, maxSafeSlots))
            : Math.max(8, Math.min(256, desiredSlots));
    } else if (profile === 'resident_hybrid') {
        diskExperts = false;
        pinExperts = false;
        const safeMinCpu = computeSafeMinCpuLayers(codecBackend);
        if (overridesNorm.cpuExpertLayers !== null) {
            cpuExpertLayers = overridesNorm.cpuExpertLayers;
            if (safeMinCpu !== null && cpuExpertLayers < safeMinCpu) {
                pushLog(`[Offload Clamp] Requested cpu_expert_layers=${cpuExpertLayers} exceeds free VRAM (${freeMb} MiB); clamping to cpu_expert_layers=${safeMinCpu}.`);
                cpuExpertLayers = safeMinCpu;
            }
        } else {
            cpuExpertLayers = safeMinCpu !== null ? safeMinCpu : 36;
        }
    } else if (profile === 'auto') {
        const safeMinCpu = computeSafeMinCpuLayers(codecBackend);
        if (safeMinCpu === null || safeMinCpu > 12) {
            // On 12-16 GB GPUs with Q4_K_S, pinned_cache + streaming outperforms resident_hybrid by ~22%
            diskExperts = true;
            pinExperts = true;
            cpuExpertLayers = 0;
            const maxSafeSlots = computeSafeMaxSlots(codecBackend);
            const desiredSlots = overridesNorm.expertCacheSize !== null ? overridesNorm.expertCacheSize : 54;
            expertCacheSize = maxSafeSlots !== null
                ? Math.max(8, Math.min(desiredSlots, maxSafeSlots))
                : Math.max(8, Math.min(256, Math.min(desiredSlots, expertCacheSize)));
        } else {
            // Ample VRAM (e.g., 24+ GB GPU or smaller Q2_K/Q3_K quant): resident_hybrid keeps >=28/40 layers on GPU
            diskExperts = false;
            pinExperts = false;
            cpuExpertLayers = safeMinCpu;
        }
    } else {
        // Custom: honor explicit flags while enforcing backbone.cpp invariant
        if (overridesNorm.diskExperts !== null) diskExperts = overridesNorm.diskExperts;
        if (overridesNorm.pinExperts !== null) pinExperts = overridesNorm.pinExperts;
        if (overridesNorm.cpuExpertLayers !== null) cpuExpertLayers = overridesNorm.cpuExpertLayers;
        if (overridesNorm.expertCacheSize !== null) expertCacheSize = overridesNorm.expertCacheSize;
        if (diskExperts && cpuExpertLayers > 0) {
            pushLog(`[Offload Warning] Disabling disk_experts because cpu_expert_layers=${cpuExpertLayers} > 0 (avoids token-by-token prefill fallback).`);
            diskExperts = false;
            pinExperts = false;
        }
        if (pinExperts && !diskExperts) pinExperts = false;
    }

    const runMode = overridesNorm.runMode || 'streaming';
    for (const m of models) {
        m.mode = runMode;
        const opts = { ...(m.session_options || {}) };
        opts['fish_drama3.disk_experts'] = String(diskExperts);
        opts['fish_drama3.pin_experts'] = String(pinExperts);
        opts['fish_drama3.cpu_expert_layers'] = String(cpuExpertLayers);
        opts['fish_drama3.context_length'] = String(contextLength);
        opts['fish_drama3.codec_backend'] = codecBackend;
        opts['fish_drama3.backbone_prefill_cache_mb'] = opts['fish_drama3.backbone_prefill_cache_mb'] || '512';
        opts['fish_drama3.tower_prefill_cache_mb'] = opts['fish_drama3.tower_prefill_cache_mb'] || '512';
        if (diskExperts) {
            opts['fish_drama3.expert_cache_size'] = String(expertCacheSize);
        } else {
            delete opts['fish_drama3.expert_cache_size'];
        }
        m.session_options = opts;
    }

    fs.mkdirSync(path.dirname(RUNTIME_WAVE2_CONFIG_PATH), { recursive: true });
    fs.writeFileSync(RUNTIME_WAVE2_CONFIG_PATH, JSON.stringify(cfg, null, 2));

    const offloadSummary = {
        profile,
        run_mode: runMode,
        mode: diskExperts ? 'pinned_cache' : 'resident_hybrid',
        disk_experts: diskExperts,
        pin_experts: pinExperts,
        gpu_expert_layers: diskExperts ? 0 : (40 - cpuExpertLayers),
        cpu_expert_layers: cpuExpertLayers,
        expert_cache_size: diskExperts ? expertCacheSize : null,
        codec_backend: codecBackend,
        context_length: contextLength,
        threads,
        free_vram_mb_at_start: freeMb || null,
        model_path: (models[0] && models[0].path) || ''
    };
    return { configPath: RUNTIME_WAVE2_CONFIG_PATH, offloadSummary };
}

function estimateWaveModelBytes(wave, configFile, binPath) {
    try {
        if (configFile && fs.existsSync(configFile)) {
            const cfg = JSON.parse(fs.readFileSync(configFile, 'utf8'));
            const models = Array.isArray(cfg?.models) ? cfg.models : [];
            const baseDirs = [
                AUDIOCPP_CONFIGS_DIR,
                binPath ? path.resolve(path.dirname(binPath), '..', '..') : '',
                LEGACY_AUDIOCPP_HOME,
                ROOT_DIR
            ].filter(Boolean);
            const seenFiles = new Set();
            let total = 0;
            for (const m of models) {
                for (const key of ['path', 'weights', 'codec_weights', 'vad_weights']) {
                    const p = m?.[key];
                    if (typeof p !== 'string' || !p.trim()) continue;
                    let resolved = null;
                    if (path.isAbsolute(p)) {
                        if (fs.existsSync(p)) resolved = path.resolve(p);
                    } else {
                        for (const bd of baseDirs) {
                            const cand = path.resolve(bd, p);
                            if (fs.existsSync(cand)) {
                                resolved = cand;
                                break;
                            }
                        }
                    }
                    if (resolved) {
                        const norm = resolved.toLowerCase();
                        if (!seenFiles.has(norm)) {
                            seenFiles.add(norm);
                            try { total += fs.statSync(resolved).size; } catch (_) {}
                        }
                    }
                }
            }
            if (total > 0) return total;
        }
    } catch (_) {}
    return WAVE_DEFAULT_BYTES[wave] || 0;
}

function isWaveConfigModelAvailable(waveNum, binPath, daemonAlive) {
    const cfgPath = WAVE_CONFIGS[waveNum];
    if (!cfgPath || !fs.existsSync(cfgPath)) return false;
    if (!binPath && !daemonAlive) return false;
    try {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        const models = Array.isArray(cfg?.models) ? cfg.models : [];
        if (models.length === 0) return false;
        const baseDirs = [
            AUDIOCPP_CONFIGS_DIR,
            binPath ? path.resolve(path.dirname(binPath), '..', '..') : '',
            LEGACY_AUDIOCPP_HOME,
            ROOT_DIR
        ].filter(Boolean);
        let anyPathChecked = false;
        let anyPathExists = false;
        for (const m of models) {
            const p = m?.path || m?.weights;
            if (!p) continue;
            if (path.isAbsolute(p)) {
                anyPathChecked = true;
                if (fs.existsSync(p)) { anyPathExists = true; break; }
            } else {
                for (const bd of baseDirs) {
                    const candidate = path.resolve(bd, p);
                    if (fs.existsSync(candidate)) {
                        anyPathChecked = true;
                        anyPathExists = true;
                        break;
                    }
                }
                if (!anyPathChecked && baseDirs.some(bd => fs.existsSync(bd))) {
                    anyPathChecked = true;
                }
            }
        }
        return (!anyPathChecked || anyPathExists || daemonAlive);
    } catch (_) {
        return Boolean(binPath || daemonAlive);
    }
}

module.exports = {
    normalizeWave2Overrides,
    resolveWave2RuntimeConfig,
    estimateWaveModelBytes,
    isWaveConfigModelAvailable
};
