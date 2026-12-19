/**
 * @module domain/continuity/ledgerTypes
 * Shared continuity ledger, story-state, belief-edge, and scene-coordinate type contracts.
 */

import type { Story } from '@/types';

export interface SceneCoordinates {
    act: number;
    sequence: number;
    scene: number;
}

export interface ContinuityStoryState extends Partial<Story> {
    continuity_ledger?: Array<Record<string, unknown>>;
    epistemic_graph?: Record<string, unknown> | null;
    [key: string]: unknown;
}

export interface BeliefEdgeLike {
    archived?: boolean;
    acquired_at_scene?: string | number | null;
    invalidated_at_scene?: string | number | null;
    [key: string]: unknown;
}

export type FactPersistence = 'permanent' | 'sequence' | 'scene';

export interface CreateContinuityEntryInput {
    key: string;
    value: string;
    category?: string;
    source_scene?: string;
    valid_from_act?: number;
    valid_from_sequence?: number;
    valid_from_scene?: number;
    entity_id?: string;
    tracking_tag?: string;
    tracking_slot?: string;
    persistence?: FactPersistence;
    status?: string;
}
