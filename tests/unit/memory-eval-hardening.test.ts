import { describe, expect, it, vi } from 'vitest';
import { ENTITY_SLOT_SPECS } from '@/config/entityRegistry';
import {
    commitPinnedFlag,
    commitSlotUpdate,
    createEmptyUnifiedMemory,
    hasConflictingStreetNumber,
    isAcceptableEntityAlias,
    isLikelyFurniturePlace,
    resolveOrCreateEntity,
    validateTransitionClock
} from '@/domain/memory';
import { crossKeyCanonOverlap, applyCanonConflictGate } from '@/pipeline/postSceneCanonGate';
import {
    buildPostSceneFrozenPrefix,
    extractPostSceneMemoryDeltas,
    parseArchivistJson
} from '@/pipeline/postSceneExtraction';
import {
    commitEntityCreationsFromWorld,
    commitPinnedFlagsFromWorld,
    commitSlotsAndCustody
} from '@/pipeline/postSceneReconcile';
import { updateCanonUsageFeedback } from '@/pipeline/postSceneVerify';
import type { PipelineRuntimeContext } from '@/pipeline/context';
import { PROMPTS } from '@/prompts';
import { recordInlineDraftWithTools } from '@/services/llm/agenticLoopDraftHandler';
import type { AgenticLoopSession } from '@/services/llm/agenticLoopTypes';

describe('memory-eval hardening & draft_prose loop fixes', () => {
    it('removes lock_state from ENTITY_SLOT_SPECS and door-state asks from postSceneWorldTask', () => {
        expect(ENTITY_SLOT_SPECS.some((s) => s.slot_key === 'lock_state')).toBe(false);
        expect(PROMPTS.postSceneWorldTask).not.toContain('doors/portals/routes locking');
        expect(PROMPTS.postSceneWorldTask).not.toContain('open/locked/ringing');
        expect(PROMPTS.postSceneWorldTask).not.toContain('left_open');
        expect(PROMPTS.postSceneWorldTask).not.toContain('door open/closed posture');
    });

    it('detects cross-entity canon paraphrases (coffee reserve vs locked guest coffee)', async () => {
        const a = 'Mariah keeps a reserve of good coffee in the house at 41 Larchmere Court specifically for guests she actually likes, and it is drawn on when the family expects people she approves of.';
        const b = 'Mariah keeps her reserve of good coffee locked in the kitchen cabinet at 41 Larchmere Court, drawn only for guests she actually likes, and the household treats unlocking it as a mark of approval.';
        const ov = crossKeyCanonOverlap(a, b, ['Mariah', 'Darren']);
        expect(ov.shared).toBeGreaterThanOrEqual(5);
        expect(ov.overlapCoeff).toBeGreaterThanOrEqual(0.6);

        const memory = createEmptyUnifiedMemory();
        const house = resolveOrCreateEntity(memory, { primitive: 'place', subtype: 'site', canonical_name: '41 Larchmere Court' }, '1.1').entity!;
        const tin = resolveOrCreateEntity(memory, { primitive: 'object', subtype: 'container', canonical_name: 'coffee tin' }, '2.1').entity!;
        memory.canon_entries.push({
            id: 'c_existing',
            topic: 'Guest coffee reserve',
            statement: a,
            entity_ids: [house.id],
            primary_entity_id: house.id,
            facet: 'custom',
            canon_key: `${house.id}::custom`,
            category: 'culture',
            scope: 'local',
            authority: 'prose_derived',
            salience: 0.6,
            created_coord: '1.6',
            valid_from_coord: '1.6',
            parent_canon_id: null,
            status: 'active'
        });

        const callAI = vi.fn(async () => JSON.stringify({ classification: 'DUPLICATE' }));
        const ctx = { callAI } as unknown as PipelineRuntimeContext;
        await applyCanonConflictGate({
            ctx,
            storyId: 's1',
            memory,
            candidates: [{
                category: 'culture',
                topic: "Mariah's locked guest coffee",
                statement: b,
                entity_ids: [tin.id],
                primary_entity_id: tin.id,
                facet: 'custom',
                scope: 'local',
                quote_evidence: 'reserve of good coffee locked'
            }],
            tempIdMap: new Map(),
            sceneCoord: '2.3',
            unrevealedSecrets: [],
            castNames: ['Mariah', 'Darren'],
            proseText: 'She opened the reserve of good coffee locked in the cabinet.'
        });
        expect(callAI).toHaveBeenCalledTimes(1);
        expect(memory.canon_entries.filter((c) => c.status === 'active')).toHaveLength(1);
    });

    it('auto-resolves hazard flags and supersedes conflicting prose_derived item_trait canon on restore', () => {
        const memory = createEmptyUnifiedMemory();
        const bridge = resolveOrCreateEntity(memory, { primitive: 'connector', subtype: 'route', canonical_name: 'harbor bridge' }, '1.1').entity!;
        commitSlotUpdate(memory, { entity_id: bridge.id, slot_key: 'passability', value: 'obstructed' }, '1.1', 0);
        const flag = commitPinnedFlag(memory, { entity_id: bridge.id, flag_key: 'bridge_blocked', flag_kind: 'hazard', statement: 'The harbor bridge is blocked by debris.' }, '1.1')!;
        memory.canon_entries.push(
            {
                id: 'c_prose',
                topic: 'Bridge blocked',
                statement: 'The harbor bridge has been obstructed since the storm.',
                entity_ids: [bridge.id],
                primary_entity_id: bridge.id,
                facet: 'item_trait',
                canon_key: `${bridge.id}::item_trait`,
                category: 'history',
                scope: 'local',
                authority: 'prose_derived',
                salience: 0.5,
                created_coord: '1.1',
                valid_from_coord: '1.1',
                parent_canon_id: null,
                status: 'active'
            },
            {
                id: 'c_user',
                topic: 'Bridge plaque',
                statement: 'The harbor bridge carries a bronze plaque reading 1912.',
                entity_ids: [bridge.id],
                primary_entity_id: bridge.id,
                facet: 'item_trait',
                canon_key: `${bridge.id}::item_trait`,
                category: 'history',
                scope: 'local',
                authority: 'user_canon',
                salience: 0.9,
                created_coord: '0.0',
                valid_from_coord: '0.0',
                parent_canon_id: null,
                status: 'active'
            }
        );

        const diagnostics: string[] = [];
        commitSlotsAndCustody({
            memory,
            world: { slot_updates: [{ entity_id: bridge.id, slot_key: 'passability', value: 'open', quote_evidence: 'They cleared the harbor bridge open again.' }] },
            resolveEntity: (id) => id || null,
            sceneCoord: '1.2',
            effectiveStoryDay: 0,
            proseText: 'They cleared the harbor bridge open again.',
            diagnostics
        });

        expect(memory.pinned_flags.find((f) => f.id === flag.id)?.resolved_at_coord).toBe('1.2');
        expect(memory.canon_entries.find((c) => c.id === 'c_prose')?.status).toBe('superseded');
        expect(memory.canon_entries.find((c) => c.id === 'c_user')?.status).toBe('active');
    });

    it('sanitizes stray duplicated quote-comma JSON and retries once on unparseable output', async () => {
        const broken = '{\n  "scene_synopsis": "Test",\n  "character_state_updates": [\n    {\n      "unresolved_tension": "Still open.",",\n      "location": "Front room"\n    }\n  ]\n}';
        const parsed = parseArchivistJson<{ scene_synopsis?: string; character_state_updates?: Array<{ location?: string }> }>(broken);
        expect(parsed?.scene_synopsis).toBe('Test');
        expect(parsed?.character_state_updates?.[0]?.location).toBe('Front room');

        const callAI = vi.fn(async (_p: string, _s: string, _sc: boolean, label: string) => {
            if (label === 'Archivist (1/2)') return 'broken {{{';
            if (label === 'Archivist (1/2) (JSON retry)') return JSON.stringify({ scene_synopsis: 'Recovered cleanly.' });
            return JSON.stringify({ continuity_handoff: ['All quiet.'] });
        });
        const ctx = {
            callAI,
            getEffectiveModelConfig: () => ({ provider: 'basalt', model: 'qwen' })
        } as unknown as PipelineRuntimeContext;
        const res = await extractPostSceneMemoryDeltas({
            ctx,
            storyState: { title: 'Test', cast: [{ name: 'Darren Ortiz' }] },
            scene: { title: 'Scene 3.3', description: 'Darren returns to the front room.' },
            memory: createEmptyUnifiedMemory(),
            sceneCoord: '3.3',
            effectiveStoryDay: 1,
            isContinuous: true,
            settingId: null,
            proseText: 'Darren stood in the quiet front room.',
            activeCast: [{ id: 'c1', name: 'Darren Ortiz', aliases: [] } as never]
        });
        expect(res.narrative?.scene_synopsis).toBe('Recovered cleanly.');
        expect(callAI).toHaveBeenCalledTimes(3);
    });

    it('rolls story_day on Thu->Fri weekday shift and prevents descriptive night->evening regression', () => {
        const rolled = validateTransitionClock({
            prevClock: { story_day: 0, weekday: 4, time_of_day: 'night' },
            nextDay: 0,
            transitionText: '',
            settingText: 'Friday, 7:15 p.m. — the kitchen',
            timelineMode: 'linear'
        });
        expect(rolled.effectiveStoryDay).toBe(1);
        expect(rolled.effectiveWeekday).toBe(5);

        const keptNight = validateTransitionClock({
            prevClock: { story_day: 1, weekday: 5, time_of_day: 'night' },
            nextDay: 1,
            transitionText: 'moments later',
            settingText: 'A quiet evening lamp glowed across the street.',
            timelineMode: 'linear'
        });
        expect(keptNight.effectiveTimeOfDay).toBe('night');
    });

    it('guards remote/away characters from ungrounded arrival or custody transfers', () => {
        const memory = createEmptyUnifiedMemory();
        const mariah = resolveOrCreateEntity(memory, { primitive: 'character_ref', subtype: 'cast', canonical_name: 'Mariah Ortiz', id: 'char_c5' }, '0.0').entity!;
        const phone = resolveOrCreateEntity(memory, { primitive: 'object', subtype: 'tool', canonical_name: 'handset' }, '1.1').entity!;
        commitSlotUpdate(memory, { entity_id: mariah.id, slot_key: 'away_status', value: 'traveling' }, '1.3', 0);

        const diagnostics: string[] = [];
        commitSlotsAndCustody({
            memory,
            world: {
                slot_updates: [{ entity_id: mariah.id, slot_key: 'away_status', value: 'present_normally', quote_evidence: 'Three shapes come up the walk.' }],
                custody_transfers: [{ object_id: phone.id, to_holder_id: mariah.id, quote_evidence: 'Upstairs the handset lights again.' }]
            },
            resolveEntity: (id) => id || null,
            sceneCoord: '1.6',
            effectiveStoryDay: 0,
            proseText: 'Three shapes come up the walk. Upstairs the handset lights again.',
            diagnostics
        });

        expect(memory.entities[phone.id].attached_to).not.toBe(mariah.id);
        expect(diagnostics.some((d) => d.includes('away_status=present_normally'))).toBe(true);
        expect(diagnostics.some((d) => d.includes('custody_transfer'))).toBe(true);
    });

    it('re-types furniture emitted as place/room, skips near-unchanged flag_key churn, and decays unreferenced canon faster', () => {
        expect(isLikelyFurniturePlace('front room side table')).toBe(true);
        expect(isLikelyFurniturePlace('front bedroom')).toBe(false);

        const memory = createEmptyUnifiedMemory();
        const diagnostics: string[] = [];
        commitEntityCreationsFromWorld({
            memory,
            creations: [{ primitive: 'place', subtype: 'room', canonical_name: 'front room side table' }],
            tempIdMap: new Map(),
            resolveRef: (id) => id || null,
            resolvePlaceRef: () => null,
            sceneCoord: '2.4',
            diagnostics
        });
        const table = Object.values(memory.entities).find((e) => e.canonical_name.includes('side table'));
        expect(table?.primitive).toBe('object');

        const greta = resolveOrCreateEntity(memory, { primitive: 'character_ref', subtype: 'cast', canonical_name: 'Greta Pavlov' }, '0.0').entity!;
        commitPinnedFlag(memory, { entity_id: greta.id, flag_key: 'say_i_asked', flag_kind: 'promise', statement: 'Greta told Darren he must not forget she was the one who asked when the week ends.' }, '2.3');
        commitPinnedFlagsFromWorld({
            memory,
            world: {
                pinned_flag_creations: [{
                    entity_id: greta.id,
                    flag_key: 'say_i_asked',
                    flag_kind: 'promise',
                    statement: 'Greta told Darren he must not forget that she was the one who asked when the week ends.',
                    quote_evidence: 'never forget she was the one who asked'
                }]
            },
            resolveEntity: (id) => id || null,
            sceneCoord: '2.4',
            unrevealedSecrets: [],
            castNames: ['Greta', 'Darren'],
            proseText: 'He would never forget she was the one who asked.',
            diagnostics
        });
        expect(memory.pinned_flags).toHaveLength(1);

        memory.canon_entries.push({
            id: 'c_noise',
            topic: 'Bin lid orientation',
            statement: 'Recycling bins sit with lids facing the street.',
            entity_ids: ['world_main'],
            primary_entity_id: 'world_main',
            facet: 'custom',
            canon_key: 'world_main::custom',
            category: 'culture',
            scope: 'local',
            authority: 'prose_derived',
            salience: 0.58,
            created_coord: '1.1',
            valid_from_coord: '1.1',
            parent_canon_id: null,
            status: 'active',
            times_injected: 5,
            times_referenced: 0
        });
        updateCanonUsageFeedback(memory, ['c_noise'], 'Darren cooked eggs in the kitchen.', '3.6', ['Darren']);
        expect(memory.canon_entries[0].salience).toBeCloseTo(0.54, 2);
    });

    it('stops repeated identical inline <draft_prose> loops alongside tool calls', () => {
        const session = {
            maxTurns: 6,
            context: { story: { cast: [] }, scene: { title: 'Test' } },
            state: { currentTurn: 2, latestDraftProse: '', draftCount: 0, finalProseResult: '' }
        } as unknown as AgenticLoopSession;

        const draft = 'The room is too warm and the porch light glows outside.';
        const first = recordInlineDraftWithTools(draft, session, false);
        expect(first.shouldFinalize).toBe(false);
        expect(session.state.draftCount).toBe(1);

        session.state.currentTurn = 3;
        const repeated = recordInlineDraftWithTools(draft, session, false);
        expect(repeated.shouldFinalize).toBe(true);
        expect(repeated.isRepeated).toBe(true);
        expect(session.state.finalProseResult).toBe(draft);
    });

    it('replaces occupied_hostile with universal contested enum', () => {
        const occ = ENTITY_SLOT_SPECS.find((s) => s.slot_key === 'occupancy_state');
        expect(occ?.allowed_values).toContain('contested');
        expect(occ?.allowed_values).not.toContain('occupied_hostile');
    });

    it('rejects carried on vehicles and unpicked place-attached objects while allowing real pickups', () => {
        const memory = createEmptyUnifiedMemory();
        const house = resolveOrCreateEntity(memory, { primitive: 'place', subtype: 'site', canonical_name: '214 Kirkside Terrace' }, '0.0').entity!;
        const darren = resolveOrCreateEntity(memory, { primitive: 'character_ref', subtype: 'cast', canonical_name: 'Darren Warren', id: 'char_c1' }, '0.0').entity!;
        const truck = resolveOrCreateEntity(memory, { primitive: 'object', subtype: 'vehicle', canonical_name: 'truck', attached_to: house.id }, '1.1').entity!;
        const phone = resolveOrCreateEntity(memory, { primitive: 'object', subtype: 'tool', canonical_name: 'phone', attached_to: house.id }, '1.1').entity!;
        const keys = resolveOrCreateEntity(memory, { primitive: 'object', subtype: 'key_item', canonical_name: 'truck keys', attached_to: house.id }, '1.1').entity!;

        const diagnostics: string[] = [];
        commitSlotsAndCustody({
            memory,
            world: {
                slot_updates: [
                    { entity_id: truck.id, slot_key: 'custody_state', value: 'carried', quote_evidence: 'He takes the truck keys.' },
                    { entity_id: phone.id, slot_key: 'custody_state', value: 'carried', quote_evidence: 'The phone sits on the counter.' },
                    { entity_id: keys.id, slot_key: 'custody_state', value: 'carried', quote_evidence: 'He takes the truck keys.' }
                ],
                custody_transfers: [
                    { object_id: keys.id, to_holder_id: darren.id, quote_evidence: 'He takes the truck keys.' }
                ]
            },
            resolveEntity: (id) => id || null,
            sceneCoord: '2.5',
            effectiveStoryDay: 3,
            proseText: 'He takes the truck keys. The phone sits on the counter.',
            diagnostics
        });

        expect(memory.state_slots.some((s) => s.entity_id === truck.id && s.value === 'carried')).toBe(false);
        expect(memory.state_slots.some((s) => s.entity_id === phone.id && s.value === 'carried')).toBe(false);
        expect(memory.state_slots.some((s) => s.entity_id === keys.id && s.value === 'carried')).toBe(true);
    });

    it('rejects conflicting street-number place aliases and flags overdue pinned flags to Archivist', () => {
        expect(hasConflictingStreetNumber('219 Kirkside Terrace', '214 Kirkside Terrace')).toBe(true);
        expect(isAcceptableEntityAlias('219 Kirkside Terrace', '214 Kirkside Terrace')).toBe(false);
        expect(isAcceptableEntityAlias('214 Kirkside', '214 Kirkside Terrace')).toBe(true);
        expect(isAcceptableEntityAlias("Koss's Hardware", "Koss's Hardware on Sherman Avenue")).toBe(true);

        const memory = createEmptyUnifiedMemory();
        commitPinnedFlag(memory, { entity_id: 'world_main', flag_key: 'alderidge_delay', flag_kind: 'deadline', due_day: 2, statement: 'Alderidge job delayed two days.' }, '1.1');
        commitPinnedFlag(memory, { entity_id: 'world_main', flag_key: 'sunday_departure', flag_kind: 'deadline', due_day: 7, statement: 'Guests depart Sunday.' }, '2.1');
        const { frozenPrefix } = buildPostSceneFrozenPrefix({
            storyState: { title: 'Test', cast: [] },
            scene: { title: 'S', description: 'D' },
            memory,
            activeCast: [],
            sceneCoord: '3.1',
            effectiveStoryDay: 4,
            isContinuous: false,
            settingId: null,
            proseText: 'Morning came.'
        });
        expect(frozenPrefix).toContain('due Day 2 — OVERDUE (now Day 4, resolve if passed/completed)');
        expect(frozenPrefix).toContain('due Day 7, since 2.1');
    });
});
