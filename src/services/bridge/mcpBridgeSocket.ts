/**
 * @module services/bridge/mcpBridgeSocket
 * Public bridge surface for external consumers: the `window.EllipsisProseBridge` API facade
 * and the WebSocket client that relays dispatcher actions from the local MCP server with
 * backoff reconnect.
 */

import { BRIDGE_VERSION, DEFAULT_MCP_BRIDGE_URL, MCP_BRIDGE_MAX_RETRIES } from './mcpBridgeTypes';
import type { BridgeDispatch, BridgeParams } from './mcpBridgeTypes';
/** The object published as `window.EllipsisProseBridge` (DevTools and external automation). */
export interface EllipsisProseBridgeApi {
    version: string;
    getStatus: () => Promise<unknown>;
    getModelConfig: () => Promise<unknown>;
    setModelConfig: (params?: BridgeParams) => Promise<unknown>;
    startNewStory: (params?: BridgeParams) => Promise<unknown>;
    getActiveStory: (params?: BridgeParams) => Promise<unknown>;
    listStories: () => Promise<unknown>;
    switchStory: (storyId: string) => Promise<unknown>;
    getPipelineStatus: () => Promise<unknown>;
    triggerPipelineStep: (action: string, opts?: BridgeParams) => Promise<unknown>;
    getChapter: (sequenceIndex?: number, sceneIndex?: number) => Promise<unknown>;
    injectFeedback: (feedback: string) => Promise<unknown>;
    getLogs: (limit?: number) => Promise<unknown>;
}

export function createBridgeApi(dispatch: BridgeDispatch): EllipsisProseBridgeApi {
    return {
        version: BRIDGE_VERSION,
        getStatus: () => dispatch('getStatus'),
        getModelConfig: () => dispatch('getModelConfig'),
        setModelConfig: (p) => dispatch('setModelConfig', p),
        startNewStory: (p) => dispatch('startNewStory', p),
        getActiveStory: (p) => dispatch('getActiveStory', p),
        listStories: () => dispatch('listStories'),
        switchStory: (id) => dispatch('switchStory', { storyId: id }),
        getPipelineStatus: () => dispatch('getPipelineStatus'),
        triggerPipelineStep: (a, opts) => dispatch('triggerPipelineStep', { action: a, ...opts }),
        getChapter: (sq, sc) => dispatch('getChapter', { sequenceIndex: sq, sceneIndex: sc }),
        injectFeedback: (fb) => dispatch('injectFeedback', { feedback: fb }),
        getLogs: (l) => dispatch('getLogs', { limit: l })
    };
}

/** Minimal WebSocket surface the bridge client needs (lets tests inject a fake). */
export interface BridgeSocket {
    readyState: number;
    send: (data: string) => void;
    close: () => void;
    onopen: ((event: unknown) => void) | null;
    onmessage: ((event: { data: unknown }) => void) | null;
    onclose: ((event: unknown) => void) | null;
    onerror: ((event: unknown) => void) | null;
}

export interface McpBridgeConnectionOptions {
    dispatch: BridgeDispatch;
    onConnectedChange: (connected: boolean) => void;
    url?: string;
    maxRetries?: number;
    createSocket?: (url: string) => BridgeSocket;
    logger?: Pick<Console, 'log' | 'info'>;
}

const SOCKET_OPEN = 1;

/**
 * Opens the WebSocket to the local MCP relay, answers `{ id, action, params }` requests with
 * `{ id, success, result | error }`, and reconnects with backoff (3 attempts, then pauses until
 * the caller reconnects). Returns a dispose function.
 */
export function connectMcpBridge(options: McpBridgeConnectionOptions): () => void {
    const {
        dispatch,
        onConnectedChange,
        url = DEFAULT_MCP_BRIDGE_URL,
        maxRetries = MCP_BRIDGE_MAX_RETRIES,
        createSocket = (target: string) => new WebSocket(target) as unknown as BridgeSocket,
        logger = console
    } = options;

    let ws: BridgeSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let isDisposed = false;
    let retryCount = 0;

    const connect = (): void => {
        if (isDisposed) return;
        try {
            const socket = createSocket(url);
            ws = socket;

            socket.onopen = async () => {
                if (isDisposed) {
                    try {
                        socket.close();
                    } catch {
                        /* already closed */
                    }
                    return;
                }
                logger.log('[Antigravity Bridge] Connected to MCP server on port 3002');
                onConnectedChange(true);
                retryCount = 0;
                try {
                    const status = await dispatch('getStatus');
                    socket.send(JSON.stringify({ type: 'status', payload: status }));
                } catch {
                    /* status push is best-effort */
                }
            };

            socket.onmessage = async (evt) => {
                let msg: { id?: unknown; action?: unknown; params?: unknown };
                try {
                    msg = JSON.parse(String(evt.data));
                } catch {
                    return;
                }
                const { id, action, params } = msg || {};
                if (!id) return;

                try {
                    const result = await dispatch(String(action), params as BridgeParams | undefined);
                    if (ws && ws.readyState === SOCKET_OPEN) {
                        ws.send(JSON.stringify({ id, success: true, result }));
                    }
                } catch (err) {
                    if (ws && ws.readyState === SOCKET_OPEN) {
                        ws.send(
                            JSON.stringify({
                                id,
                                success: false,
                                error: (err as { message?: string } | null)?.message || String(err)
                            })
                        );
                    }
                }
            };

            socket.onclose = () => {
                onConnectedChange(false);
                ws = null;
                if (!isDisposed) {
                    retryCount++;
                    if (retryCount <= maxRetries) {
                        const delay = Math.min(3000 * Math.pow(2, retryCount - 1), 15000);
                        reconnectTimer = setTimeout(connect, delay);
                    } else {
                        logger.info(
                            '[Antigravity Bridge] MCP server on port 3002 not reachable. Polling paused. Use Settings -> Pipeline to reconnect.'
                        );
                    }
                }
            };

            socket.onerror = () => {
                // Silently close on error so onclose manages backoff
                try {
                    socket.close();
                } catch {
                    /* already closed */
                }
            };
        } catch {
            onConnectedChange(false);
            if (!isDisposed) {
                retryCount++;
                if (retryCount <= maxRetries) {
                    reconnectTimer = setTimeout(connect, 3000 * retryCount);
                }
            }
        }
    };

    connect();

    return () => {
        isDisposed = true;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        if (ws) {
            try {
                ws.close();
            } catch {
                /* already closed */
            }
        }
        onConnectedChange(false);
    };
}
