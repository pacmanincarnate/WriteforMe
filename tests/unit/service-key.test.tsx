import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceKeyField } from '@/components';
import { pickMainService, useOpensAtTop } from '@/hooks';
import {
    checkServiceKey,
    forgetKeyStates,
    savedModelEntry,
    savedModelsOf,
    type KeyedService
} from '@/services/llm';
import { useSettingsStore } from '@/stores';
import { plainErrorText } from '@/utils';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const answerWith = (status: number) => {
    const fetchMock = vi.fn(async () => new Response('{}', { status }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
};

beforeEach(forgetKeyStates);
afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('checkServiceKey', () => {
    it.each<[KeyedService, number]>([
        ['gemini', 400],
        ['openrouter', 401],
        ['nanogpt', 401],
        ['anthropic', 401]
    ])('knows how %s says that a key is wrong', async (service, status) => {
        answerWith(status);
        expect(await checkServiceKey(service, 'wrong')).toBe('rejected');
    });

    it('asks once about a key, however many fields show it', async () => {
        const fetchMock = answerWith(200);
        const both = [checkServiceKey('anthropic', 'k'), checkServiceKey('anthropic', ' k ')];
        expect(await Promise.all(both)).toEqual(['accepted', 'accepted']);
        await checkServiceKey('anthropic', 'k');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not call a key wrong when the service has a fault, and asks again next time', async () => {
        answerWith(503);
        expect(await checkServiceKey('openrouter', 'k')).toBe('unreachable');
        answerWith(200);
        expect(await checkServiceKey('openrouter', 'k')).toBe('accepted');
    });

    it('keeps the key out of the address and the console', async () => {
        const logged = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'log')];
        const asked: string[] = [];
        const fetchMock = vi.fn(async (url: string) => {
            asked.push(url);
            throw new Error('failed with secret-key');
        });
        vi.stubGlobal('fetch', fetchMock);
        for (const service of ['gemini', 'openrouter', 'nanogpt', 'anthropic'] as const) {
            expect(await checkServiceKey(service, 'secret-key')).toBe('unreachable');
        }
        expect(asked).toHaveLength(4);
        expect(asked.join(' ')).not.toContain('secret-key');
        expect(logged.flatMap((spy) => spy.mock.calls)).toEqual([]);
    });
});

describe('ServiceKeyField', () => {
    let host: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        vi.useFakeTimers();
        host = document.body.appendChild(document.createElement('div'));
        root = createRoot(host);
    });
    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    const show = async (value: string, whenEmpty = '') => {
        act(() =>
            root.render(
                <ServiceKeyField service="anthropic" value={value} onChange={vi.fn()} whenEmpty={whenEmpty} />
            )
        );
        await act(async () => {
            await vi.advanceTimersByTimeAsync(600);
        });
    };

    it('says Connected once the service takes the key', async () => {
        answerWith(200);
        await show('good');
        expect(host.querySelector('[role="status"]')?.textContent).toContain('Connected');
        expect(host.querySelector('[role="alert"]')).toBeNull();
    });

    it('says who refused the key and where to get one', async () => {
        answerWith(401);
        await show('bad');
        expect(host.querySelector('[role="alert"]')?.textContent).toContain('Anthropic did not accept this key');
        expect(host.querySelector('a')?.textContent).toContain('Get a key');
        expect(host.querySelector('input')?.getAttribute('aria-invalid')).toBe('true');
    });

    it('asks again on request when there was no answer', async () => {
        answerWith(500);
        await show('good');
        expect(host.querySelector('[role="alert"]')?.textContent).toContain('could not be reached');
        expect(host.querySelector('input')?.getAttribute('aria-invalid')).toBe('false');
        answerWith(200);
        act(() => host.querySelector('button')!.click());
        expect(document.activeElement).toBe(host.querySelector('input'));
        await show('good');
        expect(host.textContent).toContain('Connected');
    });

    it('waits for a pause in typing and does not ask about an empty field', async () => {
        const fetchMock = answerWith(200);
        await show('', 'A story needs a key first');
        expect(host.querySelector('[role="alert"]')?.textContent).toBe('A story needs a key first');
        act(() => root.render(<ServiceKeyField service="anthropic" value="a" onChange={vi.fn()} />));
        act(() => root.render(<ServiceKeyField service="anthropic" value="ab" onChange={vi.fn()} />));
        await show('abc');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

describe('saved models', () => {
    it('show only under the service they were saved for', () => {
        const entries = ['deepseek/deepseek-chat', 'claude-opus-5-5', savedModelEntry('nanogpt', 'claude-opus-5-5')];
        const under = (service: string) => savedModelsOf(service, entries).map((saved) => saved.model);
        expect(under('gemini')).toEqual([]);
        expect(under('openrouter')).toEqual(['deepseek/deepseek-chat']);
        expect(under('anthropic')).toEqual(['claude-opus-5-5']);
        expect(savedModelsOf('nanogpt', entries)).toEqual([{ entry: entries[2], model: 'claude-opus-5-5' }]);
    });

    it('stay reachable when an older entry looks like no service', () => {
        expect(savedModelsOf('basalt', ['my-model'])).toHaveLength(1);
    });
});

it('brings the last model of the picked service along', () => {
    localStorage.clear();
    useSettingsStore.getState().hydrateFromStorage();
    useSettingsStore.setState({ geminiModel: 'gemini-mine' });
    const source = {
        devProvider: 'anthropic',
        setDevProvider: vi.fn(),
        setApiProvider: vi.fn(),
        setDevModel: vi.fn(),
        setKoboldModel: vi.fn()
    };
    pickMainService(source, 'gemini');
    expect(source.setDevProvider).toHaveBeenCalledWith('gemini');
    expect(source.setDevModel).toHaveBeenCalledWith('gemini-mine');
    expect(source.setKoboldModel).not.toHaveBeenCalled();
});

it('shows the sentence in a service error, not its JSON', () => {
    expect(
        plainErrorText('Anthropic failed (401). Details: 401 {"type":"error","error":{"message":"invalid x-api-key"}}')
    ).toBe('Anthropic failed (401). Details: 401 invalid x-api-key');
    expect(plainErrorText('Expected {name} here')).toBe('Expected {name} here');
    expect(plainErrorText('No JSON')).toBe('No JSON');
});

it('opens a new screen at its top and leaves the same one alone', () => {
    const scroller = document.createElement('div');
    const root = createRoot(document.createElement('div'));
    function Probe({ place }: { place: string }) {
        useOpensAtTop({ current: scroller }, place);
        return null;
    }
    act(() => root.render(<Probe place="setup" />));
    scroller.scrollTop = 500;
    act(() => root.render(<Probe place="setup" />));
    expect(scroller.scrollTop).toBe(500);
    act(() => root.render(<Probe place="settings models" />));
    expect(scroller.scrollTop).toBe(0);
    act(() => root.unmount());
});
