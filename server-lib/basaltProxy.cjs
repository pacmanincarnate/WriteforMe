'use strict';

/**
 * Loopback-only HTTP proxy for local OpenAI-compatible LLM servers (such as Basalt)
 * that do not emit browser CORS headers. Only accepts requests from this machine and
 * only forwards to loopback HTTP targets (localhost / 127.0.0.1 / ::1).
 */

const http = require('http');
const { setCorsHeaders, sendJson } = require('./httpHelpers.cjs');

const PROXY_PREFIX = '/api/basalt-proxy';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const ALLOWED_METHODS = new Set(['GET', 'POST']);
const FORWARDED_REQ_HEADERS = ['accept', 'content-type', 'content-length', 'authorization'];

function hostOf(urlLike) {
    try {
        return new URL(urlLike).hostname.toLowerCase();
    } catch (_) {
        return '';
    }
}

/** True only when the incoming HTTP request originates from loopback and targets loopback. */
function isLoopbackClientRequest(req) {
    const remote = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
    if (remote !== '127.0.0.1' && remote !== '::1') return false;
    if (!LOOPBACK_HOSTS.has(hostOf(`http://${req.headers.host || ''}`))) return false;
    const origin = req.headers.origin;
    return !origin || LOOPBACK_HOSTS.has(hostOf(origin));
}

/**
 * Validates and normalizes a `?target=` URL, returning null for anything other than
 * a loopback HTTP endpoint (or the proxy server's own listening port).
 */
function parseLoopbackTarget(rawTarget, selfPort) {
    const trimmed = String(rawTarget || '').trim();
    if (!trimmed) return null;
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch (_) {
        return null;
    }
    if (parsed.protocol !== 'http:') return null;
    const rawHost = parsed.hostname.toLowerCase();
    if (!LOOPBACK_HOSTS.has(rawHost)) return null;
    const port = Number(parsed.port || 80);
    if (!Number.isInteger(port) || port <= 0 || port >= 65536) return null;
    if (selfPort && port === Number(selfPort)) return null;

    const hostname = rawHost === '[::1]' ? '::1' : rawHost;
    const basePath = parsed.pathname.replace(/\/+$/, '').replace(/\/v1\/?$/i, '');
    return { hostname, port, basePath };
}

/** Handles `/api/basalt-proxy/*` by forwarding to a validated local loopback HTTP target. */
function handleBasaltProxyRequest(req, res, parsedUrl) {
    const method = (req.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') {
        setCorsHeaders(res);
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');
        res.writeHead(204);
        res.end();
        return;
    }

    if (!isLoopbackClientRequest(req)) {
        sendJson(res, 403, { error: 'Basalt loopback proxy is only available to local requests.' });
        return;
    }

    if (req.headers['x-ellipsis-proxy-hop']) {
        sendJson(res, 508, { error: 'Proxy loop detected.' });
        return;
    }

    if (!ALLOWED_METHODS.has(method)) {
        sendJson(res, 405, { error: `Method ${method} not allowed.` });
        return;
    }

    const rawTarget = parsedUrl.searchParams.get('target');
    const selfPort = req.socket?.localPort;
    const target = parseLoopbackTarget(rawTarget, selfPort);
    if (!target) {
        sendJson(res, 403, {
            error: 'Basalt proxy only forwards to loopback HTTP endpoints (localhost / 127.0.0.1 / ::1).'
        });
        return;
    }

    const upstreamPath = parsedUrl.pathname.slice(PROXY_PREFIX.length) || '/';
    if (!upstreamPath.startsWith('/') || upstreamPath.startsWith('//')) {
        sendJson(res, 400, { error: 'Invalid proxy path.' });
        return;
    }

    const forwardParams = new URLSearchParams(parsedUrl.searchParams);
    forwardParams.delete('target');
    const qs = forwardParams.toString();
    const fullPath = `${target.basePath}${upstreamPath}${qs ? `?${qs}` : ''}`;

    const outHeaders = { 'x-ellipsis-proxy-hop': '1' };
    for (const key of FORWARDED_REQ_HEADERS) {
        const value = req.headers[key];
        if (typeof value === 'string' && value.length > 0) {
            outHeaders[key] = value;
        }
    }

    const upstreamReq = http.request(
        {
            hostname: target.hostname,
            port: target.port,
            path: fullPath,
            method,
            headers: outHeaders
        },
        (upstreamRes) => {
            setCorsHeaders(res);
            const respHeaders = {
                'Cache-Control': 'no-cache, no-store, must-revalidate'
            };
            if (upstreamRes.headers['content-type']) {
                respHeaders['Content-Type'] = upstreamRes.headers['content-type'];
            }
            if (upstreamRes.headers['content-length']) {
                respHeaders['Content-Length'] = upstreamRes.headers['content-length'];
            }
            res.writeHead(upstreamRes.statusCode || 502, respHeaders);
            upstreamRes.pipe(res);
        }
    );

    // Local LLM completions can take several minutes; let the browser's AbortController govern timeouts.
    upstreamReq.setTimeout(0);

    upstreamReq.on('error', (err) => {
        if (!res.headersSent) {
            sendJson(res, 502, {
                error: {
                    message:
                        err?.message ||
                        `Could not reach local Basalt server at ${target.hostname}:${target.port}`
                }
            });
        } else {
            res.destroy();
        }
    });

    res.on('close', () => {
        if (!res.writableEnded) {
            upstreamReq.destroy();
        }
    });

    req.pipe(upstreamReq);
}

module.exports = {
    PROXY_PREFIX,
    isLoopbackClientRequest,
    parseLoopbackTarget,
    handleBasaltProxyRequest
};
