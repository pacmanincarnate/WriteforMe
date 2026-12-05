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
        expect(sceneReaderParts(PIER).map((p) => p.id)).toEqual([
            'scene_events',
            'objective',
            'the_hinge_moment'
        ]);
        expect(sceneReaderParts(VAULT)).toEqual([]);
        expect(sceneReaderParts(VAULT, true).map((p) => p.id)).toEqual([
            'scene_events',
            'objective',
            'surface_activity',
            'the_hinge_moment',
            'transition_jump'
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
                    variant="structure"
                    scene={PIER}
                    siblings={[PIER, VAULT]}
                    sceneIdx={0}
                    seqIdx={2}
                    sequence={{ number: 1 }}
                    getModeIcon={() => 'feather'}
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
        click(host.querySelector('[title="Delete Scene"]'));
        expect(handleDeleteScene).toHaveBeenCalledWith(2, 0);
        click(host.querySelector('[title="Edit Objective"]'));
        expect(reader()).toBeNull();

        click(host.querySelector('p'));
        expect(reader()?.getAttribute('aria-label')).toBe('The Pier');
        expect(reader()?.textContent).toContain('She lets go of the rail.');

        // Tab does not leave the dialog for the page behind it.
        const stops = reader()!.querySelectorAll<HTMLElement>('button:not(:disabled), select');
        const last = stops[stops.length - 1];
        last.focus();
        act(() => {
            last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
        });
        expect(document.activeElement).toBe(stops[0]);
    });

    it('picks the scene type and edits the shift where they are read', () => {
        click(host.querySelector('h4 button'));
        const reactive = Array.from(reader()!.querySelectorAll('[role="radio"]')).find(
            (el) => el.getAttribute('aria-checked') === 'false'
        );
        click(reactive);
        expect(onUpdateField).toHaveBeenCalledWith(2, 0, { scene_type: 'REACTIVE' });
        expect(inReader('[aria-label^="Edit Shift"]')?.textContent).toBe('Calm ➔ Panic');
    });

    it('stays open while its own controls are used, and edits the scene it shows', () => {
        click(host.querySelector('h4 button'));
        openEditModal.mockClear();
        click(inReader('[title="Edit Hinge Moment"]'));
        expect(reader()).not.toBeNull();
        const [title, value, save] = openEditModal.mock.calls[0];
        expect([title, value]).toEqual(['Scene 1.1 Hinge Moment', 'She lets go of the rail.']);
        save('She jumps.');
        expect(onUpdateField).toHaveBeenCalledWith(2, 0, { the_hinge_moment: 'She jumps.' });

        // The next scene is read and edited in place, without going back to the list.
        click(inReader('[aria-label="Next scene"]'));
        expect(reader()?.getAttribute('aria-label')).toBe('The Vault');
        expect((inReader('[aria-label="Next scene"]') as HTMLButtonElement).disabled).toBe(true);
        click(inReader('[title="Edit Objective"]'));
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
