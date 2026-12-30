import { describe, expect, it } from 'vitest';
import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { parseSceneBlueprints } from '@/pipeline/sceneBlueprintParser';
import {
    assembleContextPacket,
    commitPinnedFlag,
    commitSlotUpdate,
    computeEffectiveStoryDay,
    createEmptyUnifiedMemory,
    ensureCharacterRefEntity,
    extractSceneTransitionText,
    filterRegistryForGenres,
    normalizeEntityName,
    parseTransition,
    queryActiveSlotsAt,
    resolveBlueprintEntities,
    resolveOrCreateEntity,
    runDeterministicPull,
    sweepDuplicateEntitiesAtSequenceBoundary,
    walkPlaceParentChain
} from '@/domain/memory';
import type { CanonEntry } from '@/types/memory';

describe('Phase 1 — Unified Memory Core', () => {
    it('parses transitions deterministically and falls back to opening_bridge', () => {
        expect(parseTransition('Moments later in the hallway')).toEqual({
            dayDelta: 0,
            isContinuous: true,
            timelineMode: 'linear'
        });
        expect(parseTransition('Three days later at dawn')).toEqual({
            dayDelta: 3,
            isContinuous: false,
            timelineMode: 'linear'
        });
        expect(parseTransition('Two weeks later')).toEqual({
            dayDelta: 14,
            isContinuous: false,
            timelineMode: 'linear'
        });
        expect(parseTransition('Later that evening')).toEqual({
            dayDelta: 0,
            isContinuous: false,
            timelineMode: 'linear'
        });
        expect(parseTransition('Meanwhile across town')).toEqual({
            dayDelta: 0,
            isContinuous: false,
            timelineMode: 'parallel'
        });
        expect(parseTransition('Two years earlier')).toEqual({
            dayDelta: -730,
            isContinuous: false,
            timelineMode: 'flashback'
        });
        expect(
            extractSceneTransitionText({
                opening_bridge: 'Immediately after the gunshot'
            })
        ).toBe('Immediately after the gunshot');

        const flashback = computeEffectiveStoryDay(10, parseTransition('Five days earlier'));
        expect(flashback).toEqual({
            effectiveStoryDay: 5,
            nextClockDay: 10,
            timelineMode: 'flashback'
        });
    });

    it('filters entity registry by genre tags', () => {
        const fantasy = filterRegistryForGenres('Urban Fantasy, Mystery');
        expect(fantasy.slots.some((s) => s.slot_key === 'ward_state')).toBe(true);
        expect(fantasy.slots.some((s) => s.slot_key === 'security_level')).toBe(true);
        expect(fantasy.slots.some((s) => s.slot_key === 'hull_integrity')).toBe(false);
    });

    it('enforces NORMAL_PRUNE, tiered TTL, time_immune values, and non-destructive flashback reads', () => {
        const memory = createEmptyUnifiedMemory();
        const alice = ensureCharacterRefEntity(memory, { id: 'c1', name: 'Alice' }, '0.0');
        const room = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'room', canonical_name: 'Study' },
            '1.1'
        ).entity!;

        // Default value pruned (`NORMAL_PRUNE`)
        const healthy = commitSlotUpdate(
            memory,
            { entity_id: alice.id, slot_key: 'injury_severity', value: 'healthy' },
            '1.1',
            0
        );
        expect(healthy?.hidden_from_context).toBe(true);
        expect(queryActiveSlotsAt(memory, [alice.id], 0, true, '1.1')).toEqual([]);

        // Tiered TTL: minor expires in 4 days
        const minor = commitSlotUpdate(
            memory,
            { entity_id: alice.id, slot_key: 'injury_severity', value: 'minor' },
            '1.2',
            2
        );
        expect(minor?.expires_at_day).toBe(6);
        expect(queryActiveSlotsAt(memory, [alice.id], 5, false, '1.3')).toHaveLength(1);
        expect(queryActiveSlotsAt(memory, [alice.id], 6, false, '1.4')).toEqual([]);
        // Record itself is NOT mutated by read-time expiration
        expect(minor?.valid_until_coord).toBeNull();

        // Time-immune value survives arbitrary time jumps
        const perm = commitSlotUpdate(
            memory,
            { entity_id: alice.id, slot_key: 'injury_severity', value: 'permanent_disability' },
            '1.5',
            10
        );
        expect(perm?.expires_at_day).toBeNull();
        expect(queryActiveSlotsAt(memory, [alice.id], 999, false, '2.1')).toHaveLength(1);
        // Flashback query at 1.3 still sees the historical minor injury!
        const flashbackSlots = queryActiveSlotsAt(memory, [alice.id], 3, false, '1.3');
        expect(flashbackSlots.map((s) => s.value)).toEqual(['minor']);

        // `expires_on_break` slot hides on scene break (non-continuous)
        commitSlotUpdate(
            memory,
            { entity_id: room.id, slot_key: 'ambient_condition', value: 'smoky' },
            '1.2',
            2
        );
        expect(queryActiveSlotsAt(memory, [room.id], 2, true, '1.3')).toHaveLength(1);
        expect(queryActiveSlotsAt(memory, [room.id], 2, false, '1.3')).toEqual([]);
    });

    it('walks nested place tree with cycle guard and pulls custody objects 1-hop deep', () => {
        const memory = createEmptyUnifiedMemory();
        const alice = ensureCharacterRefEntity(memory, { id: 'c1', name: 'Alice' }, '0.0');
        const city = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'settlement', canonical_name: 'Chicago' },
            '1.1'
        ).entity!;
        const condo = resolveOrCreateEntity(
            memory,
            {
                primitive: 'place',
                subtype: 'building',
                canonical_name: "George's Condo",
                parent_place_id: city.id
            },
            '1.1'
        ).entity!;
        const room = resolveOrCreateEntity(
            memory,
            {
                primitive: 'place',
                subtype: 'room',
                canonical_name: 'Living Room',
                parent_place_id: condo.id
            },
            '1.1'
        ).entity!;

        // Inject cycle to verify guard
        city.parent_place_id = room.id;
        const chain = walkPlaceParentChain(memory, room.id);
        expect(chain).toEqual([room.id, condo.id, city.id, WORLD_SINGLETON_ID]);
        city.parent_place_id = null;

        const bag = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'container', canonical_name: 'Satchel', attached_to: alice.id },
            '1.1'
        ).entity!;
        const key = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'key_item', canonical_name: 'Brass Key', attached_to: bag.id },
            '1.1'
        ).entity!;

        commitSlotUpdate(memory, { entity_id: city.id, slot_key: 'access_state', value: 'locked' }, '1.1', 0);
        commitPinnedFlag(memory, { entity_id: alice.id, statement: 'Active arrest warrant' }, '1.1');
        memory.scene_handoffs.push({ coord: '1.1', story_day: 0, bullets: ['Alice holds the satchel tight.'] });
        const userCanon: CanonEntry = {
            id: 'canon_1',
            statement: 'Chicago curfew begins at midnight.',
            entity_ids: [city.id],
            category: 'world_rule',
            scope: 'regional',
            authority: 'user_canon',
            salience: 0.9,
            created_coord: '0.0',
            status: 'active'
        };
        const proseCanon: CanonEntry = {
            id: 'canon_2',
            statement: 'Elevator hums loudly.',
            entity_ids: [condo.id],
            category: 'geography',
            scope: 'local',
            authority: 'prose_derived',
            salience: 0.5,
            created_coord: '1.1',
            status: 'active'
        };
        memory.canon_entries.push(proseCanon, userCanon);

        const resolved = resolveBlueprintEntities(
            memory,
            [{ id: 'c1', name: 'Alice' }],
            { title: 'Talk', setting: 'Living Room', pov_character: 'Alice' }
        );
        expect(resolved.settingId).toBe(room.id);

        const pull = runDeterministicPull(memory, resolved, {
            targetCoord: '1.2',
            effectiveStoryDay: 0,
            isContinuous: true,
            prevCoord: '1.1'
        });
        expect(pull.attachedObjectIds).toEqual(expect.arrayContaining([bag.id, key.id]));
        expect(pull.stateFacts.some((s) => s.entity_id === city.id && s.value === 'locked')).toBe(true);
        expect(pull.pinnedFlags).toHaveLength(1);
        expect(pull.handoffBullets).toEqual(['Alice holds the satchel tight.']);
        expect(pull.settingCanon[0].id).toBe('canon_1'); // user_canon prioritized
    });

    it('guards against possessive/head-noun collisions and sweeps sequence-boundary duplicates', () => {
        expect(normalizeEntityName("George's Condo").headNounKey).toBe('condo');
        expect(normalizeEntityName('The Condo').headNounKey).toBe('condo');

        const memory = createEmptyUnifiedMemory();
        const first = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'building', canonical_name: "George's Condo" },
            '1.1'
        );
        const dup = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'building', canonical_name: 'the condo' },
            '1.2'
        );
        expect(first.created).toBe(true);
        expect(dup.created).toBe(false);
        expect(dup.id).toBe(first.id);

        // Enforce per-scene cap
        const capped = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: 'Crowbar' },
            '1.2',
            { createdThisScene: 4, maxCreations: 4 }
        );
        expect(capped.created).toBe(false);
        expect(capped.id).toBeNull();

        // Manually inject duplicate place for sequence-boundary sweep
        memory.entities['place_dup'] = {
            id: 'place_dup',
            primitive: 'place',
            subtype: 'building',
            canonical_name: 'Condo',
            aliases: [],
            parent_place_id: null,
            created_coord: '1.3',
            merged_into_id: null
        };
        commitSlotUpdate(memory, { entity_id: 'place_dup', slot_key: 'access_state', value: 'sealed' }, '1.3', 0);
        commitPinnedFlag(memory, { entity_id: 'place_dup', statement: 'Police tape across door' }, '1.3');
        memory.canon_entries.push({
            id: 'c_dup',
            statement: 'Condo sits above a bakery.',
            entity_ids: ['place_dup'],
            category: 'geography',
            scope: 'local',
            authority: 'prose_derived',
            salience: 0.4,
            created_coord: '1.3',
            status: 'active'
        });
        const gesm: {
            entities: Record<string, { id: string; name: string }>;
            propositions: Record<string, { subject_id: string; object_id: string }>;
            holds_belief_edges: Array<{ holder_id: string; source_agent_id: string }>;
            second_order_edges: Array<{ observer_id: string; target_agent_id: string }>;
        } = {
            entities: {
                place_dup: { id: 'place_dup', name: 'Condo' }
            },
            propositions: {
                p1: { subject_id: 'place_dup', object_id: 'char_alice' }
            },
            holds_belief_edges: [
                { holder_id: 'place_dup', source_agent_id: 'place_dup' }
            ],
            second_order_edges: [
                { observer_id: 'place_dup', target_agent_id: 'place_dup' }
            ]
        };

        const merges = sweepDuplicateEntitiesAtSequenceBoundary(memory, gesm);
        const survivorId = first.id as string;
        expect(survivorId).toBeTruthy();
        expect(merges).toEqual([{ mergedId: 'place_dup', survivorId }]);
        expect(memory.entities['place_dup'].merged_into_id).toBe(survivorId);
        expect(memory.state_slots[0].entity_id).toBe(survivorId);
        expect(memory.pinned_flags[0].entity_id).toBe(survivorId);
        expect(memory.canon_entries[0].entity_ids).toEqual([survivorId]);
        expect(gesm.entities.place_dup).toBeUndefined();
        expect(gesm.entities[survivorId]?.id).toBe(survivorId);
        expect(gesm.propositions.p1.subject_id).toBe(survivorId);
        expect(gesm.holds_belief_edges[0].holder_id).toBe(survivorId);
        expect(gesm.holds_belief_edges[0].source_agent_id).toBe(survivorId);
        expect(gesm.second_order_edges[0].observer_id).toBe(survivorId);
        expect(gesm.second_order_edges[0].target_agent_id).toBe(survivorId);
    });

    it('avoids false object collisions when aliases share a head noun or neither object has context', () => {
        const memory = createEmptyUnifiedMemory();
        const alice = ensureCharacterRefEntity(memory, { id: 'c1', name: 'Alice' }, '0.0');

        const ironKey = resolveOrCreateEntity(
            memory,
            {
                primitive: 'object',
                subtype: 'key',
                canonical_name: 'Iron Vault Key',
                aliases: ['cellar iron key'],
                attached_to: alice.id
            },
            '1.1'
        );
        const brassKey = resolveOrCreateEntity(
            memory,
            {
                primitive: 'object',
                subtype: 'key',
                canonical_name: 'Brass Garden Key',
                attached_to: alice.id
            },
            '1.2'
        );
        expect(ironKey.created).toBe(true);
        expect(brassKey.created).toBe(true);
        expect(brassKey.id).not.toBe(ironKey.id);

        const unattachedA = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: 'Silver Compass' },
            '1.2'
        );
        const unattachedB = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: 'Brass Compass' },
            '1.3'
        );
        expect(unattachedA.created).toBe(true);
        expect(unattachedB.created).toBe(true);
        expect(unattachedB.id).not.toBe(unattachedA.id);
    });

    it('trims fallback sweep first while preserving state, setting canon, and requested facts', () => {
        const memory = createEmptyUnifiedMemory();
        const alice = ensureCharacterRefEntity(memory, { id: 'c1', name: 'Alice' }, '0.0');
        commitSlotUpdate(memory, { entity_id: alice.id, slot_key: 'injury_severity', value: 'severe' }, '1.1', 0);
        const resolved = resolveBlueprintEntities(memory, [{ id: 'c1', name: 'Alice' }], {
            title: 'Scene',
            pov_character: 'Alice'
        });
        const pull = runDeterministicPull(memory, resolved, {
            targetCoord: '1.2',
            effectiveStoryDay: 0,
            isContinuous: false
        });
        const mk = (id: string, statement: string): CanonEntry => ({
            id,
            statement,
            entity_ids: [],
            category: 'general',
            scope: 'global',
            authority: 'user_canon',
            salience: 0.8,
            created_coord: '0.0',
            status: 'active'
        });

        const packet = assembleContextPacket({
            memory,
            pull,
            requestedHits: [mk('r1', 'Requested essential rule.')],
            fallbackSweepHits: [mk('f1', 'X'.repeat(400))],
            maxLoreChars: 140
        });
        expect(packet.storyStateBlock).toContain('severe');
        expect(packet.relevantLoreBlock).toContain('Requested essential rule.');
        expect(packet.trimmedSections).toContain('fallback_sweep');
    });

    it('parses and normalizes optional setting_id, timeline_mode, and transition_from_prev from scene XML', () => {
        const parsed = parseSceneBlueprints({
            rawText: `<response><scenes><scene>
                <scene_id>1.2</scene_id>
                <title>Flashback at the Pier</title>
                <setting>Harbor Pier</setting>
                <setting_id>place_harbor_pier</setting_id>
                <timeline_mode>flashback</timeline_mode>
                <transition_from_prev>two days earlier</transition_from_prev>
                <fact_requests><request entities="Harbor Pier">Curfew rule?</request></fact_requests>
                <pov_character>Alice</pov_character>
                <characters_present>Alice</characters_present>
                <scene_events>Alice revisits the memory of the pier bell.</scene_events>
            </scene></scenes></response>`,
            storyToUse: { cast: [{ id: 'c1', name: 'Alice' }] },
            seqIdx: 0,
            currentSeqNum: 1,
            allNarrativeModes: {}
        });
        expect(parsed).toHaveLength(1);
        expect(parsed[0].setting_id).toBe('place_harbor_pier');
        expect(parsed[0].timeline_mode).toBe('flashback');
        expect(parsed[0].transition_from_prev).toBe('two days earlier');
        expect(parsed[0].fact_requests).toEqual([{ query: 'Curfew rule?', entities: ['Harbor Pier'] }]);
    });
});
