import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoryBoardView } from '@/views/board';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const story = {
    threads: [
        { id: 'T1', name: 'The Night Ledger' },
        { id: 'T2', name: 'Imre and Dace' }
    ],
    sequences: [{ title: 'Counting House' }],
    scenes: {
        '0': [
            { title: 'Ink', pov_character: 'Imre', active_thread_ids: ['T1'], scene_events: 'x' },
            { title: 'Tide', pov_character: 'Dace', active_thread_ids: ['T2'] }
        ]
    },
    prose: {}
};

type BoardStory = Record<string, unknown> & { scenes: object };
type SceneLists = Record<string, Array<Record<string, unknown>>>;

const spies = {
    setView: vi.fn(),
    setSelectedSequence: vi.fn(),
    setSelectedScene: vi.fn(),
    setStory: vi.fn(),
    updateSceneBlueprint: vi.fn(),
    openEditModal: vi.fn(),
    showToast: vi.fn(),
    requestConfirm: vi.fn(),
    fillEmptyScenes: vi.fn()
};

function mount(shown: object = story) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() =>
        root!.render(
            <StoryBoardView
                view="board"
                story={shown as never}
                selectedSequence={null}
                selectedScene={null}
                {...spies}
            />
        )
    );
}

/** The board with a story that really changes. */
function LiveBoard({ onStory }: { onStory: (story: BoardStory) => void }) {
    const [shown, setShown] = useState<BoardStory>(story);
    onStory(shown);
    return (
        <StoryBoardView
            view="board"
            story={shown as never}
            selectedSequence={null}
            selectedScene={null}
            {...spies}
            setStory={(updater) => setShown((prev) => updater(prev as never) as never)}
            updateSceneBlueprint={(seqIdx, sceneIdx, patch) =>
                setShown((prev) => {
                    const list = [...(prev.scenes as SceneLists)[String(seqIdx)]];
                    list[sceneIdx] = { ...list[sceneIdx], ...patch };
                    return { ...prev, scenes: { ...prev.scenes, [String(seqIdx)]: list } };
                })
            }
        />
    );
}

function type(el: HTMLTextAreaElement, value: string) {
    act(() => {
        el.focus();
        const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
        set.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
}
const press = (el: Element, key: string) =>
    act(() => {
        el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
const click = (el: Element | null | undefined) =>
    act(() => {
        el!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
const cards = () => [...document.querySelectorAll('[data-testid="board-card"]')];
const radio = (name: string) =>
    [...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent === name);

afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    vi.clearAllMocks();
});

describe('StoryBoardView', () => {
    it('draws a card for every scene under its thread', () => {
        mount();
        expect(cards().map((card) => card.textContent)).toEqual(['1.1InkImre', '1.2TideDace']);
        expect(host?.textContent).toContain('The Night Ledger');
        expect(host?.textContent).toContain('Counting House');
    });

    it('switches the rows to points of view', () => {
        mount();
        click(radio('Point of View'));
        expect(radio('Point of View')?.getAttribute('aria-checked')).toBe('true');
        expect(cards().map((card) => card.textContent)).toEqual([
            '1.1InkThe Night Ledger',
            '1.2TideImre and Dace'
        ]);
    });

    it('opens a scene from its card and sends it to the Writer', () => {
        mount();
        click(cards()[1]);
        const dialog = document.querySelector('[role="dialog"]');
        expect(dialog?.textContent).toContain('Tide');
        const write = [...dialog!.querySelectorAll('button')].find((b) =>
            b.textContent === 'Open scene'
        );
        click(write);
        expect(spies.setSelectedSequence).toHaveBeenCalledWith(0);
        expect(spies.setSelectedScene).toHaveBeenCalledWith(1);
        expect(spies.setView).toHaveBeenCalledWith('writer');
    });

    it('moves a card with Alt and an arrow key, and offers to undo it', () => {
        mount();
        act(() => {
            cards()[0].dispatchEvent(
                new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true })
            );
        });
        expect(spies.setStory).toHaveBeenCalledTimes(1);
        const moved = spies.setStory.mock.calls[0][0](story);
        expect(moved.scenes['1'][0].title).toBe('Ink');
        expect(spies.showToast).toHaveBeenCalledWith(
            'Moved \u201cInk\u201d to Seq 2, The Night Ledger',
            'info',
            expect.objectContaining({ actionLabel: 'Undo' })
        );
        spies.showToast.mock.calls[0][2].onAction();
        expect(spies.setStory.mock.calls[1][0](moved).scenes).toBe(story.scenes);
    });

    it('starts a scene in a cell', () => {
        mount();
        click(document.querySelectorAll('[data-testid="board-add"]')[1]);
        const added = spies.setStory.mock.calls[0][0](story);
        expect(added.scenes['1'][0]).toMatchObject({ number: '2.1', active_thread_ids: ['T1'] });
    });

    it('opens a scene just added with its title selected, and keeps it once it is named', () => {
        let now = story as unknown as { scenes: SceneLists };
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        act(() => root!.render(<LiveBoard onStory={(s) => (now = s as never)} />));
        const add = () => click(document.querySelectorAll('[data-testid="board-add"]')[1]);
        const title = () => document.querySelector<HTMLTextAreaElement>('[aria-label="Scene title"]')!;

        add();
        expect(document.activeElement).toBe(title());
        expect([title().selectionStart, title().selectionEnd]).toEqual([0, 'Scene 2.1'.length]);
        // Closed untouched, it was a stray press.
        press(title(), 'Escape');
        expect(document.querySelector('.scene-reader')).toBeNull();
        expect(now.scenes['1']).toEqual([]);

        add();
        type(title(), 'The Reef');
        press(title(), 'Escape');
        expect(document.querySelector('.scene-reader')).toBeNull();
        expect(now.scenes['1'].map((scene) => scene.title)).toEqual(['The Reef']);
    });

    it('offers to fill the scenes that have only a title', () => {
        mount();
        const fill = document.querySelector('[data-testid="board-fill"]');
        expect(fill?.getAttribute('aria-label')).toBe('Plan 1 Scene');
        click(fill);
        expect(spies.fillEmptyScenes).toHaveBeenCalledTimes(1);
    });

    it('fixes what happens in a sequence from its column header', () => {
        mount();
        click(document.querySelector('[data-testid="board-seq"]'));
        const box = document.querySelector<HTMLTextAreaElement>('[data-testid="beat-pinned"]')!;
        type(box, 'Imre sinks the seal.');
        expect(spies.setStory).not.toHaveBeenCalled();
        // Escape leaves from inside the field, with what was typed.
        press(box, 'Escape');
        expect(spies.setStory).toHaveBeenCalledTimes(1);
        const saved = spies.setStory.mock.calls[0][0](story);
        expect(saved.form.acts[0].sequences[0].pinned).toBe('Imre sinks the seal.');
        expect(document.querySelector('.beat-dialog')).toBeNull();
    });

    it('adds, names and removes a sequence while nothing is planned', () => {
        mount();
        click(document.querySelector('[data-testid="board-seq"]'));
        click(document.querySelector('[data-testid="beat-add"]'));
        const grown = spies.setStory.mock.calls[0][0](story);
        expect(grown.form.acts[0].sequences.map((seq: { title: string }) => seq.title)).toContain(
            'New Sequence'
        );
        expect(spies.showToast).toHaveBeenCalledWith(
            'Sequence 2 added',
            'info',
            expect.objectContaining({ actionLabel: 'Undo' })
        );
        spies.showToast.mock.calls[0][2].onAction();
        expect(spies.setStory.mock.calls[1][0](grown).form).toBeUndefined();

        const name = document.querySelector<HTMLTextAreaElement>('[data-testid="beat-name"]')!;
        type(name, 'The Flood');
        click(document.querySelector('.beat-dialog [aria-label="Close"]'));
        const named = spies.setStory.mock.calls[2][0](story);
        expect(named.form.id).toBe('custom');
        expect(JSON.stringify(named.form)).toContain('The Flood');

        // A sequence that holds scenes asks before it goes.
        click(document.querySelector('[data-testid="board-seq"]'));
        click(document.querySelector('[data-testid="beat-remove"]'));
        expect(spies.requestConfirm).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Remove Sequence 1?' })
        );
        act(() => spies.requestConfirm.mock.calls[0][0].onConfirm());
        const shrunk = spies.setStory.mock.calls[3][0](story);
        expect(shrunk.scenes).toEqual({});
        expect(document.querySelector('.beat-dialog')).toBeNull();
    });

    it('keeps the shape once the outline is planned', () => {
        mount({ ...story, sequences: [{ title: 'Counting House', description: 'Planned.' }] });
        click(document.querySelector('[data-testid="board-seq"]'));
        expect(document.querySelector('[data-testid="beat-pinned"]')).not.toBeNull();
        expect(document.querySelector('[data-testid="beat-name"]')).toBeNull();
        expect(document.querySelector('[data-testid="beat-add"]')).toBeNull();
        expect(document.querySelector('[data-testid="beat-remove"]')).toBeNull();
    });

    it('shows what a sequence plans until it has a scene, and unfolds it on a press', () => {
        const long = 'They share a lamp. '.repeat(8).trim();
        mount({
            ...story,
            sequences: [
                { title: 'Counting House' },
                {
                    title: 'Low Tide',
                    thread_storylines: [
                        { thread_id: 'T1', storyline_advancement: 'A page goes missing.' },
                        { thread_id: 'T2', storyline_advancement: long }
                    ]
                }
            ]
        });
        const plans = [...document.querySelectorAll('[data-testid="board-placeholder"]')];
        const plan = plans.find((el) => el.textContent === long);
        // A short plan has nothing to unfold: it is plain text.
        expect(plans.find((el) => el.textContent === 'A page goes missing.')?.tagName).toBe('P');
        expect(plan?.closest('[data-board-cell]')?.getAttribute('data-board-cell')).toBe('1|T2');
        expect(
            document.querySelector('[data-board-cell="0|T1"] [data-testid="board-placeholder"]')
        ).toBeNull();
        expect(plan?.getAttribute('aria-expanded')).toBe('false');
        click(plan);
        expect(plan?.getAttribute('aria-expanded')).toBe('true');
    });
});
