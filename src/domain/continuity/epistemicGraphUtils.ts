/**
 * @module domain/continuity/epistemicGraphUtils
 * GESM entity display-name resolution, proposition map normalization, graph shape migration,
 * and fresh-graph initialization.
 */

import { compareSceneCoordinates } from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';
import { findCastMember, normalizeEntityId } from './entityIds';
import type {
    EpistemicBeliefEdge,
    EpistemicGraph,
    EpistemicProposition
} from './epistemicGraphTypes';

/** Resolves a graph entity ID back to its human-readable character or Reader name. */
export function resolveEntityDisplayName(
    entityIdOrName: unknown,
    storyState: ContinuityStoryState = {}
): string {
    if (!entityIdOrName) return 'Character';
    const raw = String(entityIdOrName).trim();
    if (raw === 'meta_reader') return 'The Reader';
    if (raw === 'world_main' || raw === 'entity_world') return 'World';
    const memoryEntities = storyState?.memory?.entities;
    if (memoryEntities?.[raw]?.canonical_name) {
        return memoryEntities[raw].canonical_name;
    }
    const cleanId = normalizeEntityId(raw);
    if (memoryEntities?.[cleanId]?.canonical_name) {
        return memoryEntities[cleanId].canonical_name;
    }
    const graphEntities =
        ((storyState?.epistemic_graph as EpistemicGraph | undefined)?.entities) || {};
    if (graphEntities[raw] && graphEntities[raw].name) {
        return graphEntities[raw].name;
    }
    if (graphEntities[cleanId] && graphEntities[cleanId].name) {
        return graphEntities[cleanId].name;
    }
    const castList = Array.isArray(storyState?.cast) ? storyState.cast : [];
    const foundCast = findCastMember(raw, castList);
    if (foundCast && foundCast.name) return foundCast.name;
    const prefixRx = /^(?:char|obj|loc|world|place|conn|group)_/i;
    if (!prefixRx.test(raw)) return raw;
    return raw
        .replace(prefixRx, '')
        .split('_')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
}

/** Normalizes array- or map-shaped proposition collections into an ID-keyed lookup map. */
export function normalizeEpistemicPropositionsMap(
    rawProps: unknown
): Record<string, EpistemicProposition> {
    if (Array.isArray(rawProps)) {
        return (rawProps as EpistemicProposition[]).reduce<Record<string, EpistemicProposition>>(
            (acc, p) => {
                if (p && p.id) acc[p.id] = p;
                return acc;
            },
            {}
        );
    }
    return rawProps && typeof rawProps === 'object'
        ? { ...(rawProps as Record<string, EpistemicProposition>) }
        : {};
}

/** Normalizes an EpistemicGraph's canonical arrays and strips legacy alias keys. */
export function normalizeEpistemicGraphShape<T extends Record<string, unknown>>(target: T): T {
    if (!target || typeof target !== 'object') return target;
    const rec = target as Record<string, unknown>;
    if (!Array.isArray(rec.holds_belief_edges)) {
        rec.holds_belief_edges = Array.isArray(rec.first_order_edges)
            ? rec.first_order_edges
            : [];
    }
    if (!Array.isArray(rec.second_order_edges)) {
        rec.second_order_edges = [];
    }
    if (!Array.isArray(rec.cascade_log)) {
        rec.cascade_log = Array.isArray(rec.provenance_log) ? rec.provenance_log : [];
    }
    delete rec.first_order_edges;
    delete rec.provenance_log;
    return target;
}

/** Returns existing `storyState.epistemic_graph` normalized or initializes a fresh GESM graph. */
export function initEpistemicGraph(storyState: ContinuityStoryState = {}): EpistemicGraph {
    if (
        storyState &&
        storyState.epistemic_graph &&
        typeof storyState.epistemic_graph === 'object' &&
        (storyState.epistemic_graph as EpistemicGraph).propositions
    ) {
        return normalizeEpistemicGraphShape(storyState.epistemic_graph as EpistemicGraph);
    }
    const newGraph: EpistemicGraph = {
        version: 1,
        entities: {
            meta_reader: {
                id: 'meta_reader',
                name: 'The Reader',
                type: 'meta_reader',
                status: 'active',
                attributes: { role: 'Audience Narrative Witness' }
            }
        },
        propositions: {},
        holds_belief_edges: [],
        second_order_edges: [],
        cascade_log: []
    };
    return newGraph;
}

/**
 * Enforces the single-active-edge invariant per `(holder_id, proposition_id)` on `holds_belief_edges`:
 * when multiple non-archived, non-invalidated edges exist for the same pair, keeps the latest
 * (highest `acquired_at_scene`, tie-breaking by last array index) and invalidates older duplicates.
 */
export function deduplicateActiveBeliefEdges(
    graph: EpistemicGraph,
    storyState: ContinuityStoryState = {}
): void {
    const edges = Array.isArray(graph.holds_belief_edges) ? graph.holds_belief_edges : [];
    const groups = new Map<string, Array<{ edge: EpistemicBeliefEdge; index: number }>>();

    edges.forEach((edge, index) => {
        if (
            !edge ||
            edge.archived ||
            (edge.invalidated_at_scene !== null && edge.invalidated_at_scene !== undefined)
        ) {
            return;
        }
        const key = `${edge.holder_id}::${edge.proposition_id}`;
        const bucket = groups.get(key);
        if (bucket) {
            bucket.push({ edge, index });
        } else {
            groups.set(key, [{ edge, index }]);
        }
    });

    groups.forEach((entries) => {
        if (entries.length <= 1) return;
        let winner = entries[0];
        for (let i = 1; i < entries.length; i++) {
            const candidate = entries[i];
            const cmp = compareSceneCoordinates(
                candidate.edge.acquired_at_scene || '0.0',
                winner.edge.acquired_at_scene || '0.0',
                storyState
            );
            if (cmp > 0 || (cmp === 0 && candidate.index > winner.index)) {
                winner = candidate;
            }
        }
        const invalidationCoord = winner.edge.acquired_at_scene || '0.0';
        entries.forEach(({ edge }) => {
            if (edge !== winner.edge) {
                edge.invalidated_at_scene = invalidationCoord;
            }
        });
    });
}
