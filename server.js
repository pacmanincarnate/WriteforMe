const http = require('http');
const fs = require('fs');
const path = require('path');
const PORTS = require('./src/config/ports.json');
const { MIME_TYPES, resolveWithin, sendJson } = require('./server-lib/httpHelpers.cjs');
const { createStorageVault } = require('./server-lib/storyStorage.cjs');
const { createLocalServiceProxies } = require('./server-lib/localServiceProxies.cjs');
const { handleBasaltProxyRequest, PROXY_PREFIX: BASALT_PROXY_PREFIX } = require('./server-lib/basaltProxy.cjs');
const { createApiHandler } = require('./server-lib/apiRouter.cjs');

const PORT = process.env.PORT || PORTS.web;
const ROOT = __dirname;

const DATA_DIR = process.env.ELLIPSIS_DATA_DIR
    ? path.resolve(process.env.ELLIPSIS_DATA_DIR)
    : path.join(ROOT, 'data');
const STATIC_DIR = process.env.STATIC_DIR
    ? path.resolve(process.env.STATIC_DIR)
    : path.join(ROOT, 'dist');

const vault = createStorageVault({ dataDir: DATA_DIR });
const { handleComfyRequest, handleEmbeddingRequest } = createLocalServiceProxies({ dataDir: DATA_DIR, rootDir: ROOT });
const handleApiRequest = createApiHandler(vault);

const server = http.createServer((req, res) => {
    let parsedUrl;
    try {
        parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch (_) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('Bad Request');
        return;
    }

    if (parsedUrl.pathname.startsWith('/api/comfyui/')) {
        handleComfyRequest(req, res, parsedUrl).catch((err) => {
            if (!res.headersSent) sendJson(res, 200, { available: false, error: err?.message || 'ComfyUI launcher failed' });
            else try { res.end(); } catch (_) {}
        });
        return;
    }

    if (parsedUrl.pathname.startsWith('/api/embedding/')) {
        handleEmbeddingRequest(req, res, parsedUrl).catch((err) => {
            if (!res.headersSent) sendJson(res, 200, { ok: false, error: err?.message || 'The built-in embedding model failed' });
            else try { res.end(); } catch (_) {}
        });
        return;
    }

    if (parsedUrl.pathname.startsWith(`${BASALT_PROXY_PREFIX}/`) || parsedUrl.pathname === BASALT_PROXY_PREFIX) {
        try {
            handleBasaltProxyRequest(req, res, parsedUrl);
        } catch (err) {
            if (!res.headersSent) sendJson(res, 502, { error: err?.message || 'Basalt proxy failed' });
            else try { res.end(); } catch (_) {}
        }
        return;
    }

    if (parsedUrl.pathname.startsWith('/api/storage/')) {
        handleApiRequest(req, res, parsedUrl).catch((err) => {
            console.error('[Storage API] Error handling', req.method, parsedUrl.pathname, err);
            const code = err?.statusCode || 500;
            if (!res.headersSent) {
                sendJson(res, code, { error: err?.message || 'Internal Server Error' });
            } else {
                try { res.end(); } catch (_) {}
            }
        });
        return;
    }

    let reqPath = decodeURIComponent(parsedUrl.pathname);
    if (reqPath === '/') reqPath = '/index.html';

    let safePath;
    try {
        safePath = resolveWithin(STATIC_DIR, reqPath.replace(/^\/+/, ''));
    } catch (_) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('Forbidden');
        return;
    }

    fs.stat(safePath, (err, stats) => {
        if ((err || !stats.isFile()) && reqPath === '/index.html') {
            // The app is only served from the Vite build output; the repo root is not servable.
            res.writeHead(503, { 'Content-Type': 'text/plain; charset=UTF-8' });
            res.end('EllipsisProse has not been built yet. Run "npm run build" (or use the launcher, which builds on first start), then reload.');
            return;
        }
        if (err || !stats.isFile()) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('Not Found: ' + reqPath);
            return;
        }

        const ext = path.extname(safePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const isImmutableAsset = reqPath.startsWith('/assets/');
        const cacheControl = isImmutableAsset
            ? 'public, max-age=31536000, immutable'
            : 'no-cache, no-store, must-revalidate';

        res.writeHead(200, {
            'Content-Type': contentType,
            'Cache-Control': cacheControl,
            'Access-Control-Allow-Origin': '*'
        });

        fs.createReadStream(safePath).pipe(res);
    });
});

// HOST lets the desktop app keep the vault on loopback; the default stays as before.
server.listen(PORT, process.env.HOST || '0.0.0.0', () => {
    console.log(`EllipsisProse Local Server running at http://localhost:${PORT}/ and http://127.0.0.1:${PORT}/`);
    console.log(`Serving static app from: ${STATIC_DIR}`);
    if (!fs.existsSync(path.join(STATIC_DIR, 'index.html'))) {
        console.warn('No built app found there yet. Run "npm run build" to create it. The /api endpoints work regardless (for "npm run dev").');
    }
    console.log(`Local Disk Vault active at: ${DATA_DIR}`);
});
