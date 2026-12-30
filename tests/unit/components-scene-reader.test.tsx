// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SceneRow, sceneCastNames, sceneReaderParts, type SceneRowData } from '@/components';

const PIER: SceneRowData = {
    number: '1.1',
    title: 'The Pier',
    scene_type: 'PROACTIVE',
    pov_character: 'Mara',
    setting: 'Pier Four',
    characters_present: ['Mara', 'Tomas'],
    value_shift: { start_state: 'Calm', end_state: 'Panic' },
    objective: 'Reach the boathouse.',
    scene_events: 'Mara crosses the pier in the gale.',
    the_hinge_moment: 'She lets go of the rail.'
};
const VAULT: SceneRowData = { number: '1.2', title: 'The Vault', scene_type: 'REACTIVE' };

describe('sceneReaderParts', () => {
    it('lists the texts a scene has, and every writable one when it can be edited', () => {
        expect(sceneReaderParts(PIER).map((p) => p.label)).toEqual([
            'What happens',
            'Goal',
            'Turning point'
        ]);
        expect(sceneReaderParts(VAULT)).toEqual([]);
        expect(sceneReaderParts(VAULT, true).map((p) => p.label)).toEqual([
            'What happens',
            'Goal',
            'What stands in the way',
            'Turning point',
            'How it ends'
        ]);
    });

    it('reads cast names from a list, objects or one line', () => {
        expect(sceneCastNames({ characters_present: [{ name: 'Mara' }, ' Tomas '] })).toEqual([
            'Mara',
            'Tomas'
        ]);
        expect(sceneCastNames({ characters_present: 'Mara, Tomas' })).toEqual(['Mara', 'Tomas']);
    });
});

describe('SceneRow reader', () => {
    let host: HTMLDivElement;
    let root: Root;
    const onUpdateField = vi.fn();
    const openEditModal = vi.fn();
    const setView = vi.fn();
    const setSelectedScene = vi.fn();
    const handleDeleteScene = vi.fn();

    beforeEach(() => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        vi.clearAllMocks();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        act(() =>
            root.render(
                <SceneRow
                    scene={PIER}
                    siblings={[PIER, VAULT]}
                    sceneIdx={0}
                    seqIdx={2}
                    sequence={{ number: 1 }}
                    openEditModal={openEditModal}
                    onUpdateField={onUpdateField}
                    setSelectedScene={setSelectedScene}
                    setView={setView}
                    handleDeleteScene={handleDeleteScene}
                />
            )
        );
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    const reader = () => document.querySelector('.scene-reader') as HTMLElement | null;
    const click = (el: Element | null | undefined) =>
        act(() => {
            el?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
    const inReader = (selector: string) => reader()?.querySelector(selector);

    it('opens when the card is clicked, not when a control on it is', () => {
        click(host.querySelector('[title="Delete scene"]'));
        expect(handleDeleteScene).toHaveBeenCalledWith(2, 0);
        click(host.querySelector('[title="Edit title"]'));
        expect(reader()).toBeNull();

        click(host.querySelector('p'));
        expect(reader()?.getAttribute('aria-label')).toBe('The Pier');
        expect(reader()?.textContent).toContain('She lets go of the rail.');

        // Tab does not leave the dialog for the page behind it.
        const stops = reader()!.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, select');
        const last = stops[stops.length - 1];
        last.focus();
        act(() => {
            last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
        });
        expect(document.activeElement).toBe(stops[0]);
    });

    it('renames the scene in its title, and keeps the name when it is emptied', () => {
        click(host.querySelector('h4 button'));
        const title = inReader('[aria-label="Scene title"]') as HTMLTextAreaElement;
        expect(title.value).toBe('The Pier');
        const type = (value: string) =>
            act(() => {
                title.focus();
                Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
                    title,
                    value
                );
                title.dispatchEvent(new Event('input', { bubbles: true }));
            });
        type('The Jetty');
        act(() => title.blur());
        expect(onUpdateField).toHaveBeenCalledWith(2, 0, { title: 'The Jetty' });
        onUpdateField.mockClear();
        type('  ');
        act(() => title.blur());
        expect(title.value).toBe('The Pier');
        // Escape gives the old name back and leaves the reader open.
        type('A slip');
        act(() => {
            title.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
            );
        });
        expect(reader()).not.toBeNull();
        expect(title.value).toBe('The Pier');
        expect(onUpdateField).not.toHaveBeenCalled();
        // Write leaves the field first: a press on a button does not on every phone.
        type('The Jetty');
        click(inReader('footer button'));
        expect(onUpdateField).toHaveBeenCalledWith(2, 0, { title: 'The Jetty' });
    });

    it('picks the scene type and edits the shift where they are read', () => {
        click(host.querySelector('h4 button'));
        click(inReader('[aria-label="Kind"] input:not(:checked)'));
        expect(onUpdateField).toHaveBeenCalledWith(2, 0, { scene_type: 'REACTIVE' });
        expect(inReader('[aria-label="Edit Before: Calm"]')).not.toBeNull();
        click(inReader('[aria-label="Edit After: Panic"]'));
        const after = inReader('input[aria-label="After"]') as HTMLInputElement;
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(after, 'Resolve, shaken');
            after.dispatchEvent(new Event('input', { bubbles: true }));
        });
        act(() => {
            after.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        });
        expect(onUpdateField).toHaveBeenLastCalledWith(2, 0, {
            value_shift: { start_state: 'Calm', end_state: 'Resolve, shaken' }
        });
    });

    it('stays open while its own controls are used, and edits the scene it shows', () => {
        click(host.querySelector('h4 button'));
        openEditModal.mockClear();
        click(inReader('[title="Edit Turning point"]'));
        expect(reader()).not.toBeNull();
        const [title, value, save] = openEditModal.mock.calls[0];
        expect([title, value]).toEqual(['Scene 1.1 Turning point', 'She lets go of the rail.']);
        save('She jumps.');
        expect(onUpdateField).toHaveBeenCalledWith(2, 0, { the_hinge_moment: 'She jumps.' });

        // The next scene is read and edited in place, without going back to the list.
        click(inReader('[aria-label="Next scene"]'));
        expect(reader()?.getAttribute('aria-label')).toBe('The Vault');
        expect((inReader('[aria-label="Next scene"]') as HTMLButtonElement).disabled).toBe(true);
        click(inReader('[title="Edit Goal"]'));
        openEditModal.mock.calls[1][2]('Open the vault.');
        expect(onUpdateField).toHaveBeenLastCalledWith(2, 1, {
            objective: 'Open the vault.',
            goal: 'Open the vault.'
        });
    });

    it('opens the Writer on the scene being read and closes on Escape', () => {
        click(host.querySelector('h4 button'));
        click(inReader('[aria-label="Next scene"]'));
        click(inReader('footer button'));
        expect(setSelectedScene).toHaveBeenCalledWith(1);
        expect(setView).toHaveBeenCalledWith('writer');

        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        });
        expect(reader()).toBeNull();
    });
});
