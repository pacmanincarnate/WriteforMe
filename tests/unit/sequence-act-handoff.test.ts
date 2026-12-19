import { describe, expect, it } from 'vitest';
import { buildSequenceSharedContext } from '@/domain/story';
import { buildBookendsStoryContext } from '@/pipeline/bookendPipeline';

describe('Task 6: Sequence Agent & Bookends Spine receive enriched per-act directives', () => {
    const richStory = {
        id: 's_handoff',
        concept: 'Smugglers run a tidal lock.',
        status_quo: 'Harbor fog.',
        style: { genre: 'Mystery', mood: 'Taut' },
        cast: [
            { id: 'c1', name: 'Mara Vance', role: 'Protagonist', core_flaw: 'Pride', core_desire: 'Freedom' },
            { id: 'c2', name: 'Dov Kestrel', role: 'Inspector', core_flaw: 'Rigidity', core_desire: 'Order' }
        ],
        relationships: {
            'Mara Vance->Dov Kestrel': { current: 'Wary', trust_level: 4 }
        },
        secret_vault: [
            {
                id: 'sec_1',
                title: 'The Hollow Buoy',
                truth: 'SECRET_TRUTH_GOLD_INSIDE_BUOY_SEVEN',
                status: 'hidden',
                reveal_anchor: { act_number: 3, sequence_number: 7 }
            }
        ],
        acts: [
            {
                number: 1,
                title: 'Act I: Low Tide',
                act_mandate: 'Establishes the harbor and leaks SECRET_TRUTH_GOLD_INSIDE_BUOY_SEVEN.',
                opposition_and_counterpressure: 'Dov seals the outer breakwater.',
                world_building_developments: 'Floodgate Guild curfew enforced.',
                knots: [
                    {
                        threads_involved: 'T1, T2',
                        collision: 'Manifest theft alerts Dov.',
                        irreversible_cost: 'Safe dock lost.'
                    }
                ],
                setups_and_payoffs: [
                    { kind: 'plant', target_id: 'sec_1', detail: 'Fresh paint on Buoy Seven.' }
                ],
                relationship_shifts: [
                    {
                        from: 'Mara Vance',
                        to: 'Dov Kestrel',
                        target_dynamic: 'Open pursuit',
                        catalyst: 'Chain cut'
                    }
                ],
                act_end_handoff: {
                    point_of_no_return: 'Mara cuts the harbor chain.',
                    thread_positions: [{ thread_id: 'T1', state: 'Alarm sounded' }]
                }
            }
        ]
    };

    it('renders all enriched per-act directives into Sequence Agent <act_descriptions> and scrubs future secrets', () => {
        const prompt = buildSequenceSharedContext({
            story: richStory as never,
            batch: { from: 1, to: 2 },
            actsOverride: richStory.acts as never,
            relationshipsOverride: richStory.relationships as never
        });

        expect(prompt).toContain('Opposition & Counter-Pressure: Dov seals the outer breakwater.');
        expect(prompt).toContain('World Developments: Floodgate Guild curfew enforced.');
        expect(prompt).toContain('[T1, T2] Manifest theft alerts Dov. -> Cost: Safe dock lost.');
        expect(prompt).toContain('Plant (sec_1): Fresh paint on Buoy Seven.');
        expect(prompt).toContain('Target Relationship Shifts (by end of Act 1):');
        expect(prompt).toContain('Mara Vance -> Dov Kestrel: Open pursuit (Catalyst: Chain cut)');
        expect(prompt).toContain('Point of No Return: Mara cuts the harbor chain.');
        expect(prompt).toContain('T1: Alarm sounded');
        expect(prompt).not.toContain('SECRET_TRUTH_GOLD_INSIDE_BUOY_SEVEN');
        expect(prompt).not.toContain('[Crucial Turning Point Withheld]');
        expect(prompt).not.toContain('[Private Personal Motivation]');
    });

    it('handles legacy acts with only act_mandate and description/interaction knots without undefined', () => {
        const legacyPrompt = buildSequenceSharedContext({
            story: {
                ...richStory,
                acts: [
                    {
                        number: 1,
                        title: 'Legacy Act',
                        act_mandate: 'Legacy mandate.',
                        knots: [{ description: 'Old collision', interaction: 'Old cost' }]
                    }
                ]
            } as never,
            relationshipsOverride: {},
            batch: { from: 1, to: 2 }
        });
        expect(legacyPrompt).toContain('Old collision -> Cost: Old cost');
        expect(legacyPrompt).not.toContain('undefined');
    });

    it('includes enriched per-act directives in Bookends Spine context', () => {
        const ctx = buildBookendsStoryContext(richStory as never);
        expect(ctx).toContain('Opposition & Counter-Pressure: Dov seals the outer breakwater.');
        expect(ctx).toContain('Point of No Return: Mara cuts the harbor chain.');
    });
});
