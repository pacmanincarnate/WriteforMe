// @vitest-environment node
import http from 'node:http';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
    handleBasaltProxyRequest,
    parseLoopbackTarget,
    PROXY_PREFIX
} = require('../../server-lib/basaltProxy.cjs') as {
    handleBasaltProxyRequest: (
        req: http.IncomingMessage,
        res: http.ServerResponse,
        parsedUrl: URL
    ) => void;
    parseLoopbackTarget: (
        rawTarget: string | null,
        selfPort?: number
    ) => { hostname: string; port: number; basePath: string } | null;
    PROXY_PREFIX: string;
};

function startServer(handler: http.RequestListener): Promise<{ server: http.Server; port: number }> {
    return new Promise((resolve, reject) => {
        const server = http.createServer(handler);
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            if (!addr || typeof addr === 'string') {
                reject(new Error('Expected numeric port'));
                return;
            }
            resolve({ server, port: addr.port });
        });
    });
}

function closeServer(server: http.Server): Promise<void> {
    return new Promise((resolve) => server.close(() => resolve()));
}

function requestRaw(
    port: number,
    path: string,
    opts: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
    return new Promise((resolve, reject) => {
        const req = http.request(
            {
                hostname: '127.0.0.1',
                port,
                path,
                method: opts.method || 'GET',
                headers: opts.headers
            },
            (res) => {
                const chunks: Buffer[] = [];
                res.on('data', (c: Buffer) => chunks.push(c));
                res.on('end', () => {
                    resolve({
                        status: res.statusCode || 0,
                        headers: res.headers,
                        body: Buffer.concat(chunks).toString('utf8')
                    });
                });
            }
        );
        req.on('error', reject);
        if (opts.body) req.write(opts.body);
        req.end();
    });
}

describe('server-lib/basaltProxy.cjs', () => {
    const servers: http.Server[] = [];

    afterEach(async () => {
        while (servers.length > 0) {
            const s = servers.pop();
            if (s) await closeServer(s);
        }
    });

    it('validates loopback HTTP targets and rejects non-loopback or self-port targets', () => {
        expect(parseLoopbackTarget('http://localhost:8080', 3000)).toEqual({
            hostname: 'localhost',
            port: 8080,
            basePath: ''
        });
        expect(parseLoopbackTarget('http://127.0.0.1:8080/v1', 3000)).toEqual({
            hostname: '127.0.0.1',
            port: 8080,
            basePath: ''
        });
        expect(parseLoopbackTarget('http://[::1]:8080/', 3000)).toEqual({
            hostname: '::1',
            port: 8080,
            basePath: ''
        });

        expect(parseLoopbackTarget('http://localhost:3000', 3000)).toBeNull();
        expect(parseLoopbackTarget('https://localhost:8080', 3000)).toBeNull();
        expect(parseLoopbackTarget('http://192.168.1.50:8080', 3000)).toBeNull();
        expect(parseLoopbackTarget('http://169.254.169.254/latest/meta-data', 3000)).toBeNull();
        expect(parseLoopbackTarget('http://example.com:8080', 3000)).toBeNull();
        expect(parseLoopbackTarget('', 3000)).toBeNull();
    });

    it('forwards GET /v1/models and POST /v1/chat/completions to a non-CORS loopback server with CORS headers', async () => {
        const upstream = await startServer((req, res) => {
            if (req.url === '/v1/models' && req.method === 'GET') {
                // Intentionally emit zero CORS headers, matching basalt-Ada.
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ object: 'list', data: [{ id: 'Qwen4-35B-A3B' }] }));
                return;
            }
            if (req.url === '/v1/chat/completions' && req.method === 'POST') {
                const chunks: Buffer[] = [];
                req.on('data', (c: Buffer) => chunks.push(c));
                req.on('end', () => {
                    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
                        model?: string;
                    };
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(
                        JSON.stringify({
                            model: parsed.model,
                            choices: [{ message: { content: 'Hello from Basalt' } }]
                        })
                    );
                });
                return;
            }
            res.writeHead(404);
            res.end();
        });
        servers.push(upstream.server);

        const proxy = await startServer((req, res) => {
            const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
            handleBasaltProxyRequest(req, res, parsedUrl);
        });
        servers.push(proxy.server);

        const target = encodeURIComponent(`http://127.0.0.1:${upstream.port}`);

        const modelsRes = await requestRaw(
            proxy.port,
            `${PROXY_PREFIX}/v1/models?target=${target}`,
            { headers: { Origin: 'http://localhost:3000', Accept: 'application/json' } }
        );
        expect(modelsRes.status).toBe(200);
        expect(modelsRes.headers['access-control-allow-origin']).toBe('*');
        expect(JSON.parse(modelsRes.body)).toEqual({
            object: 'list',
            data: [{ id: 'Qwen4-35B-A3B' }]
        });

        const chatBody = JSON.stringify({ model: 'Qwen4-35B-A3B', messages: [] });
        const chatRes = await requestRaw(
            proxy.port,
            `${PROXY_PREFIX}/v1/chat/completions?target=${target}`,
            {
                method: 'POST',
                headers: {
                    Origin: 'http://localhost:3000',
                    'Content-Type': 'application/json',
                    'Content-Length': String(Buffer.byteLength(chatBody))
                },
                body: chatBody
            }
        );
        expect(chatRes.status).toBe(200);
        expect(chatRes.headers['access-control-allow-origin']).toBe('*');
        expect(JSON.parse(chatRes.body)).toEqual({
            model: 'Qwen4-35B-A3B',
            choices: [{ message: { content: 'Hello from Basalt' } }]
        });
    });

    it('rejects non-loopback targets, cross-site origins, and proxy loops', async () => {
        const proxy = await startServer((req, res) => {
            const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
            handleBasaltProxyRequest(req, res, parsedUrl);
        });
        servers.push(proxy.server);

        const externalRes = await requestRaw(
            proxy.port,
            `${PROXY_PREFIX}/v1/models?target=${encodeURIComponent('http://example.com:8080')}`
        );
        expect(externalRes.status).toBe(403);

        const crossOriginRes = await requestRaw(
            proxy.port,
            `${PROXY_PREFIX}/v1/models?target=${encodeURIComponent('http://127.0.0.1:8080')}`,
            { headers: { Origin: 'https://evil.example' } }
        );
        expect(crossOriginRes.status).toBe(403);

        const loopRes = await requestRaw(
            proxy.port,
            `${PROXY_PREFIX}/v1/models?target=${encodeURIComponent('http://127.0.0.1:8080')}`,
            { headers: { 'x-ellipsis-proxy-hop': '1' } }
        );
        expect(loopRes.status).toBe(508);

        const optionsRes = await requestRaw(proxy.port, `${PROXY_PREFIX}/v1/models`, {
            method: 'OPTIONS',
            headers: { Origin: 'http://localhost:5173' }
        });
        expect(optionsRes.status).toBe(204);
        expect(optionsRes.headers['access-control-allow-origin']).toBe('*');
    });
});
