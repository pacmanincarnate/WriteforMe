import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useModelSettingsState } from '@/hooks/useModelSettingsState';
import { serviceMissingKey } from '@/pipeline/modelAccess';
import { useSettingsStore } from '@/stores';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let settings: ReturnType<typeof useModelSettingsState>['publicState'];

function Probe() {
    settings = useModelSettingsState(vi.fn()).publicState;
    return null;
}

beforeEach(() => {
    localStorage.clear();
    useSettingsStore.getState().hydrateFromStorage();
    root = createRoot(document.createElement('div'));
    act(() => root.render(<Probe />));
});

afterEach(() => act(() => root.unmount()));

it('lets Autopilot start as soon as the key is typed, without a reload', () => {
    expect(serviceMissingKey()).toBe('Gemini');
    act(() => settings.setApiKey('a-key'));
    expect(serviceMissingKey()).toBe('');
});

it('asks for the key of a service that was just picked, for the main model or for one step', () => {
    act(() => settings.setApiKey('a-key'));
    act(() => settings.setReviewProvider('openrouter'));
    expect(serviceMissingKey()).toBe('OpenRouter');
    act(() => settings.setEnableReview(false));
    expect(serviceMissingKey()).toBe('');
    act(() => settings.setDevProvider('anthropic'));
    expect(serviceMissingKey()).toBe('Anthropic');
});
