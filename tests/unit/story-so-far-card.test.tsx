import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StorySoFarCard } from '@/views/dashboard/StorySoFarCard';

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

const mount = (text: string, more: Partial<Parameters<typeof StorySoFarCard>[0]> = {}) => {
    const props = { setStory: vi.fn(), rebuildStorySoFar: vi.fn(), openEditModal: vi.fn(), ...more };
    act(() =>
        root.render(
            <StorySoFarCard
                story={{ id: '', title: 'The Salt Clock', story_so_far: text }}
                loading={false}
                continuousAutopilot={false}
                {...props}
            />
        )
    );
    return props;
};
const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find((b) => b.textContent === label);

describe('StorySoFarCard', () => {
    it('starts closed and has no counts of its own workings', () => {
        mount('The bell rings with nobody on the rope.');
        expect(container.querySelector('details')!.open).toBe(false);
        expect(container.querySelector('summary')!.textContent).toBe('Story so far');
    });

    it('is summed up again, or for the first time', () => {
        const { rebuildStorySoFar } = mount('The bell rings.');
        act(() => button('Sum up again')!.click());
        expect(rebuildStorySoFar).toHaveBeenCalledOnce();
        mount('');
        expect(button('Sum up')).toBeTruthy();
        mount('Kept from an import.', { rebuildStorySoFar: undefined });
        expect(button('Sum up again')).toBeUndefined();
    });

    it('keeps an edit as the base of the next summary', () => {
        const { openEditModal, setStory } = mount('The bell rings.');
        act(() => button('Edit')!.click());
        const [title, value, save] = vi.mocked(openEditModal).mock.calls[0];
        expect([title, value]).toEqual(['Story so far', 'The bell rings.']);
        (save as (text: string) => void)('Nobody rings the bell.');
        const update = vi.mocked(setStory).mock.calls[0][0] as (prev: object) => Record<string, unknown>;
        expect(update({ id: '' })).toMatchObject({
            story_so_far: 'Nobody rings the bell.',
            story_memory: { manualBaseText: 'Nobody rings the bell.' }
        });
    });
});
