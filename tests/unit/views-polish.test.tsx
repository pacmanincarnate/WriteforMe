/** The Polish page: starting a pass, reading what it did, and taking single edits back. */
import 'fake-indexeddb/auto';

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VIEW_LABELS } from '@/config';
import { useSettingsStore } from '@/stores';
import { EditorialView, type EditorialStory, type EditorialViewProps } from '@/views';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ticket = { dossierId: 'd1', category: 'FORBIDDEN_SLOP_PHRASE', summary: 'Stock wording: “a testament to”' };
const STORY: EditorialStory = {
    sequences: [{ number: 1, title: 'Harbor Arrival' }],
    scenes: { '0': [{ number: '1.1', title: 'Signal Fire' }, { number: '1.2', title: 'Low Water' }] },
    prose: {
        '0-0': { final: 'Lantern glow spilled across damp granite.' },
        '0-1': { final: 'The foghorn answered from outside the breakwater.' }
    }
};
const POLISHED: EditorialStory = {
    ...STORY,
    editorial_harness: {
        lastRunAt: '2026-12-24T15:12:00.000Z',
        editPlan: {
            waves: [
                {
                    transactions: [
                        { transactionId: 't1', sceneId: 'sc_0_0', status: 'COMMITTED', beforeSpan: 'Old glow.', afterSpan: 'New glow.', tickets: [ticket] },
                        { transactionId: 't2', sceneId: 'sc_0_1', status: 'PENDING', verbatimOriginal: 'The foghorn answered.', tickets: [ticket] },
                        { transactionId: 't3', sceneId: 'sc_0_1', status: 'PENDING', verbatimOriginal: 'Outside.', tickets: [ticket] }
                    ]
                }
            ]
        },
        logs: [{ id: 'l1', phase: 'Phase 1', timestamp: '12:00:00', message: 'Voice learned' }]
    }
};

describe('Polish page', () => {
    let container: HTMLDivElement;
    let root: Root;
    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });
    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    function show(more: Partial<EditorialViewProps> = {}): EditorialViewProps {
        const props: EditorialViewProps = {
            view: 'editorial',
            setView: vi.fn(),
            story: STORY,
            isInspectorMode: false,
            selectedSequence: 0,
            selectedScene: 0,
            openScene: vi.fn(),
            isBusy: false,
            isRunningEditorialHarness: false,
            editorialScopeSceneId: 'ALL',
            setEditorialScopeSceneId: vi.fn(),
            editorialUseDeepLLM: false,
            setEditorialUseDeepLLM: vi.fn(),
            runAutonomousEditorialHarness: vi.fn(),
            revertAllHarnessTransactions: vi.fn(),
            executeSingleHarnessTransaction: vi.fn(),
            revertHarnessTransaction: vi.fn(),
            handleAddNovelIgnoreRule: vi.fn(),
            handleRemoveNovelIgnoreRule: vi.fn(),
            editorialToolName: 'grep_manuscript',
            setEditorialToolName: vi.fn(),
            editorialToolArgs: { scene_id: 'sc_0_0', query: 'lantern' },
            setEditorialToolArgs: vi.fn(),
            editorialToolOutput: { matches: 1 },
            handleRunHarnessInspectorTool: vi.fn(),
            ...more
        };
        act(() => root.render(<EditorialView {...props} />));
        return props;
    }

    const button = (label: string): HTMLButtonElement => {
        const found = [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
        if (!found) throw new Error(`No button "${label}" in: ${container.textContent}`);
        return found;
    };
    const press = (label: string): void => act(() => button(label).click());
    const type = (field: HTMLInputElement | HTMLSelectElement, value: string): void =>
        act(() => {
            const proto = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, value);
            field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
        });

    it('sends the author to the scenes while nothing is written', () => {
        const props = show({ story: { ...STORY, prose: {} } });
        expect(container.textContent).toContain('No scene is written yet.');
        press(`Go to ${VIEW_LABELS.writer}`);
        expect(props.setView).toHaveBeenCalledWith('writer');
    });

    it('starts a pass or a review with what is picked, and neither while a step runs', () => {
        const props = show({ editorialScopeSceneId: 'sc_0_1', editorialUseDeepLLM: true });
        press('Review and edit');
        press('Review only');
        expect(props.runAutonomousEditorialHarness).toHaveBeenNthCalledWith(1, { mode: 'full_pipeline', scopeSceneId: 'sc_0_1', useLLM: true });
        expect(props.runAutonomousEditorialHarness).toHaveBeenNthCalledWith(2, { mode: 'review_only', scopeSceneId: 'sc_0_1', useLLM: true });
        show({ isBusy: true });
        expect(button('Review only').disabled).toBe(true);
    });

    it('lists the result by scene, with an undo for each edit and one for all', () => {
        const props = show({ story: POLISHED });
        const text = container.textContent || '';
        expect(text).toContain('1 edit made, 2 weak passages');
        expect(text).toContain('Scene 1.1 · Signal Fire');
        expect(container.querySelector('del')?.textContent).toContain('Old');
        expect(container.querySelector('ins')?.textContent).toContain('New');
        press('Undo');
        press('Edit this passage');
        press('Undo all edits');
        press('Edit all 2');
        press('Open the scene');
        expect(props.revertHarnessTransaction).toHaveBeenCalledWith('t1');
        expect(props.executeSingleHarnessTransaction).toHaveBeenCalledWith('t2');
        expect(props.revertAllHarnessTransactions).toHaveBeenCalledTimes(1);
        expect(props.runAutonomousEditorialHarness).toHaveBeenCalledWith({ mode: 'execute_plan', scopeSceneId: 'ALL', useLLM: false });
        expect(props.openScene).toHaveBeenCalledWith(0, 0);
        // None of the machinery is on the page.
        expect(text).not.toMatch(/tribunal|CI\/CD|wave|tx_|sc_0|harness|Voice learned/i);
    });

    it('makes the waiting edits the main thing to do, and says which reader costs money', () => {
        const isMain = (label: string): boolean => button(label).className.includes('bg-btn');
        show();
        expect(isMain('Review and edit')).toBe(true);
        show({ story: POLISHED });
        expect([isMain('Review and edit'), isMain('Edit all 2')]).toEqual([false, true]);
        expect(container.textContent).toContain('The AI model, paid');
        const store = useSettingsStore.getState();
        const before = { devProvider: store.devProvider, reviewProvider: store.reviewProvider, proseProvider: store.proseProvider };
        act(() => useSettingsStore.setState({ devProvider: 'koboldcpp', reviewProvider: '', proseProvider: '' }));
        expect(container.textContent).not.toContain('paid');
        act(() => useSettingsStore.setState(before));
    });

    it('adds and removes what is never changed', () => {
        const props = show({
            story: { ...STORY, editorial_harness: { customConstitutionOverrides: [{ rule_type: 'EXEMPT_SCENE', pattern: 'sc_0_1' }] } }
        });
        expect(container.textContent).toContain('Scene 1.2 · Low Water');
        act(() => container.querySelector<HTMLButtonElement>('[aria-label="Remove Scene 1.2 · Low Water"]')?.click());
        expect(props.handleRemoveNovelIgnoreRule).toHaveBeenCalledWith(0);
        expect(button('Add').disabled).toBe(true);
        type(container.querySelector<HTMLInputElement>('[aria-label="Phrase"]')!, 'salt glass');
        press('Add');
        expect(props.handleAddNovelIgnoreRule).toHaveBeenLastCalledWith({ rule_type: 'ALLOW_PHRASE', pattern: 'salt glass' });
        type(container.querySelector<HTMLSelectElement>('[aria-label="What to leave alone"]')!, 'IGNORE_DEFECT_CLASS');
        press('Add');
        expect(props.handleAddNovelIgnoreRule).toHaveBeenLastCalledWith({ rule_type: 'IGNORE_DEFECT_CLASS', pattern: 'FORBIDDEN_SLOP_PHRASE' });
    });

    it('keeps the log and the tools for inspector mode', () => {
        const props = show({ story: POLISHED, isInspectorMode: true });
        expect(container.textContent).toContain('Voice learned');
        expect(container.textContent).toContain('"matches": 1');
        press('Run tool');
        expect(props.handleRunHarnessInspectorTool).toHaveBeenCalledTimes(1);
    });
});
