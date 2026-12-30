import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
    commitCustodyTransfer,
    commitSlotUpdate,
    createEmptyUnifiedMemory,
    resolveOrCreateEntity
} from '@/domain/memory';
import type { EntityCandidateInput, TrackedEntity, UnifiedStoryMemory } from '@/types';
import { StoryNow } from '@/views/lore/StoryNow';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mustCreate(memory: UnifiedStoryMemory, candidate: EntityCandidateInput, coord: string): TrackedEntity {
    const res = resolveOrCreateEntity(memory, candidate, coord);
    if (!res.entity) throw new Error(`Failed to create entity: ${candidate.canonical_name}`);
    return res.entity;
}

describe('memory health and embedding warning UI', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
    });

    it('settles a place without a parent and a thing marked as carried with one press each', () => {
        let mem: UnifiedStoryMemory = createEmptyUnifiedMemory();
        mem.world_clock = { story_day: 6, last_coord: '2.1' };
        const house = mustCreate(mem, { canonical_name: 'Cedar Manor', primitive: 'place' }, '0.0');
        const room = mustCreate(mem, { canonical_name: 'Hallway at Cedar Manor', primitive: 'place' }, '1.1');
        const coin = mustCreate(mem, { canonical_name: 'Gold Coin', primitive: 'object' }, '1.1');
        commitCustodyTransfer(mem, { object_id: coin.id, to_holder_id: room.id }, '1.1');
        commitSlotUpdate(mem, { entity_id: coin.id, slot_key: 'custody_state', value: 'carried' }, '1.1', 1);

        const onUpdate = (mutate: (next: UnifiedStoryMemory) => void) => {
            const clone = JSON.parse(JSON.stringify(mem)) as UnifiedStoryMemory;
            mutate(clone);
            mem = clone;
        };
        const rerender = () =>
            act(() => {
                root.render(<StoryNow memory={mem} isInspectorMode={false} changeMemory={onUpdate} />);
            });
        const findBtn = (label: string) =>
            Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes(label));

        rerender();
        expect(container.textContent).toContain('Hallway at Cedar Manor is not listed inside Cedar Manor.');
        expect(container.textContent).toContain('Gold Coin is marked as carried, but its place is Hallway at Cedar Manor.');
        act(() => findBtn('Put it inside')?.click());
        expect(mem.entities[room.id].parent_place_id).toBe(house.id);

        rerender();
        act(() => findBtn('Mark as stored')?.click());
        expect(
            mem.state_slots.find(
                (s) => s.entity_id === coin.id && s.slot_key === 'custody_state' && s.valid_until_coord === null
            )?.value
        ).toBe('stored');

        rerender();
        expect(findBtn('Mark as stored')).toBeUndefined();
        expect(container.textContent).toContain('Stored at Hallway at Cedar Manor');
    });

    it('tells only what differs and still holds, and lists the rest on request', () => {
        const mem = createEmptyUnifiedMemory();
        mem.world_clock = { story_day: 6, last_coord: '2.1' };
        const mill = mustCreate(mem, { canonical_name: 'The mill', primitive: 'place' }, '1.1');
        const door = mustCreate(mem, { canonical_name: 'Cellar door', primitive: 'connector' }, '1.1');
        const cup = mustCreate(mem, { canonical_name: 'The cup', primitive: 'object' }, '1.1');
        commitSlotUpdate(mem, { entity_id: mill.id, slot_key: 'ambient_condition', value: 'dark' }, '1.1', 1);
        commitSlotUpdate(mem, { entity_id: door.id, slot_key: 'passability', value: 'destroyed' }, '1.1', 1);
        commitSlotUpdate(mem, { entity_id: cup.id, slot_key: 'condition', value: 'intact' }, '1.1', 1);
        act(() => root.render(<StoryNow memory={mem} isInspectorMode={false} changeMemory={vi.fn()} />));
        expect(container.textContent).toContain('Cellar doorDestroyed');
        expect(container.textContent).not.toMatch(/Dark|The mill|The cup/);

        act(() => container.querySelector('button')?.click());
        expect(container.textContent).toContain('The mill');
        expect(container.textContent).toContain('The cup');
        expect(container.textContent).not.toMatch(/Dark|Intact/);
    });
});
