'use strict';

const fs = require('fs');
const path = require('path');
const { CACHE_DIR, state, pushLog, setCorsHeaders, sendJson, readJsonBody } = require('./bridgeState.cjs');

function getVqSidecarPath(wavPath) {
    return `${wavPath}.vq.json`;
}

function unlinkWavAndSidecar(wavPath) {
    try { fs.unlinkSync(wavPath); } catch (_) {}
    try {
        const vqPath = getVqSidecarPath(wavPath);
        if (fs.existsSync(vqPath)) fs.unlinkSync(vqPath);
    } catch (_) {}
}

function pruneVoiceCache({ keepStoryId = '', deleteAll = false, maxAgeMs = 0 } = {}) {
    if (!fs.existsSync(CACHE_DIR)) return { deleted: 0, remaining: 0 };
    const cleanKeepPrefix = keepStoryId
        ? String(keepStoryId).replace(/[^a-zA-Z0-9_-]/g, '_') + '_'
        : '';
    const now = Date.now();
    const files = fs.readdirSync(CACHE_DIR).filter(f => f.toLowerCase().endsWith('.wav'));
    const byMasterPrefix = new Map();
    let deleted = 0;

    for (const f of files) {
        const fullPath = path.join(CACHE_DIR, f);
        let stat = null;
        try { stat = fs.statSync(fullPath); } catch (_) { continue; }

        if (deleteAll) {
            unlinkWavAndSidecar(fullPath);
            deleted++;
            continue;
        }
        if (cleanKeepPrefix && !f.startsWith(cleanKeepPrefix)) {
            unlinkWavAndSidecar(fullPath);
            deleted++;
            continue;
        }
        if (maxAgeMs > 0 && (now - stat.mtimeMs) > maxAgeMs) {
            unlinkWavAndSidecar(fullPath);
            deleted++;
            continue;
        }
        const m = f.match(/^(.+_master)_[a-zA-Z0-9]+\.wav$/i);
        if (m) {
            const key = m[1].toLowerCase();
            const prev = byMasterPrefix.get(key);
            if (!prev || stat.mtimeMs > prev.mtimeMs) {
                if (prev) {
                    unlinkWavAndSidecar(prev.fullPath);
                    deleted++;
                }
                byMasterPrefix.set(key, { fullPath, mtimeMs: stat.mtimeMs });
            } else {
                unlinkWavAndSidecar(fullPath);
                deleted++;
            }
        }
    }

    // Remove orphan .vq.json sidecars whose backing .wav no longer exists
    for (const f of fs.readdirSync(CACHE_DIR)) {
        if (!f.toLowerCase().endsWith('.vq.json')) continue;
        const wavCompanion = path.join(CACHE_DIR, f.slice(0, -'.vq.json'.length));
        if (!fs.existsSync(wavCompanion)) {
            try { fs.unlinkSync(path.join(CACHE_DIR, f)); } catch (_) {}
        }
    }

    const remaining = fs.readdirSync(CACHE_DIR).filter(f => f.toLowerCase().endsWith('.wav')).length;
    return { deleted, remaining };
}

function handlePutVoice(req, res, speakerKey) {
    const sanitized = speakerKey.replace(/[^a-zA-Z0-9_\.-]/g, '_');
    if (!sanitized) {
        return sendJson(res, 400, { error: 'Invalid speakerKey' });
    }

    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
        const buffer = Buffer.concat(chunks);
        if (buffer.length < 44) {
            return sendJson(res, 400, { error: 'Payload too short to be a valid WAV audio file' });
        }

        const fileName = `${sanitized}.wav`;
        const filePath = path.join(CACHE_DIR, fileName);

        try {
            fs.mkdirSync(CACHE_DIR, { recursive: true });
            fs.writeFileSync(filePath, buffer);
            try {
                const staleVq = getVqSidecarPath(filePath);
                if (fs.existsSync(staleVq)) fs.unlinkSync(staleVq);
            } catch (_) {}
            const refPath = path.resolve(filePath);

            // Immediately delete any superseded _master_<hash>.wav files for the exact same
            // story+speaker while preserving all other characters' and stories' saved Master WAVs.
            const masterMatch = sanitized.match(/^(.+_master)_[a-zA-Z0-9]+$/i);
            const masterPrefix = masterMatch ? (masterMatch[1] + '_') : '';
            if (masterPrefix) {
                try {
                    for (const existing of fs.readdirSync(CACHE_DIR)) {
                        if (!existing.toLowerCase().endsWith('.wav') || existing.toLowerCase() === fileName.toLowerCase()) continue;
                        if (existing.toLowerCase().startsWith(masterPrefix.toLowerCase())) {
                            unlinkWavAndSidecar(path.join(CACHE_DIR, existing));
                        }
                    }
                } catch (_) {}
            }

            pushLog(`Saved reference voice WAV [${sanitized}] (${buffer.length} bytes) to ${refPath}`);
            sendJson(res, 200, {
                status: 'ok',
                key: sanitized,
                refPath,
                size: buffer.length
            });
        } catch (err) {
            pushLog(`Failed to write voice file: ${err.message}`);
            sendJson(res, 500, { error: `Failed to save voice file: ${err.message}` });
        }
    });
    req.on('error', err => {
        sendJson(res, 500, { error: err.message });
    });
}

function handleHeadVoice(req, res, speakerKey) {
    const sanitized = speakerKey.replace(/[^a-zA-Z0-9_\.-]/g, '_');
    const filePath = path.join(CACHE_DIR, `${sanitized}.wav`);
    if (!fs.existsSync(filePath)) {
        setCorsHeaders(res);
        res.writeHead(404);
        return res.end();
    }
    try {
        const stat = fs.statSync(filePath);
        if (stat.size < 44) {
            setCorsHeaders(res);
            res.writeHead(404);
            return res.end();
        }
        // Touch mtime on active HEAD verification so active voices are not aged out mid-render
        try {
            const now = new Date();
            fs.utimesSync(filePath, now, now);
        } catch (_) {}
        setCorsHeaders(res);
        res.writeHead(200, {
            'Content-Type': 'audio/wav',
            'Content-Length': stat.size
        });
        return res.end();
    } catch (_) {
        setCorsHeaders(res);
        res.writeHead(404);
        return res.end();
    }
}

function handleDeleteVoice(req, res, speakerKey) {
    const sanitized = speakerKey.replace(/[^a-zA-Z0-9_\.-]/g, '_');
    const filePath = path.join(CACHE_DIR, `${sanitized}.wav`);
    let deleted = false;
    if (fs.existsSync(filePath)) {
        unlinkWavAndSidecar(filePath);
        deleted = !fs.existsSync(filePath);
    }
    sendJson(res, 200, { status: 'ok', key: sanitized, deleted });
}

/**
 * Deletes cached Master WAV files for a specific speaker across all known aliases
 * within a story without touching any other cast member or story WAVs.
 */
function invalidateSpeakerVoices({ storyId = '', speakerAliases = [] } = {}) {
    if (!fs.existsSync(CACHE_DIR)) return { deleted: 0, deletedFiles: [], remaining: 0 };
    const cleanStoryId = String(storyId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const files = fs.readdirSync(CACHE_DIR).filter(f => f.toLowerCase().endsWith('.wav'));
    if (!cleanStoryId) {
        return { deleted: 0, deletedFiles: [], remaining: files.length };
    }

    const prefixes = new Set();
    const storyLower = cleanStoryId.toLowerCase();
    for (const rawAlias of (Array.isArray(speakerAliases) ? speakerAliases : [])) {
        const trimmed = String(rawAlias || '').trim();
        if (!trimmed) continue;
        const variants = new Set([trimmed, trimmed.replace(/\s+/g, '_')]);
        if (trimmed.toLowerCase() === 'narrator') {
            variants.add('narrator');
            variants.add('NARRATOR');
        }
        for (const variant of variants) {
            const sanitizedAlias = variant.replace(/[^a-zA-Z0-9_\.-]/g, '_').toLowerCase();
            if (sanitizedAlias) {
                prefixes.add(`${storyLower}_${sanitizedAlias}_master`);
            }
        }
    }

    let deleted = 0;
    const deletedFiles = [];
    for (const f of files) {
        const lower = f.toLowerCase();
        let matches = false;
        for (const p of prefixes) {
            if (lower.startsWith(p + '_') || lower === (p + '.wav')) {
                matches = true;
                break;
            }
        }
        if (matches) {
            try {
                unlinkWavAndSidecar(path.join(CACHE_DIR, f));
                deleted++;
                deletedFiles.push(f);
            } catch (_) {}
        }
    }

    const remaining = fs.readdirSync(CACHE_DIR).filter(f => f.toLowerCase().endsWith('.wav')).length;
    return { deleted, deletedFiles, remaining };
}

function handleInvalidateVoices(req, res) {
    readJsonBody(req)
        .then(body => {
            const speakerAliases = Array.isArray(body.speakerAliases) ? body.speakerAliases : [];
            const result = invalidateSpeakerVoices({
                storyId: body.storyId || '',
                speakerAliases
            });
            if (result.deleted > 0) {
                pushLog(`Invalidated ${result.deleted} cached voice WAV(s) for ${body.storyId || 'story'} [${speakerAliases.join(', ')}]`);
            }
            sendJson(res, 200, { status: 'ok', ...result });
        })
        .catch(err => sendJson(res, 500, { error: err.message }));
}

function handlePruneVoices(req, res) {
    readJsonBody(req)
        .then(body => {
            if (body.keepStoryId) {
                state.activeStoryPrefix = String(body.keepStoryId).replace(/[^a-zA-Z0-9_-]/g, '_') + '_';
            }
            const result = pruneVoiceCache({
                keepStoryId: body.keepStoryId || '',
                deleteAll: Boolean(body.deleteAll),
                maxAgeMs: Number(body.maxAgeMs) || 0
            });
            if (result.deleted > 0) {
                pushLog(`Pruned ${result.deleted} ephemeral voice WAV sample(s); ${result.remaining} remaining.`);
            }
            sendJson(res, 200, { status: 'ok', ...result });
        })
        .catch(err => sendJson(res, 500, { error: err.message }));
}

function handleGetVoice(req, res, speakerKey) {
    const sanitized = speakerKey.replace(/[^a-zA-Z0-9_\.-]/g, '_');
    const fileName = `${sanitized}.wav`;
    const filePath = path.join(CACHE_DIR, fileName);

    if (!fs.existsSync(filePath)) {
        return sendJson(res, 404, { error: `Voice file not found for ${sanitized}` });
    }

    try {
        const stat = fs.statSync(filePath);
        try {
            const now = new Date();
            fs.utimesSync(filePath, now, now);
        } catch (_) {}
        setCorsHeaders(res);
        res.writeHead(200, {
            'Content-Type': 'audio/wav',
            'Content-Length': stat.size
        });
        fs.createReadStream(filePath).pipe(res);
    } catch (e) {
        sendJson(res, 500, { error: e.message });
    }
}

module.exports = {
    getVqSidecarPath,
    unlinkWavAndSidecar,
    pruneVoiceCache,
    invalidateSpeakerVoices,
    handlePutVoice,
    handleHeadVoice,
    handleDeleteVoice,
    handleInvalidateVoices,
    handlePruneVoices,
    handleGetVoice
};
