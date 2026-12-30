import { describe, expect, it, vi } from 'vitest';
import {
    commitPinnedFlag,
    createEmptyUnifiedMemory,
    ensureCharacterRefEntity,
    inferCanonFacet,
    isStatusQuoTopic,
    normalizeFlagKey,
    resolveCanonSubjectAndFacet,
    resolveOrCreateEntity,
    splitStatusQuoChunksWithTopics,
    sweepDuplicateEntitiesAtSequenceBoundary
} from '@/domain/memory';
import { filterActLoreItems } from '@/domain/story/actPromptContext';
import { formatCanonForEmbedding } from '@/services/rag/canonEmbeddings';
import { runPostSceneMemoryUpdate } from '@/pipeline/postSceneCommit';
import { applyCanonConflictGate } from '@/pipeline/postSceneCanonGate';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import type { UnifiedStoryMemory } from '@/types';

describe('canon_entries facets, Status Quo chunk topics, and pinned_flags.flag_key', () => {
    it('splits multi-paragraph Status Quo blocks into unique concise topics with inferred closed facets', () => {
        const headingA = 'Anchor Rooms:\n' + 'The kitchen opens straight into the sunken family room and basement stairs with sightlines to the patio. '.repeat(4).trim();
        const headingB = 'Commute & Timing — ' + 'West Chester sits forty minutes down Route 3 from the house during evening traffic every weekday. '.repeat(4).trim();
        const plainC = 'Neighbors keep the alley light burning through dusk as an unspoken block tradition across Wickliffe. '.repeat(4).trim();
        const plainD = 'A second floor plan note covering the attic crawlspace, rear garage door, and colonial layout down the street. '.repeat(4).trim();

        const chunks = splitStatusQuoChunksWithTopics([headingA, headingB, plainC, plainD].join('\n\n'));
        expect(chunks).toHaveLength(4);
        expect(chunks[0].topic).toBe('Status Quo — Anchor Rooms');
        expect(chunks[0].facet).toBe('layout');
        expect(chunks[1].topic).toBe('Status Quo — Commute & Timing');
        expect(chunks[1].facet).toBe('commute');
        expect(chunks[2].facet).toBe('custom');
        expect(chunks[3].facet).toBe('layout');
        expect(new Set(chunks.map((c) => c.topic)).size).toBe(4);
        expect(chunks.every((c) => isStatusQuoTopic(c.topic))).toBe(true);

        // Single-chunk stays backward-compatible
        const single = splitStatusQuoChunksWithTopics('Small quiet coastal town.');
        expect(single).toHaveLength(1);
        expect(single[0].topic).toBe('Status Quo Setting');
        expect(filterActLoreItems([{ topic: 'Status Quo — Anchor Rooms' }, { topic: 'Harbor Guild' }])).toEqual([
            { topic: 'Harbor Guild' }
        ]);
    });

    it('infers facets, builds primary_entity_id::facet canon keys, and includes facets in embeddings', () => {
        const mem = createEmptyUnifiedMemory();
        const house = resolveOrCreateEntity(
            mem,
            { primitive: 'place', subtype: 'building', canonical_name: '62 Wickliffe Place' },
            '0.0'
        ).entity!;

        expect(inferCanonFacet({ category: 'world_rule', statement: 'Doors stay locked after 10 pm every night.' })).toBe('schedule');
        expect(inferCanonFacet({ category: 'history', statement: 'Built in 1924 after the rail fire.' })).toBe('origin');
        expect(inferCanonFacet({ category: 'entity_trait', statement: 'Engraved with initials.' })).toBe('item_trait');

        const resolved = resolveCanonSubjectAndFacet(mem, {
            entity_ids: ['world_main', house.id],
            category: 'culture',
            topic: 'Night Lock Habit',
            statement: 'Residents always lock the side latch before going upstairs.'
        });
        expect(resolved.primaryEntityId).toBe(house.id);
        expect(resolved.facet).toBe('routine');
        expect(resolved.canonKey).toBe(`${house.id}::routine`);

        const embText = formatCanonForEmbedding(
            { category: 'culture', entity_ids: [house.id], topic: 'Night Lock Habit', statement: 'Locked nightly.', facet: 'routine' },
            mem.entities
        );
        expect(embText).toContain('culture:routine');
        expect(embText).toContain('62 Wickliffe Place');
    });

    it('detects same canon_key conflicts with lower Jaccard overlap when embeddings are off', async () => {
        const mem = createEmptyUnifiedMemory();
        const house = resolveOrCreateEntity(
            mem,
            { primitive: 'place', subtype: 'building', canonical_name: '62 Wickliffe Place' },
            '0.0'
        ).entity!;
        mem.canon_entries.push({
            id: 'canon_base',
            topic: 'Door Policy',
            statement: 'The Wickliffe garage side door is kept bolted every single evening without exception.',
            entity_ids: [house.id],
            primary_entity_id: house.id,
            facet: 'routine',
            canon_key: `${house.id}::routine`,
            category: 'culture',
            scope: 'local',
            authority: 'user_canon',
            salience: 0.9,
            created_coord: '0.0',
            valid_from_coord: '0.0',
            parent_canon_id: null,
            status: 'active'
        });

        const callAI = vi.fn(async () => JSON.stringify({ classification: 'CONTRADICTION' }));
        const ctx = {
            callAI,
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            showToast: vi.fn()
        } as unknown as PipelineRuntimeContext;

        const diagnostics: string[] = [];
        await applyCanonConflictGate({
            ctx,
            storyId: 's_gate',
            memory: mem,
            candidates: [
                {
                    category: 'culture',
                    topic: 'Open Side Door',
                    statement: 'Nobody bothers bolting the Wickliffe garage side door until midnight anymore.',
                    entity_ids: [house.id],
                    primary_entity_id: house.id,
                    facet: 'routine'
                }
            ],
            tempIdMap: new Map(),
            sceneCoord: '1.2',
            unrevealedSecrets: [],
            castNames: [],
            diagnostics
        });

        expect(callAI).toHaveBeenCalledTimes(1);
        expect(mem.canon_entries).toHaveLength(1);
        expect(diagnostics.some((d) => d.includes('Rejected contradicting emergent canon'))).toBe(true);
    });

    it('normalizes flag_key, supersedes paraphrased open flags via flag_key, and prints scoped keys to Archivist', async () => {
        const mem = createEmptyUnifiedMemory();
        const darren = ensureCharacterRefEntity(mem, { id: 'char_c_dyn_darren', name: 'Darren Williams' }, '0.0');
        const door = resolveOrCreateEntity(
            mem,
            { primitive: 'connector', subtype: 'door', canonical_name: 'Garage Side Door' },
            '1.0'
        ).entity!;

        expect(normalizeFlagKey(door.id, 'Left Open!')).toBe(`${door.id}::left_open`);
        expect(normalizeFlagKey(darren.id, 'char_c_dyn_darren::West Chester Drive')).toBe(`${darren.id}::west_chester_drive`);

        const oldFlag = commitPinnedFlag(
            mem,
            {
                entity_id: darren.id,
                flag_key: 'west_chester_drive',
                flag_kind: 'deadline',
                statement: 'Darren promised to leave for West Chester by 9 a.m. Tuesday.'
            },
            '1.0'
        )!;
        expect(oldFlag.flag_key).toBe(`${darren.id}::west_chester_drive`);

        const story: PipelineStory = {
            id: 's_flags',
            style: { genre: 'Thriller' },
            cast: [{ id: darren.id, name: 'Darren Williams', role: 'Protagonist', details: { history: '', story_events: '' } }],
            sequences: [{ number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: {
                '0': [
                    {
                        number: '1.2',
                        title: 'Kitchen',
                        setting: 'Garage Side Door',
                        pov_character: 'Darren Williams',
                        characters_present: ['Darren Williams']
                    }
                ]
            },
            prose: {
                '0-0': {
                    final: 'Darren pushed the West Chester client meeting back to Thursday afternoon while the garage latch hung crooked.'
                }
            },
            memory: mem
        };

        let worldPrompt = '';
        const ctx = {
            callAI: vi.fn(async (p: string, _s: string, _j: boolean, label: string) => {
                if (label === 'Archivist (1/2)') return JSON.stringify({ scene_synopsis: 'Schedule shifted.' });
                if (label === 'Archivist (2/2)') {
                    worldPrompt = p;
                    const darrenHandle = p.match(/-\s+(C\d+)\s+\[character_ref\/cast\]:\s+Darren Williams/)?.[1] || 'C1';
                    return JSON.stringify({
                        pinned_flag_creations: [
                            {
                                entity_id: darrenHandle,
                                flag_key: `${darrenHandle}::west_chester_drive`,
                                flag_kind: 'deadline',
                                statement: 'Client meeting postponed to Thursday afternoon.',
                                quote_evidence: 'meeting back to Thursday afternoon'
                            }
                        ]
                    });
                }
                return '{}';
            }),
            getSlopConfig: () => ({ enableSlopAudit: false }),
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            showToast: vi.fn(),
            logPipelineValidation: vi.fn()
        } as unknown as PipelineRuntimeContext;

        const updated = await runPostSceneMemoryUpdate(ctx, story, 0, 0);
        const afterMem = updated.memory as UnifiedStoryMemory;

        expect(worldPrompt).toMatch(/key=C\d+::west_chester_drive/);
        const flags = afterMem.pinned_flags;
        expect(flags).toHaveLength(2);
        const prev = flags.find((f) => f.id === oldFlag.id)!;
        const next = flags.find((f) => f.id !== oldFlag.id)!;
        expect(prev.resolved_at_coord).toBe('1.1');
        expect(next.resolved_at_coord).toBeNull();
        expect(next.flag_key).toBe(`${darren.id}::west_chester_drive`);
        expect(next.statement).toContain('Thursday afternoon');
    });

    it('repoints flag_key, primary_entity_id, and canon_key during sequence-boundary entity merge sweeps', () => {
        const mem = createEmptyUnifiedMemory();
        const a = resolveOrCreateEntity(
            mem,
            { primitive: 'place', subtype: 'room', canonical_name: 'master bedroom' },
            '1.1'
        ).entity!;
        const b = {
            id: 'place_master_bedroom_suite',
            primitive: 'place' as const,
            subtype: 'room',
            canonical_name: 'master bedroom suite',
            aliases: [],
            created_coord: '1.2',
            merged_into_id: null
        };
        mem.entities[b.id] = b;
        mem.pinned_flags.push({
            id: 'flag_a',
            entity_id: a.id,
            flag_key: `${a.id}::window_latch`,
            statement: 'Bedroom window latch cracked.',
            created_coord: '1.1',
            resolved_at_coord: null
        });
        mem.canon_entries.push({
            id: 'canon_a',
            topic: 'Master Suite Layout',
            statement: 'Faces east over the driveway.',
            entity_ids: [a.id],
            primary_entity_id: a.id,
            facet: 'layout',
            canon_key: `${a.id}::layout`,
            category: 'geography',
            scope: 'local',
            authority: 'user_canon',
            salience: 0.8,
            created_coord: '0.0',
            status: 'active'
        });

        const merges = sweepDuplicateEntitiesAtSequenceBoundary(mem);
        expect(merges).toEqual([{ mergedId: a.id, survivorId: b.id }]);
        expect(mem.pinned_flags[0].entity_id).toBe(b.id);
        expect(mem.pinned_flags[0].flag_key).toBe(`${b.id}::window_latch`);
        expect(mem.canon_entries[0].primary_entity_id).toBe(b.id);
        expect(mem.canon_entries[0].canon_key).toBe(`${b.id}::layout`);
    });
});
