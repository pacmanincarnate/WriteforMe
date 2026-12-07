import { act } from 'react';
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

function mount() {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() =>
        root!.render(
            <StoryBoardView
                view="board"
                story={story as never}
                selectedSequence={null}
                selectedScene={null}
                {...spies}
            />
        )
    );
}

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
            /write/i.test(b.textContent || b.getAttribute('aria-label') || '')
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
        act(() => {
            const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
            set.call(box, 'Imre sinks the seal.');
            box.dispatchEvent(new Event('input', { bubbles: true }));
        });
        expect(spies.setStory).not.toHaveBeenCalled();
        click(document.querySelector('.beat-dialog [aria-label="Close"]'));
        const saved = spies.setStory.mock.calls[0][0](story);
        expect(saved.form.acts[0].sequences[0].pinned).toBe('Imre sinks the seal.');
        expect(document.querySelector('.beat-dialog')).toBeNull();
    });
});
