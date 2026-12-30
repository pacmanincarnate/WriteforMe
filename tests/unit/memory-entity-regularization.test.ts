import { describe, expect, it, vi } from 'vitest';
import {
    buildEntityHandleTable,
    createEmptyUnifiedMemory,
    ensureCharacterRefEntity,
    formatEntityDisplayLabel,
    formatEntityHandle,
    regularizeEntityCandidate,
    resolveHandleOrEntityId,
    resolveOrCreateEntity,
    sweepDuplicateEntitiesAtSequenceBoundary
} from '@/domain/memory';
import { runPostSceneMemoryUpdate } from '@/pipeline/postSceneCommit';
import type { CallAiFn, PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import type { UnifiedStoryMemory } from '@/types';

function seedCast() {
    const memory = createEmptyUnifiedMemory();
    const darren = ensureCharacterRefEntity(memory, { id: 'char_c1', name: 'Darren Williams' }, '0.0');
    const vanessa = ensureCharacterRefEntity(memory, { id: 'char_c2', name: 'Vanessa Aguirre' }, '0.0');
    const greta = ensureCharacterRefEntity(memory, { id: 'char_c3', name: 'Greta Vargas' }, '0.0');
    const brenda = ensureCharacterRefEntity(memory, { id: 'char_c6', name: 'Brenda Villarreal' }, '0.0');
    const megan = ensureCharacterRefEntity(memory, { id: 'char_c_dyn_megan', name: 'Megan' }, '0.0');
    const wallGirl = ensureCharacterRefEntity(
        memory,
        { id: 'char_c_the_girl_on_the_wall_1797887542452_b8rlf', name: 'The girl on the wall' },
        '1.4'
    );
    return { memory, darren, vanessa, greta, brenda, megan, wallGirl };
}

describe('entity regularization & short prompt handles', () => {
    it('regularizes object names into bare noun labels, owner_id, and qualifiers idempotently', () => {
        const { memory, darren, greta, brenda } = seedCast();

        const chicken = regularizeEntityCandidate(memory, {
            primitive: 'object',
            canonical_name: "the whole chicken in butcher paper from Greta's duffel"
        });
        expect(chicken.canonical_name).toBe('whole chicken');
        expect(chicken.qualifiers).toContain("in butcher paper from Greta's duffel");

        const blister = regularizeEntityCandidate(memory, {
            primitive: 'object',
            canonical_name: 'the chalk-colored pill blister pack from the coffee-cart regular'
        });
        expect(blister.canonical_name).toBe('chalk-colored pill blister pack');
        expect(blister.qualifiers).toBe('from the coffee-cart regular');

        const duffels = regularizeEntityCandidate(memory, {
            primitive: 'object',
            canonical_name: 'the three duffel bags at the hedge gap'
        });
        expect(duffels.canonical_name).toBe('duffel bags');
        expect(duffels.qualifiers).toBe('three; at the hedge gap');

        const pizzas = regularizeEntityCandidate(memory, {
            primitive: 'object',
            canonical_name: 'the two pizza boxes on the granite island'
        });
        expect(pizzas.canonical_name).toBe('pizza boxes');
        expect(pizzas.qualifiers).toBe('two; on the granite island');

        const openWine = regularizeEntityCandidate(memory, {
            primitive: 'object',
            canonical_name: 'the open bottle of red wine'
        });
        expect(openWine.canonical_name).toBe('bottle of red wine');
        expect(openWine.qualifiers).toBe('open');

        const brendaWine = regularizeEntityCandidate(memory, {
            primitive: 'object',
            canonical_name: "Brenda's bottle of red wine"
        });
        expect(brendaWine.canonical_name).toBe('bottle of red wine');
        expect(brendaWine.owner_id).toBe(brenda.id);

        const lamp = regularizeEntityCandidate(memory, {
            primitive: 'object',
            canonical_name: 'the guest-room lamp with the cheap brass shade'
        });
        expect(lamp.canonical_name).toBe('guest-room lamp');
        expect(lamp.qualifiers).toBe('with the cheap brass shade');

        const hoodie = regularizeEntityCandidate(memory, {
            primitive: 'object',
            canonical_name: "Darren's 2009 Williams College hoodie"
        });
        expect(hoodie.canonical_name).toBe('2009 Williams College hoodie');
        expect(hoodie.owner_id).toBe(darren.id);

        const phone = regularizeEntityCandidate(memory, {
            primitive: 'object',
            canonical_name: "Darren's phone"
        });
        expect(phone.canonical_name).toBe('phone');
        expect(phone.owner_id).toBe(darren.id);

        const knife = regularizeEntityCandidate(memory, {
            primitive: 'object',
            canonical_name: "Greta's worn wooden-handled kitchen knife"
        });
        expect(knife.canonical_name).toBe('worn wooden-handled kitchen knife');
        expect(knife.owner_id).toBe(greta.id);

        // Short head noun left untouched
        expect(
            regularizeEntityCandidate(memory, { primitive: 'object', canonical_name: 'Key in the box' }).canonical_name
        ).toBe('Key in the box');
        expect(
            regularizeEntityCandidate(memory, { primitive: 'object', canonical_name: 'Rusted Brass Key' }).canonical_name
        ).toBe('Rusted Brass Key');

        // Idempotent
        expect(regularizeEntityCandidate(memory, duffels)).toEqual(duffels);
        expect(regularizeEntityCandidate(memory, brendaWine)).toEqual(brendaWine);
    });

    it('splits fixture bundles off interior room names while keeping multi-room compounds and addresses intact', () => {
        const { memory } = seedCast();

        const master = regularizeEntityCandidate(memory, {
            primitive: 'place',
            canonical_name: 'the master bedroom and walk-in shower'
        });
        expect(master.canonical_name).toBe('the master bedroom');
        expect(master.qualifiers).toBe('walk-in shower');

        const basement = regularizeEntityCandidate(memory, {
            primitive: 'place',
            canonical_name: 'the finished basement and pool table'
        });
        expect(basement.canonical_name).toBe('the finished basement');
        expect(basement.qualifiers).toBe('pool table');

        const fam = regularizeEntityCandidate(memory, {
            primitive: 'place',
            canonical_name: 'the sunken family room and bar cart'
        });
        expect(fam.canonical_name).toBe('the sunken family room');
        expect(fam.qualifiers).toBe('bar cart');

        const famOff = regularizeEntityCandidate(memory, {
            primitive: 'place',
            canonical_name: 'the sunken family room off the kitchen'
        });
        expect(famOff.canonical_name).toBe('the sunken family room');
        expect(famOff.qualifiers).toBe('off the kitchen');

        expect(
            regularizeEntityCandidate(memory, {
                primitive: 'place',
                canonical_name: 'the kitchen and basement office at 62 Wickliffe Place'
            }).canonical_name
        ).toBe('the kitchen and basement office at 62 Wickliffe Place');
        expect(
            regularizeEntityCandidate(memory, {
                primitive: 'place',
                canonical_name: '62 Wickliffe Place (the Schulman house)'
            }).canonical_name
        ).toBe('62 Wickliffe Place (the Schulman house)');
    });

    it('assigns deterministic short character handles and repairs dropped char_c_ prefixes', () => {
        const { memory, darren, megan, wallGirl } = seedCast();
        const table = buildEntityHandleTable(memory, Object.values(memory.entities));

        expect(formatEntityHandle(table, 'world_main')).toBe('world_main');
        expect(formatEntityHandle(table, darren.id)).toBe('C1');
        expect(formatEntityHandle(table, megan.id)).toMatch(/^C\d+$/);
        expect(formatEntityHandle(table, wallGirl.id)).toMatch(/^C\d+$/);
        expect(formatEntityHandle(table, megan.id)).not.toBe(formatEntityHandle(table, wallGirl.id));

        const meganHandle = formatEntityHandle(table, megan.id);
        expect(resolveHandleOrEntityId(memory, meganHandle, table)).toBe(megan.id);
        expect(resolveHandleOrEntityId(memory, meganHandle.toLowerCase(), table)).toBe(megan.id);
        expect(resolveHandleOrEntityId(memory, 'char_dyn_megan', table)).toBe(megan.id);
        expect(resolveHandleOrEntityId(memory, megan.id, table)).toBe(megan.id);
    });

    it('separates conflicting owner_id objects, merges same owner_id across holders, and repoints owner_id on sweeps', () => {
        const { memory, darren, vanessa, megan } = seedCast();

        const darrenPhone = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: 'phone', owner_id: darren.id, attached_to: darren.id },
            '2.1'
        ).entity!;
        const vanessaPhone = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: 'phone', owner_id: vanessa.id, attached_to: vanessa.id },
            '2.2'
        ).entity!;
        expect(darrenPhone.id).toBe('obj_darren_phone');
        expect(vanessaPhone.id).toBe('obj_vanessa_phone');
        expect(darrenPhone.id).not.toBe(vanessaPhone.id);

        // Same owner_id held by someone else resolves to the existing object
        const handedOff = resolveOrCreateEntity(
            memory,
            { primitive: 'object', subtype: 'tool', canonical_name: 'phone', owner_id: darren.id, attached_to: megan.id },
            '2.3'
        );
        expect(handedOff.created).toBe(false);
        expect(handedOff.id).toBe(darrenPhone.id);

        // Display label appends owner without leaking stale qualifiers
        darrenPhone.qualifiers = 'cracked case; from dresser';
        expect(formatEntityDisplayLabel(memory, darrenPhone)).toBe("phone (Darren's)");
        expect(formatEntityDisplayLabel(memory, darrenPhone)).not.toContain('dresser');

        expect(sweepDuplicateEntitiesAtSequenceBoundary(memory)).toEqual([]);
    });

    it('uses handles, owner_id, and qualifiers end-to-end inside runPostSceneMemoryUpdate', async () => {
        const { memory, darren, brenda, megan } = seedCast();
        resolveOrCreateEntity(
            memory,
            {
                primitive: 'place',
                subtype: 'building',
                canonical_name: 'Williams House'
            },
            '0.0'
        );
        resolveOrCreateEntity(
            memory,
            {
                primitive: 'object',
                subtype: 'tool',
                canonical_name: 'family room telephone',
                aliases: ['the phone'],
                attached_to: 'place_williams_house'
            },
            '1.5'
        );

        const story: PipelineStory = {
            id: 's_reg',
            style: { genre: 'Thriller' },
            cast: [
                { id: 'char_c1', name: 'Darren Williams', role: 'Protagonist', details: { history: '', story_events: '' } },
                { id: 'char_c6', name: 'Brenda Villarreal', role: 'Neighbor', details: { history: '', story_events: '' } },
                { id: 'char_c_dyn_megan', name: 'Megan', role: 'Guest', details: { history: '', story_events: '' } }
            ],
            sequences: [{ number: 2, parent_act: 1, title: 'Seq 2' }],
            scenes: {
                '1': [
                    {
                        number: '2.3',
                        title: 'Kitchen',
                        setting: 'Williams House',
                        pov_character: 'Darren Williams',
                        characters_present: ['Darren Williams', 'Brenda Villarreal', 'Megan']
                    }
                ]
            },
            prose: {
                '1-0': {
                    final: "Darren picked up Darren's phone while Megan grabbed Brenda's bottle of red wine and the open bottle of red wine."
                }
            },
            memory
        };

        let archivistPrompt = '';
        const ctx = {
            callAI: vi.fn(async (p: string, _s: string, _j: boolean, label: string) => {
                if (label === 'Archivist (1/2)') return JSON.stringify({ scene_synopsis: 'Phones and wine moved.' });
                if (label === 'Archivist (2/2)') {
                    archivistPrompt = p;
                    const meganHandle = p.match(/-\s+(C\d+)\s+\[character_ref\/cast\]:\s+Megan/)?.[1] || 'C4';
                    return JSON.stringify({
                        entity_creations: [
                            {
                                temp_id: 'tmp_phone',
                                primitive: 'object',
                                subtype: 'tool',
                                canonical_name: "Darren's phone",
                                attached_to: 'C1'
                            },
                            {
                                temp_id: 'tmp_wine1',
                                primitive: 'object',
                                subtype: 'container',
                                canonical_name: "Brenda's bottle of red wine",
                                owner_id: 'C6',
                                attached_to: meganHandle
                            },
                            {
                                temp_id: 'tmp_wine2',
                                primitive: 'object',
                                subtype: 'object',
                                canonical_name: 'the open bottle of red wine',
                                attached_to: meganHandle
                            }
                        ],
                        custody_transfers: [
                            { object_id: 'tmp_wine1', to_holder_id: meganHandle, quote_evidence: 'Megan grabbed' }
                        ]
                    });
                }
                return '{}';
            }) as unknown as CallAiFn,
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            getSlopConfig: () => ({ enableSlopAudit: false, enableUpstreamNameAudit: false }),
            showToast: vi.fn(),
            logPipelineValidation: vi.fn()
        } as unknown as PipelineRuntimeContext;

        const updated = await runPostSceneMemoryUpdate(ctx, story, 1, 0);
        const resMem = updated.memory as UnifiedStoryMemory;

        expect(archivistPrompt).toMatch(/- C1 \[character_ref\/cast\]: Darren Williams/);
        expect(archivistPrompt).not.toContain('char_c_dyn_megan');

        const phoneEnt = resMem.entities['obj_darren_phone'];
        expect(phoneEnt).toBeDefined();
        expect(phoneEnt.canonical_name).toBe('phone');
        expect(phoneEnt.owner_id).toBe(darren.id);
        expect(resMem.entities['obj_family_room_telephone']).toBeDefined();

        const wineEnts = Object.values(resMem.entities).filter(
            (e) => e.primitive === 'object' && e.canonical_name.includes('wine')
        );
        expect(wineEnts).toHaveLength(1);
        expect(wineEnts[0].canonical_name).toBe('bottle of red wine');
        expect(wineEnts[0].owner_id).toBe(brenda.id);
        expect(wineEnts[0].qualifiers).toContain('open');
        expect(wineEnts[0].attached_to).toBe(megan.id);
        expect(formatEntityDisplayLabel(resMem, wineEnts[0])).toBe("bottle of red wine (Brenda's)");
    });
});
