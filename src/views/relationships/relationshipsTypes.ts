/**
 * @module views/relationships/relationshipsTypes
 * Shared TypeScript interfaces for the Dynamics page.
 */

import type React from 'react';
import type { StudioFormField } from '@/components';
import type { RelationshipPair } from '@/domain/story';
import type { Relationship } from '@/types';

export interface RelationshipsCastMember {
    id?: string;
    name: string;
    [key: string]: unknown;
}

export interface RelationshipsStory {
    cast?: RelationshipsCastMember[];
    relationships?: Record<string, Relationship>;
    lore?: unknown[];
    sequences?: Array<{ number?: number }>;
    [key: string]: unknown;
}

export interface RelationshipsOpenFormOptions {
    title: string;
    subtitle?: string;
    submitLabel?: string;
    cancelLabel?: string;
    fields: StudioFormField[];
    onSubmit?: (data: Record<string, string>) => void;
}

export interface RelationshipsRequestConfirmOptions {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
    onConfirm?: () => void;
}

/** What the grid and the list are given: the cast, how each sees the others, and the pair being read. */
export interface RelationshipPickerProps {
    cast: RelationshipsCastMember[];
    relationships: Record<string, Relationship>;
    portraits: Record<string, string | null> | undefined;
    shown: RelationshipPair | null;
    /** Opens the pair, or asks for its feeling where it has none. */
    onPick: (pair: RelationshipPair) => void;
    /** The pair's card, for a list that opens it under the row. */
    detailsOf: (pair: RelationshipPair, inRow: boolean) => React.ReactNode;
}

export interface RelationshipsViewProps {
    view: string;
    setView: (viewId: string) => void;
    story: RelationshipsStory;
    setStory: (
        updaterOrValue: RelationshipsStory | ((prev: RelationshipsStory) => RelationshipsStory)
    ) => void;
    isInspectorMode: boolean;
    selectedSequence: number | null;
    selectedScene: number | null;
    loadedImages: {
        portraits?: Record<string, string | null>;
        [key: string]: unknown;
    };
    matrixView: string;
    setMatrixView: (mode: 'grid' | 'list' | string) => void;
    matrixScroll: { left: boolean; right: boolean };
    matrixScrollRef: React.RefObject<HTMLDivElement>;
    measureMatrixScroll: () => void;
    selectedPair: RelationshipPair | null;
    setSelectedPair: (pair: RelationshipPair | null) => void;
    openFormModal: (opts: RelationshipsOpenFormOptions) => unknown;
    requestConfirm: (opts: RelationshipsRequestConfirmOptions) => unknown;
    showToast: (msg: string, type?: string) => void;
}
