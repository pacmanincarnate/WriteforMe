import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
    commitCustodyTransfer,
    commitPinnedFlag,
    commitSlotUpdate,
    createEmptyUnifiedMemory,
    resolveOrCreateEntity
} from '@/domain/memory';
import type { EntityCandidateInput, TrackedEntity, UnifiedStoryMemory } from '@/types';
import { MemoryHealthStrip } from '@/views/dashboard/MemoryHealthStrip';
import { SettingsModelsRoleRouting } from '@/views/settings/SettingsModelsRoleRouting';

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

    it('applies one-click orphan parent, custody slot, and overdue flag repairs in MemoryHealthStrip', () => {
        let mem: UnifiedStoryMemory = createEmptyUnifiedMemory();
        mem.world_clock = { story_day: 6, last_coord: '2.1' };
        const house = mustCreate(mem, { canonical_name: 'Cedar Manor', primitive: 'place' }, '0.0');
        const room = mustCreate(mem, { canonical_name: 'Hallway at Cedar Manor', primitive: 'place' }, '1.1');
        const coin = mustCreate(mem, { canonical_name: 'Gold Coin', primitive: 'object' }, '1.1');
        commitCustodyTransfer(mem, { object_id: coin.id, to_holder_id: room.id }, '1.1');
        commitSlotUpdate(mem, { entity_id: coin.id, slot_key: 'custody_state', value: 'carried' }, '1.1', 1);
        const flag = commitPinnedFlag(
            mem,
            { entity_id: house.id, statement: 'Settle debt', flag_kind: 'deadline', due_day: 2 },
            '1.1'
        );
        expect(flag).not.toBeNull();

        const onUpdate = (mutate: (next: UnifiedStoryMemory) => void) => {
            const clone = JSON.parse(JSON.stringify(mem)) as UnifiedStoryMemory;
            mutate(clone);
            mem = clone;
        };
        const rerender = () =>
            act(() => {
                root.render(<MemoryHealthStrip memory={mem} onUpdateMemory={onUpdate} />);
            });
        const findBtn = (label: string) =>
            Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes(label));

        rerender();
        act(() => findBtn('Link parent')?.click());
        expect(mem.entities[room.id].parent_place_id).toBe(house.id);

        rerender();
        act(() => findBtn('Set stored')?.click());
        expect(
            mem.state_slots.find(
                (s) => s.entity_id === coin.id && s.slot_key === 'custody_state' && s.valid_until_coord === null
            )?.value
        ).toBe('stored');

        rerender();
        act(() => findBtn('Resolve')?.click());
        expect(mem.pinned_flags.find((f) => f.id === flag!.id)?.resolved_at_coord).toBe('2.1');
    });

    it('shows missing embedding key warning badge and alert inside SettingsModelsRoleRouting', () => {
        const noop = vi.fn();
        act(() => {
            root.render(
                <SettingsModelsRoleRouting
                    koboldUrl=""
                    koboldModel=""
                    koboldStatus="offline"
                    koboldError={null}
                    koboldLoadedModel=""
                    savedModels={[]}
                    saveModel={noop}
                    deleteModel={noop}
                    showAdvancedModelRouting={true}
                    setShowAdvancedModelRouting={noop}
                    reviewProvider=""
                    setReviewProvider={noop}
                    reviewModel=""
                    setReviewModel={noop}
                    reviewModelSearchQuery=""
                    setReviewModelSearchQuery={noop}
                    isSearchingReviewModels={false}
                    reviewSearchResults={[]}
                    isReviewModelDropdownOpen={false}
                    setIsReviewModelDropdownOpen={noop}
                    proseProvider=""
                    setProseProvider={noop}
                    proseModel=""
                    setProseModel={noop}
                    proseModelSearchQuery=""
                    setProseModelSearchQuery={noop}
                    isSearchingProseModels={false}
                    proseSearchResults={[]}
                    isProseModelDropdownOpen={false}
                    setIsProseModelDropdownOpen={noop}
                    handleCatalogRefresh={noop}
                    embeddingProvider="gemini"
                    setEmbeddingProvider={noop}
                    getEffectiveModelConfig={() => ({ provider: 'gemini', model: 'm' })}
                    effRevProv="gemini"
                    effPrsProv="gemini"
                    revBridge={{ name: 'Codex', cli: 'Codex', model: '', setModel: noop, models: [], status: {} }}
                    prsBridge={{ name: 'Codex', cli: 'Codex', model: '', setModel: noop, models: [], status: {} }}
                    hasMissingEmbeddingKey={true}
                />
            );
        });
        expect(container.textContent).toContain('Embeddings inactive');
        expect(container.querySelector('[role="alert"]')?.textContent).toContain('gemini');
    });
});
