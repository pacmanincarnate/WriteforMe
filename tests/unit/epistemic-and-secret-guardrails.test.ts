import { describe, expect, it } from 'vitest';
import {
    commitEpistemicSceneDeltas,
    resolvePropositionMatch,
    type EpistemicGraph
} from '@/domain/continuity';
import {
    getSecretRevealDirectiveForScene,
    matchesSecretReference,
    sceneStagesSecretReveal
} from '@/domain/story';
import { validateSceneStructuralOutput } from '@/domain/validation/sceneStructuralValidator';

describe('Phase 1: Epistemic & Secret Guardrails', () => {
    describe('resolvePropositionMatch', () => {
        const graph: EpistemicGraph = {
            version: 1,
            entities: {},
            propositions: {
                prop_core_lie_char_c5: {
                    id: 'prop_core_lie_char_c5',
                    subject_id: 'char_c5',
                    predicate: 'HOLDS_ROOT_LIE',
                    object_id: 'char_c5',
                    claim_text: 'If I need nothing, nothing can be taken from me. Her mother left Tuesday.',
                    benign_behavioral_tell: '',
                    benign_cover_interpretation: '',
                    objective_truth: 'FALSE' as const,
                    world_valid_from_scene: '0.0',
                    world_valid_to_scene: null,
                    activation_context: [],
                    tell_seeded_scenes: []
                },
                prop_sec_1_truth: {
                    id: 'prop_sec_1_truth',
                    subject_id: 'char_c1',
                    predicate: 'SECRET_TRUTH',
                    object_id: 'sec_sec_1',
                    secret_id: 'sec_1',
                    claim_text: 'Darren stopped taking his blood pressure prescription in March.',
                    benign_behavioral_tell: '',
                    benign_cover_interpretation: '',
                    objective_truth: 'TRUE' as const,
                    world_valid_from_scene: '0.0',
                    world_valid_to_scene: null,
                    activation_context: [],
                    tell_seeded_scenes: []
                },
                prop_emergent_1: {
                    id: 'prop_emergent_1',
                    subject_id: 'char_c1',
                    predicate: 'ESTABLISHED_FACT',
                    object_id: 'entity_world',
                    claim_text: 'Corolla parked along curb near Roy White fence.',
                    benign_behavioral_tell: '',
                    benign_cover_interpretation: '',
                    objective_truth: 'TRUE' as const,
                    world_valid_from_scene: '1.1',
                    world_valid_to_scene: null,
                    activation_context: [],
                    tell_seeded_scenes: []
                }
            },
            holds_belief_edges: [],
            second_order_edges: [],
            cascade_log: []
        };

        it('never fuzzy-matches into protected HOLDS_ROOT_LIE or SECRET_TRUTH propositions', () => {
            const unrelatedToLie = resolvePropositionMatch(
                'Nothing was taken from him Tuesday morning',
                graph
            );
            expect(unrelatedToLie).toBeNull();

            const unrelatedToSecret = resolvePropositionMatch(
                'Blood pressure prescription bottle in March',
                graph
            );
            expect(unrelatedToSecret).toBeNull();
        });

        it('matches explicit secret IDs inside parenthetical labels', () => {
            expect(resolvePropositionMatch('sec_1 (the tally in the bathroom cabinet)', graph)?.id).toBe(
                'prop_sec_1_truth'
            );
            expect(resolvePropositionMatch('The Tally (sec_1)', graph)?.id).toBe('prop_sec_1_truth');
        });

        it('requires Jaccard >= 0.55 and >= 3 shared tokens for emergent propositions', () => {
            // Only 2 overlapping tokens -> null
            expect(resolvePropositionMatch('Corolla parked beside driveway', graph)).toBeNull();
            // High overlap -> matches
            expect(
                resolvePropositionMatch('Corolla parked along curb near Roy White fence', graph)?.id
            ).toBe('prop_emergent_1');
        });
    });

    describe('commitEpistemicSceneDeltas', () => {
        it('blocks cross-character root-lie bindings and clamps pre-reveal secret acquisition', async () => {
            const storyState: Record<string, unknown> = {
                cast: [
                    { id: 'C1', name: 'Darren Peterson' },
                    { id: 'C2', name: 'Vanessa' },
                    { id: 'C5', name: 'Kadian Peterson' }
                ],
                character_arcs: [
                    {
                        char_id: 'Kadian Peterson',
                        lie_believed: 'If I need nothing, nothing can be taken from me.',
                        truth_needed: 'Silent endurance is not love.'
                    }
                ],
                secret_vault: [
                    {
                        id: 'sec_1',
                        title: 'The Tally in the Bathroom Cabinet',
                        truth: 'Darren stopped taking his blood pressure prescription in March.',
                        known_by_characters: ['Darren Peterson'],
                        concealed_from_characters: ['Vanessa', 'Kadian Peterson'],
                        reveal_anchor: { act_number: 2, sequence_number: 5, scene_hint: 'Climax' },
                        status: 'seeded'
                    }
                ]
            };

            const graph = await commitEpistemicSceneDeltas(
                storyState,
                [
                    {
                        operation: 'ACQUIRE',
                        holder_id: 'Darren Peterson',
                        proposition_id: 'prop_core_lie_char_c5',
                        new_claim_text: 'Kadian has been quiet all week',
                        stance: 'BELIEVES_TRUE',
                        confidence: 0.9
                    },
                    {
                        operation: 'ACQUIRE',
                        holder_id: 'Vanessa',
                        proposition_id: 'sec_1',
                        stance: 'BELIEVES_TRUE',
                        confidence: 0.95
                    }
                ],
                '4.6',
                { pov_character: 'Darren Peterson' },
                null
            );

            // Cross-character root-lie must NOT bind to Darren
            const darrenOnKadianLie = graph.holds_belief_edges.find(
                (e) => e.holder_id === 'char_c1' && e.proposition_id === 'prop_core_lie_char_c5'
            );
            expect(darrenOnKadianLie).toBeUndefined();

            // Pre-reveal ACQUIRE on sec_1 in Sequence 4 must be clamped to SUSPECTS_TRUE <= 0.45
            const vanessaOnSec1 = graph.holds_belief_edges.find(
                (e) => e.holder_id === 'char_c2' && e.proposition_id === 'prop_sec_1_truth'
            );
            expect(vanessaOnSec1?.stance).toBe('SUSPECTS_TRUE');
            expect(vanessaOnSec1?.confidence).toBeLessThanOrEqual(0.45);
        });

        it('marks a secret revealed immediately on-page so later scenes in the same sequence do not re-inject it', async () => {
            const storyState: Record<string, unknown> = {
                cast: [
                    { id: 'C1', name: 'Darren Peterson' },
                    { id: 'C3', name: 'Greta' }
                ],
                secret_vault: [
                    {
                        id: 'sec_1',
                        title: 'The Tally in the Bathroom Cabinet',
                        truth: 'Darren stopped taking his blood pressure prescription in March.',
                        known_by_characters: ['Darren Peterson'],
                        concealed_from_characters: ['Greta'],
                        reveal_anchor: { act_number: 2, sequence_number: 5, scene_hint: 'Climax confrontation' },
                        status: 'seeded'
                    }
                ],
                scenes: {
                    '4': [{ number: '5.1' }, { number: '5.2' }, { number: '5.6' }, { number: '5.7' }]
                }
            };

            await commitEpistemicSceneDeltas(
                storyState,
                [
                    {
                        operation: 'ACQUIRE',
                        holder_id: 'Greta',
                        proposition_id: 'sec_1 (the tally in the bathroom cabinet)',
                        stance: 'BELIEVES_TRUE',
                        confidence: 0.95
                    }
                ],
                '5.6',
                { pov_character: 'Darren Peterson' },
                null
            );

            const vault = storyState.secret_vault as Array<Record<string, unknown>>;
            expect(vault[0].status).toBe('revealed');
            expect(getSecretRevealDirectiveForScene(storyState as never, 5, 4, { number: '5.7' }, 4)).toBeNull();
        });
    });

    describe('sceneStructuralValidator secret matching', () => {
        it('accepts parenthetical secret IDs and reveal commitments in the scheduled reveal sequence', () => {
            expect(
                matchesSecretReference('sec_1 (the tally in the bathroom cabinet)', {
                    id: 'sec_1',
                    title: 'The Tally in the Bathroom Cabinet'
                })
            ).toBe(true);
            expect(
                matchesSecretReference('The Text That Opened the Door (sec_2)', {
                    id: 'sec_2',
                    title: 'The Text That Opened the Door'
                })
            ).toBe(true);
            expect(
                sceneStagesSecretReveal(
                    {
                        plot_commitments: [
                            { kind: 'reveal', target: 'sec_1', description: 'Greta reads the label aloud' }
                        ]
                    },
                    { id: 'sec_1', title: 'The Tally in the Bathroom Cabinet' }
                )
            ).toBe(true);

            const errors: string[] = [];
            validateSceneStructuralOutput({
                tierName: 'Scene Agent',
                parsedData: [],
                dataObj: {
                    scenes: [
                        {
                            number: '6.1',
                            title: 'The Basement Screen',
                            scene_type: 'REACTIVE',
                            pov_character: 'Darren Peterson',
                            characters_present: ['Darren Peterson', 'Greta'],
                            setting: 'Basement',
                            goal: 'Read the message',
                            atmospheric_overview: 'Cold basement concrete under one bare swinging bulb.',
                            scene_events:
                                'Darren sits on the cold concrete floor with the borrowed phone and reads the message on the screen at the top of the thread.',
                            the_hinge_moment: 'He reads the four blue words and understands nobody sent them.',
                            value_shift: { start_state: 'Blind', end_state: 'Aware' },
                            exit_hook: 'He looks up.',
                            target_epistemic_deltas: [
                                {
                                    holder: 'Darren Peterson',
                                    proposition_id: 'The Text That Opened the Door (sec_2)',
                                    operation: 'ACQUIRE',
                                    to_stance: 'BELIEVES_TRUE',
                                    to_confidence: 0.9
                                }
                            ]
                        }
                    ]
                },
                context: {
                    sequence_number: 6,
                    enforceRichSceneSchema: true,
                    cast: [{ id: 'C1', name: 'Darren Peterson' }, { id: 'C3', name: 'Greta' }] as never,
                    length_floor: 1,
                    story: {
                        secret_vault: [
                            {
                                id: 'sec_2',
                                title: 'The Text That Opened the Door',
                                truth: 'Melissa texted Vanessa from a cafe in Rome.',
                                reveal_anchor: { act_number: 2, sequence_number: 6, scene_hint: 'Climax' },
                                status: 'seeded'
                            }
                        ]
                    } as never
                },
                errors
            });
            expect(errors).toEqual([]);
        });

        it('still flags premature LEARNS shifts with parenthetical secret IDs before the reveal sequence', () => {
            const errors: string[] = [];
            validateSceneStructuralOutput({
                tierName: 'Scene Agent',
                parsedData: [],
                dataObj: {
                    scenes: [
                        {
                            number: '4.1',
                            title: 'Early Slip',
                            scene_type: 'PROACTIVE',
                            pov_character: 'Darren Peterson',
                            characters_present: ['Darren Peterson'],
                            setting: 'Kitchen',
                            goal: 'Cook dinner',
                            scene_events: 'Darren cooks dinner.',
                            value_shift: { start_state: 'Calm', end_state: 'Tense' },
                            exit_hook: 'Door opens.',
                            target_epistemic_deltas: [
                                {
                                    holder: 'Darren Peterson',
                                    proposition_id: 'The Text That Opened the Door (sec_2)',
                                    operation: 'ACQUIRE',
                                    to_stance: 'BELIEVES_TRUE',
                                    to_confidence: 0.9
                                }
                            ]
                        }
                    ]
                },
                context: {
                    sequence_number: 4,
                    enforceRichSceneSchema: true,
                    cast: [{ id: 'C1', name: 'Darren Peterson' }] as never,
                    length_floor: 1,
                    story: {
                        secret_vault: [
                            {
                                id: 'sec_2',
                                title: 'The Text That Opened the Door',
                                truth: 'Melissa texted Vanessa from a cafe in Rome.',
                                reveal_anchor: { act_number: 2, sequence_number: 6, scene_hint: 'Climax' },
                                status: 'seeded'
                            }
                        ]
                    } as never
                },
                errors
            });
            expect(errors.some((e) => e.includes('before Sequence 6'))).toBe(true);
        });
    });
});
