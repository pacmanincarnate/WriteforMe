/**
 * @module domain/continuity/epistemicGraphTransitions
 * GESM bi-temporal transitions: secret reveal archiving, scene rollback, liar-source cascade
 * invalidation, and proposition lookup.
 */

import { STOPWORDS } from '@/utils';
import { isBeliefActiveAt, type ContinuityStoryState } from './ledger';
import { resolveEntityId } from './entityIds';
import type {
    EpistemicBeliefEdge,
    EpistemicGraph,
    EpistemicProposition
} from './epistemicGraphTypes';

/** Archives second-order deception edges once a secret is revealed on page. */
export function archiveRevealedSecretBeliefs(
    epistemicGraph: EpistemicGraph | null | undefined,
    secretId: string,
    sceneCoord = '1.1'
): void {
    if (!epistemicGraph || !Array.isArray(epistemicGraph.second_order_edges)) return;
    const targetPropId = `prop_${secretId}_truth`;
    epistemicGraph.second_order_edges.forEach((edge) => {
        if (edge.proposition_id === targetPropId || edge.proposition_id.includes(secretId)) {
            if (edge.invalidated_at_scene === null) {
                edge.invalidated_at_scene = sceneCoord;
            }
            edge.archived = true;
        }
    });
}

/** Reverts bi-temporal belief edges, second-order edges, and cascade entries committed at `sceneCoord`. */
export function rollbackEpistemicStateForScene(
    epistemicGraph: EpistemicGraph | null | undefined,
    sceneCoord: string
): void {
    if (!epistemicGraph) return;
    if (!sceneCoord || sceneCoord === '0.0') return;

    if (Array.isArray(epistemicGraph.holds_belief_edges)) {
        epistemicGraph.holds_belief_edges = epistemicGraph.holds_belief_edges.filter(
            (e) => e.acquired_at_scene !== sceneCoord
        );
        epistemicGraph.holds_belief_edges.forEach((e) => {
            if (e.invalidated_at_scene === sceneCoord) {
                e.invalidated_at_scene = null;
            }
        });
    }

    if (Array.isArray(epistemicGraph.second_order_edges)) {
        epistemicGraph.second_order_edges = epistemicGraph.second_order_edges.filter(
            (e) => e.acquired_at_scene !== sceneCoord
        );
        epistemicGraph.second_order_edges.forEach((e) => {
            if (e.invalidated_at_scene === sceneCoord) {
                e.invalidated_at_scene = null;
                e.archived = false;
            }
        });
    }

    if (Array.isArray(epistemicGraph.cascade_log)) {
        epistemicGraph.cascade_log = epistemicGraph.cascade_log.filter(
            (entry) => entry.scene !== sceneCoord
        );
    }
}

/** Downgrades confidence across all beliefs sourced from an exposed liar agent. */
export function cascadeInvalidateSourceAgent(
    epistemicGraph: EpistemicGraph | null | undefined,
    holderId: string,
    liarAgentId: string,
    sceneCoord = '1.1',
    storyState: ContinuityStoryState = {}
): Array<Record<string, unknown>> {
    if (!epistemicGraph || !holderId || !liarAgentId) return [];
    const cleanHolder = resolveEntityId(holderId, storyState.cast);
    const cleanLiar = resolveEntityId(liarAgentId, storyState.cast);
    const holds = Array.isArray(epistemicGraph.holds_belief_edges)
        ? epistemicGraph.holds_belief_edges
        : [];
    const affectedTransitions: Array<Record<string, unknown>> = [];

    holds.forEach((edge) => {
        if (
            edge.holder_id === cleanHolder &&
            edge.source_agent_id === cleanLiar &&
            isBeliefActiveAt(edge, sceneCoord, storyState)
        ) {
            edge.invalidated_at_scene = sceneCoord;

            const oldConf = edge.confidence || 0.8;
            const newConf = Math.max(0.15, Math.round(oldConf * 0.45 * 100) / 100);
            const newStance = edge.stance === 'BELIEVES_TRUE' ? 'DOUBTS' : edge.stance;

            const downgradedEdge: EpistemicBeliefEdge = {
                id: `hb_cascade_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
                holder_id: cleanHolder,
                proposition_id: edge.proposition_id,
                stance: newStance,
                confidence: newConf,
                source_type: 'INFERRED',
                source_agent_id: cleanLiar,
                acquired_at_scene: sceneCoord,
                invalidated_at_scene: null,
                emotional_charge: -0.85
            };
            holds.push(downgradedEdge);
            affectedTransitions.push({
                proposition_id: edge.proposition_id,
                old_stance: edge.stance,
                new_stance: newStance,
                old_confidence: oldConf,
                new_confidence: newConf
            });
        }
    });

    if (affectedTransitions.length > 0) {
        if (!Array.isArray(epistemicGraph.cascade_log)) epistemicGraph.cascade_log = [];
        epistemicGraph.cascade_log.push({
            scene: sceneCoord,
            timestamp: Date.now(),
            holder_id: cleanHolder,
            exposed_liar_id: cleanLiar,
            affected_count: affectedTransitions.length,
            transitions: affectedTransitions
        });
    }

    return affectedTransitions;
}

/** Matches a query string, secret ID, or proposition ID against the GESM proposition store. */
export function resolvePropositionMatch(
    queryOrId: unknown,
    epistemicGraph: EpistemicGraph | null | undefined
): EpistemicProposition | null {
    if (!epistemicGraph || !queryOrId) return null;
    const props = epistemicGraph.propositions || {};
    const cleanQ = String(queryOrId).trim();

    if (props[cleanQ]) return props[cleanQ];

    const bySecret = Object.values(props).find((p) => p.secret_id === cleanQ);
    if (bySecret) return bySecret;

    const lowerQ = cleanQ.toLowerCase();
    const byKey = Object.values(props).find(
        (p) => p.id.toLowerCase().includes(lowerQ) || lowerQ.includes(p.id.toLowerCase())
    );
    if (byKey) return byKey;

    let bestMatch: EpistemicProposition | null = null;
    let bestScore = 0;
    Object.values(props).forEach((p) => {
        if (!p.claim_text) return;
        const pText = p.claim_text.toLowerCase();
        const tokens = lowerQ.split(/\s+/).filter((t) => t.length > 3 && !STOPWORDS.has(t));
        let hits = 0;
        tokens.forEach((t) => {
            if (pText.includes(t)) hits++;
        });
        if (hits > bestScore) {
            bestScore = hits;
            bestMatch = p;
        }
    });

    return bestScore >= 2 ? bestMatch : null;
}
