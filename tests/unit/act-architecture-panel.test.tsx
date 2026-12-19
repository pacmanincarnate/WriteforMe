import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActArchitecturePanel } from '@/components';
import type { StructureActItem } from '@/views/structure/structureViewTypes';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function mount(element: React.ReactElement) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
        root!.render(element);
    });
    return container;
}

afterEach(() => {
    if (root) {
        act(() => {
            root!.unmount();
        });
    }
    container?.remove();
    root = null;
    container = null;
});

describe('ActArchitecturePanel & Structure view size budgets', () => {
    it('renders all populated per-act fields, toggles collapse, and triggers inline edits', () => {
        const richAct: StructureActItem = {
            number: 1,
            title: 'Act I: Low Tide',
            act_mandate: 'Establishes the harbor.',
            opposition_and_counterpressure: 'Dov seals the outer breakwater.',
            world_building_developments: 'Floodgate Guild curfew enforced.',
            knots: [
                {
                    threads_involved: 'T1, T2',
                    collision: 'Manifest theft alerts Dov.',
                    irreversible_cost: 'Safe dock lost.'
                }
            ],
            setups_and_payoffs: [
                {
                    kind: 'plant',
                    target_id: 'sec_1',
                    detail: 'Fresh paint on Buoy Seven.'
                }
            ],
            relationship_shifts: [
                {
                    from: 'Mara Vance',
                    to: 'Dov Kestrel',
                    target_dynamic: 'Open pursuit',
                    catalyst: 'Chain cut'
                }
            ],
            act_end_handoff: {
                point_of_no_return: 'Mara cuts the harbor chain.',
                thread_positions: [{ thread_id: 'T1', state: 'Alarm sounded' }]
            }
        };

        const onUpdateAct = vi.fn();
        const openEditModal = vi.fn((_title: string, _val: string, onSave: (val: string) => void) => {
            onSave('Updated opposition pressure.');
        });

        const host = mount(
            <ActArchitecturePanel
                act={richAct}
                actNum={1}
                onUpdateAct={onUpdateAct}
                openEditModal={openEditModal}
            />
        );

        expect(host.textContent).toContain('Act Blueprint');
        expect(host.textContent).toContain('Dov seals the outer breakwater.');
        expect(host.textContent).toContain('Floodgate Guild curfew enforced.');
        expect(host.textContent).toContain('Manifest theft alerts Dov.');
        expect(host.textContent).toContain('Fresh paint on Buoy Seven.');
        expect(host.textContent).toContain('Mara Vance');
        expect(host.textContent).toContain('Mara cuts the harbor chain.');
        expect(host.textContent).toContain('Alarm sounded');

        const toggleBtn = host.querySelector('button[aria-expanded]') as HTMLButtonElement;
        expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
        act(() => {
            toggleBtn.click();
        });
        expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
        expect(host.textContent).not.toContain('Dov seals the outer breakwater.');

        act(() => {
            toggleBtn.click();
        });
        const editButtons = host.querySelectorAll('button[title^="Edit "]');
        expect(editButtons.length).toBeGreaterThan(0);
        act(() => {
            (editButtons[0] as HTMLButtonElement).click();
        });
        expect(openEditModal).toHaveBeenCalled();
        expect(onUpdateAct).toHaveBeenCalledWith({
            opposition_and_counterpressure: 'Updated opposition pressure.'
        });
    });

    it('renders nothing for a legacy act with only title and act_mandate', () => {
        const legacyAct: StructureActItem = {
            number: 1,
            title: 'Legacy Act',
            act_mandate: 'Legacy mandate only.'
        };
        const host = mount(
            <ActArchitecturePanel
                act={legacyAct}
                actNum={1}
                onUpdateAct={vi.fn()}
                openEditModal={vi.fn()}
            />
        );
        expect(host.textContent).toBe('');
        expect(host.textContent).not.toContain('undefined');
    });

    it('keeps StructureActSection.tsx <= 182 lines and DirectiveFieldsStructure.tsx <= 356 lines', () => {
        const secLines = fs
            .readFileSync(path.resolve(process.cwd(), 'src/views/structure/StructureActSection.tsx'), 'utf8')
            .split('\n').length;
        const dirLines = fs
            .readFileSync(path.resolve(process.cwd(), 'src/views/directive/DirectiveFieldsStructure.tsx'), 'utf8')
            .split('\n').length;
        expect(secLines).toBeLessThanOrEqual(182);
        expect(dirLines).toBeLessThanOrEqual(356);
    });
});
