/**
 * @module views/relationships/relationshipsTypes
 * Shared TypeScript interfaces for the Character Relationships matrix view.
 */

import type React from 'react';
import type { StudioFormField } from '@/components';

export interface RelationshipHistoryEntry {
    chapter: string;
    change: string;
}

export interface RelationshipRecord {
    current: string;
    hidden_tension?: string;
    trust_level?: number | string;
    history?: RelationshipHistoryEntry[];
    [key: string]: unknown;
}

export interface SelectedRelationshipState {
    key: string;
    from: string;
    to: string;
    current: string;
    hidden_tension?: string;
    trust_level: number;
    history: RelationshipHistoryEntry[];
}

export interface RelationshipsCastMember {
    id?: string;
    name: string;
    [key: string]: unknown;
}

export interface RelationshipsStory {
    cast?: RelationshipsCastMember[];
    relationships?: Record<string, RelationshipRecord>;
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

export interface RelationshipsViewProps {
    view: string;
    setView: (viewId: string) => void;
    story: RelationshipsStory;
    setStory: (
        updaterOrValue:
            | RelationshipsStory
            | ((prev: RelationshipsStory) => RelationshipsStory)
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
    selectedRel: SelectedRelationshipState | null;
    setSelectedRel: (
        nextOrUpdater:
            | SelectedRelationshipState
            | null
            | ((prev: SelectedRelationshipState | null) => SelectedRelationshipState | null)
    ) => void;
    selectMatrixRelationship: (
        fromChar: RelationshipsCastMember,
        toChar: RelationshipsCastMember
    ) => void;
    openFormModal: (opts: RelationshipsOpenFormOptions) => unknown;
    requestConfirm: (opts: RelationshipsRequestConfirmOptions) => unknown;
    showToast: (msg: string, type?: string) => void;
}
