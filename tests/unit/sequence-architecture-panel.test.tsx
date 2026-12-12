import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SequenceArchitecturePanel } from '@/components';
import type { StructureSequenceItem } from '@/views/structure/structureViewTypes';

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

describe('SequenceArchitecturePanel & StructureActSequenceList size budget', () => {
    it('renders populated sequence bridge fields, toggles collapse, and triggers inline edits', () => {
        const richSeq: StructureSequenceItem = {
            number: 1,
            title: 'Low Tide Watch',
            canonical_locations: ['Outer Breakwater', 'Lantern Shed'],
            opposition_move: 'Dov doubles the canal patrol.',
            thread_storylines: [
                {
                    thread_id: 'T1',
                    storyline_advancement: 'Mara checks Berth 4.',
                    weaving_interaction: 'Alerts Dov on T2.'
                }
            ],
            setups_and_payoffs: [
                {
                    kind: 'plant',
                    target_id: 'sec_1',
                    detail: 'Fresh paint on Buoy Seven.',
                    benign_cover: 'Routine upkeep.'
                }
            ],
            relationship_shifts: [
                {
                    from: 'Mara',
                    to: 'Dov',
                    target_dynamic: 'Wary pursuit',
                    catalyst: 'Chain cut'
                }
            ]
        };

        const onUpdateSequence = vi.fn();
        const openEditModal = vi.fn((_title, _init, onSave) => onSave('Port Warehouse\nCanal Gate'));

        const host = mount(
            <SequenceArchitecturePanel
                sequence={richSeq}
                seqNum={1}
                onUpdateSequence={onUpdateSequence}
                openEditModal={openEditModal}
            />
        );

        const toggleBtn = host.querySelector('button[aria-expanded]') as HTMLButtonElement;
        expect(toggleBtn).not.toBeNull();
        expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
        expect(host.textContent).toContain('(5 notes)');
        expect(host.textContent).not.toContain('Outer Breakwater');

        act(() => {
            toggleBtn.click();
        });
        expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
        expect(host.textContent).toContain('Outer Breakwater');
        expect(host.textContent).toContain('Dov doubles the canal patrol.');
        expect(host.textContent).toContain('Routine upkeep.');
        expect(host.textContent).toContain('Wary pursuit');

        const editButtons = host.querySelectorAll('button[title^="Edit "]');
        expect(editButtons.length).toBe(5);
        act(() => {
            (editButtons[0] as HTMLButtonElement).click();
        });
        expect(openEditModal).toHaveBeenCalled();
        expect(onUpdateSequence).toHaveBeenCalledWith({
            canonical_locations: ['Port Warehouse', 'Canal Gate']
        });
    });

    it('renders nothing for legacy sequences lacking bridge fields', () => {
        const legacySeq: StructureSequenceItem = {
            number: 1,
            title: 'Legacy Sequence',
            description: 'Legacy summary.'
        };
        const host = mount(
            <SequenceArchitecturePanel
                sequence={legacySeq}
                seqNum={1}
                onUpdateSequence={vi.fn()}
                openEditModal={vi.fn()}
            />
        );
        expect(host.textContent).toBe('');
        expect(host.textContent).not.toContain('undefined');
    });

    it('keeps StructureActSequenceList.tsx <= 435 lines', () => {
        const lines = fs
            .readFileSync(
                path.resolve(process.cwd(), 'src/views/structure/StructureActSequenceList.tsx'),
                'utf8'
            )
            .split('\n').length;
        expect(lines).toBeLessThanOrEqual(435);
    });
});
