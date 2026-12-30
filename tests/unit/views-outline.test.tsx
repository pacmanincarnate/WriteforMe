// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StructureView, type StructureStory, type StructureViewProps } from '@/views/structure';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const STORY: StructureStory = {
    threads: [{ id: 'T1', name: 'The missing page' }],
    cast: [{ id: 'c1', name: 'Mara' }],
    acts: [
        {
            number: 1,
            title: 'Act I: Low Water',
            act_mandate: '- **THREAD PROGRESSION & CONVERGENCE:** T1 opens the story.',
            opposition_and_counterpressure: 'The guild goes quiet.'
        }
    ],
    sequences: [
        {
            number: 1,
            parent_act: 1,
            title: 'The Altered Ledger',
            tactical_question: 'Will she say it?',
            description: 'A page is **gone**.',
            thread_storylines: [
                { thread_id: 'T1', storyline_advancement: 'She finds the cut.', weaving_interaction: '' }
            ]
        },
        { number: 2, parent_act: 1, title: 'A Second Hand', description: 'A line she did not write.' }
    ],
    scenes: {
        '0': [
            { number: '1.1', title: 'Harbor Pier', pov_character: 'Mara', scene_events: 'She counts twice.' }
        ]
    },
    prose: {}
};

let host: HTMLDivElement;
let root: Root;
let latest: StructureStory;
const calls = {
    openEditModal: vi.fn(),
    openFormModal: vi.fn(),
    requestConfirm: vi.fn(),
    toggleSequence: vi.fn(),
    toggleAllSequencesInAct: vi.fn(),
    requestSceneWeaving: vi.fn(),
    handleAddScene: vi.fn(),
    enterReaderMode: vi.fn(),
    setView: vi.fn()
};

function Page(props: Partial<StructureViewProps> & { start: StructureStory }) {
    const [story, setStory] = useState(props.start);
    latest = story;
    const noop = () => undefined;
    return (
        <StructureView
            {...({
                view: 'structure',
                selectedSequence: 0,
                selectedScene: null,
                activeActTab: 0,
                expandedSequences: {},
                loading: false,
                runningStep: '',
                allNarrativeModes: {},
                getSceneProseText: () => '',
                getSceneAudioStatus: () => ({ status: 'none' }),
                setSelectedSequence: noop,
                setSelectedScene: noop,
                handleDeleteScene: noop,
                handleResetStoryStage: noop,
                ...calls,
                ...props
            } as unknown as StructureViewProps)}
            story={story}
            setStory={setStory}
        />
    );
}

const show = (props: Partial<StructureViewProps> = {}, start = STORY) =>
    act(() => root.render(<Page start={start} {...props} />));
const press = (el: Element | null | undefined) =>
    act(() => {
        el!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
const button = (text: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);

beforeEach(() => {
    vi.clearAllMocks();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

describe('the Outline', () => {
    it('reads in plain words: no codes, no headings in capitals, no Markdown marks', () => {
        show();
        const text = host.textContent!;
        expect(text).toContain('Threads: The missing page opens the story.');
        expect(text).toContain('Will she say it?');
        expect(text).toContain('A page is gone.');
        expect(text).not.toMatch(/\bT1\b|PROGRESSION|\*\*|Tactical|Dialectic|architecture|blueprint/);
        // A closed sequence keeps its scenes and the rest of its plan to itself.
        expect(text).not.toContain('Harbor Pier');
        expect(text).not.toContain('She finds the cut.');
    });

    it('opens a sequence to its plan and scenes, with a way to add one', () => {
        show({ expandedSequences: { 0: true } });
        expect(host.textContent).toContain('She finds the cut.');
        expect(host.textContent).toContain('Harbor Pier');
        press(button('Add scene'));
        expect(calls.handleAddScene).toHaveBeenCalledWith(0);
        press(host.querySelector('[aria-label="Sequence 2: A Second Hand"]'));
        expect(calls.toggleSequence).toHaveBeenCalledWith(1);
        expect(button('Weave scenes')).toBeTruthy();
    });

    it('changes one entry of the plan through its form', () => {
        show({ expandedSequences: { 0: true } });
        press(host.querySelector('[aria-label="Edit thread: The missing page"]'));
        const form = calls.openFormModal.mock.calls[0][0];
        expect(form.title).toBe('Edit thread');
        act(() =>
            form.onSubmit({
                thread_id: 'T1',
                storyline_advancement: ' She hides it. ',
                weaving_interaction: ''
            })
        );
        expect(latest.sequences![0].thread_storylines![0].storyline_advancement).toBe('She hides it.');
        expect(latest.sequences![1]).toEqual(STORY.sequences![1]);
        act(() => form.onRemove());
        const question = calls.requestConfirm.mock.calls[0][0];
        expect(question.message).toBe('“The missing page” goes from the plan of Sequence 1.');
        expect(host.textContent).not.toContain('Nothing yet');
        act(() => question.onConfirm());
        expect(host.textContent).toContain('Nothing yet');
    });

    it('edits the act in one form', () => {
        show();
        press(host.querySelector('[aria-label="Edit act: Act 1"]'));
        const form = calls.openFormModal.mock.calls[0][0];
        expect(form.title).toBe('Edit act 1');
        act(() => form.onSubmit({ title: 'High Water', description: 'Rewritten.' }));
        expect(latest.acts![0]).toMatchObject({ title: 'High Water', act_mandate: 'Rewritten.' });
    });

    it('gives an older story without acts the acts of its form, and stores them when one is named', () => {
        show({}, { ...STORY, acts: undefined });
        expect(host.querySelector('.act-node-btn')?.getAttribute('aria-label')).toBe('Act 1');
        press(host.querySelector('[aria-label="Edit act: Act 1"]'));
        act(() => calls.openFormModal.mock.calls[0][0].onSubmit({ title: 'One', description: 'Rewritten.' }));
        expect(latest.acts![0]).toMatchObject({ number: 1, description: 'Rewritten.' });
        expect(latest.acts!.length).toBeGreaterThan(1);
    });
});

describe('Scenes', () => {
    it('edits the sequence in one form, and offers Read once there is text', () => {
        show({ view: 'sequence_dashboard' });
        expect(button('Read')).toBeUndefined();
        expect(button('Re-weave scenes')).toBeTruthy();
        press(host.querySelector('[aria-label="Edit sequence: The Altered Ledger"]'));
        const form = calls.openFormModal.mock.calls[0][0];
        act(() => form.onSubmit({ title: 'The Ledger', question: 'Who?', description: 'Gone.' }));
        expect(host.querySelector('h2')?.textContent).toBe('The Ledger');
        expect(latest.sequences![0].dramatic_question).toBe('Who?');

        show({ view: 'sequence_dashboard', getSceneProseText: () => 'Text.' });
        press(button('Read'));
        expect(calls.enterReaderMode).toHaveBeenCalledWith(0, 0);
    });
});
