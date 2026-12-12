import type { ContinuityStoryState } from '@/domain/continuity';

function makeSampleStoryState(): ContinuityStoryState {
    return {
        title: 'The Salt Ledger',
        genre: 'Mystery',
        style: { genre: 'Mystery', mood: 'Atmospheric Noir' },
        cast: [
            {
                id: 'char_elena',
                name: 'Elena Vance',
                role: 'Protagonist',
                core_flaw: 'Refuses help after past betrayal',
                core_desire: 'Expose the harbor syndicate'
            },
            {
                id: 'char_marcus',
                name: 'Marcus Cole',
                role: 'Deuteragonist',
                core_flaw: 'Protects compromised allies',
                core_desire: 'Keep the docks peaceful'
            }
        ],
        character_arcs: [
            {
                char_id: 'Elena Vance',
                lie_believed: 'Trust always leads to ambush',
                truth_needed: 'Allies must carry part of the weight'
            }
        ],
        secret_vault: [
            {
                id: 'sec_forged_manifest',
                title: 'Forged Customs Seal',
                category: 'plot_mystery',
                truth: 'Marcus signed the forged manifest under duress.',
                known_by: 'Marcus Cole',
                concealed_from: 'Elena Vance',
                status: 'concealed',
                reveal_anchor: { act_number: 2, sequence_number: 4, scene_number: 1 }
            }
        ],
        acts: [{ number: 1, title: 'Low Tide', description: 'Elena inspects the burned freighter.' }],
        sequences: [
            {
                number: 1,
                parent_act: 1,
                title: 'Pier Four',
                scenes: [
                    { number: '1.1', title: 'Ash on Water', characters_present: ['Elena Vance', 'Marcus Cole'] },
                    { number: '1.2', title: 'Locked Office', characters_present: ['Elena Vance', 'Marcus Cole'] }
                ]
            },
            {
                number: 2,
                parent_act: 1,
                title: 'Customs House',
                scenes: [{ number: '2.1', title: 'Vault Door', characters_present: ['Elena Vance'] }]
            }
        ],
        scenes: {
            '0': [
                { number: '1.1', title: 'Ash on Water', characters_present: ['Elena Vance', 'Marcus Cole'] },
                { number: '1.2', title: 'Locked Office', characters_present: ['Elena Vance', 'Marcus Cole'] }
            ],
            '1': [{ number: '2.1', title: 'Vault Door', characters_present: ['Elena Vance'] }]
        },
        continuity_ledger: []
    };
}

export { makeSampleStoryState };
