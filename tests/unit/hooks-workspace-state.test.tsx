import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    DEFAULT_EDITORIAL_TOOL_ARGS,
    DIRECTIVE_CASCADE_STORAGE_KEY,
    EDITORIAL_AUTOPILOT_STORAGE_KEY,
    EDITORIAL_DEEP_LLM_STORAGE_KEY,
    readPersistedBoolean,
    useDirectiveWorkspaceState,
    useEditorialHarnessState,
    usePersistedBoolean
} from '@/hooks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
beforeEach(() => localStorage.clear());
afterEach(() => {
    while (roots.length) {
        const root = roots.pop();
        act(() => root?.unmount());
    }
    vi.restoreAllMocks();
});

function mountHook<T>(useHook: () => T): () => T {
    let latest: T | null = null;
    function Probe(): null {
        latest = useHook();
        return null;
    }
    const root = createRoot(document.createElement('div'));
    roots.push(root);
    act(() => root.render(<Probe />));
    return () => latest as T;
}

describe('usePersistedBoolean', () => {
    it('a default-true preference is only off when stored as "false"', () => {
        expect(readPersistedBoolean('k', true)).toBe(true);
        localStorage.setItem('k', 'garbage');
        expect(readPersistedBoolean('k', true)).toBe(true);
        localStorage.setItem('k', 'false');
        expect(readPersistedBoolean('k', true)).toBe(false);
    });

    it('a default-false preference is only on when stored as "true"', () => {
        expect(readPersistedBoolean('k', false)).toBe(false);
        localStorage.setItem('k', 'garbage');
        expect(readPersistedBoolean('k', false)).toBe(false);
        localStorage.setItem('k', 'true');
        expect(readPersistedBoolean('k', false)).toBe(true);
    });

    it('stores the value on mount and on every change', () => {
        const h = mountHook(() => usePersistedBoolean('pref', true));
        expect(h()[0]).toBe(true);
        expect(localStorage.getItem('pref')).toBe('true');
        act(() => h()[1](false));
        expect(h()[0]).toBe(false);
        expect(localStorage.getItem('pref')).toBe('false');
        act(() => h()[1]((prev) => !prev));
        expect(localStorage.getItem('pref')).toBe('true');
    });

    it('keeps working and warns when storage rejects the write', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('quota');
        });
        const h = mountHook(() => usePersistedBoolean('pref', false, 'test'));
        act(() => h()[1](true));
        expect(h()[0]).toBe(true);
        expect(warn).toHaveBeenCalledWith('Could not save test preference:', expect.any(Error));
    });
});

describe('useDirectiveWorkspaceState', () => {
    it('starts empty with both options on', () => {
        const h = mountHook(useDirectiveWorkspaceState);
        expect(h()).toMatchObject({
            directiveInput: '',
            directivePlan: null,
            isPlanningDirective: false,
            directiveUndoSnapshot: null,
            isExecutingDirective: false,
            protectWrittenProse: false,
            cascadeSceneChanges: true,
            directiveRefinement: '',
            directivePlanHistory: [],
            expandedDirectiveActions: {}
        });
    });

    it('restores and persists the cascade option', () => {
        localStorage.setItem(DIRECTIVE_CASCADE_STORAGE_KEY, 'false');
        const h = mountHook(useDirectiveWorkspaceState);
        expect(h().cascadeSceneChanges).toBe(false);
        act(() => h().setCascadeSceneChanges(true));
        expect(localStorage.getItem(DIRECTIVE_CASCADE_STORAGE_KEY)).toBe('true');
    });

    it('keeps a discarded plan, and lets go of plans when another story opens', () => {
        const plan = { evaluation: 'x', scope_kind: 'local', consistency_notes: '', actions: [] };
        let storyId = 's1';
        const h = mountHook(() => useDirectiveWorkspaceState(storyId));
        act(() => {
            h().setDirectiveInput('She should lie.');
            h().setDirectivePlan(plan);
            h().setDirectiveUndoSnapshot({ id: 's1' });
        });
        act(() => h().discardDirectivePlan());
        expect(h()).toMatchObject({ directivePlan: null, directivePlanHistory: [plan], directiveUndoSnapshot: null });
        act(() => h().restorePreviousDirectivePlan());
        expect(h()).toMatchObject({ directivePlan: plan, directivePlanHistory: [], directiveInput: 'She should lie.' });

        act(() => h().setDirectiveUndoSnapshot({ id: 's1' }));
        storyId = 's2';
        act(() => h().setDirectiveRefinement('Shorter.'));
        expect(h()).toMatchObject({ directivePlan: null, directiveUndoSnapshot: null, directiveInput: 'She should lie.' });

        act(() => h().setDirectivePlan(plan));
        act(() => h().startNewDirectiveRequest());
        expect(h()).toMatchObject({ directivePlan: null, directivePlanHistory: [], directiveInput: '' });
    });

    it('does not persist protectWrittenProse', () => {
        const h = mountHook(useDirectiveWorkspaceState);
        act(() => h().setProtectWrittenProse(true));
        expect(h().protectWrittenProse).toBe(true);
        expect(Object.keys(localStorage)).toEqual([DIRECTIVE_CASCADE_STORAGE_KEY]);
    });
});

describe('useEditorialHarnessState', () => {
    it('starts idle on the overview tab with deep LLM off and autopilot on', () => {
        const h = mountHook(useEditorialHarnessState);
        expect(h()).toMatchObject({
            isRunningEditorialHarness: false,
            editorialScopeSceneId: 'ALL',
            editorialUseDeepLLM: false,
            enableEditorialHarnessAutopilot: true,
            editorialToolName: 'inspect_narrative_hierarchy',
            editorialToolOutput: null
        });
        expect(h().editorialToolArgs).toEqual(DEFAULT_EDITORIAL_TOOL_ARGS);
        expect(h().editorialToolArgs).not.toBe(DEFAULT_EDITORIAL_TOOL_ARGS);
    });

    it('restores and persists the deep LLM and autopilot options', () => {
        localStorage.setItem(EDITORIAL_DEEP_LLM_STORAGE_KEY, 'true');
        localStorage.setItem(EDITORIAL_AUTOPILOT_STORAGE_KEY, 'false');
        const h = mountHook(useEditorialHarnessState);
        expect(h().editorialUseDeepLLM).toBe(true);
        expect(h().enableEditorialHarnessAutopilot).toBe(false);
        act(() => {
            h().setEditorialUseDeepLLM(false);
            h().setEnableEditorialHarnessAutopilot(true);
        });
        expect(localStorage.getItem(EDITORIAL_DEEP_LLM_STORAGE_KEY)).toBe('false');
        expect(localStorage.getItem(EDITORIAL_AUTOPILOT_STORAGE_KEY)).toBe('true');
    });
});
