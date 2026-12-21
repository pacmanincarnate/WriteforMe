/**
 * @module domain/continuity/epistemicGraphTypes
 * GESM graph, entity, proposition, belief-edge, and focalized projection type contracts.
 */

import type { BeliefEdgeLike } from './ledgerTypes';

export interface EpistemicEntity {
    id: string;
    name: string;
    type: string;
    role?: string;
    status: string;
    attributes: Record<string, unknown>;
}

export interface EpistemicProposition {
    id: string;
    subject_id: string;
    predicate: string;
    object_id: string;
    claim_text: string;
    benign_behavioral_tell: string;
    benign_cover_interpretation: string;
    objective_truth: string;
    world_valid_from_scene: string;
    world_valid_to_scene: string | null;
    secret_id?: string;
    linked_slot_id?: string;
    linked_canon_id?: string;
    activation_context: string[];
    tell_seeded_scenes: string[];
}

export interface EpistemicBeliefEdge extends BeliefEdgeLike {
    id: string;
    holder_id: string;
    proposition_id: string;
    stance: string;
    confidence: number;
    source_type: string;
    source_agent_id?: string | null;
    acquired_at_scene: string;
    invalidated_at_scene: string | null;
    emotional_charge: number;
}

export interface EpistemicSecondOrderEdge extends BeliefEdgeLike {
    id: string;
    observer_id: string;
    target_agent_id: string;
    proposition_id: string;
    assumed_stance: string;
    acquired_at_scene: string;
    invalidated_at_scene: string | null;
    archived: boolean;
}

export interface EpistemicGraph {
    version: number;
    entities: Record<string, EpistemicEntity>;
    propositions: Record<string, EpistemicProposition>;
    holds_belief_edges: EpistemicBeliefEdge[];
    second_order_edges: EpistemicSecondOrderEdge[];
    cascade_log: Array<Record<string, unknown>>;
    [key: string]: unknown;
}

export interface FocalizedSubgraphProjection {
    cleanPov: string;
    cleanPartners: string[];
    sceneCoord: string;
    propositions: EpistemicProposition[];
    povBeliefs: Record<string, EpistemicBeliefEdge>;
    partnerBeliefs: Record<string, Record<string, EpistemicBeliefEdge>>;
    readerBeliefs: Record<string, EpistemicBeliefEdge>;
    secondOrder: Record<string, EpistemicSecondOrderEdge>;
}

export interface CompiledEpistemicResult {
    frictionLevel?: string;
    topItems?: Array<Record<string, unknown>>;
    directivesBlock?: string;
    activeStateSnippet?: string;
    tension_vectors?: unknown[];
    directives_block?: string;
    active_state_snippet?: string;
}

export type EpistemicCallAIFn = (
    prompt: string,
    sysPrompt: string,
    useSchema: boolean,
    label: string,
    tier: string
) => Promise<string>;
