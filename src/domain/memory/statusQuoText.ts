/**
 * @module domain/memory/statusQuoText
 * The opening situation is one text on the Overview and a few facts on the World page. A part changed
 * or deleted there changes the text too; otherwise the next outline would bring the old part back.
 */

import { isStatusQuoTopic } from './canonKeyHelpers';
import { storyMemoryOf } from './storyNow';

const plain = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * What changes in the story's opening situation when the fact `id` becomes `statement`, or goes when
 * that is null. Read before the fact itself changes. Empty when the text does not hold the fact.
 */
export function statusQuoChange(
    story: object,
    id: string,
    statement: string | null
): { status_quo?: string } {
    const text = (story as { status_quo?: unknown }).status_quo;
    const parts = storyMemoryOf(story).canon_entries.filter((entry) => isStatusQuoTopic(entry.topic));
    const part = parts.find((entry) => entry.id === id);
    if (typeof text !== 'string' || !text || !part || part.statement === statement) return {};
    if (plain(parts.map((entry) => entry.statement).join(' ')) === plain(text)) {
        const kept = parts.map((entry) => (entry.id === id ? statement : entry.statement));
        return { status_quo: kept.filter(Boolean).join('\n\n') };
    }
    if (!text.includes(part.statement)) return {};
    const changed = text.replace(part.statement, () => statement ?? '');
    return { status_quo: changed.replace(/\n{3,}/g, '\n\n').trim() };
}
