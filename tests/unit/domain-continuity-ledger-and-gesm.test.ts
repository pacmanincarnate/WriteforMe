import { describe, expect, it, vi } from 'vitest';
import {
    archiveRevealedSecretBeliefs,
    cascadeInvalidateSourceAgent,
    commitEpistemicSceneDeltas,
    compareSceneCoordinates,
    compileActiveState,
    compileEpistemicAsymmetryAndIrony,
    ensureEpistemicGraph,
    findIntersectingBeliefsForConsolidation,
    formatSceneCoord,
    initEpistemicGraph,
    isBeliefActiveAt,
    normalizeEntityId,
    normalizeEpistemicPropositionsMap,
    parseSceneCoordinates,
    projectFocalizedSubgraph,
    resolveEntityDisplayName,
    resolvePropositionMatch,
    rollbackEpistemicStateForScene,
    runEpistemicSleepCycle
} from '@/domain/continuity';
import { makeSampleStoryState } from './helpers/continuityTestFixtures';

describe('Continuity Domain: coordinates & active state', () => {
    it('parses, formats, and compares scene coordinates and evaluates belief visibility', () => {
        expect(parseSceneCoordinates('0.0')).toEqual({ act: 0, sequence: 0, scene: 0 });
        expect(parseSceneCoordinates('2.3')).toEqual({ act: 1, sequence: 2, scene: 3 });
        expect(formatSceneCoord(2, 3)).toBe('2.3');
        expect(compareSceneCoordinates('1.2', '2.1')).toBeLessThan(0);
        expect(compareSceneCoordinates('2.1', '2.1')).toBe(0);

        expect(
            isBeliefActiveAt({ acquired_at_scene: '1.1', invalidated_at_scene: '2.1' }, '1.2')
        ).toBe(true);
        expect(
            isBeliefActiveAt({ acquired_at_scene: '1.1', invalidated_at_scene: '2.1' }, '2.1')
        ).toBe(false);
    });

    it('compiles active continuity state using unified memory', () => {
        const story = makeSampleStoryState();
        const compiled = compileActiveState(
            {
                ...story,
                continuity_ledger: [
                    {
                        key: 'elena_left_wrist',
                        value: 'Elena sprained her left wrist climbing the piling.',
                        category: 'physical_state',
                        valid_from_act: 1,
                        valid_from_sequence: 1,
                        valid_from_scene: 1,
                        entity_id: 'Elena Vance',
                        status: 'active'
                    }
                ]
            },
            { number: '2.1', characters_present: ['Elena Vance'] },
            story.cast
        );
        expect(compiled).toContain('<story_state>');
        expect(compiled).toContain('Elena');
    });
});

describe('Continuity Domain: GESM epistemicGraph', () => {
    it('initializes, projects, compiles asymmetry, rolls back, cascades invalidation, and archives secrets', () => {
        expect(normalizeEntityId('Elena Vance')).toBe('char_elena_vance');
        const story = makeSampleStoryState();
        expect(resolveEntityDisplayName('char_elena', story)).toBe('Elena Vance');

        const rawGraph = initEpistemicGraph(story);
        expect(rawGraph.entities.meta_reader).toBeDefined();

        const normalizedProps = normalizeEpistemicPropositionsMap({
            p1: { id: 'p1', claim_text: 'Marcus forged the seal' }
        });
        expect(normalizedProps.p1.claim_text).toBe('Marcus forged the seal');

        const graph = ensureEpistemicGraph(story);
        expect(resolvePropositionMatch('sec_forged_manifest', graph)?.id).toContain('sec_forged_manifest');

        const projection = projectFocalizedSubgraph(story, {
            povCharId: 'Elena Vance',
            partnerCharIds: ['Marcus Cole'],
            sceneCoord: '1.1'
        });
        expect(projection.cleanPov).toBe('char_elena');

        const compiled = compileEpistemicAsymmetryAndIrony(
            projection,
            { dominant_narrative_mode: 'SUSPENSE' },
            story,
            '1.1'
        );
        expect(compiled.frictionLevel).toBe('HIGH');

        graph.holds_belief_edges.push({
            id: 'hb_liar_1',
            holder_id: 'char_elena',
            proposition_id: 'prop_sec_forged_manifest_truth',
            stance: 'BELIEVES_TRUE',
            confidence: 0.9,
            source_type: 'TOLD_BY_AGENT',
            source_agent_id: 'char_marcus',
            acquired_at_scene: '1.1',
            invalidated_at_scene: null,
            emotional_charge: 0.2
        });
        const cascaded = cascadeInvalidateSourceAgent(graph, 'char_elena', 'char_marcus', '1.2', story);
        expect(cascaded.length).toBeGreaterThanOrEqual(1);

        graph.holds_belief_edges.push({
            id: 'hb_test_12',
            holder_id: 'char_elena',
            proposition_id: 'prop_temp',
            stance: 'SUSPECTS_TRUE',
            confidence: 0.5,
            source_type: 'DIRECT_OBSERVATION',
            acquired_at_scene: '1.2',
            invalidated_at_scene: null,
            emotional_charge: 0.1
        });
        rollbackEpistemicStateForScene(graph, '1.2');
        expect(graph.holds_belief_edges.some((e) => e.acquired_at_scene === '1.2')).toBe(false);

        archiveRevealedSecretBeliefs(graph, 'sec_forged_manifest', '2.1');
    });

    it('runs findIntersectingBeliefsForConsolidation, runEpistemicSleepCycle, and commitEpistemicSceneDeltas with mocked callAIFn', async () => {
        const story = makeSampleStoryState();
        const graph = ensureEpistemicGraph(story);
        graph.propositions.prop_marcus_coat = {
            id: 'prop_marcus_coat',
            subject_id: 'char_elena',
            predicate: 'OBSERVED',
            object_id: 'char_marcus',
            claim_text: 'Marcus hid stained dock gloves inside his coat.',
            benign_behavioral_tell: 'Keeps right pocket buttoned.',
            benign_cover_interpretation: 'Cold evening breeze.',
            objective_truth: 'TRUE',
            world_valid_from_scene: '1.1',
            world_valid_to_scene: null,
            activation_context: ['INVESTIGATION'],
            tell_seeded_scenes: []
        };
        graph.holds_belief_edges.push({
            id: 'hb_elena_prev',
            holder_id: 'char_elena',
            proposition_id: 'prop_marcus_coat',
            stance: 'SUSPECTS_TRUE',
            confidence: 0.45,
            source_type: 'DIRECT_OBSERVATION',
            acquired_at_scene: '1.1',
            invalidated_at_scene: null,
            emotional_charge: 0.5
        });
        graph.propositions.prop_marcus_stamp = {
            id: 'prop_marcus_stamp',
            subject_id: 'char_marcus',
            predicate: 'POSSESSED',
            object_id: 'sec_forged_manifest',
            claim_text: 'Marcus carried the brass customs stamp.',
            benign_behavioral_tell: 'Adjusts satchel strap.',
            benign_cover_interpretation: 'Old habit.',
            objective_truth: 'TRUE',
            world_valid_from_scene: '1.2',
            world_valid_to_scene: null,
            activation_context: ['INVESTIGATION'],
            tell_seeded_scenes: []
        };

        const intersections = findIntersectingBeliefsForConsolidation(
            graph,
            'char_elena',
            ['prop_marcus_stamp'],
            '1.2',
            story
        );
        expect(intersections.length).toBeGreaterThan(0);

        const callAIFn = vi.fn(async () =>
            JSON.stringify({
                operation: 'DEDUCE_PROPOSITION',
                deduced_claim: 'Marcus tampered with the customs seal himself.',
                stance: 'SUSPECTS_TRUE',
                confidence: 0.72,
                modality_rationalization: 'Elena connects the coat gloves to the missing stamp.',
                evidence_summary: 'Both relate to Marcus Cole.'
            })
        );

        const sleepResult = await runEpistemicSleepCycle(story, 'elena_vance', ['prop_marcus_stamp'], '1.2', callAIFn);
        expect(sleepResult?.operation).toBe('DEDUCE_PROPOSITION');
        expect(callAIFn).toHaveBeenCalledTimes(1);

        const updatedGraph = await commitEpistemicSceneDeltas(
            story,
            [
                {
                    operation: 'ACQUIRE',
                    holder_id: 'elena_vance',
                    proposition_id: 'prop_marcus_stamp',
                    stance: 'BELIEVES_TRUE',
                    confidence: 0.9
                }
            ],
            '1.2',
            { pov_character: 'Elena Vance' },
            callAIFn
        );
        expect(updatedGraph.holds_belief_edges.some((e) => e.proposition_id === 'prop_marcus_stamp')).toBe(true);
    });
});
