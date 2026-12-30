import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMcpBridge } from '@/hooks';
import {
    BRIDGE_ACTIONS,
    BRIDGE_PIPELINE_STEPS,
    BRIDGE_VERSION,
    connectMcpBridge,
    createBridgeApi,
    type BridgeActions,
    type BridgeSocket,
    type BridgeState
} from '@/services/bridge';
import { makeActions, makeState, makeStore, setup } from './helpers/bridgeTestFixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mountedRoots: Root[] = [];

/** Minimal renderHook: mounts a hook in a throwaway root and exposes its latest return value. */
function renderHook<TProps, TResult>(
    useHookFn: (props: TProps) => TResult,
    options?: { initialProps: TProps }
): { result: { current: TResult }; rerender: (props: TProps) => void } {
    const container = document.createElement('div');
    const root = createRoot(container);
    mountedRoots.push(root);
    const result = { current: undefined as unknown as TResult };
    function Harness({ hookProps }: { hookProps: TProps }): null {
        result.current = useHookFn(hookProps);
        return null;
    }
    const render = (props: TProps): void => {
        act(() => {
            root.render(<Harness hookProps={props} />);
        });
    };
    render(options?.initialProps as TProps);
    return { result, rerender: render };
}

afterEach(() => {
    while (mountedRoots.length) {
        const root = mountedRoots.pop();
        act(() => root?.unmount());
    }
});

beforeEach(() => {
    localStorage.clear();
});

describe('window.EllipsisProseBridge surface', () => {
    it('exposes the documented methods and maps positional arguments', async () => {
        const dispatch = vi.fn(async () => 'ok');
        const api = createBridgeApi(dispatch);
        expect(Object.keys(api).sort()).toEqual(['version', ...BRIDGE_ACTIONS].sort());
        expect(api.version).toBe(BRIDGE_VERSION);
        await api.switchStory('s9');
        await api.triggerPipelineStep('scenes', { sequenceIndex: 2 });
        await api.getChapter(1, 2);
        await api.injectFeedback('fb');
        await api.getLogs(5);
        expect(dispatch.mock.calls).toEqual([
            ['switchStory', { storyId: 's9' }],
            ['triggerPipelineStep', { action: 'scenes', sequenceIndex: 2 }],
            ['getChapter', { sequenceIndex: 1, sceneIndex: 2 }],
            ['injectFeedback', { feedback: 'fb' }],
            ['getLogs', { limit: 5 }]
        ]);
    });
});

class FakeSocket implements BridgeSocket {
    static instances: FakeSocket[] = [];
    readyState = 0;
    sent: unknown[] = [];
    onopen: ((event: unknown) => void) | null = null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onclose: ((event: unknown) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    constructor(public url: string) {
        FakeSocket.instances.push(this);
    }
    send(data: string): void {
        this.sent.push(JSON.parse(data));
    }
    close(): void {
        if (this.readyState === 3) return;
        this.readyState = 3;
        this.onclose?.({});
    }
    async open(): Promise<void> {
        this.readyState = 1;
        await this.onopen?.({});
    }
    async receive(payload: unknown): Promise<void> {
        await this.onmessage?.({ data: typeof payload === 'string' ? payload : JSON.stringify(payload) });
    }
}

const quietLogger = { log: () => undefined, info: () => undefined };

describe('MCP WebSocket connection', () => {
    beforeEach(() => {
        FakeSocket.instances = [];
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('pushes status on open and answers requests with results or errors', async () => {
        const { dispatch } = setup();
        const connected: boolean[] = [];
        const dispose = connectMcpBridge({
            dispatch,
            onConnectedChange: (c) => connected.push(c),
            createSocket: (url) => new FakeSocket(url),
            logger: quietLogger
        });
        const socket = FakeSocket.instances[0];
        expect(socket.url).toBe('ws://127.0.0.1:3002');
        await socket.open();
        expect(connected).toEqual([true]);
        expect(socket.sent[0]).toMatchObject({ type: 'status', payload: { storyTitle: 'The Salt Clock' } });

        await socket.receive({ id: 'r1', action: 'getLogs', params: { limit: 1 } });
        await socket.receive({ id: 'r2', action: 'bogus' });
        await socket.receive({ action: 'getStatus' }); // no id: ignored
        await socket.receive('not json'); // ignored
        expect(socket.sent.slice(1)).toEqual([
            { id: 'r1', success: true, result: { count: 1, logs: [{ n: 1 }] } },
            { id: 'r2', success: false, error: "Unrecognized bridge action: 'bogus'" }
        ]);

        dispose();
        expect(connected[connected.length - 1]).toBe(false);
        vi.advanceTimersByTime(60000);
        expect(FakeSocket.instances).toHaveLength(1); // no reconnect after dispose
    });

    it('retries three times with backoff, then pauses', () => {
        const { dispatch } = setup();
        const info = vi.fn();
        connectMcpBridge({
            dispatch,
            onConnectedChange: () => undefined,
            createSocket: (url) => new FakeSocket(url),
            logger: { log: () => undefined, info }
        });
        const delays = [3000, 6000, 12000];
        delays.forEach((delay, i) => {
            FakeSocket.instances[i].onerror?.({});
            vi.advanceTimersByTime(delay - 1);
            expect(FakeSocket.instances).toHaveLength(i + 1);
            vi.advanceTimersByTime(1);
            expect(FakeSocket.instances).toHaveLength(i + 2);
        });
        FakeSocket.instances[3].onerror?.({});
        vi.advanceTimersByTime(60000);
        expect(FakeSocket.instances).toHaveLength(4);
        expect(info).toHaveBeenCalledTimes(1);
    });
});

describe('useMcpBridge', () => {
    beforeEach(() => {
        FakeSocket.instances = [];
        delete (window as unknown as { EllipsisProseBridge?: unknown }).EllipsisProseBridge;
    });

    const createSocket = (url: string): BridgeSocket => new FakeSocket(url);

    it('registers window.EllipsisProseBridge and stays disconnected while disabled', () => {
        const { result } = renderHook(() =>
            useMcpBridge({ state: makeState(), actions: makeActions(), storyStore: makeStore(), createSocket })
        );
        const host = window as unknown as { EllipsisProseBridge?: unknown };
        expect(host.EllipsisProseBridge).toBe(result.current.bridgeApi);
        expect(result.current.enableMcpBridge).toBe(false);
        expect(result.current.isMcpConnected).toBe(false);
        expect(FakeSocket.instances).toHaveLength(0);
    });

    it('persists the toggle, connects when enabled, reconnects on retry and closes when disabled', async () => {
        const { result } = renderHook(() =>
            useMcpBridge({ state: makeState(), actions: makeActions(), storyStore: makeStore(), createSocket })
        );
        act(() => result.current.setEnableMcpBridge(true));
        expect(localStorage.getItem('ellipsisprose_enable_mcp_bridge')).toBe('true');
        expect(FakeSocket.instances).toHaveLength(1);
        await act(async () => {
            await FakeSocket.instances[0].open();
        });
        expect(result.current.isMcpConnected).toBe(true);

        act(() => result.current.setMcpRetryTrigger((n) => n + 1));
        expect(FakeSocket.instances).toHaveLength(2);
        expect(FakeSocket.instances[0].readyState).toBe(3);

        act(() => result.current.setEnableMcpBridge(false));
        expect(FakeSocket.instances[1].readyState).toBe(3);
        expect(result.current.isMcpConnected).toBe(false);
        expect(localStorage.getItem('ellipsisprose_enable_mcp_bridge')).toBe('false');
    });

    it('starts enabled when the stored flag is true', () => {
        localStorage.setItem('ellipsisprose_enable_mcp_bridge', 'true');
        const { result } = renderHook(() =>
            useMcpBridge({ state: makeState(), actions: makeActions(), storyStore: makeStore(), createSocket })
        );
        expect(result.current.enableMcpBridge).toBe(true);
        expect(FakeSocket.instances).toHaveLength(1);
    });

    it('a long-lived WebSocket acts on the latest render, not the one it connected in', async () => {
        // Regression: the connection used to capture the dispatcher (and every pipeline callback
        // and feedbackLedger) from the render in which the effect ran.
        localStorage.setItem('ellipsisprose_enable_mcp_bridge', 'true');
        const firstWrite = vi.fn(async () => undefined);
        const latestWrite = vi.fn(async () => undefined);
        const { rerender } = renderHook((props: { state: BridgeState; actions: BridgeActions }) =>
            useMcpBridge({ ...props, storyStore: makeStore(), createSocket }),
            { initialProps: { state: makeState(), actions: makeActions({ writeSceneProse: firstWrite }) } }
        );
        const socket = FakeSocket.instances[0];
        await act(async () => {
            await socket.open();
        });
        rerender({
            state: makeState({ feedbackLedger: { '1-2': ['newer note'] } }),
            actions: makeActions({ writeSceneProse: latestWrite })
        });
        expect(FakeSocket.instances).toHaveLength(1); // re-render does not reconnect

        await act(async () => {
            await socket.receive({ id: 'a', action: 'triggerPipelineStep', params: { action: 'prose' } });
            await socket.receive({ id: 'b', action: 'getChapter', params: { sequenceIndex: 0, sceneIndex: 1 } });
        });
        expect(firstWrite).not.toHaveBeenCalled();
        expect(latestWrite).toHaveBeenCalledWith(0, 0);
        expect(socket.sent[socket.sent.length - 1]).toMatchObject({
            id: 'b',
            success: true,
            result: { feedback: ['newer note'] }
        });
    });
});

describe('mcp-server contract', () => {
    it('only advertises pipeline steps the app accepts', async () => {
        const fs = await import('node:fs');
        const path = await import('node:path');
        const source = fs.readFileSync(path.resolve(process.cwd(), 'mcp-server/index.mjs'), 'utf8');
        const block = source.slice(source.indexOf('"trigger_pipeline_step"'));
        const match = block.match(/action:\s*z\.enum\(\[([^\]]+)\]\)/);
        expect(match).not.toBeNull();
        const advertised = (match?.[1] || '').split(',').map((s) => s.trim().replace(/"/g, ''));
        expect(advertised).toEqual([...BRIDGE_PIPELINE_STEPS]);
        const sent = [...source.matchAll(/sendToBrowser\("([A-Za-z]+)"/g)].map((m) => m[1]);
        sent.forEach((action) => expect(BRIDGE_ACTIONS).toContain(action));
    });
});
