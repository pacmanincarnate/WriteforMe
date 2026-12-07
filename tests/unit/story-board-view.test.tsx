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
    updateSceneBlueprint: vi.fn(),
    openEditModal: vi.fn(),
    showToast: vi.fn()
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
});
