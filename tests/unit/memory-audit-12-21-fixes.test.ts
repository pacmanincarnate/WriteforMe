import { describe, expect, it, vi } from 'vitest';
import {
    addParentheticalAliases,
    commitCustodyTransfer,
    commitSlotUpdate,
    createEmptyUnifiedMemory,
    detectChronologyConflicts,
    ensureCharacterRefEntity,
    inferInitialPlaceParents,
    isAcceptableEntityAlias,
    resolveOrCreateEntity,
    sweepDuplicateEntitiesAtSequenceBoundary
} from '@/domain/memory';
import { generateActsAndSequences } from '@/pipeline';
import { finalizeInitStoryWorld } from '@/pipeline/initStoryWorldAndMemory';
import { runPostSceneMemoryUpdate } from '@/pipeline/postSceneCommit';
import { preScanEntitiesForScene } from '@/pipeline/postSceneExtraction';
import { reconcileInjuryStateSlots } from '@/pipeline/postSceneReconcile';
import type { CallAiFn, PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { PROMPTS } from '@/prompts';
import type { CanonEntry, UnifiedStoryMemory } from '@/types';
import { EIGHT_SEQUENCES_XML, makeStructureTestContext, VALID_ACTS_XML } from './helpers/pipelineStructureFixtures';

describe('12.21 unified memory audit fixes', () => {
    it('does not infer acute injury from camera "shot" or broken non-body nouns', () => {
        const memory = createEmptyUnifiedMemory();
        const megan = ensureCharacterRefEntity(memory, { id: 'char_c5', name: 'Megan Zuckerman' }, '0.0');
        const darren = ensureCharacterRefEntity(memory, { id: 'char_c1', name: 'Darren Schulman' }, '0.0');
        const diagnostics: string[] = [];

        const count = reconcileInjuryStateSlots(
            memory,
            {
                character_state_updates: [
                    {
                        name: 'Megan Zuckerman',
                        physical_state: 'Perched at the spice rack, the shot framed to include the hallway.'
                    },
                    {
                        name: 'Darren Schulman',
                        physical_state: 'Holding a broken lamp after a shot of whiskey.'
                    }
                ]
            },
            '3.7',
            10,
            diagnostics,
            [{ name: 'Megan Zuckerman' }, { name: 'Darren Schulman' }]
        );
        expect(count).toBe(0);
        expect(memory.active_heads[`${megan.id}::injury_severity`]).toBeUndefined();
        expect(memory.active_heads[`${darren.id}::injury_severity`]).toBeUndefined();

        const realCount = reconcileInjuryStateSlots(
            memory,
            {
                character_state_updates: [
                    { name: 'Darren Schulman', physical_state: 'Shot in the shoulder and bleeding heavily.' }
                ]
            },
            '3.8',
            10,
            diagnostics,
            [{ name: 'Darren Schulman' }]
        );
        expect(realCount).toBe(1);
        expect(memory.state_slots.some((s) => s.entity_id === darren.id && s.value === 'moderate')).toBe(true);
    });

    it('avoids false chronology conflicts on character names and pronouns while keeping real mismatches', () => {
        const existing: CanonEntry[] = [
            {
                id: 'canon_beer',
                topic: "Darren's beer-at-nine ritual",
                statement: 'Darren has drunk a beer at the kitchen island at nine every night since he was thirty-one.',
                entity_ids: ['char_c1'],
                category: 'culture',
                scope: 'local',
                authority: 'prose_derived',
                salience: 0.6,
                created_coord: '1.4',
                status: 'active',
                chronology: { year_offset: -9, date_label: 'Since he was thirty-one' }
            },
            {
                id: 'canon_fire',
                topic: 'Great Harbor Fire',
                statement: 'The Great Harbor Fire destroyed the docks 40 years ago.',
                entity_ids: ['world_main'],
                category: 'history',
                scope: 'global',
                authority: 'user_canon',
                salience: 0.9,
                created_coord: '0.0',
                status: 'active',
                chronology: { year_offset: -40, date_label: '40 years ago' }
            }
        ];

        const unrelated = detectChronologyConflicts(
            {
                topic: "Darren's coffee brand tenure",
                statement:
                    "Darren has bought the same green-lettering coffee from Petro's for eleven years, long enough that Vanessa has watched him buy it the whole time.",
                chronology: { year_offset: -11, date_label: 'Eleven years ago' }
            },
            existing,
            { ignoredNames: ['Darren Schulman', 'Vanessa Etim'] }
        );
        expect(unrelated.conflict).toBe(false);

        const realConflict = detectChronologyConflicts(
            {
                topic: 'Harbor Fire',
                statement: 'The Great Harbor Fire destroyed the docks 20 years ago.'
            },
            existing,
            { ignoredNames: ['Darren Schulman'] }
        );
        expect(realConflict.conflict).toBe(true);
        expect(realConflict.existing?.id).toBe('canon_fire');
    });

    it('prevents possessive owner collapse and distinct character-held object merges', () => {
        const memory = createEmptyUnifiedMemory();
        const megan = ensureCharacterRefEntity(memory, { id: 'char_c5', name: 'Megan Zuckerman' }, '0.0');
        const vanessa = ensureCharacterRefEntity(memory, { id: 'char_c2', name: 'Vanessa Etim' }, '0.0');
        const island = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'vessel', canonical_name: 'Kitchen Island' },
            '2.0'
        ).entity!;

        const meganPhone = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: "Megan's phone", attached_to: megan.id },
            '2.1'
        );
        // Move Megan's phone onto a surface before Vanessa's phone is created
        commitCustodyTransfer(memory, { object_id: meganPhone.id!, to_holder_id: island.id }, '3.1');

        const vanessaPhone = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: "Vanessa's Phone", attached_to: vanessa.id },
            '3.4'
        );
        expect(vanessaPhone.created).toBe(true);
        expect(vanessaPhone.id).not.toBe(meganPhone.id);
        expect(memory.entities[meganPhone.id!].aliases).not.toContain("Vanessa's Phone");

        // Same explicit owner resolves to the same entity even when held by someone else
        const meganPhoneHandedOff = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: "Megan's Phone", attached_to: vanessa.id },
            '3.5'
        );
        expect(meganPhoneHandedOff.created).toBe(false);
        expect(meganPhoneHandedOff.id).toBe(meganPhone.id);

        // Unowned generic names held by two different characters stay separate
        const walletA = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'key_item', canonical_name: 'Wallet', attached_to: megan.id },
            '3.6'
        );
        const walletB = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'key_item', canonical_name: 'the wallet', attached_to: vanessa.id },
            '3.6'
        );
        expect(walletA.id).not.toBe(walletB.id);

        // Sequence-boundary sweep does not merge conflicting named owners
        const merges = sweepDuplicateEntitiesAtSequenceBoundary(memory);
        expect(merges.some((m) => m.mergedId === vanessaPhone.id || m.survivorId === vanessaPhone.id)).toBe(false);
    });

    it('uses word boundaries in preScanEntitiesForScene and filters poetic/generic aliases', () => {
        const memory = createEmptyUnifiedMemory();
        resolveOrCreateEntity(
            memory,
            {
                primitive: 'object',
                subtype: 'tool',
                canonical_name: 'Leather strap (browser-tab item)',
                aliases: ['the tab']
            },
            '1.2'
        );

        const hitsTable = preScanEntitiesForScene(memory, 'He sat at the table drinking coffee.', [], null);
        expect(hitsTable.some((e) => e.id.includes('leather_strap'))).toBe(false);

        const hitsTab = preScanEntitiesForScene(memory, 'He closed the tab before she walked in.', [], null);
        expect(hitsTab.some((e) => e.id.includes('leather_strap'))).toBe(true);

        expect(isAcceptableEntityAlias('the only sun in this kitchen', "Megan's Ring Light")).toBe(false);
        expect(isAcceptableEntityAlias('the tab', 'Browser Tab')).toBe(false);
        expect(isAcceptableEntityAlias('the six-foot cord', 'Six-Foot Charging Cord')).toBe(true);
        expect(isAcceptableEntityAlias("Brandi's house", "58 Wickliffe Place (Brandi's house)")).toBe(true);
    });

    it('adds parenthetical base aliases, infers initial sub-site parents, and preserves chunked Status Quo canon', async () => {
        const house = '62 Wickliffe Place (the Schulman house)';
        const kitchen = 'the kitchen and basement office at 62 Wickliffe Place';
        const other = "58 Wickliffe Place (Brandi Riccio's house)";
        const para1 =
            'The Schulman house sits at 62 Wickliffe Place with a porch Darren re-stained last spring and a quiet guest room down the hall from the main staircase. '.repeat(4).trim();
        const para2 =
            'The anchor rooms inside 62 Wickliffe Place include the kitchen, the basement office, and the mudroom where winter coats hang beside the side door. '.repeat(4).trim();
        const statusQuo = `${para1}\n\n${para2}`;

        const initCtx = {
            getStory: () => ({ id: 's_parent' }),
            updateStoryById: async (_id: string, fn: (prev: PipelineStory) => PipelineStory) =>
                fn({ id: 's_parent', cast: [], lore: [] }),
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            setWorldPrimer: () => {},
            showToast: () => {}
        } as unknown as PipelineRuntimeContext;

        const initialized = await finalizeInitStoryWorld({
            ctx: initCtx,
            activeStoryId: 's_parent',
            initialStoryState: { id: 's_parent' },
            isAutopilot: true,
            storyArcGenerated: true,
            statusQuo,
            primer: null,
            uploadedLoreChunks: [],
            carriedSeriesLore: [],
            startingCast: [],
            relationships: {},
            initialPlaces: [house, kitchen, other]
        });
        const mem = initialized.memory as UnifiedStoryMemory;
        const houseEnt = Object.values(mem.entities).find((e) => e.canonical_name === house)!;
        const kitchenEnt = Object.values(mem.entities).find((e) => e.canonical_name === kitchen)!;
        const otherEnt = Object.values(mem.entities).find((e) => e.canonical_name === other)!;

        expect(houseEnt.aliases).toContain('62 Wickliffe Place');
        expect(kitchenEnt.parent_place_id).toBe(houseEnt.id);
        expect(otherEnt.parent_place_id).toBeNull();
        expect(mem.canon_entries).toHaveLength(2);
        expect(mem.canon_entries[1].entity_ids).toContain(houseEnt.id);

        // Smoke-check standalone helpers remain idempotent
        expect(addParentheticalAliases(mem, [houseEnt.id])).toBe(0);
        expect(inferInitialPlaceParents(mem, [houseEnt.id, kitchenEnt.id])).toBe(0);

        // Running generateActsAndSequences must NOT overwrite p0 with unchunked full text
        const storyForActs: PipelineStory = {
            ...initialized,
            id: 's_parent',
            title: 'Test',
            concept: 'Domestic thriller.',
            status_quo: statusQuo,
            heart_of_the_dilemma: 'Honesty vs habit.',
            target_word_count: 60000,
            cast: [{ id: 'C1', name: 'Darren Schulman', role: 'Protagonist' }],
            threads: [{ id: 'T1', name: 'Main', description: 'Pressure' }],
            lore: [{ topic: 'Status Quo Setting', detail: statusQuo }]
        };
        const callAI = vi.fn(async (_p: string, _s: string, _j?: boolean, label?: string) => {
            if (label?.includes('Reviewer')) {
                return '<response><status>PASS</status><critique_analysis>Solid.</critique_analysis><issues></issues></response>';
            }
            if (label?.includes('Sequence')) return EIGHT_SEQUENCES_XML;
            return VALID_ACTS_XML;
        });
        const { ctx, getStorySnapshot } = makeStructureTestContext(storyForActs, callAI);
        await generateActsAndSequences(ctx, storyForActs, true);

        const afterMem = getStorySnapshot().memory as UnifiedStoryMemory;
        const sqEntries = afterMem.canon_entries.filter((c) => c.topic?.startsWith('Status Quo'));
        expect(sqEntries).toHaveLength(2);
        expect(new Set(sqEntries.map((c) => c.topic)).size).toBe(2);
        expect(sqEntries.every((c) => Boolean(c.facet && c.canon_key))).toBe(true);
        expect(sqEntries[0].statement).toBe(para1);
        expect(sqEntries[1].statement).toBe(para2);
    });

    it('reconciles carried->stored on place transfer, logs custody/state mismatches, filters bad aliases, and includes flag age + prompt rules', async () => {
        const memory = createEmptyUnifiedMemory();
        const megan = ensureCharacterRefEntity(memory, { id: 'char_c5', name: 'Megan Zuckerman' }, '0.0');
        const island = resolveOrCreateEntity(
            memory,
            { primitive: 'place', subtype: 'vessel', canonical_name: 'Kitchen Island' },
            '2.0'
        ).entity!;
        const phone = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: "Megan's phone", attached_to: megan.id },
            '2.1'
        ).entity!;
        const light = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: "Megan's Ring Light", attached_to: megan.id },
            '2.3'
        ).entity!;
        commitSlotUpdate(memory, { entity_id: phone.id, slot_key: 'custody_state', value: 'carried' }, '2.3', 9);
        memory.pinned_flags.push({
            id: 'flag_old_call',
            entity_id: 'world_main',
            statement: 'Call before she is past the bridge.',
            created_coord: '1.5',
            resolved_at_coord: null
        });

        const story: PipelineStory = {
            id: 'story_rec',
            title: 'Test',
            style: { genre: 'Thriller' },
            cast: [{ id: 'char_c5', name: 'Megan Zuckerman', role: 'Ensemble', details: { history: '', story_events: '' } }],
            sequences: [{ number: 3, parent_act: 2, title: 'Seq 3' }],
            scenes: {
                '2': [
                    {
                        id: '3.1',
                        number: '3.1',
                        title: 'Morning',
                        pov_character: 'Megan Zuckerman',
                        characters_present: ['Megan Zuckerman'],
                        setting_id: island.id
                    }
                ]
            },
            prose: {
                '2-0': {
                    final: "Megan balanced Megan's phone on the Kitchen Island beside Megan's Ring Light."
                }
            },
            memory
        };

        let archivistPrompt2 = '';
        const logPipelineValidation = vi.fn();
        const callAI = vi.fn(async (prompt: string, _s: string, _sc: boolean, label: string) => {
            if (label === 'Archivist (1/2)') {
                return JSON.stringify({ scene_synopsis: 'Megan set her phone on the kitchen island.' });
            }
            if (label === 'Archivist (2/2)') {
                archivistPrompt2 = prompt;
                return JSON.stringify({
                    alias_additions: [
                        { entity_id: light.id, alias: 'the only sun in this kitchen' },
                        { entity_id: light.id, alias: 'ring light' }
                    ],
                    custody_transfers: [
                        { object_id: phone.id, to_holder_id: island.id, quote_evidence: 'balanced on the Kitchen Island' }
                    ]
                });
            }
            return '{}';
        }) as unknown as CallAiFn;

        const ctx = {
            callAI,
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            getSlopConfig: () => ({ enableSlopAudit: false, enableUpstreamNameAudit: false }),
            showToast: vi.fn(),
            logPipelineValidation
        } as unknown as PipelineRuntimeContext;

        const updated = await runPostSceneMemoryUpdate(ctx, story, 2, 0);
        const resMem = updated.memory as UnifiedStoryMemory;

        expect(archivistPrompt2).toContain('since 1.5');
        expect(resMem.entities[light.id].aliases).toEqual(['ring light']);
        expect(resMem.entities[phone.id].attached_to).toBe(island.id);
        const headId = resMem.active_heads[`${phone.id}::custody_state`];
        expect(resMem.state_slots.find((s) => s.id === headId)?.value).toBe('stored');
        expect(logPipelineValidation).toHaveBeenCalled();

        // Prompt guards present
        expect(PROMPTS.continuityAuditor).toContain('Calendar months falling within the active season');
        expect(PROMPTS.postSceneWorldTask).toContain('deadline or time window has clearly passed');
    });
});
