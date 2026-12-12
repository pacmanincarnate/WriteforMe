'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { settings, state, proxyAgent, pushLog } = require('./bridgeState.cjs');
const { getVqSidecarPath } = require('./voiceCache.cjs');

function computeFileSha256(filePath) {
    const hash = crypto.createHash('sha256');
    hash.update(fs.readFileSync(filePath));
    return hash.digest('hex');
}

function loadCachedVqCodes(wavPath) {
    try {
        if (!fs.existsSync(wavPath)) return null;
        const stat = fs.statSync(wavPath);
        if (!stat.isFile() || stat.size < 44) return null;
        const sidecarPath = getVqSidecarPath(wavPath);
        const wavSha256 = computeFileSha256(wavPath);
        if (fs.existsSync(sidecarPath)) {
            const parsed = JSON.parse(fs.readFileSync(sidecarPath, 'utf8'));
            if (
                parsed &&
                parsed.version === 1 &&
                parsed.wavSize === stat.size &&
                parsed.wavSha256 === wavSha256 &&
                Array.isArray(parsed.vq_codes) &&
                parsed.vq_codes.length === 10 &&
                Array.isArray(parsed.vq_codes[0]) &&
                parsed.vq_codes[0].length > 0
            ) {
                return { vq_codes: parsed.vq_codes, stat, wavSha256 };
            }
        }
        return { vq_codes: null, stat, wavSha256 };
    } catch (_) {
        return null;
    }
}

function saveCachedVqCodes(wavPath, stat, wavSha256, vqCodes) {
    if (!Array.isArray(vqCodes) || vqCodes.length !== 10 || !Array.isArray(vqCodes[0]) || vqCodes[0].length === 0) {
        return false;
    }
    const sidecarPath = getVqSidecarPath(wavPath);
    const tmpPath = `${sidecarPath}.tmp.${process.pid}.${Date.now()}`;
    const record = {
        version: 1,
        wavPath,
        wavSize: stat.size,
        wavMtimeMs: stat.mtimeMs,
        wavSha256,
        frames: vqCodes[0].length,
        vq_codes: vqCodes
    };
    fs.writeFileSync(tmpPath, JSON.stringify(record));
    fs.renameSync(tmpPath, sidecarPath);
    return true;
}

function postDaemonJson(pathname, payloadObj, timeoutMs = 120000) {
    return new Promise((resolve, reject) => {
        const payloadBuf = Buffer.from(JSON.stringify(payloadObj), 'utf8');
        const req = http.request(`http://127.0.0.1:${settings.daemonPort}${pathname}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': String(payloadBuf.length)
            },
            agent: proxyAgent,
            timeout: timeoutMs
        }, res => {
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => {
                const raw = Buffer.concat(chunks).toString('utf8');
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    try {
                        resolve(JSON.parse(raw));
                    } catch (e) {
                        reject(new Error(`Invalid JSON from daemon ${pathname}: ${e.message}`));
                    }
                } else {
                    reject(new Error(`Daemon ${pathname} HTTP ${res.statusCode}: ${raw.slice(0, 300)}`));
                }
            });
        });
        req.on('timeout', () => {
            req.destroy();
            reject(new Error(`Daemon ${pathname} request timed out after ${timeoutMs}ms`));
        });
        req.on('error', reject);
        req.write(payloadBuf);
        req.end();
    });
}

function summarizeVqCodes(vqCodes) {
    if (!Array.isArray(vqCodes) || vqCodes.length === 0 || !Array.isArray(vqCodes[0])) {
        return null;
    }
    const sha256 = crypto.createHash('sha256').update(JSON.stringify(vqCodes)).digest('hex');
    return {
        shape: [vqCodes.length, vqCodes[0].length],
        sha256,
        preview: vqCodes[0].slice(0, 8)
    };
}

function extractSpeakerTagFromRefText(text) {
    const m = String(text || '').match(/<\|speaker:\d+\|>/i);
    return m ? m[0] : null;
}

function parseDrama3RefsField(rawVal) {
    if (Array.isArray(rawVal)) return rawVal;
    if (typeof rawVal === 'string' && rawVal.trim()) {
        try {
            const parsed = JSON.parse(rawVal);
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }
    return [];
}

async function resolveReferencesWithVqCodes(bodyObj) {
    const meta = { hits: 0, encoded: 0, total: 0, encodeMs: 0, active: false, refAudit: [] };
    if (!bodyObj || typeof bodyObj !== 'object' || !bodyObj.options || typeof bodyObj.options !== 'object') {
        return { bodyObj, meta };
    }
    const isDramaTarget = state.activeWave === 2 || /drama/i.test(String(bodyObj.model || ''));
    if (!isDramaTarget) {
        return { bodyObj, meta };
    }

    const refKey = bodyObj.options.references !== undefined
        ? 'references'
        : (bodyObj.options.multi_reference_cond !== undefined ? 'multi_reference_cond' : null);
    if (!refKey) {
        return { bodyObj, meta };
    }

    const rawVal = bodyObj.options[refKey];
    const wasString = typeof rawVal === 'string';
    let refs = null;
    try {
        refs = wasString ? JSON.parse(rawVal) : rawVal;
    } catch (_) {
        return { bodyObj, meta };
    }
    if (!Array.isArray(refs) || refs.length === 0) {
        return { bodyObj, meta };
    }

    meta.active = true;
    meta.total = refs.length;
    const byNormPath = new Map();
    const missingList = [];

    for (const desc of refs) {
        if (!desc || typeof desc !== 'object') continue;
        if (Array.isArray(desc.vq_codes) && desc.vq_codes.length === 10) {
            meta.hits++;
            continue;
        }
        const rawAudioPath = desc.audio_path || desc.audio;
        if (typeof rawAudioPath !== 'string' || !rawAudioPath.trim()) continue;
        const normKey = path.resolve(rawAudioPath).toLowerCase();
        if (byNormPath.has(normKey)) {
            const prev = byNormPath.get(normKey);
            if (prev.vq_codes) meta.hits++;
            continue;
        }
        const cacheProbe = loadCachedVqCodes(rawAudioPath);
        if (!cacheProbe) {
            byNormPath.set(normKey, {
                rawAudioPath,
                vq_codes: null,
                stat: null,
                wavSha256: null,
                mode: 'raw_audio_path'
            });
            continue;
        }
        if (cacheProbe.vq_codes) {
            meta.hits++;
            byNormPath.set(normKey, {
                rawAudioPath,
                vq_codes: cacheProbe.vq_codes,
                stat: cacheProbe.stat,
                wavSha256: cacheProbe.wavSha256,
                mode: 'vq_cache_hit'
            });
        } else {
            const entry = {
                rawAudioPath,
                text: String(desc.text || 'Reference speech.').replace(/<\|speaker:\d+\|>/gi, '').trim() || 'Reference speech.',
                vq_codes: null,
                stat: cacheProbe.stat,
                wavSha256: cacheProbe.wavSha256,
                mode: 'raw_audio_path'
            };
            byNormPath.set(normKey, entry);
            missingList.push(entry);
        }
    }

    if (missingList.length > 0) {
        const encStart = Date.now();
        try {
            // Batch up to 16 references per encode_reference_only call (Drama-3 speaker tag limit 0..15)
            for (let offset = 0; offset < missingList.length; offset += 16) {
                const batch = missingList.slice(offset, offset + 16);
                const encodeRefs = batch.map((item, idx) => ({
                    text: `<|speaker:${idx}|> ${item.text}`,
                    audio_path: item.rawAudioPath
                }));
                const taskResp = await postDaemonJson('/v1/tasks/run', {
                    model: bodyObj.model || 'drama-3',
                    request: {
                        text: 'Prepare references.',
                        options: {
                            encode_reference_only: true,
                            references: JSON.stringify(encodeRefs)
                        }
                    }
                }, 300000);
                const artifacts = Array.isArray(taskResp?.artifacts) ? taskResp.artifacts : [];
                for (let idx = 0; idx < batch.length; idx++) {
                    const expectedId = `drama3_reference_${idx}`;
                    const art = artifacts.find(a => a && a.id === expectedId) || artifacts[idx];
                    if (!art || typeof art.payload !== 'string') continue;
                    const decoded = JSON.parse(Buffer.from(art.payload, 'base64').toString('utf8'));
                    if (Array.isArray(decoded?.vq_codes) && decoded.vq_codes.length === 10 && decoded.vq_codes[0]?.length > 0) {
                        batch[idx].vq_codes = decoded.vq_codes;
                        batch[idx].mode = 'vq_encoded';
                        saveCachedVqCodes(batch[idx].rawAudioPath, batch[idx].stat, batch[idx].wavSha256, decoded.vq_codes);
                        meta.encoded++;
                        const vqSum = summarizeVqCodes(decoded.vq_codes);
                        pushLog(
                            `[Drama-3 EncodeRef] batchIdx=${idx} | tag=<|speaker:${idx}|> | artifact=${art.id || 'unknown'} | ` +
                            `audio=${batch[idx].rawAudioPath} | frames=${decoded.vq_codes[0].length} | ` +
                            `vqSha=${vqSum ? vqSum.sha256.slice(0, 12) : 'none'} | text="${batch[idx].text}"`
                        );
                    }
                }
            }
        } catch (encErr) {
            pushLog(`[VQ Cache Warning] encode_reference_only failed (${encErr.message}); falling back to raw audio_path.`);
        }
        meta.encodeMs = Date.now() - encStart;
    }

    const rewritten = refs.map((desc, idx) => {
        if (!desc || typeof desc !== 'object') return desc;
        const textStr = String(desc.text || '');
        const speakerTag = extractSpeakerTagFromRefText(textStr);
        const rawAudioPath = desc.audio_path || desc.audio || null;

        if (Array.isArray(desc.vq_codes) && desc.vq_codes.length === 10) {
            const vqSum = summarizeVqCodes(desc.vq_codes);
            meta.refAudit.push({
                index: idx,
                speakerTag,
                text: textStr,
                incomingAudioPath: rawAudioPath,
                mode: 'vq_prebuilt',
                wavSize: null,
                wavSha256: null,
                vqShape: vqSum ? vqSum.shape : null,
                vqSha256: vqSum ? vqSum.sha256 : null
            });
            return desc;
        }
        if (typeof rawAudioPath !== 'string' || !rawAudioPath.trim()) {
            meta.refAudit.push({
                index: idx,
                speakerTag,
                text: textStr,
                incomingAudioPath: null,
                mode: 'raw_audio_path',
                wavSize: null,
                wavSha256: null,
                vqShape: null,
                vqSha256: null
            });
            return desc;
        }
        const entry = byNormPath.get(path.resolve(rawAudioPath).toLowerCase());
        if (entry && Array.isArray(entry.vq_codes) && entry.vq_codes.length === 10) {
            const vqSum = summarizeVqCodes(entry.vq_codes);
            meta.refAudit.push({
                index: idx,
                speakerTag,
                text: textStr,
                incomingAudioPath: rawAudioPath,
                mode: entry.mode === 'vq_encoded' ? 'vq_encoded' : 'vq_cache_hit',
                wavSize: entry.stat?.size ?? null,
                wavSha256: entry.wavSha256 ?? null,
                vqShape: vqSum ? vqSum.shape : null,
                vqSha256: vqSum ? vqSum.sha256 : null
            });
            return { text: desc.text, vq_codes: entry.vq_codes };
        }
        meta.refAudit.push({
            index: idx,
            speakerTag,
            text: textStr,
            incomingAudioPath: rawAudioPath,
            mode: 'raw_audio_path',
            wavSize: entry?.stat?.size ?? null,
            wavSha256: entry?.wavSha256 ?? null,
            vqShape: null,
            vqSha256: null
        });
        return desc;
    });

    const nextBody = {
        ...bodyObj,
        options: {
            ...bodyObj.options,
            [refKey]: wasString ? JSON.stringify(rewritten) : rewritten
        }
    };
    pushLog(`[VQ Cache] References: ${meta.hits}/${meta.total} cached hits, ${meta.encoded} newly encoded (${meta.encodeMs}ms).`);
    return { bodyObj: nextBody, meta };
}

module.exports = {
    computeFileSha256,
    loadCachedVqCodes,
    saveCachedVqCodes,
    postDaemonJson,
    summarizeVqCodes,
    extractSpeakerTagFromRefText,
    parseDrama3RefsField,
    resolveReferencesWithVqCodes
};
