const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { resolveWithin } = require('./httpHelpers.cjs');

const MAX_BACKUPS_PER_STORY = 15;
const BACKUP_INTERVAL_MS = 5 * 60 * 1000;

function toSafeFilename(id) {
    const raw = String(id || 'unnamed');
    const encoded = encodeURIComponent(raw)
        .replace(/\*/g, '%2A')
        .replace(/%/g, '_p_');
    const safe = (!encoded || encoded === '.' || encoded === '..') ? `_item_${Date.now()}` : encoded;
    if (safe.length <= 160) return safe;
    const hash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12);
    return safe.slice(0, 140) + '_' + hash;
}

function writeFileAtomic(filePath, content) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
    fs.writeFileSync(tmpPath, content);
    fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath) {
    try {
        if (!fs.existsSync(filePath)) return null;
        const raw = fs.readFileSync(filePath, 'utf8');
        if (!raw || !raw.trim()) return null;
        return JSON.parse(raw);
    } catch (_) {
        return null;
    }
}

function extractProseText(entry) {
    if (!entry) return '';
    if (typeof entry === 'string') return entry;
    if (typeof entry === 'object') {
        return String(entry.final || entry.text || entry.draft || '');
    }
    return '';
}

function computeStoryMetrics(storyData) {
    if (!storyData || typeof storyData !== 'object') {
        return {
            draftedScenes: 0,
            totalWords: 0,
            plannedScenes: 0,
            sequenceCount: 0,
            actCount: 0,
            castCount: 0,
            loreCount: 0,
            hasConcept: false,
            score: 0
        };
    }

    let draftedScenes = 0;
    let totalWords = 0;
    const seenKeys = new Set();

    const proseMap = storyData.prose && typeof storyData.prose === 'object' ? storyData.prose : {};
    for (const key of Object.keys(proseMap)) {
        const text = extractProseText(proseMap[key]).trim();
        if (text) {
            seenKeys.add(key);
            draftedScenes++;
            totalWords += text.split(/\s+/).filter(Boolean).length;
        }
    }

    let plannedScenes = 0;
    const scenesMap = storyData.scenes && typeof storyData.scenes === 'object' ? storyData.scenes : {};
    for (const seqKey of Object.keys(scenesMap)) {
        const seqScenes = scenesMap[seqKey];
        if (!Array.isArray(seqScenes)) continue;
        plannedScenes += seqScenes.length;
        seqScenes.forEach((sc, scIdx) => {
            const key = `${seqKey}-${scIdx}`;
            if (seenKeys.has(key) || !sc || typeof sc !== 'object') return;
            const inlineText = extractProseText(sc.prose || sc.final || sc.text).trim();
            if (inlineText) {
                seenKeys.add(key);
                draftedScenes++;
                totalWords += inlineText.split(/\s+/).filter(Boolean).length;
            }
        });
    }

    const sequenceCount = Array.isArray(storyData.sequences) ? storyData.sequences.length : 0;
    const actCount = Array.isArray(storyData.acts) ? storyData.acts.length : 0;
    const castCount = Array.isArray(storyData.cast) ? storyData.cast.length : 0;
    const loreCount = Array.isArray(storyData.lore) ? storyData.lore.length : 0;
    const title = String(storyData.title || '').trim();
    const hasConcept = Boolean(
        String(storyData.concept || '').trim() ||
        String(storyData.logline || '').trim() ||
        String(storyData.story_so_far || '').trim() ||
        (title && title !== 'Untitled Story')
    );

    const score =
        (draftedScenes * 100000) +
        totalWords +
        (plannedScenes * 500) +
        (sequenceCount * 100) +
        (actCount * 50) +
        (castCount * 20) +
        (loreCount * 10) +
        (hasConcept ? 5 : 0);

    return {
        draftedScenes,
        totalWords,
        plannedScenes,
        sequenceCount,
        actCount,
        castCount,
        loreCount,
        hasConcept,
        score
    };
}

function createStorageVault({ dataDir }) {
    const storiesDir = path.join(dataDir, 'stories');
    const backupsDir = path.join(dataDir, 'backups');
    const deletedBackupsDir = path.join(backupsDir, '_deleted');
    const imagesDir = path.join(dataDir, 'images');
    const audioDir = path.join(dataDir, 'audio');
    const logsDir = path.join(dataDir, 'logs');
    const settingsFile = path.join(dataDir, 'settings.json');

    for (const dir of [dataDir, storiesDir, backupsDir, deletedBackupsDir, imagesDir, audioDir, logsDir]) {
        fs.mkdirSync(dir, { recursive: true });
    }

    function listBackupFilesForStory(safeId) {
        const dir = resolveWithin(backupsDir, safeId);
        if (!fs.existsSync(dir)) return [];
        return fs.readdirSync(dir)
            .filter((f) => f.endsWith('.json') && !f.includes('.tmp.'))
            .map((f) => {
                const fullPath = path.join(dir, f);
                let mtimeMs = 0;
                try { mtimeMs = fs.statSync(fullPath).mtimeMs; } catch (_) {}
                return { name: f, path: fullPath, mtimeMs };
            })
            .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));
    }

    function writeStoryBackup(safeId, record, metrics) {
        if (!record || !record.data) return null;
        const backupDir = resolveWithin(backupsDir, safeId);
        fs.mkdirSync(backupDir, { recursive: true });
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `${safeId}_${ts}_sc${metrics.draftedScenes}_w${metrics.totalWords}.json`;
        const backupPath = resolveWithin(backupDir, filename);
        writeFileAtomic(backupPath, JSON.stringify(record));

        const allBackups = listBackupFilesForStory(safeId);
        for (let i = MAX_BACKUPS_PER_STORY; i < allBackups.length; i++) {
            try { fs.unlinkSync(allBackups[i].path); } catch (_) {}
        }
        return backupPath;
    }

    function readStoryRecordWithRecovery(storyId) {
        const safeId = toSafeFilename(storyId);
        const primaryPath = resolveWithin(storiesDir, `${safeId}.json`);
        const primary = readJsonSafe(primaryPath);
        if (primary && primary.data) return primary;

        const backups = listBackupFilesForStory(safeId);
        for (const b of backups) {
            const candidate = readJsonSafe(b.path);
            if (candidate && candidate.data) {
                try { writeFileAtomic(primaryPath, JSON.stringify(candidate)); } catch (_) {}
                return candidate;
            }
        }
        return null;
    }

    function listAllStoryRecords() {
        const map = new Map();
        if (fs.existsSync(storiesDir)) {
            for (const file of fs.readdirSync(storiesDir)) {
                if (!file.endsWith('.json') || file.includes('.tmp.')) continue;
                const rec = readJsonSafe(path.join(storiesDir, file));
                if (rec && rec.id && rec.data) {
                    map.set(rec.id, rec);
                }
            }
        }
        if (fs.existsSync(backupsDir)) {
            for (const entry of fs.readdirSync(backupsDir, { withFileTypes: true })) {
                if (!entry.isDirectory() || entry.name === '_deleted') continue;
                const backups = listBackupFilesForStory(entry.name);
                for (const b of backups) {
                    const candidate = readJsonSafe(b.path);
                    if (candidate && candidate.id && candidate.data) {
                        if (!map.has(candidate.id)) {
                            map.set(candidate.id, candidate);
                            try {
                                const primaryPath = resolveWithin(storiesDir, `${toSafeFilename(candidate.id)}.json`);
                                writeFileAtomic(primaryPath, JSON.stringify(candidate));
                            } catch (_) {}
                        }
                        break;
                    }
                }
            }
        }
        return Array.from(map.values());
    }

    function saveStoryRecord(storyId, body) {
        const safeId = toSafeFilename(storyId);
        const primaryPath = resolveWithin(storiesDir, `${safeId}.json`);
        const existingRecord = readStoryRecordWithRecovery(storyId);
        const incomingData = body && body.data ? body.data : {};
        const allowRegression = Boolean(body && body.allowRegression);
        const timestamp = Number(body && body.timestamp) || Date.now();

        const oldMetrics = computeStoryMetrics(existingRecord ? existingRecord.data : null);
        const newMetrics = computeStoryMetrics(incomingData);

        const existingHasSignificantContent = Boolean(
            existingRecord && (
                oldMetrics.draftedScenes > 0 ||
                oldMetrics.totalWords > 100 ||
                oldMetrics.sequenceCount > 0 ||
                oldMetrics.castCount > 0 ||
                oldMetrics.loreCount > 0
            )
        );
        const incomingIsBlankTemplate = (
            newMetrics.draftedScenes === 0 &&
            newMetrics.totalWords === 0 &&
            newMetrics.sequenceCount === 0 &&
            newMetrics.castCount === 0 &&
            !newMetrics.hasConcept
        );

        if (existingHasSignificantContent && incomingIsBlankTemplate && !allowRegression) {
            writeStoryBackup(safeId, existingRecord, oldMetrics);
            return {
                status: 409,
                payload: {
                    error: 'RegressionBlocked',
                    message: 'Blocked blank template from overwriting an existing drafted story.',
                    existingRecord
                }
            };
        }

        if (existingRecord && existingRecord.data) {
            const backups = listBackupFilesForStory(safeId);
            const newestBackupAgeMs = backups.length > 0 ? (Date.now() - backups[0].mtimeMs) : Infinity;
            const shouldSnapshot = (
                newMetrics.draftedScenes < oldMetrics.draftedScenes ||
                newMetrics.totalWords < oldMetrics.totalWords - 100 ||
                newMetrics.draftedScenes > oldMetrics.draftedScenes ||
                Math.abs(newMetrics.totalWords - oldMetrics.totalWords) >= 200 ||
                newestBackupAgeMs >= BACKUP_INTERVAL_MS
            );
            if (shouldSnapshot) {
                writeStoryBackup(safeId, existingRecord, oldMetrics);
            }
        }

        const nextRecord = { id: storyId, data: incomingData, timestamp };
        writeFileAtomic(primaryPath, JSON.stringify(nextRecord));
        return { status: 200, payload: { ok: true, id: storyId, timestamp, metrics: newMetrics } };
    }

    function readLogRecord(storyId) {
        const safeId = toSafeFilename(storyId);
        const logPath = resolveWithin(logsDir, `${safeId}.json`);
        const rec = readJsonSafe(logPath);
        if (!rec || !Array.isArray(rec.logs)) return null;
        return {
            id: rec.id || storyId,
            logs: rec.logs,
            timestamp: Number(rec.timestamp) || 0
        };
    }

    function saveLogRecord(storyId, body) {
        const safeId = toSafeFilename(storyId);
        const logPath = resolveWithin(logsDir, `${safeId}.json`);
        const logs = Array.isArray(body && body.logs) ? body.logs : [];
        const timestamp = Number(body && body.timestamp) || Date.now();
        const record = { id: storyId, logs, timestamp };
        writeFileAtomic(logPath, JSON.stringify(record));
        return { ok: true, id: storyId, count: logs.length, timestamp };
    }

    function deleteLogRecord(storyId) {
        const safeId = toSafeFilename(storyId);
        const logPath = resolveWithin(logsDir, `${safeId}.json`);
        if (fs.existsSync(logPath)) {
            try { fs.unlinkSync(logPath); } catch (_) {}
            return true;
        }
        return false;
    }

    function clearAllLogRecords() {
        if (!fs.existsSync(logsDir)) return 0;
        let count = 0;
        for (const file of fs.readdirSync(logsDir)) {
            if (!file.endsWith('.json') || file.includes('.tmp.')) continue;
            try {
                fs.unlinkSync(path.join(logsDir, file));
                count++;
            } catch (_) {}
        }
        return count;
    }

    function softDeleteStoryRecord(storyId) {
        const safeId = toSafeFilename(storyId);
        const primaryPath = resolveWithin(storiesDir, `${safeId}.json`);
        if (fs.existsSync(primaryPath)) {
            const dest = resolveWithin(deletedBackupsDir, `${safeId}_${Date.now()}.json`);
            try { fs.copyFileSync(primaryPath, dest); } catch (_) {}
            fs.unlinkSync(primaryPath);
        }
        deleteLogRecord(storyId);
    }

    function clearAllStoryRecordsWithBackup() {
        if (!fs.existsSync(storiesDir)) return 0;
        let count = 0;
        const stamp = Date.now();
        for (const file of fs.readdirSync(storiesDir)) {
            if (!file.endsWith('.json') || file.includes('.tmp.')) continue;
            const src = path.join(storiesDir, file);
            const dest = resolveWithin(deletedBackupsDir, `${file.replace(/\.json$/, '')}_${stamp}.json`);
            try { fs.copyFileSync(src, dest); } catch (_) {}
            try {
                fs.unlinkSync(src);
                count++;
            } catch (_) {}
        }
        clearAllLogRecords();
        return count;
    }

    function readSettingsRecord() {
        const raw = readJsonSafe(settingsFile);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return { version: 1, updatedAt: 0, settings: {} };
        }
        const settingsObj = (raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings))
            ? raw.settings
            : {};
        const clean = {};
        for (const [k, v] of Object.entries(settingsObj)) {
            if (typeof k !== 'string' || !k || k.length > 200) continue;
            if (typeof v === 'string') {
                if (v.length <= 262144) clean[k] = v;
            } else if (typeof v === 'number') {
                if (Number.isFinite(v)) clean[k] = String(v);
            } else if (typeof v === 'boolean') {
                clean[k] = String(v);
            }
        }
        return {
            version: 1,
            updatedAt: Number(raw.updatedAt) || 0,
            settings: clean
        };
    }

    function saveSettingsRecord(body) {
        const existing = readSettingsRecord();
        const hasNestedSettings = Boolean(
            body && typeof body.settings === 'object' && body.settings !== null && !Array.isArray(body.settings)
        );
        const incoming = hasNestedSettings
            ? body.settings
            : ((body && typeof body === 'object' && !Array.isArray(body)) ? body : {});
        const nextSettings = (body && body.replace === true) ? {} : { ...existing.settings };

        for (const [k, v] of Object.entries(incoming)) {
            if (!hasNestedSettings && k === 'replace') continue;
            if (typeof k !== 'string' || !k || k.length > 200) continue;
            if (v === null || v === undefined) {
                delete nextSettings[k];
                continue;
            }
            if (typeof v === 'string') {
                if (v.length <= 262144) nextSettings[k] = v;
            } else if (typeof v === 'number') {
                if (Number.isFinite(v)) nextSettings[k] = String(v);
            } else if (typeof v === 'boolean') {
                nextSettings[k] = String(v);
            }
        }

        const record = {
            version: 1,
            updatedAt: Date.now(),
            settings: nextSettings
        };
        writeFileAtomic(settingsFile, JSON.stringify(record, null, 2));
        return {
            ok: true,
            updatedAt: record.updatedAt,
            settings: nextSettings
        };
    }

    function getAudioPaths(storyId, type, seqIdx, sceneIdx = null) {
        const safeStoryId = toSafeFilename(storyId);
        const storyAudioDir = resolveWithin(audioDir, safeStoryId);
        const baseName = type === 'scene'
            ? `scene_${Number(seqIdx)}_${Number(sceneIdx)}`
            : `seq_${Number(seqIdx)}`;
        return {
            storyAudioDir,
            binPath: resolveWithin(storyAudioDir, `${baseName}.bin`),
            metaPath: resolveWithin(storyAudioDir, `${baseName}.meta.json`)
        };
    }

    return {
        paths: {
            dataDir,
            storiesDir,
            backupsDir,
            deletedBackupsDir,
            imagesDir,
            audioDir,
            logsDir,
            settingsFile
        },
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
    };
}

module.exports = {
    toSafeFilename,
    writeFileAtomic,
    readJsonSafe,
    computeStoryMetrics,
    createStorageVault
};
