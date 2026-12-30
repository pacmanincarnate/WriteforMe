import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCustomNarrativeModes } from '@/hooks';
import { SettingsLenses } from '@/views/settings/SettingsLenses';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const toasts: string[] = [];
const confirm = vi.fn();

function Harness({ isShown = true }: { isShown?: boolean }) {
    const modes = useCustomNarrativeModes({
        setStory: (update) => update({}),
        showToast: (message) => toasts.push(message),
        requestConfirm: confirm
    });
    if (!isShown) return null;
    return (
        <SettingsLenses
            {...modes}
            requestConfirm={confirm}
            handleStartEditCustomMode={modes.handleStartEditCustomMode as never}
            customModes={modes.customModes as never}
            enableNarrativeLenses
            setEnableNarrativeLenses={() => {}}
        />
    );
}

describe('the lenses of the author', () => {
    let host: HTMLDivElement;
    let root: Root;
    const button = (text: string) =>
        [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
    const fill = (index: number, value: string) => {
        const field = host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
            'input[type="text"], textarea'
        )[index];
        act(() => {
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set?.call(field, value);
            field.dispatchEvent(new Event('input', { bubbles: true }));
        });
    };

    beforeEach(() => {
        localStorage.clear();
        toasts.length = 0;
        confirm.mockReset();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        act(() => root.render(<Harness />));
    });
    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    it('are added, changed and deleted in a form that is open only then', () => {
        expect(host.querySelector('textarea')).toBeNull();
        act(() => button('New lens').click());
        fill(0, 'Dark cyberpunk');
        act(() => button('Add lens').click());
        // What is missing is said, and the form stays.
        expect(toasts).toEqual(['Say when to use the lens']);
        fill(1, 'Scenes in the lower city');
        fill(2, 'Stay close to machines.');
        act(() => button('Add lens').click());
        expect(host.querySelector('textarea')).toBeNull();
        expect(toasts.at(-1)).toBe('“Dark cyberpunk” added');
        expect(
            Object.keys(JSON.parse(localStorage.getItem('ellipsisprose_custom_modes') || '{}') as object)
        ).toEqual(['DARK_CYBERPUNK']);

        act(() => host.querySelector<HTMLButtonElement>('button[title="Edit Dark cyberpunk"]')!.click());
        expect(host.querySelector<HTMLInputElement>('input[type="text"]')!.value).toBe('Dark cyberpunk');
        act(() => button('Cancel').click());
        expect(host.querySelector('textarea')).toBeNull();

        act(() => host.querySelector<HTMLButtonElement>('button[title="Edit Dark cyberpunk"]')!.click());
        act(() => button('Delete').click());
        expect(confirm.mock.calls[0][0]).toMatchObject({ title: 'Delete “Dark cyberpunk”?' });
        act(() => (confirm.mock.calls[0][0] as { onConfirm: () => void }).onConfirm());
        expect(host.textContent).not.toContain('Dark cyberpunk');
        expect(host.querySelector('textarea')).toBeNull();
    });

    it('are not lost half typed: not by leaving the tab, not by opening another', () => {
        act(() => button('New lens').click());
        ['Dark cyberpunk', 'Scenes in the lower city', 'Stay close to machines.'].forEach((text, i) =>
            fill(i, text)
        );
        act(() => button('Add lens').click());

        act(() => button('New lens').click());
        fill(0, 'Folk tale');
        act(() => root.render(<Harness isShown={false} />));
        act(() => root.render(<Harness />));
        expect(host.querySelector<HTMLInputElement>('input[type="text"]')!.value).toBe('Folk tale');

        const open = () =>
            act(() => host.querySelector<HTMLButtonElement>('button[title="Edit Dark cyberpunk"]')!.click());
        open();
        expect(confirm.mock.calls[0][0]).toMatchObject({ title: 'Discard what you typed?' });
        expect(host.querySelector<HTMLInputElement>('input[type="text"]')!.value).toBe('Folk tale');
        act(() => (confirm.mock.calls[0][0] as { onConfirm: () => void }).onConfirm());
        expect(host.querySelector<HTMLInputElement>('input[type="text"]')!.value).toBe('Dark cyberpunk');
        // One form at a time: no second one can be opened under it.
        expect(button('New lens')).toBeUndefined();
    });
});
