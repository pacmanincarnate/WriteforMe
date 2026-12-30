/**
 * @module domain/continuity/epistemicGraphTransitions
 * GESM bi-temporal transitions: secret reveal archiving, scene rollback, liar-source cascade
 * invalidation, and proposition lookup.
 */

import { STOPWORDS } from '@/utils';
import { compareSceneCoordinates, isBeliefActiveAt, parseSceneCoordinates } from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';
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

    if (epistemicGraph.propositions && typeof epistemicGraph.propositions === 'object') {
        for (const [propId, prop] of Object.entries(epistemicGraph.propositions)) {
            if (!prop) continue;
            if (
                (propId.startsWith('prop_emergent_') || propId.startsWith('prop_inferred_')) &&
                prop.world_valid_from_scene === sceneCoord
            ) {
                delete epistemicGraph.propositions[propId];
            }
        }
    }
}

/** Reverts bi-temporal belief edges, second-order edges, cascade logs, and emergent props from a specific sequence (`seqNum`). */
export function rollbackEpistemicStateForSequence(
    epistemicGraph: EpistemicGraph | null | undefined,
    seqNum: number,
    storyState: ContinuityStoryState = {}
): void {
    if (!epistemicGraph || !Number.isFinite(seqNum) || seqNum < 1) return;
    const isInSeq = (coord: unknown): boolean => {
        if (coord === null || coord === undefined || coord === '' || coord === '0.0') return false;
        const parsed = parseSceneCoordinates(coord, storyState);
        return parsed.sequence === seqNum;
    };

    if (Array.isArray(epistemicGraph.holds_belief_edges)) {
        epistemicGraph.holds_belief_edges = epistemicGraph.holds_belief_edges.filter(
            (e) => !isInSeq(e.acquired_at_scene)
        );
        epistemicGraph.holds_belief_edges.forEach((e) => {
            if (isInSeq(e.invalidated_at_scene)) {
                e.invalidated_at_scene = null;
            }
        });
    }

    if (Array.isArray(epistemicGraph.second_order_edges)) {
        epistemicGraph.second_order_edges = epistemicGraph.second_order_edges.filter(
            (e) => !isInSeq(e.acquired_at_scene)
        );
        epistemicGraph.second_order_edges.forEach((e) => {
            if (isInSeq(e.invalidated_at_scene)) {
                e.invalidated_at_scene = null;
                e.archived = false;
            }
        });
    }

    if (Array.isArray(epistemicGraph.cascade_log)) {
        epistemicGraph.cascade_log = epistemicGraph.cascade_log.filter(
            (entry) => !isInSeq(entry.scene)
        );
    }

    if (epistemicGraph.propositions && typeof epistemicGraph.propositions === 'object') {
        for (const [propId, prop] of Object.entries(epistemicGraph.propositions)) {
            if (!prop) continue;
            if (
                (propId.startsWith('prop_emergent_') || propId.startsWith('prop_inferred_')) &&
                isInSeq(prop.world_valid_from_scene)
            ) {
                delete epistemicGraph.propositions[propId];
            }
        }
    }
}

/**
 * Truncates GESM edges, cascade logs, and emergent/inferred propositions at or after `sceneCoord`
 * using chronological coordinate comparison (`compareSceneCoordinates`), and reopens invalidated edges.
 */
export function truncateEpistemicStateFromCoord(
    epistemicGraph: EpistemicGraph | null | undefined,
    sceneCoord: string,
    storyState: ContinuityStoryState = {}
): void {
    if (!epistemicGraph || !sceneCoord || sceneCoord === '0.0') return;
    const isAtOrAfter = (coord: unknown): boolean => {
        if (coord === null || coord === undefined || coord === '' || coord === '0.0') return false;
        return compareSceneCoordinates(coord, sceneCoord, storyState) >= 0;
    };

    if (Array.isArray(epistemicGraph.holds_belief_edges)) {
        epistemicGraph.holds_belief_edges = epistemicGraph.holds_belief_edges.filter(
            (e) => !isAtOrAfter(e.acquired_at_scene)
        );
        epistemicGraph.holds_belief_edges.forEach((e) => {
            if (isAtOrAfter(e.invalidated_at_scene)) {
                e.invalidated_at_scene = null;
            }
        });
    }

    if (Array.isArray(epistemicGraph.second_order_edges)) {
        epistemicGraph.second_order_edges = epistemicGraph.second_order_edges.filter(
            (e) => !isAtOrAfter(e.acquired_at_scene)
        );
        epistemicGraph.second_order_edges.forEach((e) => {
            if (isAtOrAfter(e.invalidated_at_scene)) {
                e.invalidated_at_scene = null;
                e.archived = false;
            }
        });
    }

    if (Array.isArray(epistemicGraph.cascade_log)) {
        epistemicGraph.cascade_log = epistemicGraph.cascade_log.filter(
            (entry) => !isAtOrAfter(entry.scene)
        );
    }

    if (epistemicGraph.propositions && typeof epistemicGraph.propositions === 'object') {
        for (const [propId, prop] of Object.entries(epistemicGraph.propositions)) {
            if (!prop) continue;
            if (
                (propId.startsWith('prop_emergent_') || propId.startsWith('prop_inferred_')) &&
                isAtOrAfter(prop.world_valid_from_scene)
            ) {
                delete epistemicGraph.propositions[propId];
            }
        }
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

const PROTECTED_PREDICATES = new Set([
    'HOLDS_ROOT_LIE',
    'NEEDS_TRUTH',
    'SECRET_TRUTH',
    'PUBLIC_COVER'
]);

function extractContentTokens(text: string): Set<string> {
    const tokens = text
        .toLowerCase()
        .split(/[^a-z0-9_]+/)
        .filter((t) => t.length >= 4 && !STOPWORDS.has(t));
    return new Set(tokens);
}

/** Matches a query string, secret ID, secret title, or proposition ID against the GESM proposition store. */
export function resolvePropositionMatch(
    queryOrId: unknown,
    epistemicGraph: EpistemicGraph | null | undefined,
    secretVault: ReadonlyArray<Record<string, unknown>> = []
): EpistemicProposition | null {
    if (!epistemicGraph || !queryOrId) return null;
    const props = epistemicGraph.propositions || {};
    const cleanQ = String(queryOrId).trim();
    if (!cleanQ) return null;

    if (props[cleanQ]) return props[cleanQ];

    const bySecret = Object.values(props).find((p) => p.secret_id === cleanQ);
    if (bySecret) return bySecret;

    const lowerQ = cleanQ.toLowerCase();
    if (Array.isArray(secretVault) && secretVault.length > 0) {
        const normalizeTitle = (v: string) =>
            v
                .toLowerCase()
                .replace(/[^a-z0-9\s]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        const normQ = normalizeTitle(cleanQ);
        for (const sec of secretVault) {
            if (!sec || typeof sec !== 'object') continue;
            const secTitle = String(sec.title || '').trim();
            const secId = String(sec.id || '').trim();
            if (!secTitle || !secId) continue;
            if (secTitle.toLowerCase() === lowerQ || (normQ && normalizeTitle(secTitle) === normQ)) {
                const matched =
                    props[`prop_${secId}_truth`] ||
                    Object.values(props).find((p) => p.secret_id === secId);
                if (matched) return matched;
            }
        }
    }
    const embeddedSecret = /\b(sec_[a-z0-9_]+)\b/i.exec(cleanQ);
    if (embeddedSecret) {
        const secId = embeddedSecret[1].toLowerCase();
        const wantsCover = /\bcover\b|_cover\b/i.test(lowerQ);
        const preferred = wantsCover
            ? props[`prop_${secId}_cover`] || props[`prop_${secId}_truth`]
            : props[`prop_${secId}_truth`] || props[`prop_${secId}_cover`];
        if (preferred) return preferred;
        const byEmbeddedSecret = Object.values(props).find(
            (p) => String(p.secret_id || '').toLowerCase() === secId
        );
        if (byEmbeddedSecret) return byEmbeddedSecret;
    }

    const byKey = Object.values(props).find((p) => {
        const pIdLower = p.id.toLowerCase();
        if (pIdLower === lowerQ) return true;
        const escaped = pIdLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`\\b${escaped}\\b`, 'i').test(lowerQ);
    });
    if (byKey) return byKey;

    const qTokens = extractContentTokens(lowerQ);
    if (qTokens.size < 3) return null;

    let bestMatch: EpistemicProposition | null = null;
    let bestJaccard = 0;
    let bestShared = 0;

    Object.values(props).forEach((p) => {
        if (!p.claim_text) return;
        if (PROTECTED_PREDICATES.has(String(p.predicate || ''))) return;
        const pTokens = extractContentTokens(p.claim_text);
        if (pTokens.size < 3) return;
        let shared = 0;
        qTokens.forEach((t) => {
            if (pTokens.has(t)) shared++;
        });
        if (shared < 3) return;
        const union = qTokens.size + pTokens.size - shared;
        const jaccard = union > 0 ? shared / union : 0;
        if (jaccard >= 0.55 && (jaccard > bestJaccard || (jaccard === bestJaccard && shared > bestShared))) {
            bestJaccard = jaccard;
            bestShared = shared;
            bestMatch = p;
        }
    });

    return bestMatch;
}
