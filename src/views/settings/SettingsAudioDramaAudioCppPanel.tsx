/**
 * @module views/settings/SettingsAudioDramaAudioCppPanel
 * Audio.cpp local hybrid studio panel: voices, ASR, offload, and cache controls.
 */

import { Cpu, Radio, RefreshCw, ShieldCheck, Trash2 } from '@/components';
import { DEFAULT_SERVICE_URLS, type AudioDramaSettings } from '@/config';
import { fetchWithTimeout } from '@/services/http';
import { studioCacheStore } from '@/services/storage';
import type { SettingsAudioDramaTabProps } from './settingsTypes';

type SettingsAudioDramaAudioCppPanelProps = Pick<
    SettingsAudioDramaTabProps,
    | 'audioDramaSettings'
    | 'updateAudioDramaSetting'
    | 'handleResetAllVoiceAndAudioCaches'
    | 'showToast'
>;

export function SettingsAudioDramaAudioCppPanel({
    audioDramaSettings,
    updateAudioDramaSetting,
    handleResetAllVoiceAndAudioCaches,
    showToast,
}: SettingsAudioDramaAudioCppPanelProps) {
    const handleTestHybridConnection = async () => {
        const bridgeUrl = String(
            audioDramaSettings.studioBridgeUrl || DEFAULT_SERVICE_URLS.audioStudioBridge
        ).replace(/\/+$/, '');
        const targetUrl = String(
            audioDramaSettings.audioCppUrl || DEFAULT_SERVICE_URLS.audioCpp
        ).replace(/\/+$/, '');
        showToast('Checking Audio Studio Bridge & Audio.cpp...', 'info');
        try {
            const bridgeRes = await fetchWithTimeout(`${bridgeUrl}/health`, { method: 'GET' }, 3000).catch(
                () => null
            );
            const serverRes = await fetchWithTimeout(`${targetUrl}/v1/models`, { method: 'GET' }, 3000)
                .catch(() => fetchWithTimeout(`${targetUrl}/health`, { method: 'GET' }, 3000))
                .catch(() => null);

            if (bridgeRes && bridgeRes.ok) {
                const h = (await bridgeRes.json().catch(() => null)) as {
                    gpu_vram?: { free_mb?: number; total_mb?: number };
                    offload?: {
                        mode?: string;
                        disk_experts?: boolean;
                        expert_cache_size?: number;
                        gpu_expert_layers?: number;
                        run_mode?: string;
                    };
                    perf?: { avgRealtimeX?: number | string };
                } | null;
                const parts = ['Bridge connected (port 5020)'];
                if (h?.gpu_vram?.free_mb) {
                    parts.push(`GPU ${h.gpu_vram.free_mb}/${h.gpu_vram.total_mb} MB free`);
                }
                if (h?.offload?.mode) {
                    const detail = h.offload.disk_experts
                        ? `${h.offload.mode} ${h.offload.expert_cache_size} slots`
                        : `${h.offload.mode} ${h.offload.gpu_expert_layers}/40 GPU`;
                    parts.push(`Wave 2: ${detail} (${h.offload.run_mode || 'streaming'})`);
                }
                if (h?.perf?.avgRealtimeX) {
                    parts.push(`Avg: ${h.perf.avgRealtimeX}x realtime`);
                }
                showToast(parts.join(' · '), 'success');
            } else if (serverRes && serverRes.ok) {
                showToast(`Connected directly to Audio.cpp (${targetUrl})! Ready for batch waves.`, 'success');
            } else if (serverRes) {
                showToast('Audio.cpp server is reachable on port 8080.', 'info');
            } else {
                showToast(
                    "Could not connect to Bridge (5020) or Server (8080). Start them with 'Launch EllipsisProse.bat'.",
                    'warning'
                );
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            showToast(`Connection test failed: ${msg}`, 'error');
        }
    };

    const handleClearRenderCache = async () => {
        try {
            if (studioCacheStore) {
                await studioCacheStore.clearAllRenders();
                showToast('Cleared Audio Drama Studio render cache.', 'success');
            } else {
                showToast('Cache store not initialized.', 'warning');
            }
        } catch (cErr: unknown) {
            const msg = cErr instanceof Error ? cErr.message : String(cErr);
            showToast(`Could not clear cache: ${msg}`, 'error');
        }
    };

    return (
                <div className="p-4 sm:p-5 rounded-xl border border-edge-strong bg-inset space-y-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Radio size={16} className="text-gold-ink" />
                            <h4 className="text-xs font-bold text-ink-900 uppercase font-mono tracking-wider">
                                Audio.cpp Hybrid Studio (Breeze 2 + Drama-3)
                            </h4>
                        </div>
                    </div>
                    <p className="text-xs text-ink-500">
                        Powers both <strong>Novels</strong> and <strong>Audio Dramas</strong>:{' '}
                        <strong>Breeze 2 TTS</strong> creates your customizable Narrator voice and character master
                        clips; <strong>Fish Audio Drama-3</strong> synthesizes expressive multi-speaker performance and
                        dialogue-aware novel passages without splitting mid-exchange.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                Audio Studio Bridge URL
                            </label>
                            <input
                                type="text"
                                value={
                                    audioDramaSettings.studioBridgeUrl ||
                                    DEFAULT_SERVICE_URLS.audioStudioBridge
                                }
                                onChange={(e) => updateAudioDramaSetting('studioBridgeUrl', e.target.value)}
                                placeholder={DEFAULT_SERVICE_URLS.audioStudioBridge}
                                className="w-full bg-surface border border-edge-strong rounded-xl px-3 py-2 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                            />
                        </div>
                        <div>
                            <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                Audio.cpp Server URL
                            </label>
                            <input
                                type="text"
                                value={audioDramaSettings.audioCppUrl || DEFAULT_SERVICE_URLS.audioCpp}
                                onChange={(e) => updateAudioDramaSetting('audioCppUrl', e.target.value)}
                                placeholder={DEFAULT_SERVICE_URLS.audioCpp}
                                className="w-full bg-surface border border-edge-strong rounded-xl px-3 py-2 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                Breeze Model ID
                            </label>
                            <input
                                type="text"
                                value={audioDramaSettings.breezeModelId || 'breeze-tts'}
                                onChange={(e) => updateAudioDramaSetting('breezeModelId', e.target.value)}
                                placeholder="breeze-tts"
                                className="w-full bg-surface border border-edge-strong rounded-xl px-3 py-2 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                            />
                        </div>
                        <div>
                            <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                Drama-3 Model ID
                            </label>
                            <input
                                type="text"
                                value={audioDramaSettings.dramaModelId || 'drama-3'}
                                onChange={(e) => updateAudioDramaSetting('dramaModelId', e.target.value)}
                                placeholder="drama-3"
                                className="w-full bg-surface border border-edge-strong rounded-xl px-3 py-2 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                            />
                        </div>
                        <div>
                            <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                Verifier Model ID
                            </label>
                            <input
                                type="text"
                                value={audioDramaSettings.verifierModelId || 'whisper_verifier'}
                                onChange={(e) => updateAudioDramaSetting('verifierModelId', e.target.value)}
                                placeholder="whisper_verifier"
                                className="w-full bg-surface border border-edge-strong rounded-xl px-3 py-2 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                            />
                        </div>
                    </div>

                    {/* VRAM Swapping & Quality Gate Controls */}
                    <div className="pt-2 border-t border-edge-soft space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                                <ShieldCheck size={14} className="text-gold-ink" />
                                <span className="text-[0.6875rem] font-bold text-ink-900 font-mono uppercase tracking-wider">
                                    VRAM Swapping &amp; Quality Gate
                                </span>
                            </div>
                            <span className="text-[0.625rem] font-mono text-gold-ink font-semibold">
                                Wave-Gated Execution
                            </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="bg-surface/80 p-3 rounded-xl border border-edge">
                                <div className="flex items-center justify-between text-xs mb-1">
                                    <span className="font-semibold text-ink-800">Model Swap Architecture</span>
                                </div>
                                <select
                                    value={audioDramaSettings.studioSwapMode || 'patternA'}
                                    onChange={(e) => updateAudioDramaSetting('studioSwapMode', e.target.value)}
                                    className="w-full bg-surface border border-edge-strong rounded-xl px-2.5 py-1.5 text-xs text-ink-800 font-mono outline-none focus:border-gold mt-1"
                                >
                                    <option value="patternA">
                                        Pattern A: Process Manager (100% Clean CUDA Teardown)
                                    </option>
                                    <option value="patternB">
                                        Pattern B: Single-Server LRU Eviction (--max-loaded-models 1)
                                    </option>
                                </select>
                                <span className="text-[0.625rem] text-ink-400 block mt-1">
                                    Pattern A guarantees zero CUDA driver fragmentation by managing child daemon
                                    lifetimes.
                                </span>
                            </div>

                            <div className="bg-surface/80 p-3 rounded-xl border border-edge">
                                <div className="flex items-center justify-between text-xs mb-1">
                                    <span className="font-semibold text-ink-800">ASR Verification Gate</span>
                                </div>
                                <select
                                    value={audioDramaSettings.asrMode || 'auto'}
                                    onChange={(e) =>
                                        updateAudioDramaSetting(
                                            'asrMode',
                                            e.target.value as AudioDramaSettings['asrMode']
                                        )
                                    }
                                    className="w-full bg-surface border border-edge-strong rounded-xl px-2.5 py-1.5 text-xs text-ink-800 font-mono outline-none focus:border-gold mt-1"
                                >
                                    <option value="auto">
                                        Auto (Server Whisper -&gt; Browser -&gt; Acoustic Sanity)
                                    </option>
                                    <option value="server">Server Whisper Only (/v1/audio/transcriptions)</option>
                                    <option value="browser">In-Browser Whisper (transformers.js)</option>
                                    <option value="off">Off (Fast Acoustic Energy / Duration Check Only)</option>
                                </select>
                                <span className="text-[0.625rem] text-ink-400 block mt-1">
                                    Flags autoregressive dropouts or hallucinations (WER threshold: 18%).
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Drama-3 Offload & Performance Controls */}
                    <div className="pt-2 border-t border-edge-soft space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                                <Cpu size={14} className="text-gold-ink" />
                                <span className="text-[0.6875rem] font-bold text-ink-900 font-mono uppercase tracking-wider">
                                    Drama-3 Offload &amp; Performance
                                </span>
                            </div>
                            <span className="text-[0.625rem] font-mono text-gold-ink font-semibold">
                                Streaming Codec + VQ Cache
                            </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            <div className="bg-surface/80 p-3 rounded-xl border border-edge">
                                <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                    Offload Profile
                                </label>
                                <select
                                    value={audioDramaSettings.dramaOffloadProfile || 'auto'}
                                    onChange={(e) =>
                                        updateAudioDramaSetting(
                                            'dramaOffloadProfile',
                                            e.target.value as AudioDramaSettings['dramaOffloadProfile']
                                        )
                                    }
                                    className="w-full bg-surface border border-edge-strong rounded-xl px-2.5 py-1.5 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                                >
                                    <option value="auto">Auto (VRAM-Tuned Streaming)</option>
                                    <option value="pinned_cache">Pinned Cache (Fastest for 12 GB Q4_K_S)</option>
                                    <option value="resident_hybrid">Resident Hybrid (Split GPU/CPU Layers)</option>
                                    <option value="custom">Custom</option>
                                </select>
                                <span className="text-[0.625rem] text-ink-400 block mt-1">
                                    Auto uses pinned cache + GPU streaming codec on 12–16 GB GPUs (~1.2–1.3x realtime).
                                </span>
                            </div>

                            <div className="bg-surface/80 p-3 rounded-xl border border-edge">
                                <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                    Codec Backend
                                </label>
                                <select
                                    value={audioDramaSettings.dramaCodecBackend || 'same'}
                                    onChange={(e) =>
                                        updateAudioDramaSetting(
                                            'dramaCodecBackend',
                                            e.target.value as AudioDramaSettings['dramaCodecBackend']
                                        )
                                    }
                                    className="w-full bg-surface border border-edge-strong rounded-xl px-2.5 py-1.5 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                                >
                                    <option value="same">GPU Streaming (Fastest)</option>
                                    <option value="cpu">CPU (Saves ~1.3 GB VRAM)</option>
                                </select>
                                <span className="text-[0.625rem] text-ink-400 block mt-1">
                                    Streaming runs 1-frame codec on GPU without multi-GB offline buffer spikes.
                                </span>
                            </div>

                            <div className="bg-surface/80 p-3 rounded-xl border border-edge">
                                <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                    Context Window
                                </label>
                                <select
                                    value={Number(audioDramaSettings.dramaContextLength) || 8192}
                                    onChange={(e) =>
                                        updateAudioDramaSetting('dramaContextLength', Number(e.target.value))
                                    }
                                    className="w-full bg-surface border border-edge-strong rounded-xl px-2.5 py-1.5 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                                >
                                    <option value={4096}>4096 (Short scenes)</option>
                                    <option value={6144}>6144 (-136 MB KV)</option>
                                    <option value={8192}>8192 (Recommended)</option>
                                    <option value={12288}>12288 (Long multi-speaker)</option>
                                </select>
                                <span className="text-[0.625rem] text-ink-400 block mt-1">
                                    8192 prevents CapacityError on 6–8 speaker casts with 15–20s refs.
                                </span>
                            </div>

                            <div className="bg-surface/80 p-3 rounded-xl border border-edge">
                                <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                    CPU Threads
                                </label>
                                <input
                                    type="number"
                                    min={1}
                                    max={32}
                                    value={audioDramaSettings.dramaThreads ?? ''}
                                    onChange={(e) => {
                                        const raw = e.target.value.trim();
                                        updateAudioDramaSetting(
                                            'dramaThreads',
                                            raw === '' ? null : Math.max(1, Math.min(32, Math.round(Number(raw))))
                                        );
                                    }}
                                    placeholder="Auto (6 P-cores)"
                                    className="w-full bg-surface border border-edge-strong rounded-xl px-2.5 py-1.5 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                                />
                                <span className="text-[0.625rem] text-ink-400 block mt-1">
                                    Blank uses P-core count (6 threads avoids E-core contention).
                                </span>
                            </div>

                            {(audioDramaSettings.dramaOffloadProfile === 'pinned_cache' ||
                                audioDramaSettings.dramaOffloadProfile === 'custom') && (
                                <div className="bg-surface/80 p-3 rounded-xl border border-edge">
                                    <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                        Expert Cache Slots (8–256)
                                    </label>
                                    <input
                                        type="number"
                                        min={8}
                                        max={256}
                                        value={audioDramaSettings.dramaExpertCacheSize ?? ''}
                                        onChange={(e) => {
                                            const raw = e.target.value.trim();
                                            updateAudioDramaSetting(
                                                'dramaExpertCacheSize',
                                                raw === '' ? null : Math.max(8, Math.min(256, Math.round(Number(raw))))
                                            );
                                        }}
                                        placeholder="Auto (VRAM-sized)"
                                        className="w-full bg-surface border border-edge-strong rounded-xl px-2.5 py-1.5 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                                    />
                                    <span className="text-[0.625rem] text-ink-400 block mt-1">
                                        Clamped automatically against free GPU VRAM (67.5 MB/slot).
                                    </span>
                                </div>
                            )}

                            {(audioDramaSettings.dramaOffloadProfile === 'resident_hybrid' ||
                                audioDramaSettings.dramaOffloadProfile === 'custom') && (
                                <div className="bg-surface/80 p-3 rounded-xl border border-edge">
                                    <label className="block text-[0.625rem] font-bold text-ink-500 uppercase tracking-wider mb-1 font-mono">
                                        CPU Expert Layers (0–40)
                                    </label>
                                    <input
                                        type="number"
                                        min={0}
                                        max={40}
                                        value={audioDramaSettings.dramaCpuExpertLayers ?? ''}
                                        onChange={(e) => {
                                            const raw = e.target.value.trim();
                                            updateAudioDramaSetting(
                                                'dramaCpuExpertLayers',
                                                raw === '' ? null : Math.max(0, Math.min(40, Math.round(Number(raw))))
                                            );
                                        }}
                                        placeholder="Auto (VRAM-clamped)"
                                        className="w-full bg-surface border border-edge-strong rounded-xl px-2.5 py-1.5 text-xs text-ink-800 font-mono outline-none focus:border-gold"
                                    />
                                    <span className="text-[0.625rem] text-ink-400 block mt-1">
                                        Lower means more MoE layers pinned in GPU VRAM (0 = all 40 on GPU).
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                            type="button"
                            onClick={handleTestHybridConnection}
                            className="px-3.5 py-1.5 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-ink-800 text-xs font-semibold shadow-2xs transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                        >
                            <Radio size={12} className="text-gold-ink" /> Test Hybrid Studio Connection
                        </button>
                        <button
                            type="button"
                            onClick={handleClearRenderCache}
                            className="px-3.5 py-1.5 rounded-xl border border-edge-strong bg-surface hover:bg-wash text-ink-800 text-xs font-semibold shadow-2xs transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                        >
                            <Trash2 size={12} className="text-amber-600" /> Clear Render Cache
                        </button>
                        <button
                            type="button"
                            onClick={handleResetAllVoiceAndAudioCaches}
                            className="px-3.5 py-1.5 rounded-xl border border-blush-edge bg-blush-tint hover:bg-blush-tint-strong text-blush-800 text-xs font-semibold shadow-2xs transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                            title="Clear all Master Voice WAVs, Studio segment renders, and saved scene MP3s for this story"
                        >
                            <RefreshCw size={12} /> Reset All Voice &amp; Audio Caches
                        </button>
                    </div>
                </div>
    );
}
