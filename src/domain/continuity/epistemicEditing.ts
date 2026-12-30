/**
 * @module domain/continuity/epistemicEditing
 * Manual edits to a story's epistemic graph: save / delete a proposition and save a character's
 * belief. Each takes a story and returns a new one whose
 * `epistemic_graph` carries the change.
 */

import {
    ensureEpistemicGraph,
    resolveEntityId,
    normalizeEpistemicPropositionsMap,
    type EpistemicBeliefEdge,
    type EpistemicGraph,
    type EpistemicProposition
} from './epistemicGraph';
import { compareSceneCoordinates } from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';

/** Fields of the proposition form; everything is optional and defaulted on save. */
export interface PropositionDraft {
    id?: string | null;
    claim_text?: string;
    subject_id?: string;
    predicate?: string;
    object_id?: string;
    objective_truth?: string;
    world_valid_from_scene?: string;
    world_valid_to_scene?: string | null;
}

/** Fields of the belief form. */
export interface BeliefDraft {
    holder_id?: string;
    proposition_id: string;
    stance?: string;
    confidence?: unknown;
    source_type?: string;
    source_agent_id?: string | null;
    acquired_at_scene?: string;
    invalidated_at_scene?: string | null;
}

function beliefEdgesOf(graph: EpistemicGraph): EpistemicBeliefEdge[] {
    return Array.isArray(graph.holds_belief_edges) ? graph.holds_belief_edges : [];
}

function withGraph<T extends ContinuityStoryState>(story: T, graph: EpistemicGraph): T {
    return { ...story, epistemic_graph: graph };
}

/**
 * Adds or updates a proposition. A blank id creates `prop_<now>`; an existing id is merged so
 * fields the form does not edit (tells, activation context) survive.
 */
export function saveProposition<T extends ContinuityStoryState>(
    story: T,
    draft: PropositionDraft,
    now: () => number = Date.now
): T {
    const graph = ensureEpistemicGraph(story);
    const propId = draft.id ? String(draft.id).trim() : `prop_${now()}`;
    const nextProp = {
        id: propId,
        claim_text: draft.claim_text || 'Unspecified proposition',
        subject_id: resolveEntityId(draft.subject_id || 'world', story.cast),
        predicate: (draft.predicate || 'FACT').toUpperCase().trim(),
        object_id: resolveEntityId(draft.object_id || '', story.cast),
        objective_truth: draft.objective_truth || 'TRUE',
        world_valid_from_scene: draft.world_valid_from_scene || '0.0',
        world_valid_to_scene: draft.world_valid_to_scene || null
    };
    const propositions = normalizeEpistemicPropositionsMap(graph.propositions);
    propositions[propId] = { ...(propositions[propId] || {}), ...nextProp } as EpistemicProposition;
    return withGraph(story, { ...graph, propositions });
}

/** Removes a proposition together with every first- and second-order belief about it. */
export function deleteProposition<T extends ContinuityStoryState>(story: T, propId: string): T {
    const graph = ensureEpistemicGraph(story);
    const propositions = normalizeEpistemicPropositionsMap(graph.propositions);
    delete propositions[propId];
    return withGraph(story, {
        ...graph,
        propositions,
        holds_belief_edges: beliefEdgesOf(graph).filter((e) => e.proposition_id !== propId),
        second_order_edges: (graph.second_order_edges || []).filter((e) => e.proposition_id !== propId)
    });
}

/**
 * Records what a holder thinks of a proposition from `acquired_at_scene` on. What they thought until
 * then ends there, and what they come to think later stays. `UNAWARE` only ends.
 * With `edited` that belief is changed instead of a new one added.
 */
export function saveBelief<T extends ContinuityStoryState>(
    story: T,
    draft: BeliefDraft,
    edited?: EpistemicBeliefEdge
): T {
    const graph = ensureEpistemicGraph(story);
    const holderId = resolveEntityId(draft.holder_id || 'meta_reader', story.cast);
    const propId = draft.proposition_id;
    const from = draft.acquired_at_scene || '1.1';
    const stance = draft.stance || 'BELIEVES_TRUE';
    const isAfter = (a: string, b: string): boolean => compareSceneCoordinates(a, b, story) > 0;
    const isEdited = (e: EpistemicBeliefEdge): boolean =>
        Boolean(edited) &&
        e.holder_id === edited?.holder_id &&
        e.proposition_id === edited.proposition_id &&
        e.acquired_at_scene === edited.acquired_at_scene &&
        e.stance === edited.stance;

    const edges = beliefEdgesOf(graph);
    const others = edges.filter((e) => e.holder_id === holderId && e.proposition_id === propId && !isEdited(e));
    const nextEdges = edges.flatMap((e): EpistemicBeliefEdge[] => {
        // Ended rather than dropped: the graph writes a belief from a secret again when it finds none.
        if (isEdited(e)) {
            const start = e.acquired_at_scene || '0.0';
            return stance === 'UNAWARE' ? [{ ...e, invalidated_at_scene: isAfter(from, start) ? from : start }] : [];
        }
        const isStanding =
            others.includes(e) &&
            !isAfter(e.acquired_at_scene || '0.0', from) &&
            (!e.invalidated_at_scene || isAfter(e.invalidated_at_scene, from));
        return [isStanding ? { ...e, invalidated_at_scene: from } : e];
    });

    if (stance !== 'UNAWARE') {
        const ends = [draft.invalidated_at_scene || edited?.invalidated_at_scene, ...others.map((e) => e.acquired_at_scene)]
            .filter((end): end is string => Boolean(end) && isAfter(String(end), from))
            .sort((a, b) => compareSceneCoordinates(a, b, story));
        // Manually added edges carry no `id`, as in the original editor.
        nextEdges.push({
            emotional_charge: 0.5,
            ...edited,
            holder_id: holderId,
            proposition_id: propId,
            stance,
            confidence: typeof draft.confidence === 'number' ? Math.max(0, Math.min(1, draft.confidence)) : 0.85,
            source_type: draft.source_type || 'DIRECT_OBSERVATION',
            source_agent_id: draft.source_agent_id ? resolveEntityId(draft.source_agent_id, story.cast) : null,
            acquired_at_scene: from,
            invalidated_at_scene: ends[0] || null
        } as EpistemicBeliefEdge);
    }

    return withGraph(story, { ...graph, holds_belief_edges: nextEdges });
}
