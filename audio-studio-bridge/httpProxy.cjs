'use strict';

const http = require('http');
const {
    CACHE_DIR,
    DRAMA3_LOG_FILE,
    AUDIOCPP_NOT_INSTALLED,
    settings,
    state,
    proxyAgent,
    findAudioCppExecutable,
    pushLog,
    setCorsHeaders,
    sendJson,
    readJsonBody
} = require('./bridgeState.cjs');
const {
    handlePutVoice,
    handleHeadVoice,
    handleDeleteVoice,
    handleInvalidateVoices,
    handlePruneVoices,
    handleGetVoice
} = require('./voiceCache.cjs');
const { isWaveConfigModelAvailable } = require('./wave2Offload.cjs');
const {
    isPortListening,
    queryGpuVramStatus,
    activateWave,
    deactivateWave
} = require('./daemonManager.cjs');
const { resolveReferencesWithVqCodes } = require('./drama3VqCache.cjs');
const {
    buildDrama3AuditRecord,
    formatDrama3AuditConsoleSummary,
    appendDrama3AuditLog,
    recordWave2Perf
} = require('./drama3AuditLog.cjs');

function beginBridgeActivity(req, res) {
    state.inFlightRequests++;
    state.lastActivityAt = Date.now();
    let ended = false;
    const finish = () => {
        if (ended) return;
        ended = true;
        state.inFlightRequests = Math.max(0, state.inFlightRequests - 1);
        state.lastActivityAt = Date.now();
    };
    res.once('finish', finish);
    res.once('close', finish);
    req.once('aborted', finish);
    req.once('error', finish);
    return finish;
}

function handleHealth(req, res) {
    isPortListening(settings.daemonPort).then(daemonAlive => {
        const bin = findAudioCppExecutable();
        const availableWaves = [1, 2, 3, 4].filter(w => isWaveConfigModelAvailable(w, bin, daemonAlive));
        sendJson(res, 200, {
            status: 'ok',
            bridge_port: settings.port,
            swap_mode: settings.swapMode,
            audiocpp_server_port: settings.daemonPort,
            audiocpp_server_alive: daemonAlive,
            audiocpp_bin: bin,
            available_waves: availableWaves,
            active_wave: state.activeWave,
            active_model: state.activeModel,
            active_model_bytes: state.activeModelBytes,
            active_model_mb: Math.round((state.activeModelBytes || 0) / (1024 * 1024)),
            in_flight_requests: state.inFlightRequests,
            last_activity_at: state.lastActivityAt,
            offload: state.activeOffload,
            perf: {
                last: state.perfStats.last,
                avgRealtimeX: state.perfStats.avgRealtimeX,
                avgRtf: state.perfStats.avgRtf,
                sampleCount: state.perfStats.recent.length
            },
            uptime_seconds: state.procStartTime ? Math.round((Date.now() - state.procStartTime) / 1000) : 0,
            gpu_vram: queryGpuVramStatus(),
            cache_dir: CACHE_DIR,
            routes: {
                health: '/health',
                logs: '/logs',
                drama3_logs: '/logs/drama3',
                voices: '/voices/:speakerKey',
                activate_wave: '/wave/:n/activate',
                deactivate_wave: '/wave/deactivate',
                proxy_v1: '/v1/*'
            },
            drama3_log_file: DRAMA3_LOG_FILE
        });
    });
}

function handleActivateWave(req, res, waveStr) {
    const waveNumber = parseInt(waveStr, 10);
    const finish = beginBridgeActivity(req, res);
    readJsonBody(req)
        .then(overrides => activateWave(waveNumber, overrides))
        .then(result => sendJson(res, 200, result))
        .catch(err => {
            pushLog(`activateWave error: ${err.message}`);
            sendJson(res, 500, { error: err.message });
        })
        .finally(finish);
}

function handleDeactivateWave(req, res) {
    readJsonBody(req)
        .then(body => deactivateWave({ force: Boolean(body?.force) }))
        .then(result => {
            if (result.busy) {
                return sendJson(res, 409, result);
            }
            return sendJson(res, 200, result);
        })
        .catch(err => {
            pushLog(`deactivateWave error: ${err.message}`);
            sendJson(res, 500, { error: err.message });
        });
}

function forwardProxyRequest(req, res, targetUrl, headers, bodyBuffer = null, telemetryCtx = null) {
    let finished = false;
    const reqStartMs = Date.now();
    const proxyReq = http.request(targetUrl, {
        method: req.method,
        headers,
        agent: proxyAgent,
        timeout: 900000 // 15 minutes for large multi-speaker Drama-3 chunks + model load
    }, proxyRes => {
        if (finished || res.headersSent || res.writableEnded) return;
        finished = true;
        setCorsHeaders(res);
        for (const [k, v] of Object.entries(proxyRes.headers)) {
            if (k.toLowerCase() !== 'access-control-allow-origin') {
                res.setHeader(k, v);
            }
        }
        res.writeHead(proxyRes.statusCode);

        if (telemetryCtx && proxyRes.statusCode >= 200 && proxyRes.statusCode < 300) {
            let hdrBuf = Buffer.alloc(0);
            let totalBytes = 0;
            proxyRes.on('data', chunk => {
                totalBytes += chunk.length;
                if (hdrBuf.length < 44) {
                    const needed = 44 - hdrBuf.length;
                    hdrBuf = Buffer.concat([hdrBuf, chunk.subarray(0, needed)]);
                }
            });
            proxyRes.on('end', () => {
                const wallSec = (Date.now() - reqStartMs) / 1000;
                let audioSec = null;
                if (hdrBuf.length >= 44 && hdrBuf.toString('ascii', 0, 4) === 'RIFF' && hdrBuf.toString('ascii', 8, 12) === 'WAVE') {
                    const byteRate = hdrBuf.readUInt32LE(28);
                    if (byteRate > 0) {
                        audioSec = Math.max(0, (totalBytes - 44) / byteRate);
                        recordWave2Perf(telemetryCtx.modelId, audioSec, wallSec, telemetryCtx.vqMeta);
                    }
                }
                if (telemetryCtx.auditRecord) {
                    telemetryCtx.auditRecord.response = {
                        status: proxyRes.statusCode,
                        bytes: totalBytes,
                        audioSec: audioSec !== null ? Number(audioSec.toFixed(2)) : null,
                        wallSec: Number(wallSec.toFixed(2))
                    };
                    pushLog(
                        `[Drama-3 Response] HTTP ${proxyRes.statusCode} | ${totalBytes} bytes` +
                        `${audioSec !== null ? ` (${audioSec.toFixed(1)}s audio)` : ''} in ${wallSec.toFixed(1)}s`
                    );
                }
            });
        } else if (telemetryCtx && telemetryCtx.auditRecord) {
            let errBuf = Buffer.alloc(0);
            proxyRes.on('data', chunk => {
                if (errBuf.length < 2048) {
                    const needed = 2048 - errBuf.length;
                    errBuf = Buffer.concat([errBuf, chunk.subarray(0, needed)]);
                }
            });
            proxyRes.on('end', () => {
                const wallSec = (Date.now() - reqStartMs) / 1000;
                const errSnippet = errBuf.toString('utf8').replace(/\s+/g, ' ').trim();
                telemetryCtx.auditRecord.response = {
                    status: proxyRes.statusCode,
                    wallSec: Number(wallSec.toFixed(2)),
                    errorSnippet: errSnippet
                };
                pushLog(
                    `[Drama-3 Response] HTTP ${proxyRes.statusCode} ERROR in ${wallSec.toFixed(1)}s: ${errSnippet || '(empty)'}`
                );
            });
        }

        proxyRes.pipe(res);
    });

    proxyReq.on('timeout', () => {
        if (finished) return;
        finished = true;
        pushLog(`Proxy timeout (900s) waiting for ${targetUrl}`);
        proxyReq.destroy();
        sendJson(res, 504, { error: 'Audio.cpp proxy request timed out' });
    });

    proxyReq.on('error', err => {
        if (finished) return;
        finished = true;
        pushLog(`Proxy error to ${targetUrl}: ${err.message}`);
        sendJson(res, 502, {
            error: findAudioCppExecutable()
                ? `Audio.cpp server on port ${settings.daemonPort} is not reachable`
                : AUDIOCPP_NOT_INSTALLED,
            details: err.message
        });
    });

    req.on('aborted', () => {
        if (!finished) {
            finished = true;
            proxyReq.destroy();
        }
    });
    res.on('close', () => {
        if (!res.writableFinished && !finished) {
            finished = true;
            proxyReq.destroy();
        }
    });

    if (bodyBuffer !== null) {
        proxyReq.write(bodyBuffer);
        proxyReq.end();
    } else {
        req.pipe(proxyReq);
    }
}

function handleProxyV1(req, res, pathname = '') {
    beginBridgeActivity(req, res);
    const targetUrl = `http://127.0.0.1:${settings.daemonPort}${req.url}`;
    const headers = { ...req.headers };
    delete headers.host;
    delete headers.connection;

    const isSpeechPost = req.method === 'POST' && (pathname === '/v1/audio/speech' || req.url.split('?')[0] === '/v1/audio/speech');
    if (!isSpeechPost) {
        return forwardProxyRequest(req, res, targetUrl, headers, null, null);
    }

    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', async () => {
        const rawBuf = Buffer.concat(chunks);
        let parsed = null;
        try {
            parsed = JSON.parse(rawBuf.toString('utf8'));
        } catch (_) {
            return forwardProxyRequest(req, res, targetUrl, headers, rawBuf, null);
        }

        const isDramaModel = state.activeWave === 2 || /drama/i.test(String(parsed?.model || ''));
        let finalBuf = rawBuf;
        let forwardedBodyObj = parsed;
        let vqMeta = null;
        if (isDramaModel) {
            try {
                const resolved = await resolveReferencesWithVqCodes(parsed);
                vqMeta = resolved.meta;
                forwardedBodyObj = resolved.bodyObj || parsed;
                finalBuf = Buffer.from(JSON.stringify(forwardedBodyObj), 'utf8');
                delete headers['transfer-encoding'];
                headers['content-length'] = String(finalBuf.length);
            } catch (vqErr) {
                pushLog(`[VQ Cache Warning] Unexpected error resolving references (${vqErr.message}); forwarding raw payload.`);
            }
        }
        let auditRecord = null;
        if (isDramaModel) {
            auditRecord = buildDrama3AuditRecord({
                targetUrl,
                incomingBody: parsed,
                forwardedBody: forwardedBodyObj,
                vqMeta
            });
            state.drama3RequestRing.push(auditRecord);
            if (state.drama3RequestRing.length > 50) state.drama3RequestRing.shift();
            pushLog(formatDrama3AuditConsoleSummary(auditRecord));
            appendDrama3AuditLog(auditRecord);
        }
        const telemetryCtx = isDramaModel
            ? { modelId: parsed?.model || state.activeModel || 'drama-3', vqMeta, auditRecord }
            : null;
        forwardProxyRequest(req, res, targetUrl, headers, finalBuf, telemetryCtx);
    });
    req.on('error', err => {
        sendJson(res, 400, { error: `Failed to read speech request body: ${err.message}` });
    });
}

function createBridgeRequestHandler() {
    return (req, res) => {
        setCorsHeaders(res);

        if (req.method === 'OPTIONS') {
            res.writeHead(204);
            return res.end();
        }

        const parsedUrl = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
        const pathname = parsedUrl.pathname;

        if (req.method === 'GET' && pathname === '/health') {
            return handleHealth(req, res);
        }

        if (req.method === 'GET' && pathname === '/logs') {
            return sendJson(res, 200, { logs: state.logRing });
        }

        if (req.method === 'GET' && pathname === '/logs/drama3') {
            return sendJson(res, 200, {
                log_file: DRAMA3_LOG_FILE,
                count: state.drama3RequestRing.length,
                entries: state.drama3RequestRing
            });
        }

        if (req.method === 'POST' && pathname === '/voices/invalidate') {
            return handleInvalidateVoices(req, res);
        }

        if (req.method === 'POST' && pathname === '/voices/prune') {
            return handlePruneVoices(req, res);
        }

        const voiceMatch = pathname.match(/^\/voices\/([^\/]+)$/);
        if (voiceMatch) {
            const decodedKey = decodeURIComponent(voiceMatch[1]);
            if (req.method === 'PUT') return handlePutVoice(req, res, decodedKey);
            if (req.method === 'GET') return handleGetVoice(req, res, decodedKey);
            if (req.method === 'HEAD') return handleHeadVoice(req, res, decodedKey);
            if (req.method === 'DELETE') return handleDeleteVoice(req, res, decodedKey);
        }

        if (req.method === 'POST' && (pathname === '/wave/deactivate' || pathname === '/unload')) {
            return handleDeactivateWave(req, res);
        }

        const waveMatch = pathname.match(/^\/wave\/([1234])\/activate$/);
        if (req.method === 'POST' && waveMatch) {
            return handleActivateWave(req, res, waveMatch[1]);
        }

        if (pathname.startsWith('/v1/')) {
            return handleProxyV1(req, res, pathname);
        }

        sendJson(res, 404, { error: `Not found: ${req.method} ${pathname}` });
    };
}

module.exports = { createBridgeRequestHandler };
