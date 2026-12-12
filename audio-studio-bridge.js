/**
 * EllipsisProse Audio Studio Bridge (Hybrid Studio TTS)
 * Manages Audio.cpp process lifecycle across Wave 1 (Breeze 2), Wave 2 (Fish Audio Drama-3),
 * Wave 3 (Verifier) and Wave 4 (ACE-Step music), provides local voice WAV reference caching,
 * and reverse proxies inference requests over persistent HTTP Keep-Alive.
 *
 * Requirements: Node.js 18+ (zero external dependencies)
 * Default Port: 5020 | Daemon Port: 8080
 */

'use strict';

const http = require('http');
const fs = require('fs');
const { CACHE_DIR, DRAMA3_LOG_FILE, settings, state, pushLog } = require('./audio-studio-bridge/bridgeState.cjs');
const { pruneVoiceCache } = require('./audio-studio-bridge/voiceCache.cjs');
const { stopActiveDaemon, deactivateWave } = require('./audio-studio-bridge/daemonManager.cjs');
const { summarizeVqCodes, resolveReferencesWithVqCodes } = require('./audio-studio-bridge/drama3VqCache.cjs');
const { buildDrama3AuditRecord, formatDrama3AuditConsoleSummary, appendDrama3AuditLog } = require('./audio-studio-bridge/drama3AuditLog.cjs');
const { createBridgeRequestHandler } = require('./audio-studio-bridge/httpProxy.cjs');

const server = http.createServer(createBridgeRequestHandler());
let idleUnloadTimer = null;

function shutdown() {
    if (idleUnloadTimer) clearInterval(idleUnloadTimer);
    pushLog('Shutting down Audio Studio Bridge...');
    server.close();
    stopActiveDaemon().finally(() => process.exit(0));
}

if (require.main === module) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    // Startup only deduplicates superseded master hashes for the same speaker; keep all active Master WAVs across restarts
    const _startupPrune = pruneVoiceCache({});
    if (_startupPrune.deleted > 0) {
        console.log(`[Bridge Startup] Pruned ${_startupPrune.deleted} superseded duplicate voice WAV sample(s); ${_startupPrune.remaining} active.`);
    }

    if (settings.idleUnloadSec > 0) {
        idleUnloadTimer = setInterval(() => {
            if (state.activeWave !== null && state.inFlightRequests === 0) {
                const idleMs = Date.now() - state.lastActivityAt;
                if (idleMs >= settings.idleUnloadSec * 1000) {
                    pushLog(`[Idle Unload] No audio activity for ${settings.idleUnloadSec}s; deactivating Wave ${state.activeWave}...`);
                    void deactivateWave().catch(() => {});
                }
            }
        }, 15000);
        if (typeof idleUnloadTimer.unref === 'function') idleUnloadTimer.unref();
    }

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

    server.timeout = 0;
    server.keepAliveTimeout = 910000;
    server.requestTimeout = 910000;

    server.listen(settings.port, settings.bind, () => {
        pushLog(`=== EllipsisProse Audio Studio Bridge running on http://${settings.bind}:${settings.port} ===`);
        pushLog(`Configured daemon port: ${settings.daemonPort} | Swap mode: ${settings.swapMode}`);
        pushLog(`Voice reference cache: ${CACHE_DIR}`);
        pushLog(`Drama-3 request log: ${DRAMA3_LOG_FILE}`);
    });
}

module.exports = {
    DRAMA3_LOG_FILE,
    summarizeVqCodes,
    buildDrama3AuditRecord,
    formatDrama3AuditConsoleSummary,
    appendDrama3AuditLog,
    resolveReferencesWithVqCodes
};
