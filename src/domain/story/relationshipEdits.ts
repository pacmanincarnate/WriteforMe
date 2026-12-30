/**
 * @module domain/story/relationshipEdits
 * Reading and hand-editing what one character feels toward another. A relationship is stored one
 * way, under "<from>-><to>", so Ned's view of Violet and hers of Ned are two records.
 */

import type { Relationship, RelationshipHistoryEntry } from '@/types';

export interface RelationshipPair {
    from: string;
    to: string;
}

export interface RelationshipEdit {
    feeling: string;
    /** What stays unsaid between them; empty for nothing. */
    tension: string;
    /** Out of ten, or null for not set. */
    trust: number | null;
}

type Relationships = Record<string, Relationship>;

/** Where a hand edit is filed. A story reset and the scene updates both look for this name. */
export const HAND_EDIT_CHAPTER = 'Manual';

/** A hand edit in the history. It holds the whole relationship, so a reset can go back to it. */
export interface RelationshipHandEdit extends RelationshipHistoryEntry {
    chapter: typeof HAND_EDIT_CHAPTER;
    feeling: string;
}

export const relationshipKey = ({ from, to }: RelationshipPair): string => `${from}->${to}`;

/** The pair to show: the chosen one while it still has a feeling, else the first that has one. */
export function pairToShow(
    cast: Array<{ name: string }> | undefined,
    relationships: Relationships | undefined,
    chosen: RelationshipPair | null
): RelationshipPair | null {
    const names = (cast || []).map((member) => member.name);
    const hasFeeling = (pair: RelationshipPair) => Boolean(relationships?.[relationshipKey(pair)]?.current);
    if (chosen && names.includes(chosen.from) && names.includes(chosen.to) && hasFeeling(chosen))
        return chosen;
    for (const from of names) {
        for (const to of names) {
            if (from !== to && hasFeeling({ from, to })) return { from, to };
        }
    }
    return null;
}

/** The trust score out of 10, or null where the story never set one. */
export function trustOutOfTen(relationship: Relationship | undefined): number | null {
    const raw = Number.parseInt(String(relationship?.trust_level ?? ''), 10);
    return Number.isFinite(raw) ? Math.min(10, Math.max(1, raw)) : null;
}

/** Applies a hand edit and files it in the history. */
export function withRelationshipEdit(
    relationships: Relationships | undefined,
    pair: RelationshipPair,
    { feeling, tension, trust }: RelationshipEdit
): Relationships {
    const key = relationshipKey(pair);
    const before = relationships?.[key];
    const entry: RelationshipHandEdit = {
        chapter: HAND_EDIT_CHAPTER,
        change: feeling,
        feeling,
        hidden_tension: tension || null,
        trust_level: trust ?? undefined
    };
    return {
        ...relationships,
        [key]: {
            ...before,
            current: feeling,
            hidden_tension: tension || undefined,
            trust_level: trust ?? undefined,
            history: [...(before?.history || []), entry]
        }
    };
}

/** Empties the history and keeps the feeling. */
export function withoutHistory(
    relationships: Relationships | undefined,
    pair: RelationshipPair
): Relationships {
    const key = relationshipKey(pair);
    const before = relationships?.[key];
    return before ? { ...relationships, [key]: { ...before, history: [] } } : { ...relationships };
}

const STEP_LABELS: Record<string, string> = {
    'Act 1, Starting': 'At the start',
    Initial: 'At the start',
    'Act Structure planning': 'Planning the acts',
    Directive: 'Your request',
    Manual: 'Your edit',
    'Manual Edit': 'Your edit'
};

/** Notes the pipeline files after a feeling, and the empty brackets of a change without a cause. */
const FILING_NOTE = /\s*\((?:Initial Dynamic|Structured shift|Created manually|Edited manually|\s*)\)\s*$/i;

export interface RelationshipStep {
    when: string;
    what: string;
}

/** The history as a reader sees it. One step that only repeats the feeling is no history. */
export function relationshipSteps(relationship: Relationship | undefined): RelationshipStep[] {
    const steps = (relationship?.history || [])
        .map((entry: RelationshipHistoryEntry) => {
            const when = String(entry.chapter || '').trim();
            const what = String(entry.change || entry.feeling || '')
                .replace(FILING_NOTE, '')
                .trim();
            return { when: STEP_LABELS[when] || when, what };
        })
        .filter((step) => step.what);
    return steps.length === 1 && steps[0].what === relationship?.current?.trim() ? [] : steps;
}
