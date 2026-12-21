import { describe, expect, it } from 'vitest';
import {
    commitCustodyTransfer,
    commitSlotUpdate,
    createEmptyUnifiedMemory,
    ensureCharacterRefEntity,
    inferEmptyTransitionContinuity,
    inferInitialPlaceParents,
    isAliasTakenByOtherEntity,
    parseTimeOfDay,
    parseTransition,
    parseWeekday,
    queryActiveSlotsAt,
    resolveOrCreateEntity,
    runDeterministicPull,
    sanitizeEntitySubtype,
    stripObjectLocationSuffix,
    sweepDuplicateEntitiesAtSequenceBoundary,
    validateTransitionClock
} from '@/domain/memory';

describe('unified memory deep audit fixes — domain core', () => {
    it('validates entity subtypes and strips transient trailing location phrases from object names', () => {
        expect(sanitizeEntitySubtype('place', 'place')).toBe('site');
        expect(sanitizeEntitySubtype('place', 'room')).toBe('room');
        expect(sanitizeEntitySubtype('object', 'object')).toBe('tool');
        expect(sanitizeEntitySubtype('object', 'container')).toBe('container');

        expect(stripObjectLocationSuffix('the three duffel bags at the hedge gap')).toBe('the three duffel bags');
        expect(stripObjectLocationSuffix('the two pizza boxes on the granite island')).toBe('the two pizza boxes');
        expect(stripObjectLocationSuffix("Darren's 2009 Williams College hoodie")).toBe(
            "Darren's 2009 Williams College hoodie"
        );
        expect(stripObjectLocationSuffix('note at the door')).toBe('note at the door');
    });

    it('keeps owned phones distinct from landlines while merging duplicate wine bottles and room/site pairs', () => {
        const memory = createEmptyUnifiedMemory();
        const darren = ensureCharacterRefEntity(memory, { id: 'char_c1', name: 'Darren Williams' }, '0.0');
        const vanessa = ensureCharacterRefEntity(memory, { id: 'char_c2', name: 'Vanessa Aguirre' }, '0.0');
        const house = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: 'the Williams house on Delane Road, Ardmore' },
            '0.0'
        ).entity!;

        const landline = resolveOrCreateEntity(
            memory,
            {
                primitive: 'object',
                subtype: 'tool',
                canonical_name: 'the family room telephone',
                aliases: ['the phone', 'the receiver'],
                parent_place_id: house.id,
                attached_to: house.id
            },
            '1.5'
        ).entity!;
        const cell = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: "Darren's phone", attached_to: darren.id },
            '2.2'
        );
        expect(cell.created).toBe(true);
        expect(cell.id).not.toBe(landline.id);
        expect(isAliasTakenByOtherEntity(memory, cell.id!, 'the phone')).toBe(true);
        expect(isAliasTakenByOtherEntity(memory, cell.id!, "Darren's mobile")).toBe(false);

        const bottle = resolveOrCreateEntity(
            memory,
            {
                primitive: 'object',
                subtype: 'container',
                canonical_name: "Brenda's bottle of red wine",
                aliases: ['the red wine', 'the bottle'],
                attached_to: darren.id
            },
            '2.1'
        );
        const dupBottle = resolveOrCreateEntity(
            memory,
            {
                primitive: 'object',
                subtype: 'object',
                canonical_name: 'the open bottle of red wine',
                attached_to: vanessa.id
            },
            '2.3'
        );
        expect(dupBottle.created).toBe(false);
        expect(dupBottle.id).toBe(bottle.id);

        const masterSeed = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: 'the master bedroom and walk-in shower' },
            '0.0'
        ).entity!;
        memory.entities['place_master_bedroom'] = {
            id: 'place_master_bedroom',
            primitive: 'place',
            subtype: 'place',
            canonical_name: 'the master bedroom',
            aliases: ['the bedroom'],
            parent_place_id: house.id,
            created_coord: '2.3',
            merged_into_id: null
        };
        const baseSeed = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: 'the finished basement and pool table' },
            '0.0'
        ).entity!;
        memory.entities['place_finished_basement'] = {
            id: 'place_finished_basement',
            primitive: 'place',
            subtype: 'place',
            canonical_name: 'the finished basement',
            aliases: ['the basement'],
            parent_place_id: house.id,
            created_coord: '2.6',
            merged_into_id: null
        };
        const famSeed = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: 'the sunken family room and bar cart' },
            '0.0'
        ).entity!;
        memory.entities['place_sunken_family_room_off_kitchen'] = {
            id: 'place_sunken_family_room_off_kitchen',
            primitive: 'place',
            subtype: 'room',
            canonical_name: 'the sunken family room off the kitchen',
            aliases: ['the family room'],
            parent_place_id: house.id,
            created_coord: '3.1',
            merged_into_id: null
        };
        memory.custody_transfers = [
            {
                id: 'ct_1',
                object_id: bottle.id!,
                from_holder_id: 'place_master_bedroom',
                to_holder_id: darren.id,
                created_coord: '2.3',
                valid_from_coord: '2.3',
                valid_until_coord: null
            }
        ];

        const merges = sweepDuplicateEntitiesAtSequenceBoundary(memory);
        expect(merges.map((m) => m.mergedId)).toEqual(
            expect.arrayContaining([
                'place_master_bedroom',
                'place_finished_basement',
                'place_sunken_family_room_off_kitchen'
            ])
        );
        expect(memory.entities['place_master_bedroom'].merged_into_id).toBe(masterSeed.id);
        expect(memory.entities['place_finished_basement'].merged_into_id).toBe(baseSeed.id);
        expect(memory.entities['place_sunken_family_room_off_kitchen'].merged_into_id).toBe(famSeed.id);
        expect(memory.custody_transfers[0].from_holder_id).toBe(masterSeed.id);
    });

    it('nests clearly interior rooms under a single primary residence while leaving neighbor houses at root', () => {
        const memory = createEmptyUnifiedMemory();
        const house = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: 'the Williams house on Delane Road, Ardmore' },
            '0.0'
        ).entity!;
        const fam = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: 'the sunken family room and bar cart' },
            '0.0'
        ).entity!;
        const master = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: 'the master bedroom and walk-in shower' },
            '0.0'
        ).entity!;
        const neighbor = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: "Teresa Kennedy's house across the street" },
            '0.0'
        ).entity!;
        const deck = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'site', canonical_name: 'the backyard deck and covered hot tub' },
            '0.0'
        ).entity!;

        expect(inferInitialPlaceParents(memory, [house.id, fam.id, master.id, neighbor.id, deck.id])).toBe(2);
        expect(fam.parent_place_id).toBe(house.id);
        expect(fam.subtype).toBe('room');
        expect(master.parent_place_id).toBe(house.id);
        expect(master.subtype).toBe('room');
        expect(neighbor.parent_place_id).toBeNull();
        expect(deck.parent_place_id).toBeNull();
    });

    it('keeps explicit lock_state reversions (locked -> unlocked) visible in context', () => {
        const memory = createEmptyUnifiedMemory();
        const door = resolveOrCreateEntity(
            memory,
            { primitive: 'connector', subtype: 'door', canonical_name: 'the garage side door' },
            '1.1'
        ).entity!;
        commitSlotUpdate(memory, { entity_id: door.id, slot_key: 'lock_state', value: 'locked' }, '1.6', 2);
        const unlocked = commitSlotUpdate(
            memory,
            { entity_id: door.id, slot_key: 'lock_state', value: 'unlocked', detail_note: 'Left unlatched on purpose.' },
            '2.7',
            2
        );
        expect(unlocked?.hidden_from_context).toBe(false);
        const visible = queryActiveSlotsAt(memory, [door.id], 2, true, '3.1');
        expect(visible.map((s) => `${s.slot_key}:${s.value}`)).toEqual(['lock_state:unlocked']);
    });

    it('parses nights-later jumps, weekday ranges, post-midnight clock times, same-day weekday conflicts, and empty continuous transitions', () => {
        expect(parseTransition('Four nights later — Thursday, 11:31 p.m.')).toEqual({
            dayDelta: 4,
            isContinuous: false,
            timelineMode: 'linear'
        });
        expect(parseWeekday('Friday and Saturday — the master bedroom')).toBe(6);
        expect(parseTimeOfDay('Thursday, about twelve thirty a.m. — forty-one-degree night')).toBe('midnight');
        expect(parseTimeOfDay('Thursday, 11:31 p.m. — the kitchen')).toBe('night');
        expect(parseTimeOfDay('After midnight, the next morning arrived cold')).toBe('morning');

        const weekdayJump = validateTransitionClock({
            prevClock: { story_day: 2, weekday: 0, time_of_day: 'evening' },
            nextDay: 2,
            transitionText: '',
            settingText: 'Thursday, 11:31 p.m.',
            timelineMode: 'linear'
        });
        expect(weekdayJump.ok).toBe(false);
        expect(weekdayJump.warning).toContain('Sun to Thu');

        const midnightKeep = validateTransitionClock({
            prevClock: { story_day: 2, weekday: 4, time_of_day: 'midnight' },
            nextDay: 2,
            transitionText: 'moments later',
            settingText: 'Forty-one-degree night in the kitchen.',
            timelineMode: 'linear'
        });
        expect(midnightKeep.effectiveTimeOfDay).toBe('midnight');

        expect(
            inferEmptyTransitionContinuity(
                { setting: 'Thursday, past midnight — the master bedroom doorway and the guest-room hallway' },
                { setting: 'Thursday, just past midnight — the Williams house kitchen and the master bedroom' }
            )
        ).toBe(true);
        expect(
            inferEmptyTransitionContinuity(
                { setting: 'Friday morning — the master bedroom' },
                { setting: 'Thursday midnight — the master bedroom' }
            )
        ).toBe(false);
    });

    it('filters stale ancestor-place objects from deterministicPull while keeping mentioned or abnormal ones', () => {
        const memory = createEmptyUnifiedMemory();
        const house = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'building', canonical_name: 'Williams House' },
            '0.0'
        ).entity!;
        const kitchen = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'room', canonical_name: 'Kitchen', parent_place_id: house.id },
            '0.0'
        ).entity!;
        const truck = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'vehicle', canonical_name: "Darren's truck", attached_to: house.id },
            '1.1'
        ).entity!;
        const pizza = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'container', canonical_name: 'pizza boxes', attached_to: house.id },
            '1.6'
        ).entity!;
        commitSlotUpdate(memory, { entity_id: pizza.id, slot_key: 'condition', value: 'opened' }, '2.2', 2);

        const pull = runDeterministicPull(
            memory,
            { settingId: kitchen.id, presentCharacterIds: [], mentionedCharacterIds: [], groupIds: [], connectorIds: [] },
            { targetCoord: '3.1', effectiveStoryDay: 2, isContinuous: true, sceneTextBlob: 'Darren washes a pan in the kitchen.' }
        );
        expect(pull.attachedObjectIds).not.toContain(truck.id);
        expect(pull.attachedObjectIds).toContain(pizza.id);

        const alice = ensureCharacterRefEntity(memory, { id: 'char_c1', name: 'Alice' }, '0.0');
        const box = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'container', canonical_name: 'Oak Chest', attached_to: alice.id },
            '1.1'
        ).entity!;
        expect(commitCustodyTransfer(memory, { object_id: box.id, to_holder_id: house.id }, '1.2').ok).toBe(true);
        expect(box.attached_to).toBe(house.id);
    });
});
