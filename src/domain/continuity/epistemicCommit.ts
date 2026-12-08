/**
 * @module domain/continuity/epistemicCommit
 * Phase 4 GESM bi-temporal commit engine: rolls back scene deltas, applies new transitions,
 * cascades liar exposure, archives revealed secrets, and runs the sleep cycle.
 */

import {
    compareSceneCoordinates,
    isBeliefActiveAt,
    type ContinuityStoryState
} from './ledger';
import { resolveEntityId } from './entityIds';
import { ensureEpistemicGraph } from './epistemicGraphSync';
import {
    archiveRevealedSecretBeliefs,
    cascadeInvalidateSourceAgent,
    resolvePropositionMatch,
    rollbackEpistemicStateForScene
} from './epistemicGraphTransitions';
import { runEpistemicSleepCycle } from './epistemicSleepCycle';
import type {
    EpistemicBeliefEdge,
    EpistemicCallAIFn,
    EpistemicGraph
} from './epistemicGraphTypes';

/** Phase 4 GESM bi-temporal commit engine: rolls back scene deltas, applies new transitions, and runs consolidation. */
export async function commitEpistemicSceneDeltas(
    storyState: ContinuityStoryState = {},
    transitions: Array<Record<string, unknown>> = [],
    sceneCoord = '1.1',
    scene: Record<string, unknown> = {},
    callAIFn: EpistemicCallAIFn | null = null
): Promise<EpistemicGraph> {
    const graph = ensureEpistemicGraph(storyState);

    rollbackEpistemicStateForScene(graph, sceneCoord);

    const activeTransitions: Array<Record<string, unknown>> = Array.isArray(transitions)
        ? [...transitions]
        : [];
    const scheduledDeltas = Array.isArray(scene.target_epistemic_deltas)
        ? (scene.target_epistemic_deltas as Array<Record<string, unknown>>)
        : [];
    if (activeTransitions.length === 0 && scheduledDeltas.length > 0) {
        scheduledDeltas.forEach((d) => {
            activeTransitions.push({
                operation: d.operation || 'ELEVATE_SUSPICION',
                holder_id: d.holder || scene.pov_character || 'Protagonist',
                proposition_id: d.proposition_id || d.proposition,
                stance: d.to_stance || 'SUSPECTS_TRUE',
                confidence: Number(d.to_confidence || 0.45),
                source_type: 'DIRECT_OBSERVATION',
                evidence_summary: d.trigger_clue || 'Dramatized scene interaction'
            });
        });
    }

    const newlyAcquiredPropsByChar: Record<string, string[]> = {};

    for (const t of activeTransitions) {
        const holderId = resolveEntityId(t.holder_id || scene.pov_character || 'Protagonist', storyState.cast);
        const matchedProp = resolvePropositionMatch(t.proposition_id || t.new_claim_text, graph);

        let propId = matchedProp ? matchedProp.id : null;
        if (!propId && t.new_claim_text) {
            propId = `prop_emergent_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
            graph.propositions[propId] = {
                id: propId,
                subject_id: holderId,
                predicate: 'ESTABLISHED_FACT',
                object_id: 'entity_world',
                claim_text: String(t.new_claim_text),
                benign_behavioral_tell: 'Observable interaction established in scene prose.',
                benign_cover_interpretation: 'Natural narrative circumstance.',
                objective_truth: 'TRUE',
                world_valid_from_scene: sceneCoord,
                world_valid_to_scene: null,
                activation_context: ['NARRATIVE_DEVELOPMENT'],
                tell_seeded_scenes: []
            };
        }

        if (!propId) continue;

        const existingEdges = graph.holds_belief_edges.filter(
            (e) =>
                e.holder_id === holderId &&
                e.proposition_id === propId &&
                isBeliefActiveAt(e, sceneCoord, storyState)
        );
        existingEdges.forEach((e) => {
            e.invalidated_at_scene = sceneCoord;
        });
        const existingEdge = existingEdges.reduce<EpistemicBeliefEdge | undefined>((latest, e) => {
            if (!latest) return e;
            const cmp = compareSceneCoordinates(
                e.acquired_at_scene || '0.0',
                latest.acquired_at_scene || '0.0',
                storyState
            );
            return cmp >= 0 ? e : latest;
        }, undefined);

        const newEdge: EpistemicBeliefEdge = {
            id: `hb_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            holder_id: holderId,
            proposition_id: propId,
            stance: String(t.stance || 'BELIEVES_TRUE'),
            confidence: Number(t.confidence ?? (t.stance === 'BELIEVES_TRUE' ? 0.9 : 0.5)),
            source_type: String(t.source_type || 'DIRECT_OBSERVATION'),
            source_agent_id: t.source_agent_id ? resolveEntityId(t.source_agent_id, storyState.cast) : null,
            acquired_at_scene: sceneCoord,
            invalidated_at_scene: null,
            emotional_charge: Number(t.emotional_charge ?? 0.5)
        };
        graph.holds_belief_edges.push(newEdge);

        if (!newlyAcquiredPropsByChar[holderId]) newlyAcquiredPropsByChar[holderId] = [];
        newlyAcquiredPropsByChar[holderId].push(propId);

        if (
            t.exposed_liar_agent_id ||
            (t.operation === 'INVALIDATE' &&
                existingEdge &&
                existingEdge.source_type === 'TOLD_BY_AGENT' &&
                existingEdge.source_agent_id)
        ) {
            const liarId = String(t.exposed_liar_agent_id || existingEdge?.source_agent_id || '');
            cascadeInvalidateSourceAgent(graph, holderId, liarId, sceneCoord, storyState);
        }

        if (
            matchedProp &&
            matchedProp.secret_id &&
            t.stance === 'BELIEVES_TRUE' &&
            Number(t.confidence || 0) >= 0.85
        ) {
            archiveRevealedSecretBeliefs(graph, matchedProp.secret_id, sceneCoord);
        }
    }

    for (const [cId, propIds] of Object.entries(newlyAcquiredPropsByChar)) {
        await runEpistemicSleepCycle(storyState, cId, propIds, sceneCoord, callAIFn);
    }

    storyState.epistemic_graph = graph;
    return graph;
}
