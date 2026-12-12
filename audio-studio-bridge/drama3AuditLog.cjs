'use strict';

const fs = require('fs');
const path = require('path');
const { DRAMA3_LOG_FILE, state, pushLog } = require('./bridgeState.cjs');
const {
    summarizeVqCodes,
    extractSpeakerTagFromRefText,
    parseDrama3RefsField
} = require('./drama3VqCache.cjs');

function summarizeForwardedBody(forwardedBody) {
    if (!forwardedBody || typeof forwardedBody !== 'object') return forwardedBody;
    const summary = { ...forwardedBody };
    if (forwardedBody.options && typeof forwardedBody.options === 'object') {
        const nextOptions = { ...forwardedBody.options };
        for (const key of ['references', 'multi_reference_cond']) {
            if (nextOptions[key] === undefined) continue;
            const parsedRefs = parseDrama3RefsField(nextOptions[key]);
            if (parsedRefs.length > 0) {
                nextOptions[key] = parsedRefs.map((ref) => {
                    if (!ref || typeof ref !== 'object') return ref;
                    const copy = { ...ref };
                    if (Array.isArray(copy.vq_codes)) {
                        copy.vq_codes = summarizeVqCodes(copy.vq_codes);
                    }
                    return copy;
                });
            }
        }
        summary.options = nextOptions;
    }
    return summary;
}

function buildDrama3AuditRecord({ targetUrl, incomingBody = {}, forwardedBody = null, vqMeta = null }) {
    const incoming = incomingBody && typeof incomingBody === 'object' ? incomingBody : {};
    const forwarded = forwardedBody && typeof forwardedBody === 'object' ? forwardedBody : incoming;
    const incomingOpts = incoming.options && typeof incoming.options === 'object' ? incoming.options : {};
    const forwardedOpts = forwarded.options && typeof forwarded.options === 'object' ? forwarded.options : {};

    const incomingRefs = parseDrama3RefsField(
        incomingOpts.references !== undefined ? incomingOpts.references : incomingOpts.multi_reference_cond
    );
    const forwardedRefs = parseDrama3RefsField(
        forwardedOpts.references !== undefined ? forwardedOpts.references : forwardedOpts.multi_reference_cond
    );
    const metaAudit = Array.isArray(vqMeta?.refAudit) ? vqMeta.refAudit : [];
    const maxLen = Math.max(incomingRefs.length, forwardedRefs.length, metaAudit.length);

    const references = [];
    for (let i = 0; i < maxLen; i++) {
        const inc = incomingRefs[i] && typeof incomingRefs[i] === 'object' ? incomingRefs[i] : {};
        const fwd = forwardedRefs[i] && typeof forwardedRefs[i] === 'object' ? forwardedRefs[i] : {};
        const ma = metaAudit[i] && typeof metaAudit[i] === 'object' ? metaAudit[i] : {};
        const text = String(fwd.text ?? inc.text ?? ma.text ?? '');
        const fwdVq = Array.isArray(fwd.vq_codes) ? summarizeVqCodes(fwd.vq_codes) : null;
        const sentField = Array.isArray(fwd.vq_codes)
            ? 'vq_codes'
            : (fwd.audio_path || fwd.audio)
                ? 'audio_path'
                : 'other';

        references.push({
            index: i,
            speakerTag: ma.speakerTag || extractSpeakerTagFromRefText(text),
            text,
            incomingAudioPath: ma.incomingAudioPath || inc.audio_path || inc.audio || null,
            mode: ma.mode || (sentField === 'vq_codes' ? 'vq_prebuilt' : 'raw_audio_path'),
            wavSize: ma.wavSize ?? null,
            wavSha256: ma.wavSha256 ?? null,
            vqShape: ma.vqShape || fwdVq?.shape || null,
            vqSha256: ma.vqSha256 || fwdVq?.sha256 || null,
            sentField
        });
    }

    return {
        ts: new Date().toISOString(),
        targetUrl,
        model: String(forwarded.model || incoming.model || 'drama-3'),
        task: String(forwarded.task || incoming.task || 'tts'),
        seed: forwarded.seed ?? incoming.seed ?? null,
        temperature: forwarded.temperature ?? incoming.temperature ?? null,
        top_p: forwarded.top_p ?? incoming.top_p ?? null,
        top_k: forwarded.top_k ?? incoming.top_k ?? null,
        max_tokens: forwarded.max_tokens ?? incoming.max_tokens ?? null,
        response_format: forwarded.response_format || incoming.response_format || null,
        input: String(forwarded.input ?? incoming.input ?? ''),
        references,
        vqMeta: vqMeta || null,
        forwardedPayloadSummary: summarizeForwardedBody(forwarded),
        response: null
    };
}

function formatDrama3AuditConsoleSummary(record) {
    const lines = [];
    lines.push(
        `[Drama-3 Dispatch -> Audio.cpp] ${record.targetUrl} | model=${record.model} | task=${record.task} | ` +
        `seed=${record.seed ?? 'none'} | temp=${record.temperature ?? 'N/A'} | top_p=${record.top_p ?? 'N/A'} | ` +
        `top_k=${record.top_k ?? 'N/A'} | max_tokens=${record.max_tokens ?? 'N/A'}`
    );
    if (Array.isArray(record.references) && record.references.length > 0) {
        lines.push(`  References (${record.references.length}):`);
        for (const r of record.references) {
            const wavName = r.incomingAudioPath ? path.basename(String(r.incomingAudioPath)) : 'none';
            const wavShort = r.wavSha256 ? r.wavSha256.slice(0, 12) : 'none';
            const vqShort = r.vqSha256 ? r.vqSha256.slice(0, 12) : 'none';
            const frames = Array.isArray(r.vqShape) ? r.vqShape[1] : 0;
            lines.push(
                `    ref[${r.index}] | ${r.speakerTag || '(no-tag)'} | ${r.mode} | wav=${wavName} | ` +
                `wavSha=${wavShort} | vqSha=${vqShort} | frames=${frames} | text="${r.text}"`
            );
        }
    } else {
        lines.push('  References (0): none');
    }
    lines.push('  Input Script:');
    lines.push(record.input || '(empty)');
    return lines.join('\n');
}

function appendDrama3AuditLog(record, logFilePath = DRAMA3_LOG_FILE) {
    try {
        const dir = path.dirname(logFilePath);
        fs.mkdirSync(dir, { recursive: true });
        if (fs.existsSync(logFilePath)) {
            const stat = fs.statSync(logFilePath);
            if (stat.size > 25 * 1024 * 1024) {
                const prevPath = logFilePath.replace(/\.jsonl$/i, '') + '.prev.jsonl';
                try {
                    if (fs.existsSync(prevPath)) fs.unlinkSync(prevPath);
                } catch (_) {}
                fs.renameSync(logFilePath, prevPath);
            }
        }
        fs.appendFileSync(logFilePath, JSON.stringify(record) + '\n', 'utf8');
        return true;
    } catch (err) {
        pushLog(`[Drama-3 Log Warning] Could not append audit log (${logFilePath}): ${err.message}`);
        return false;
    }
}

function recordWave2Perf(modelId, audioSec, wallSec, vqMeta) {
    if (!(audioSec > 0 && wallSec > 0)) return;
    const realtimeX = audioSec / wallSec;
    const rtf = wallSec / audioSec;
    const entry = {
        ts: new Date().toISOString(),
        model: modelId || 'drama-3',
        audioSec: Number(audioSec.toFixed(2)),
        wallSec: Number(wallSec.toFixed(2)),
        realtimeX: Number(realtimeX.toFixed(3)),
        rtf: Number(rtf.toFixed(3)),
        vqHits: vqMeta?.hits || 0,
        vqEncoded: vqMeta?.encoded || 0,
        vqTotal: vqMeta?.total || 0
    };
    state.perfStats.last = entry;
    state.perfStats.recent.push(entry);
    if (state.perfStats.recent.length > 20) state.perfStats.recent.shift();
    const sumAudio = state.perfStats.recent.reduce((s, e) => s + e.audioSec, 0);
    const sumWall = state.perfStats.recent.reduce((s, e) => s + e.wallSec, 0);
    state.perfStats.avgRealtimeX = sumWall > 0 ? Number((sumAudio / sumWall).toFixed(3)) : null;
    state.perfStats.avgRtf = sumAudio > 0 ? Number((sumWall / sumAudio).toFixed(3)) : null;
    pushLog(
        `[Perf] Wave 2 ${entry.model}: ${entry.audioSec.toFixed(1)}s audio in ${entry.wallSec.toFixed(1)}s -> ` +
        `${entry.realtimeX.toFixed(2)}x realtime (RTF ${entry.rtf.toFixed(2)}) | rolling=${state.perfStats.avgRealtimeX.toFixed(2)}x`
    );
}

module.exports = {
    summarizeForwardedBody,
    buildDrama3AuditRecord,
    formatDrama3AuditConsoleSummary,
    appendDrama3AuditLog,
    recordWave2Perf
};
