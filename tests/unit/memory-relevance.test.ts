import { describe, expect, it, vi } from 'vitest';
import { ENTITY_SUBTYPES, WORLD_SINGLETON_ID } from '@/config';
import {
    commitCustodyTransfer,
    commitPinnedFlag,
    commitSlotUpdate,
    createEmptyUnifiedMemory,
    ensureCharacterRefEntity,
    normalizeEntityName,
    resolveOrCreateEntity,
    runDeterministicPull
} from '@/domain/memory';
import { finalizeInitStoryWorld } from '@/pipeline/initStoryWorldAndMemory';
import { runPostSceneMemoryUpdate } from '@/pipeline/postSceneCommit';
import {
    canAcceptPinnedFlag,
    isEphemeralSceneStateCanon,
    isRedundantBaselineSlotUpdate,
    synthesizeFallbackStoryEvents
} from '@/pipeline/postSceneReconcile';
import type { CallAiFn, PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import type { UnifiedStoryMemory } from '@/types';

describe('memory relevance hardening', () => {
    it('deduplicates unchanged slot heads, stamps last_touched_coord, and adds object/vehicle subtype', () => {
        expect(ENTITY_SUBTYPES.some((s) => s.primitive === 'object' && s.subtype === 'vehicle')).toBe(true);

        const memory = createEmptyUnifiedMemory();
        const first = commitSlotUpdate(memory, { entity_id: WORLD_SINGLETON_ID, slot_key: 'season', value: 'autumn' }, '1.1', 0);
        const dup = commitSlotUpdate(memory, { entity_id: WORLD_SINGLETON_ID, slot_key: 'season', value: 'autumn' }, '1.3', 1);
        expect(dup?.id).toBe(first?.id);
        expect(memory.state_slots).toHaveLength(1);
        expect(memory.state_slots[0].valid_until_coord).toBeNull();

        const alice = ensureCharacterRefEntity(memory, { id: 'c1', name: 'Alice' }, '0.0');
        const bob = ensureCharacterRefEntity(memory, { id: 'c2', name: 'Bob' }, '0.0');
        const car = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'vehicle', canonical_name: 'Car with hood up in Butler driveway', attached_to: alice.id },
            '1.6'
        );
        expect(car.entity?.last_touched_coord).toBe('1.6');
        commitCustodyTransfer(memory, { object_id: car.id!, to_holder_id: bob.id }, '2.1');
        expect(car.entity?.last_touched_coord).toBe('2.1');
        expect(normalizeEntityName('Car with hood up in Butler driveway').headNounKey).toBe('car');
        expect(normalizeEntityName("Vanessa's car (hood-up, dead battery)").headNounKey).toBe('car');
    });

    it('suppresses stale unmentioned character tools while keeping mentioned, key_item, damaged, and recent objects', () => {
        const memory = createEmptyUnifiedMemory();
        const darren = ensureCharacterRefEntity(memory, { id: 'char_darren', name: 'Darren' }, '0.0');
        const level = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: 'Aluminum level', attached_to: darren.id },
            '1.1'
        );
        const clipboard = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: 'Clipboard', attached_to: darren.id },
            '1.1'
        );
        const key = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'key_item', canonical_name: 'Master Key', attached_to: darren.id },
            '1.1'
        );
        const camera = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: 'Pocket Camera', attached_to: darren.id },
            '1.1'
        );
        const storedBadge = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: 'Old Badge', attached_to: darren.id },
            '1.5'
        );
        commitSlotUpdate(memory, { entity_id: camera.id!, slot_key: 'condition', value: 'damaged' }, '1.1', 0);
        commitSlotUpdate(memory, { entity_id: storedBadge.id!, slot_key: 'custody_state', value: 'stored' }, '1.5', 0);

        const resolved = {
            settingId: null,
            presentCharacterIds: [darren.id],
            mentionedCharacterIds: [],
            groupIds: [],
            connectorIds: []
        };

        const pull = runDeterministicPull(memory, resolved, {
            targetCoord: '1.6',
            effectiveStoryDay: 0,
            isContinuous: false,
            sceneTextBlob: 'Darren opens the cabinet beside his clipboard.'
        });
        expect(pull.attachedObjectIds).not.toContain(level.id);
        expect(pull.attachedObjectIds).not.toContain(storedBadge.id);
        expect(pull.attachedObjectIds).toContain(clipboard.id);
        expect(pull.attachedObjectIds).toContain(key.id);
        expect(pull.attachedObjectIds).toContain(camera.id);
    });

    it('restricts fallback story_events to POV character and caps/ranks pinned flags and ephemeral canon', () => {
        const res = synthesizeFallbackStoryEvents(
            { cast_updates: [] },
            [
                { name: 'Darren Butler' },
                { name: 'Jasmine Butler' }
            ],
            'Darren took a solo shower before answering Jasmine’s call.',
            'Darren Butler'
        );
        expect(res.cast_updates).toEqual([
            { name: 'Darren Butler', append_story_events: 'Darren took a solo shower before answering Jasmine’s call.' }
        ]);

        const memory = createEmptyUnifiedMemory();
        const darren = ensureCharacterRefEntity(memory, { id: 'char_darren', name: 'Darren' }, '0.0');
        for (let i = 0; i < 10; i++) {
            commitPinnedFlag(memory, { entity_id: WORLD_SINGLETON_ID, statement: `Global obligation number ${i}` }, `1.${i + 1}`);
        }
        commitPinnedFlag(memory, { entity_id: darren.id, statement: 'Darren owes Vanessa a battery test before Tuesday.' }, '1.2');

        const pull = runDeterministicPull(
            memory,
            { settingId: null, presentCharacterIds: [darren.id], mentionedCharacterIds: [], groupIds: [], connectorIds: [] },
            { targetCoord: '2.1', effectiveStoryDay: 1, isContinuous: false }
        );
        expect(pull.pinnedFlags).toHaveLength(8);
        expect(pull.pinnedFlags[0].entity_id).toBe(darren.id);

        expect(canAcceptPinnedFlag(memory, 'Darren owes Vanessa a battery test before Tuesday.', 0).ok).toBe(false);
        expect(canAcceptPinnedFlag(memory, 'A brand new external threat arrives Friday.', 2).ok).toBe(false);

        expect(isEphemeralSceneStateCanon('The phone line was left open overnight and continues hissing.', 'general')).toBe(true);
        expect(isEphemeralSceneStateCanon("Darren's father installed the electrical panel in 1994.", 'history')).toBe(false);
        expect(isEphemeralSceneStateCanon("The Lawsons' doorbell camera points down the driveway.", 'geography')).toBe(false);

        const place = resolveOrCreateEntity(memory, { primitive: 'place', subtype: 'building', canonical_name: 'Office' }, '0.0');
        expect(isRedundantBaselineSlotUpdate(memory, place.id!, 'occupancy_state', 'normal')).toBe(true);
        commitSlotUpdate(memory, { entity_id: place.id!, slot_key: 'occupancy_state', value: 'crowded' }, '1.1', 0);
        expect(isRedundantBaselineSlotUpdate(memory, place.id!, 'occupancy_state', 'normal')).toBe(false);
    });

    it('skips baseline default slots, enforces pinned-flag cap, and rejects ephemeral canon in postSceneCommit', async () => {
        const memory = createEmptyUnifiedMemory();
        ensureCharacterRefEntity(memory, { id: 'char_darren', name: 'Darren Butler' }, '0.0');
        ensureCharacterRefEntity(memory, { id: 'char_jasmine', name: 'Jasmine Butler' }, '0.0');
        resolveOrCreateEntity(memory, { primitive: 'place', subtype: 'building', canonical_name: 'Ironhaus Gym' }, '0.0');

        const story: PipelineStory = {
            id: 'story_rel',
            title: 'Test',
            style: { genre: 'Thriller' },
            cast: [
                { id: 'char_darren', name: 'Darren Butler', role: 'Protagonist', details: { history: '', story_events: '' } },
                { id: 'char_jasmine', name: 'Jasmine Butler', role: 'Wife', details: { history: '', story_events: '' } }
            ],
            sequences: [{ number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: {
                '0': [
                    {
                        id: '1.1',
                        number: '1.1',
                        title: 'Quiet Hall',
                        pov_character: 'Darren Butler',
                        characters_present: ['Darren Butler', 'Jasmine Butler']
                    }
                ]
            },
            prose: { '0-0': { draft: 'Darren stood in the hall.', final: 'Darren stood in the hall.' } },
            memory
        };

        const callAI = vi.fn(async (_p: string, _s: string, _sc: boolean, label: string) => {
            if (label === 'Archivist (1/2)') {
                return JSON.stringify({ scene_synopsis: 'Darren stood alone in the hall before taking a brief call.' });
            }
            if (label === 'Archivist (2/2)') {
                return JSON.stringify({
                    slot_updates: [
                        { entity_id: 'place_ironhaus_gym', slot_key: 'occupancy_state', value: 'normal' }
                    ],
                    pinned_flag_creations: [
                        { entity_id: 'world_main', statement: 'First obligation due Tuesday.' },
                        { entity_id: 'world_main', statement: 'Second obligation due Wednesday.' },
                        { entity_id: 'world_main', statement: 'Third excess obligation due Friday.' }
                    ],
                    emergent_canon: [
                        { category: 'general', topic: 'Open line', statement: 'The phone line was left open overnight in the kitchen.' }
                    ]
                });
            }
            return '{}';
        }) as unknown as CallAiFn;

        const ctx = {
            callAI,
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            getSlopConfig: () => ({}),
            showToast: vi.fn(),
            logPipelineValidation: vi.fn()
        } as unknown as PipelineRuntimeContext;

        const updated = await runPostSceneMemoryUpdate(ctx, story, 0, 0);
        const resMem = updated.memory as UnifiedStoryMemory;
        expect(resMem.state_slots).toHaveLength(0);
        expect(resMem.pinned_flags).toHaveLength(2);
        expect(resMem.canon_entries).toHaveLength(0);

        const cast = updated.cast as Array<{ name: string; details?: { story_events?: string } }>;
        expect(cast.find((c) => c.name === 'Darren Butler')?.details?.story_events).toContain('Darren stood alone');
        expect(cast.find((c) => c.name === 'Jasmine Butler')?.details?.story_events || '').toBe('');
    });

    it('splits multi-paragraph Status Quo Setting (>900 chars) into separately linked CanonEntry rows', async () => {
        const para1 =
            'The Butler house at 14 Kestrel Court is a 1990s colonial with a cracked driveway, a porch light on a timer, and a furnace that ticks three times before catching. '.repeat(4).trim();
        const para2 =
            'The Building and Permits Office on Delaney Street handles every municipal inspection across the east ward, where contractors trade favors and overdue permits quietly pile up every autumn. '.repeat(4).trim();
        const statusQuo = `${para1}\n\n${para2}`;

        const initCtx = {
            getStory: () => ({ id: 's_split' }),
            updateStoryById: async (_id: string, fn: (prev: PipelineStory) => PipelineStory) => fn({ id: 's_split', cast: [], lore: [] }),
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            setWorldPrimer: () => {},
            showToast: () => {}
        } as unknown as PipelineRuntimeContext;

        const result = await finalizeInitStoryWorld({
            ctx: initCtx,
            activeStoryId: 's_split',
            initialStoryState: { id: 's_split' },
            isAutopilot: true,
            storyArcGenerated: true,
            statusQuo,
            primer: null,
            uploadedLoreChunks: [],
            carriedSeriesLore: [],
            startingCast: [],
            relationships: {},
            initialPlaces: ['14 Kestrel Court', 'Building and Permits Office']
        });
        const mem = result.memory as UnifiedStoryMemory;
        expect(mem.canon_entries).toHaveLength(2);
        expect(mem.canon_entries.every((c) => c.topic?.startsWith('Status Quo — '))).toBe(true);
        expect(new Set(mem.canon_entries.map((c) => c.topic)).size).toBe(2);
        expect(mem.canon_entries.every((c) => Boolean(c.facet && c.canon_key))).toBe(true);
        expect(mem.canon_entries[0].entity_ids).toEqual(['place_14_kestrel_court']);
        expect(mem.canon_entries[0].primary_entity_id).toBe('place_14_kestrel_court');
        expect(mem.canon_entries[0].canon_key).toBe(`place_14_kestrel_court::${mem.canon_entries[0].facet}`);
        expect(mem.canon_entries[1].entity_ids).toEqual(['place_building_and_permits_office']);
        expect(mem.canon_entries[1].primary_entity_id).toBe('place_building_and_permits_office');
        expect(result.lore).toHaveLength(1);
    });
});
