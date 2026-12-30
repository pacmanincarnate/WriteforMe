/**
 * @module domain/memory/canonEntryText
 * What a fact about the world says of itself on screen: its name, what kind it is, where it came
 * from and when it starts to be true. The usual answers are left out: a fact planned with the story,
 * true from its first page, says neither.
 */

import type { CanonEntry } from '@/types/memory';
import { isStatusQuoTopic } from './canonKeyHelpers';

type EntryLike = Partial<CanonEntry> & { detail?: string };

export const CANON_CATEGORY_LABELS: Record<string, string> = {
    general: 'General',
    world_rule: 'Rule',
    system: 'System',
    faction: 'Group',
    history: 'History',
    culture: 'Tradition',
    geography: 'Place',
    entity_trait: 'Trait',
    imported_doc: 'Document'
};

/** The opening situation is filed in parts, as "Status Quo — Rules and norms (2)". */
const STATUS_QUO_PART = /^Status Quo\s+—\s+(.+)$/i;
const STATUS_QUO = 'Status quo';

/** The name on the card. A part of the opening situation goes by its own heading. */
export function canonName(entry: EntryLike): string {
    const topic = (entry.topic || '').trim();
    if (!isStatusQuoTopic(topic)) return topic || canonKind(entry) || 'Fact';
    return STATUS_QUO_PART.exec(topic)?.[1] || STATUS_QUO;
}

/** The stored topic after a rename. A part of the opening situation keeps the mark it is found by. */
export function renamedTopic(entry: EntryLike, name: string): string {
    if (name === canonName(entry)) return entry.topic || name;
    return isStatusQuoTopic(entry.topic) ? `Status Quo — ${name}` : name;
}

function canonKind(entry: EntryLike): string {
    if (isStatusQuoTopic(entry.topic)) return STATUS_QUO;
    const category = entry.category || 'general';
    if (category === 'general') return '';
    const known = CANON_CATEGORY_LABELS[category];
    return known || category.charAt(0).toUpperCase() + category.slice(1).replace(/_/g, ' ');
}

const isFromTheStart = (coord: string | undefined): boolean => !coord || coord === '0.0' || coord === '1.1';

function canonSource(entry: EntryLike): string {
    if (entry.user_edited) return 'Edited by you';
    if (entry.id?.startsWith('canon_ui_')) return 'Added by you';
    if (entry.authority === 'prose_derived') {
        return entry.created_coord && entry.created_coord !== '0.0'
            ? `Found in Scene ${entry.created_coord}`
            : 'Found in the prose';
    }
    if (entry.doc_title) return `From ${entry.doc_title}`;
    return /^canon_(?:imp|up|lb)_/.test(entry.id || '') ? 'Imported' : '';
}

/** Kind, source and start, for the line under the name. */
export function canonFacts(entry: EntryLike): string[] {
    const kind = canonKind(entry);
    const from = entry.valid_from_coord;
    const isLater =
        !isFromTheStart(from) && !(entry.authority === 'prose_derived' && from === entry.created_coord);
    return [
        kind === canonName(entry) ? '' : kind,
        canonSource(entry),
        isLater ? `True from Scene ${from}` : ''
    ].filter(Boolean);
}
