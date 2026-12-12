import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isPortOpen, sleep } from './cdpSession.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export const MIME_TYPES = {
    '.html': 'text/html; charset=UTF-8',
    '.js': 'application/javascript; charset=UTF-8',
    '.mjs': 'application/javascript; charset=UTF-8',
    '.css': 'text/css; charset=UTF-8',
    '.json': 'application/json; charset=UTF-8',
    '.webmanifest': 'application/manifest+json; charset=UTF-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.wasm': 'application/wasm',
    '.map': 'application/json; charset=UTF-8'
};

export function startStaticHttpServer({ port, mountPrefix = '/', staticDir = ROOT_DIR, indexFile = 'index.html' }) {
    return new Promise((resolve, reject) => {
        const prefix = mountPrefix.endsWith('/') ? mountPrefix : mountPrefix + '/';
        const server = http.createServer((req, res) => {
            const u = new URL(req.url, `http://127.0.0.1:${port}`);
            let pathname = decodeURIComponent(u.pathname);

            if (prefix !== '/') {
                if (pathname === prefix.slice(0, -1)) {
                    res.writeHead(302, { Location: prefix });
                    res.end();
                    return;
                }
                if (!pathname.startsWith(prefix)) {
                    res.writeHead(404, { 'Content-Type': 'text/plain' });
                    res.end('Not Found (outside subpath)');
                    return;
                }
                pathname = '/' + pathname.slice(prefix.length);
            }

            if (pathname === '/' || pathname === '') pathname = '/' + indexFile;
            const rel = pathname.replace(/^\/+/, '');
            const target = path.resolve(staticDir, rel);
            if (!target.startsWith(path.resolve(staticDir))) {
                res.writeHead(403);
                res.end('Forbidden');
                return;
            }
            fs.stat(target, (err, st) => {
                if (err || !st.isFile()) {
                    res.writeHead(404, { 'Content-Type': 'text/plain' });
                    res.end('Not Found: ' + pathname);
                    return;
                }
                const ext = path.extname(target).toLowerCase();
                res.writeHead(200, {
                    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
                    'Cache-Control': 'no-cache, no-store, must-revalidate'
                });
                fs.createReadStream(target).pipe(res);
            });
        });
        server.on('error', reject);
        server.listen(port, '127.0.0.1', () => resolve({
            close: () => new Promise((r) => {
                server.close(() => r());
                server.closeAllConnections();
            })
        }));
    });
}

export async function startLocalAppServer({ port, staticDir, dataDir }) {
    const proc = spawn(process.execPath, [path.join(ROOT_DIR, 'server.js')], {
        cwd: ROOT_DIR,
        env: {
            ...process.env,
            PORT: String(port),
            STATIC_DIR: staticDir,
            ELLIPSIS_DATA_DIR: dataDir
        },
        stdio: 'pipe'
    });
    for (let i = 0; i < 40; i++) {
        if (await isPortOpen(port)) {
            return {
                close: async () => {
                    try { proc.kill(); } catch (_) {}
                    for (let n = 0; n < 25 && (await isPortOpen(port)); n++) await sleep(200);
                }
            };
        }
        await sleep(200);
    }
    try { proc.kill(); } catch (_) {}
    throw new Error(`server.js failed to start on port ${port}`);
}
