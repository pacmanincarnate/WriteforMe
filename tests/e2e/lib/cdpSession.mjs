import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { resolveChromeFlags, resolveChromePath } from './chrome.mjs';

const CHROME_PATH = resolveChromePath();
const CHROME_FLAGS = resolveChromeFlags();

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function getFreePort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.unref();
        srv.on('error', reject);
        srv.listen(0, '127.0.0.1', () => {
            const addr = srv.address();
            const port = typeof addr === 'object' && addr ? addr.port : 0;
            srv.close(() => resolve(port));
        });
    });
}

export function isPortOpen(port, host = '127.0.0.1') {
    return new Promise((resolve) => {
        const sock = net.createConnection(port, host);
        sock.once('connect', () => { sock.destroy(); resolve(true); });
        sock.once('error', () => { sock.destroy(); resolve(false); });
    });
}

export function fetchJson(url) {
    return new Promise((resolve, reject) => {
        const req = http.get(url, (res) => {
            let data = '';
            res.on('data', (c) => { data += c; });
            res.on('end', () => {
                if (!data.trim()) return reject(new Error('Empty JSON response'));
                try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
            });
        });
        req.on('error', reject);
    });
}

export class NativeCDP {
    constructor(wsUrl) {
        const parsed = new URL(wsUrl);
        this.host = parsed.hostname;
        this.port = parseInt(parsed.port, 10);
        this.path = parsed.pathname;
        this.id = 1;
        this.callbacks = new Map();
        this.eventListeners = [];
        this.buffer = Buffer.alloc(0);
    }

    connect() {
        return new Promise((resolve, reject) => {
            this.socket = net.createConnection(this.port, this.host);
            const key = crypto.randomBytes(16).toString('base64');
            const req = [
                `GET ${this.path} HTTP/1.1`,
                `Host: ${this.host}:${this.port}`,
                'Upgrade: websocket',
                'Connection: Upgrade',
                `Sec-WebSocket-Key: ${key}`,
                'Sec-WebSocket-Version: 13',
                '\r\n'
            ].join('\r\n');
            this.socket.write(req);

            let upgraded = false;
            this.socket.on('data', (chunk) => {
                if (!upgraded) {
                    const headerEnd = chunk.indexOf('\r\n\r\n');
                    if (headerEnd !== -1) {
                        const headers = chunk.slice(0, headerEnd).toString();
                        if (headers.startsWith('HTTP/1.1 101') || headers.startsWith('HTTP/1.0 101')) {
                            upgraded = true;
                            const rest = chunk.slice(headerEnd + 4);
                            if (rest.length > 0) this.handleFrame(rest);
                            resolve();
                        } else {
                            reject(new Error('WS handshake failed: ' + headers));
                        }
                    }
                } else {
                    this.handleFrame(chunk);
                }
            });
            this.socket.on('error', reject);
        });
    }

    handleFrame(chunk) {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        while (this.buffer.length >= 2) {
            const firstByte = this.buffer[0];
            const secondByte = this.buffer[1];
            const opcode = firstByte & 0x0f;
            let payloadLen = secondByte & 0x7f;
            let offset = 2;
            if (payloadLen === 126) {
                if (this.buffer.length < 4) return;
                payloadLen = this.buffer.readUInt16BE(2);
                offset = 4;
            } else if (payloadLen === 127) {
                if (this.buffer.length < 10) return;
                payloadLen = Number(this.buffer.readBigUInt64BE(2));
                offset = 10;
            }
            if (this.buffer.length < offset + payloadLen) return;
            const payload = this.buffer.slice(offset, offset + payloadLen);
            this.buffer = this.buffer.slice(offset + payloadLen);

            if (opcode === 1) {
                try {
                    const msg = JSON.parse(payload.toString('utf8'));
                    if (msg.id && this.callbacks.has(msg.id)) {
                        const { resolve, reject } = this.callbacks.get(msg.id);
                        this.callbacks.delete(msg.id);
                        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
                        else resolve(msg.result);
                    } else if (msg.method) {
                        this.eventListeners.forEach((fn) => fn(msg.method, msg.params));
                    }
                } catch (_) {}
            }
        }
    }

    send(method, params = {}) {
        return new Promise((resolve, reject) => {
            const reqId = this.id++;
            this.callbacks.set(reqId, { resolve, reject });
            const payload = Buffer.from(JSON.stringify({ id: reqId, method, params }), 'utf8');
            const mask = crypto.randomBytes(4);
            let header;
            if (payload.length < 126) {
                header = Buffer.from([0x81, 0x80 | payload.length]);
            } else if (payload.length <= 0xffff) {
                header = Buffer.alloc(4);
                header[0] = 0x81;
                header[1] = 0x80 | 126;
                header.writeUInt16BE(payload.length, 2);
            } else {
                header = Buffer.alloc(10);
                header[0] = 0x81;
                header[1] = 0x80 | 127;
                header.writeBigUInt64BE(BigInt(payload.length), 2);
            }
            const masked = Buffer.alloc(payload.length);
            for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i % 4];
            this.socket.write(Buffer.concat([header, mask, masked]));
        });
    }

    async eval(expression, awaitPromise = true) {
        const res = await this.send('Runtime.evaluate', {
            expression,
            awaitPromise,
            returnByValue: true
        });
        if (res?.exceptionDetails) {
            const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval exception';
            throw new Error(desc);
        }
        return res?.result?.value;
    }

    close() {
        try { this.socket?.end(); this.socket?.destroy(); } catch (_) {}
    }
}

export async function launchChromeSession(userDataDir, cdpPort) {
    if (!fs.existsSync(CHROME_PATH)) {
        throw new Error(`Chrome not found at ${CHROME_PATH} — set CHROME_PATH to a Chrome/Chromium executable`);
    }
    fs.mkdirSync(userDataDir, { recursive: true });
    const chrome = spawn(CHROME_PATH, [
        `--remote-debugging-port=${cdpPort}`,
        `--user-data-dir=${userDataDir}`,
        '--headless=new',
        '--disable-gpu',
        '--window-size=1440,900',
        '--no-first-run',
        '--no-default-browser-check',
        ...CHROME_FLAGS,
        'about:blank'
    ], { stdio: 'ignore' });
    const exitPromise = new Promise((resolve) => chrome.once('exit', resolve));

    let pages = null;
    // A cold Chrome start on a CI runner can take well over 10s; poll for up to 45s.
    for (let i = 0; i < 150; i++) {
        await sleep(300);
        try {
            const list = await fetchJson(`http://127.0.0.1:${cdpPort}/json`);
            if (Array.isArray(list) && list.length > 0) {
                pages = list;
                break;
            }
        } catch (_) {}
    }
    if (!pages) {
        try { chrome.kill(); } catch (_) {}
        throw new Error(`Chrome CDP did not respond on port ${cdpPort}`);
    }

    const pageTarget = pages.find((p) => p.type === 'page') || pages[0];
    const cdp = new NativeCDP(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    const exceptions = [];
    const badStaticResponses = [];
    const api404Responses = [];

    cdp.eventListeners.push((method, params) => {
        if (method === 'Runtime.exceptionThrown') {
            const d = params?.exceptionDetails;
            exceptions.push(d?.exception?.description || d?.text || 'Unknown exception');
        } else if (method === 'Network.responseReceived') {
            const url = params?.response?.url || '';
            const status = params?.response?.status || 0;
            if (status >= 400 && url.startsWith('http://127.0.0.1:')) {
                if (url.includes('/api/storage/')) {
                    api404Responses.push({ url, status });
                } else {
                    badStaticResponses.push({ url, status });
                }
            }
        }
    });

    return {
        cdp,
        exceptions,
        badStaticResponses,
        api404Responses,
        close: async () => {
            try {
                await cdp.send('Browser.close');
            } catch (_) {
                // Fallback: connect to browser-level WebSocket if page target rejects Browser.close
                try {
                    const ver = await fetchJson(`http://127.0.0.1:${cdpPort}/json/version`);
                    if (ver?.webSocketDebuggerUrl) {
                        const bCdp = new NativeCDP(ver.webSocketDebuggerUrl);
                        await bCdp.connect();
                        await bCdp.send('Browser.close');
                        bCdp.close();
                    }
                } catch (_) {}
            }
            cdp.close();
            await Promise.race([exitPromise, sleep(5000)]);
            if (chrome.exitCode === null) {
                try { chrome.kill(); } catch (_) {}
                await Promise.race([exitPromise, sleep(1000)]);
            }
            await sleep(200);
        }
    };
}

export async function waitForAppMount(cdp, url) {
    await cdp.send('Page.navigate', { url });
    for (let i = 0; i < 30; i++) {
        await sleep(800);
        try {
            const state = await cdp.eval(`(() => ({
                title: document.title,
                rootLen: document.getElementById('root')?.innerHTML.length || 0,
                hasPrompts: typeof window.PROMPTS === 'object' && window.PROMPTS !== null,
                promptCount: window.PROMPTS ? Object.keys(window.PROMPTS).length : 0,
                hasBridge: Boolean(window.EllipsisProseBridge),
                hasStoryStore: Boolean(window.storyStore)
            }))()`, false);
            if (state && state.rootLen > 2000 && state.hasPrompts && state.hasBridge) {
                return state;
            }
        } catch (_) {}
    }
    throw new Error(`App did not mount cleanly within 24s at ${url}`);
}
