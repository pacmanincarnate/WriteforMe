const fs = require('fs');
const path = require('path');
const {
    resolveWithin,
    toAsciiHeaderJson,
    setCorsHeaders,
    sendJson,
    readRawBody,
    readJsonBody,
    parseRawSegments
} = require('./httpHelpers.cjs');

function createApiHandler(vault) {
    const { dataDir, imagesDir, audioDir, settingsFile } = vault.paths;
    const {
        toSafeFilename,
        writeFileAtomic,
        readJsonSafe,
        readStoryRecordWithRecovery,
        listAllStoryRecords,
        saveStoryRecord,
        softDeleteStoryRecord,
        clearAllStoryRecordsWithBackup,
        readLogRecord,
        saveLogRecord,
        deleteLogRecord,
        clearAllLogRecords,
        readSettingsRecord,
        saveSettingsRecord,
        getAudioPaths
    } = vault;

    return async function handleApiRequest(req, res, parsedUrl) {
        const method = (req.method || 'GET').toUpperCase();
        if (method === 'OPTIONS') {
            setCorsHeaders(res);
            res.writeHead(204);
            res.end();
            return;
        }

        const segments = parseRawSegments(parsedUrl.pathname);

        // GET /api/storage/status
        if (method === 'GET' && segments.length === 3 && segments[2] === 'status') {
            const stories = listAllStoryRecords();
            sendJson(res, 200, {
                ok: true,
                dataDir,
                storiesCount: stories.length,
                hasSettings: fs.existsSync(settingsFile)
            });
            return;
        }

        // GET/POST /api/storage/settings
        if (segments.length === 3 && segments[2] === 'settings') {
            if (method === 'GET') {
                const rec = readSettingsRecord();
                sendJson(res, 200, {
                    ok: true,
                    exists: fs.existsSync(settingsFile),
                    updatedAt: rec.updatedAt,
                    settings: rec.settings
                });
                return;
            }
            if (method === 'POST') {
                const body = await readJsonBody(req);
                const result = saveSettingsRecord(body);
                sendJson(res, 200, result);
                return;
            }
        }

        // /api/storage/stories...
        if (segments[2] === 'stories') {
            if (method === 'GET' && segments.length === 3) {
                sendJson(res, 200, { stories: listAllStoryRecords() });
                return;
            }
            if (segments.length === 4) {
                const storyId = segments[3];
                if (method === 'GET') {
                    const record = readStoryRecordWithRecovery(storyId);
                    if (!record) {
                        sendJson(res, 404, { error: 'Not found' });
                        return;
                    }
                    sendJson(res, 200, { record });
                    return;
                }
                if (method === 'POST') {
                    const body = await readJsonBody(req);
                    const result = saveStoryRecord(storyId, body);
                    sendJson(res, result.status, result.payload);
                    return;
                }
                if (method === 'DELETE') {
                    softDeleteStoryRecord(storyId);
                    sendJson(res, 200, { ok: true, id: storyId });
                    return;
                }
            }
        }

        // POST /api/storage/clear-all
        if (method === 'POST' && segments.length === 3 && segments[2] === 'clear-all') {
            const cleared = clearAllStoryRecordsWithBackup();
            sendJson(res, 200, { ok: true, cleared });
            return;
        }

        // /api/storage/logs...
        if (segments[2] === 'logs') {
            if (method === 'DELETE' && segments.length === 3) {
                const cleared = clearAllLogRecords();
                sendJson(res, 200, { ok: true, cleared });
                return;
            }
            if (segments.length === 4) {
                const storyId = segments[3];
                if (method === 'GET') {
                    const record = readLogRecord(storyId);
                    if (!record) {
                        sendJson(res, 404, { error: 'Not found' });
                        return;
                    }
                    sendJson(res, 200, { record });
                    return;
                }
                if (method === 'POST') {
                    const body = await readJsonBody(req);
                    const result = saveLogRecord(storyId, body);
                    sendJson(res, 200, result);
                    return;
                }
                if (method === 'DELETE') {
                    deleteLogRecord(storyId);
                    sendJson(res, 200, { ok: true, id: storyId });
                    return;
                }
            }
        }

        // /api/storage/images...
        if (segments[2] === 'images') {
            if (segments.length === 3) {
                const prefix = parsedUrl.searchParams.get('prefix') || '';
                const keysOnly = parsedUrl.searchParams.get('keysOnly') === '1' || parsedUrl.searchParams.get('keysOnly') === 'true';
                if (method === 'GET') {
                    const images = [];
                    const ids = [];
                    if (fs.existsSync(imagesDir)) {
                        for (const file of fs.readdirSync(imagesDir)) {
                            if (!file.endsWith('.json') || file.includes('.tmp.')) continue;
                            const rec = readJsonSafe(path.join(imagesDir, file));
                            if (rec && rec.id && (!prefix || String(rec.id).startsWith(prefix))) {
                                if (keysOnly) {
                                    if (rec.dataUrl) ids.push(rec.id);
                                } else {
                                    images.push(rec);
                                }
                            }
                        }
                    }
                    sendJson(res, 200, keysOnly ? { ids } : { images });
                    return;
                }
                if (method === 'DELETE') {
                    let deletedCount = 0;
                    if (fs.existsSync(imagesDir)) {
                        for (const file of fs.readdirSync(imagesDir)) {
                            if (!file.endsWith('.json') || file.includes('.tmp.')) continue;
                            const filePath = path.join(imagesDir, file);
                            const rec = readJsonSafe(filePath);
                            if (!prefix || (rec && typeof rec.id === 'string' && rec.id.startsWith(prefix))) {
                                try {
                                    fs.unlinkSync(filePath);
                                    deletedCount++;
                                } catch (_) {}
                            }
                        }
                    }
                    sendJson(res, 200, { ok: true, deletedCount });
                    return;
                }
            }
            if (segments.length === 4) {
                const imgId = segments[3];
                const imgPath = resolveWithin(imagesDir, `${toSafeFilename(imgId)}.json`);
                if (method === 'GET') {
                    const rec = readJsonSafe(imgPath);
                    if (!rec) {
                        sendJson(res, 404, { error: 'Not found' });
                        return;
                    }
                    sendJson(res, 200, { record: rec });
                    return;
                }
                if (method === 'POST') {
                    const body = await readJsonBody(req);
                    const rec = {
                        id: imgId,
                        dataUrl: body.dataUrl || null,
                        timestamp: Number(body.timestamp) || Date.now()
                    };
                    writeFileAtomic(imgPath, JSON.stringify(rec));
                    sendJson(res, 200, { ok: true, id: imgId });
                    return;
                }
                if (method === 'DELETE') {
                    if (fs.existsSync(imgPath)) {
                        try { fs.unlinkSync(imgPath); } catch (_) {}
                    }
                    sendJson(res, 200, { ok: true, id: imgId });
                    return;
                }
            }
        }

        // /api/storage/audio/:storyId...
        if (segments[2] === 'audio' && segments.length >= 4) {
            const storyId = segments[3];
            const safeStoryId = toSafeFilename(storyId);
            const storyAudioDir = resolveWithin(audioDir, safeStoryId);

            // GET /api/storage/audio/:storyId/meta
            if (method === 'GET' && segments.length === 5 && segments[4] === 'meta') {
                const scenes = [];
                const sequences = [];
                if (fs.existsSync(storyAudioDir)) {
                    for (const file of fs.readdirSync(storyAudioDir)) {
                        if (!file.endsWith('.meta.json') || file.includes('.tmp.')) continue;
                        const meta = readJsonSafe(path.join(storyAudioDir, file));
                        if (!meta) continue;
                        if (meta.type === 'sequence' || file.startsWith('seq_')) {
                            sequences.push({ ...meta, type: 'sequence' });
                        } else {
                            scenes.push({ ...meta, type: 'scene' });
                        }
                    }
                }
                sendJson(res, 200, { scenes, sequences });
                return;
            }

            // DELETE /api/storage/audio/:storyId
            if (method === 'DELETE' && segments.length === 4) {
                if (fs.existsSync(storyAudioDir)) {
                    fs.rmSync(storyAudioDir, { recursive: true, force: true });
                }
                sendJson(res, 200, { ok: true, storyId });
                return;
            }

            // Scene audio: /api/storage/audio/:storyId/scene/:seqIdx/:sceneIdx
            if (segments.length === 7 && segments[4] === 'scene') {
                const seqIdx = Number(segments[5]);
                const sceneIdx = Number(segments[6]);
                if (!Number.isFinite(seqIdx) || !Number.isFinite(sceneIdx)) {
                    sendJson(res, 400, { error: 'Invalid seqIdx or sceneIdx' });
                    return;
                }
                const { storyAudioDir: dir, binPath, metaPath } = getAudioPaths(storyId, 'scene', seqIdx, sceneIdx);

                if (method === 'PUT') {
                    const rawBuf = await readRawBody(req);
                    let headerMeta = {};
                    const rawHeader = req.headers['x-audio-meta'];
                    if (typeof rawHeader === 'string' && rawHeader.trim()) {
                        try { headerMeta = JSON.parse(rawHeader); } catch (_) {}
                    }
                    fs.mkdirSync(dir, { recursive: true });
                    writeFileAtomic(binPath, rawBuf);
                    const meta = {
                        ...headerMeta,
                        id: `${storyId}:${seqIdx}:${sceneIdx}`,
                        storyId,
                        type: 'scene',
                        seqIdx,
                        sceneIdx,
                        sceneId: `${seqIdx}-${sceneIdx}`,
                        mimeType: headerMeta.mimeType || req.headers['content-type'] || 'audio/mpeg',
                        sizeBytes: rawBuf.length,
                        updatedAt: Number(headerMeta.updatedAt) || Date.now()
                    };
                    writeFileAtomic(metaPath, JSON.stringify(meta));
                    sendJson(res, 200, { ok: true, meta });
                    return;
                }

                if (method === 'GET') {
                    if (!fs.existsSync(binPath)) {
                        sendJson(res, 404, { error: 'Not found' });
                        return;
                    }
                    const meta = readJsonSafe(metaPath) || {
                        id: `${storyId}:${seqIdx}:${sceneIdx}`,
                        storyId,
                        type: 'scene',
                        seqIdx,
                        sceneIdx,
                        mimeType: 'audio/mpeg'
                    };
                    const stat = fs.statSync(binPath);
                    setCorsHeaders(res);
                    const headerMeta = { ...meta };
                    let metaHeaderStr = toAsciiHeaderJson(headerMeta);
                    if (metaHeaderStr.length > 12288) {
                        delete headerMeta.cueTimeline;
                        metaHeaderStr = toAsciiHeaderJson(headerMeta);
                    }
                    res.writeHead(200, {
                        'Content-Type': meta.mimeType || 'audio/mpeg',
                        'Content-Length': stat.size,
                        'Cache-Control': 'no-cache, no-store, must-revalidate',
                        'x-audio-meta': metaHeaderStr
                    });
                    fs.createReadStream(binPath).pipe(res);
                    return;
                }

                if (method === 'DELETE') {
                    if (fs.existsSync(binPath)) try { fs.unlinkSync(binPath); } catch (_) {}
                    if (fs.existsSync(metaPath)) try { fs.unlinkSync(metaPath); } catch (_) {}
                    sendJson(res, 200, { ok: true });
                    return;
                }
            }

            // Sequence audio: /api/storage/audio/:storyId/sequence/:seqIdx
            if (segments.length === 6 && segments[4] === 'sequence') {
                const seqIdx = Number(segments[5]);
                if (!Number.isFinite(seqIdx)) {
                    sendJson(res, 400, { error: 'Invalid seqIdx' });
                    return;
                }
                const { storyAudioDir: dir, binPath, metaPath } = getAudioPaths(storyId, 'sequence', seqIdx);

                if (method === 'PUT') {
                    const rawBuf = await readRawBody(req);
                    let headerMeta = {};
                    const rawHeader = req.headers['x-audio-meta'];
                    if (typeof rawHeader === 'string' && rawHeader.trim()) {
                        try { headerMeta = JSON.parse(rawHeader); } catch (_) {}
                    }
                    fs.mkdirSync(dir, { recursive: true });
                    writeFileAtomic(binPath, rawBuf);
                    const meta = {
                        ...headerMeta,
                        id: `${storyId}:seq:${seqIdx}`,
                        storyId,
                        type: 'sequence',
                        seqIdx,
                        mimeType: headerMeta.mimeType || req.headers['content-type'] || 'audio/mpeg',
                        sizeBytes: rawBuf.length,
                        updatedAt: Number(headerMeta.updatedAt) || Date.now()
                    };
                    writeFileAtomic(metaPath, JSON.stringify(meta));
                    sendJson(res, 200, { ok: true, meta });
                    return;
                }

                if (method === 'GET') {
                    if (!fs.existsSync(binPath)) {
                        sendJson(res, 404, { error: 'Not found' });
                        return;
                    }
                    const meta = readJsonSafe(metaPath) || {
                        id: `${storyId}:seq:${seqIdx}`,
                        storyId,
                        type: 'sequence',
                        seqIdx,
                        mimeType: 'audio/mpeg'
                    };
                    const stat = fs.statSync(binPath);
                    setCorsHeaders(res);
                    res.writeHead(200, {
                        'Content-Type': meta.mimeType || 'audio/mpeg',
                        'Content-Length': stat.size,
                        'Cache-Control': 'no-cache, no-store, must-revalidate',
                        'x-audio-meta': toAsciiHeaderJson(meta)
                    });
                    fs.createReadStream(binPath).pipe(res);
                    return;
                }

                if (method === 'DELETE') {
                    if (fs.existsSync(binPath)) try { fs.unlinkSync(binPath); } catch (_) {}
                    if (fs.existsSync(metaPath)) try { fs.unlinkSync(metaPath); } catch (_) {}
                    sendJson(res, 200, { ok: true });
                    return;
                }
            }
        }

        sendJson(res, 404, { error: 'Unknown storage endpoint' });
    };
}

module.exports = { createApiHandler };
