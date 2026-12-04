/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CastQuickJumpBar, castCardAnchorId } from '@/views/cast/CastQuickJumpBar';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('CastQuickJumpBar', () => {
    let container: HTMLDivElement | null = null;
    let root: ReturnType<typeof createRoot> | null = null;

    afterEach(async () => {
        if (root) {
            await act(async () => {
                root?.unmount();
            });
            root = null;
        }
        container?.remove();
        container = null;
        document.body.innerHTML = '';
    });

    it('renders every character in a horizontally scrolling list with square top-aligned portrait or initial fallback', async () => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await act(async () => {
            root!.render(
                <CastQuickJumpBar
                    cast={[
                        { id: 'c1', name: 'Maren Vance', role: 'Protagonist' },
                        { id: 'c2', name: 'Julian Vale', role: 'Antagonist' }
                    ]}
                    portraits={{ c1: 'data:image/png;base64,AAAA', c2: null }}
                />
            );
        });

        const strip = container.querySelector('.overflow-x-auto');
        expect(strip).not.toBeNull();
        const buttons = Array.from(container.querySelectorAll('button'));
        expect(buttons).toHaveLength(2);
        expect(buttons[0].textContent).toContain('Maren Vance');
        expect(buttons[1].textContent).toContain('Julian Vale');

        const img = buttons[0].querySelector('img');
        expect(img).not.toBeNull();
        expect(img!.className).toContain('object-cover');
        expect(img!.className).toContain('object-top');
        expect(img!.parentElement?.className).toContain('aspect-square');

        expect(buttons[1].querySelector('img')).toBeNull();
        expect(buttons[1].textContent).toContain('J');
    });

    it('scrolls to the target character card anchor when clicked', async () => {
        const target = document.createElement('div');
        target.id = castCardAnchorId(1);
        const scrollIntoView = vi.fn();
        target.scrollIntoView = scrollIntoView;
        document.body.appendChild(target);

        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await act(async () => {
            root!.render(
                <CastQuickJumpBar
                    cast={[
                        { id: 'c1', name: 'Maren Vance', role: 'Protagonist' },
                        { id: 'c2', name: 'Julian Vale', role: 'Antagonist' }
                    ]}
                />
            );
        });

        const buttons = Array.from(container.querySelectorAll('button'));
        await act(async () => {
            buttons[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    });
});
