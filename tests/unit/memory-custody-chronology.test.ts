import { describe, expect, it } from 'vitest';
import { ENTITY_SLOT_SPECS, PREMISE_GENRES, WORLD_SINGLETON_ID } from '@/config';
import { removeCastTimelineEntriesAtCoord, upsertCastTimelineEntry } from '@/domain/cast';
import {
    cloneUnifiedMemory,
    commitCustodyTransfer,
    commitPinnedFlag,
    commitSlotUpdate,
    compactMemoryHistory,
    createEmptyUnifiedMemory,
    detectChronologyConflicts,
    ensureCharacterRefEntity,
    extractChronologySignals,
    filterRegistryForGenres,
    filterRegistryForStory,
    formatActiveRegistryForPrompt,
    getStoryDayAtCoord,
    inferCanonChronology,
    linkTextToEntityIds,
    nextSeasonForDayDelta,
    parseTransition,
    queryCustodyHolderAt,
    rebuildAttachedToHeads,
    relinkWorldOnlyCanonEntries,
    resolveOrCreateEntity,
    rollbackMemoryForSingleScene,
    sanitizeSelectedSlotKeys,
    shiftMemoryCoordsAfterSceneDelete,
    sortHistoryCanonChronologically
} from '@/domain/memory';
import { assembleSceneMemoryContext } from '@/pipeline/sceneMemoryAssembly';
import { finalizeInitStoryWorld } from '@/pipeline/initStoryWorldAndMemory';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import type { CanonEntry, UnifiedStoryMemory } from '@/types/memory';

describe('bi-temporal custody, aliases, rollback, and coordinate shift', () => {
    it('transfers object custody with cycle guard, flashback query, and rollback reversion', () => {
        const memory = createEmptyUnifiedMemory();
        const alice = ensureCharacterRefEntity(memory, { id: 'c1', name: 'Alice' }, '0.0');
        const bob = ensureCharacterRefEntity(memory, { id: 'c2', name: 'Bob' }, '0.0');
        const bag = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'container', canonical_name: 'Leather Satchel', attached_to: alice.id },
            '1.1'
        );
        const key = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'key_item', canonical_name: 'Brass Key', attached_to: bag.id! },
            '1.1'
        );

        // Cycle rejected: putting the satchel inside the key it contains
        const cycle = commitCustodyTransfer(memory, { object_id: bag.id!, to_holder_id: key.id! }, '1.2');
        expect(cycle.ok).toBe(false);
        expect(cycle.reason).toContain('cycle');

        // Transfer key from bag -> bob at 1.2
        const move = commitCustodyTransfer(
            memory,
            { object_id: key.id!, to_holder_id: bob.id, quote_evidence: 'Alice pressed the key into Bob’s palm.' },
            '1.2'
        );
        expect(move.ok).toBe(true);
        expect(memory.entities[key.id!].attached_to).toBe(bob.id);
        expect(queryCustodyHolderAt(memory, key.id!, '1.1')).toBe(bag.id);
        expect(queryCustodyHolderAt(memory, key.id!, '1.2')).toBe(bob.id);

        // Add alias at 1.2 with provenance record
        memory.entities[key.id!].aliases.push('Gate Key');
        memory.alias_records = [{ id: 'al_1', entity_id: key.id!, alias: 'Gate Key', created_coord: '1.2' }];

        // Single-scene rollback at 1.2 reverts transfer and alias cleanly
        rollbackMemoryForSingleScene({ memory }, '1.2');
        expect(memory.entities[key.id!].attached_to).toBe(bag.id);
        expect(memory.entities[key.id!].aliases).not.toContain('Gate Key');

        // Re-commit at 1.2 and verify rebuildAttachedToHeads matches open span
        commitCustodyTransfer(memory, { object_id: key.id!, to_holder_id: bob.id }, '1.2');
        memory.entities[key.id!].attached_to = alice.id;
        rebuildAttachedToHeads(memory);
        expect(memory.entities[key.id!].attached_to).toBe(bob.id);
    });

    it('drops a deleted middle scene and shifts later coordinates down within the sequence', () => {
        const memory = createEmptyUnifiedMemory();
        const alice = ensureCharacterRefEntity(memory, { id: 'c1', name: 'Alice' }, '0.0');
        const place = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'building', canonical_name: 'Old Pier' },
            '1.1'
        );
        commitSlotUpdate(memory, { entity_id: place.id!, slot_key: 'access_state', value: 'restricted' }, '1.1', 0);
        commitSlotUpdate(memory, { entity_id: place.id!, slot_key: 'access_state', value: 'locked' }, '1.2', 1);
        commitSlotUpdate(memory, { entity_id: place.id!, slot_key: 'access_state', value: 'sealed' }, '1.3', 2);
        commitPinnedFlag(memory, { entity_id: alice.id, statement: 'Deleted oath' }, '1.2');
        commitPinnedFlag(memory, { entity_id: alice.id, statement: 'Surviving oath' }, '1.3');
        memory.scene_handoffs.push(
            { coord: '1.2', story_day: 1, bullets: ['Gone'] },
            { coord: '1.3', story_day: 2, bullets: ['Kept'] }
        );
        const story: {
            sequences: Array<{ number: number; title: string }>;
            memory: typeof memory;
            epistemic_graph: {
                holds_belief_edges: Array<{
                    holder_id: string;
                    proposition_id: string;
                    acquired_at_scene: string;
                    invalidated_at_scene: string | null;
                }>;
                [key: string]: unknown;
            };
        } = {
            sequences: [{ number: 1, title: 'Sequence 1' }],
            memory,
            epistemic_graph: {
                holds_belief_edges: [
                    { holder_id: alice.id, proposition_id: 'p1', acquired_at_scene: '1.3', invalidated_at_scene: null }
                ]
            }
        };

        shiftMemoryCoordsAfterSceneDelete(story, 0, 1); // delete scene 1.2

        expect(memory.pinned_flags.map((f) => `${f.created_coord}:${f.statement}`)).toEqual(['1.2:Surviving oath']);
        expect(memory.scene_handoffs).toEqual([{ coord: '1.2', story_day: 2, bullets: ['Kept'] }]);
        expect(memory.state_slots.some((s) => s.value === 'sealed' && s.created_coord === '1.2')).toBe(true);
        expect(memory.state_slots.some((s) => s.value === 'locked')).toBe(false);
        expect(story.epistemic_graph.holds_belief_edges[0].acquired_at_scene).toBe('1.2');
        expect(memory.world_clock).toEqual({ story_day: 2, last_coord: '1.2' });
    });

    it('removes only the rewritten scene entry in removeCastTimelineEntriesAtCoord', () => {
        let details = upsertCastTimelineEntry({ history: 'Born in Vey.', story_events: '' }, 'story_events', '1.1', 'Arrived at the pier.', 'archivist');
        details = upsertCastTimelineEntry(details, 'story_events', '1.2', 'Old draft event.', 'archivist');
        details = upsertCastTimelineEntry(details, 'story_events', '1.3', 'Escaped by boat.', 'archivist');

        const cleaned = removeCastTimelineEntriesAtCoord({ name: 'Alice', details }, '1.2');
        const coords = cleaned.details?.story_event_entries?.map((e) => e.coord);
        expect(coords).toEqual(['1.1', '1.3']);
        expect(cleaned.details?.story_events).not.toContain('Old draft event.');
        expect(cleaned.details?.story_events).toContain('Escaped by boat.');
    });
});

describe('chronology, entity linker, clock extensions, registry, and compaction', () => {
    it('extracts chronology signals, sorts history canon, and detects numeric date conflicts', () => {
        expect(extractChronologySignals('The harbor burned 40 years ago in 1842.')).toEqual({
            yearsAgo: 40,
            calendarYear: 1842,
            dateLabel: '40 years ago'
        });

        const existing: CanonEntry[] = [
            {
                id: 'h_old',
                topic: 'Great Harbor Fire',
                statement: 'The Great Harbor Fire destroyed the docks 40 years ago.',
                entity_ids: [WORLD_SINGLETON_ID],
                category: 'history',
                scope: 'global',
                authority: 'user_canon',
                salience: 0.9,
                created_coord: '0.0',
                status: 'active',
                chronology: inferCanonChronology('The Great Harbor Fire destroyed the docks 40 years ago.')
            },
            {
                id: 'h_recent',
                topic: 'New Bridge Charter',
                statement: 'The New Bridge Charter passed 5 years ago.',
                entity_ids: [WORLD_SINGLETON_ID],
                category: 'history',
                scope: 'global',
                authority: 'user_canon',
                salience: 0.7,
                created_coord: '0.0',
                status: 'active',
                chronology: inferCanonChronology('The New Bridge Charter passed 5 years ago.')
            }
        ];

        expect(sortHistoryCanonChronologically(existing).map((e) => e.id)).toEqual(['h_old', 'h_recent']);
        const conflict = detectChronologyConflicts(
            { topic: 'Harbor Fire', statement: 'The Great Harbor Fire happened 20 years ago.' },
            existing
        );
        expect(conflict.conflict).toBe(true);
        expect(conflict.existing?.id).toBe('h_old');
    });

    it('auto-links canon entries to live non-world entities via entityLinker', () => {
        const memory = createEmptyUnifiedMemory();
        const pier = resolveOrCreateEntity(memory, { primitive: 'place', subtype: 'site', canonical_name: 'Saltgate' }, '0.0');
        memory.canon_entries.push({
            id: 'c1',
            topic: 'Toll Rule',
            statement: 'Every vessel crossing Saltgate pays the iron tariff.',
            entity_ids: [WORLD_SINGLETON_ID],
            category: 'world_rule',
            scope: 'global',
            authority: 'user_canon',
            salience: 0.8,
            created_coord: '0.0',
            status: 'active'
        });

        expect(linkTextToEntityIds(memory, 'No boats leave Saltgate after dark.')).toEqual([pier.id]);
        expect(relinkWorldOnlyCanonEntries(memory)).toBe(1);
        expect(memory.canon_entries[0].entity_ids).toEqual([pier.id]);
    });

    it('supports extended clock rules, historical getStoryDayAtCoord, and season progression', () => {
        expect(parseTransition('A fortnight later')).toMatchObject({ dayDelta: 14, isContinuous: false });
        expect(parseTransition('The following Friday')).toMatchObject({ dayDelta: 3, isContinuous: false });
        expect(parseTransition('After breakfast')).toMatchObject({ dayDelta: 0, isContinuous: false });
        expect(parseTransition('Skipping ahead to winter')).toMatchObject({ dayDelta: 90, isContinuous: false });
        expect(nextSeasonForDayDelta('spring', 90)).toBe('summer');
        expect(nextSeasonForDayDelta('winter', 180)).toBe('summer');

        const memory = createEmptyUnifiedMemory();
        memory.scene_handoffs.push(
            { coord: '1.1', story_day: 0, bullets: ['Start'] },
            { coord: '1.2', story_day: 3, bullets: ['Day three'] },
            { coord: '2.1', story_day: 12, bullets: ['Day twelve'] }
        );
        memory.world_clock = { story_day: 12, last_coord: '2.1' };
        expect(getStoryDayAtCoord(memory, '1.2')).toBe(0);
        expect(getStoryDayAtCoord(memory, '1.3')).toBe(3);
    });

    it('prints subtype constraints, honors selected_slot_keys, fixes custody_state default, and covers all 14 premise genres', () => {
        const custodySpec = ENTITY_SLOT_SPECS.find((s) => s.slot_key === 'custody_state');
        expect(custodySpec?.default_value).toBe('untracked');

        const scifiPrompt = formatActiveRegistryForPrompt(filterRegistryForGenres('Science Fiction'));
        expect(scifiPrompt).toContain('[only: vessel, door, route]');

        const romanceSlots = filterRegistryForGenres('Romance').slots.map((s) => s.slot_key);
        expect(romanceSlots).toEqual(expect.arrayContaining(['privacy_state', 'commitment_status']));

        // Every canonical premise genre matches at least one genre extension beyond universal slots.
        for (const [genreName] of PREMISE_GENRES) {
            const matched = filterRegistryForGenres(genreName).slots.some((s) => Boolean(s.genres?.length));
            expect(matched, `Expected genre slots for ${genreName}`).toBe(true);
        }

        const customKeys = sanitizeSelectedSlotKeys(['season', 'privacy_state', 'not_a_real_slot']);
        expect(customKeys).toEqual(['season', 'privacy_state']);
        const filtered = filterRegistryForStory('Romance', customKeys);
        expect(filtered.slots.map((s) => s.slot_key)).toEqual(['season', 'privacy_state']);
    });

    it('clones cleanly and compacts only closed records outside the recent rollback window', () => {
        const memory = createEmptyUnifiedMemory();
        const place = resolveOrCreateEntity(memory, { primitive: 'place', subtype: 'site', canonical_name: 'Beacon' }, '0.0');
        memory.world_clock = { story_day: 50, last_coord: '5.1' };
        for (let i = 0; i < 6; i++) {
            commitSlotUpdate(memory, { entity_id: place.id!, slot_key: 'ambient_condition', value: i % 2 === 0 ? 'dark' : 'cold' }, `1.${i + 1}`, i);
        }
        commitPinnedFlag(memory, { entity_id: place.id!, statement: 'Forever flag' }, '1.1');
        memory.scene_handoffs.push(
            { coord: '1.1', story_day: 0, bullets: ['Old'] },
            { coord: '4.1', story_day: 40, bullets: ['Recent'] }
        );

        const cloned = cloneUnifiedMemory(memory);
        cloned.state_slots[0].value = 'smoky';
        expect(memory.state_slots[0].value).not.toBe('smoky');

        const res = compactMemoryHistory(memory, {}, { minClosedRecords: 3, keepRecentSequences: 2 });
        expect(res.compacted).toBe(true);
        expect(res.removedSlots).toBeGreaterThan(0);
        expect(res.removedHandoffs).toBe(1);
        expect(memory.scene_handoffs.map((h) => h.coord)).toEqual(['4.1']);
        expect(memory.pinned_flags).toHaveLength(1);
        expect(memory.state_slots.some((s) => s.valid_until_coord === null)).toBe(true);
    });

    it('skips no-op self-transfers, rejects non-place parent_place_id/connects_place_ids, and parses bridge continuations', () => {
        const memory = createEmptyUnifiedMemory();
        const alice = ensureCharacterRefEntity(memory, { id: 'c1', name: 'Alice' }, '0.0');
        const pier = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: 'East Pier' },
            '0.0'
        );
        const lamp = resolveOrCreateEntity(
            memory,
            {
                primitive: 'object',
                subtype: 'tool',
                canonical_name: 'Storm Lamp',
                parent_place_id: alice.id,
                connects_place_ids: [alice.id, pier.id!],
                attached_to: alice.id
            },
            '1.1'
        );
        expect(lamp.entity?.parent_place_id).toBeNull();
        expect(lamp.entity?.connects_place_ids).toEqual([pier.id]);

        // Self-transfer when object is already attached to Alice records nothing
        const selfMove = commitCustodyTransfer(memory, { object_id: lamp.id!, to_holder_id: alice.id }, '1.1');
        expect(selfMove.ok).toBe(true);
        expect(selfMove.record).toBeUndefined();
        expect(memory.custody_transfers ?? []).toHaveLength(0);

        // Bridge phrasing triggers continuous handoff continuity
        expect(parseTransition('Immediate continuation of the live call — phone still at his ear.')).toMatchObject({
            dayDelta: 0,
            isContinuous: true,
            timelineMode: 'linear'
        });
        expect(parseTransition('Same breath, door swinging wide.')).toMatchObject({ isContinuous: true });
        expect(parseTransition('Picks up right where the hallway went quiet.')).toMatchObject({ isContinuous: true });
    });

    it('keeps previous-scene handoff bullets for inserted bridge scenes and seeds initialPlaces in initStoryWorld', async () => {
        const memory = createEmptyUnifiedMemory();
        memory.scene_handoffs.push({ coord: '1.4', story_day: 0, bullets: ['Phone line is still open.'] });
        const bridgeCtx = {
            getEmbeddingService: () => null,
            getVectorStore: () => null
        } as unknown as PipelineRuntimeContext;
        const storyForBridge: PipelineStory = {
            id: 's_bridge',
            cast: [],
            memory,
            sequences: [{ number: 1, title: 'Seq 1' }],
            scenes: {
                '0': [
                    { number: '1.4', title: 'Prior' },
                    { number: '1.5', title: 'Walk', is_bridge_scene: true }
                ]
            }
        };
        const priorScene = { number: '1.4', title: 'Prior' } as never;
        const assembledEmpty = await assembleSceneMemoryContext({
            ctx: bridgeCtx,
            story: storyForBridge,
            scene: { number: '1.5', title: 'Walk', is_bridge_scene: true } as never,
            sequenceData: { number: 1, title: 'Seq 1' },
            previousScene: priorScene,
            seqIdx: 0,
            sceneIdx: 4
        });
        expect(assembledEmpty.pull.handoffBullets).toEqual(['Phone line is still open.']);

        const assembledCue = await assembleSceneMemoryContext({
            ctx: bridgeCtx,
            story: storyForBridge,
            scene: {
                number: '1.5',
                title: 'Walk',
                is_bridge_scene: true,
                transition_jump: 'Immediate continuation of the live call'
            } as never,
            sequenceData: { number: 1, title: 'Seq 1' },
            previousScene: priorScene,
            seqIdx: 0,
            sceneIdx: 4
        });
        expect(assembledCue.pull.handoffBullets).toEqual(['Phone line is still open.']);

        let saved: PipelineStory | null = null;
        const initCtx = {
            getStory: () => ({ id: 's_init' }),
            updateStoryById: async (_id: string, fn: (prev: PipelineStory) => PipelineStory) => {
                saved = fn({ id: 's_init', cast: [], lore: [] });
                return saved;
            },
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            setWorldPrimer: () => {},
            showToast: () => {}
        } as unknown as PipelineRuntimeContext;
        const finalStory = await finalizeInitStoryWorld({
            ctx: initCtx,
            activeStoryId: 's_init',
            initialStoryState: { id: 's_init' },
            isAutopilot: true,
            storyArcGenerated: true,
            statusQuo: 'Darren lives at 14 Kestrel Court and inspects permits on Delaney Street.',
            primer: null,
            uploadedLoreChunks: [],
            carriedSeriesLore: [],
            startingCast: [],
            relationships: {},
            initialPlaces: ['14 Kestrel Court', 'Building and Permits Office']
        });
        const finalMem = finalStory.memory as UnifiedStoryMemory;
        expect(finalMem.entities['place_14_kestrel_court']?.primitive).toBe('place');
        expect(finalMem.entities['place_building_and_permits_office']?.primitive).toBe('place');
        expect(finalMem.canon_entries[0].entity_ids).toContain('place_14_kestrel_court');
    });
});
