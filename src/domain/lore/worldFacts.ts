/**
 * @module domain/lore/worldFacts
 * Turns what a writer brings in, a document or a lorebook, into facts about the world.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { lorebookToLoreItems, type ImportedLorebook } from '@/domain/imports';
import {
    linkTextToEntityIds,
    migrateLegacyStoryToUnifiedMemory,
    type LegacyMigratableStory
} from '@/domain/memory';
import type { CanonEntry, UnifiedStoryMemory } from '@/types';
import { loreDocumentTitle } from './importedFiles';
import { chunkLoreText } from './loreBoundaryChunker';

function toFacts(
    items: readonly unknown[],
    prefix: string,
    extra: (item: Record<string, unknown>) => Partial<CanonEntry>
): CanonEntry[] {
    const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    return items.map((raw, index) => {
        const item = (raw || {}) as Record<string, unknown>;
        const topic = String(item.topic || item.title || `Part ${index + 1}`).trim();
        const statement = String(item.detail || item.text || item.content || '').trim();
        return {
            id: `${prefix}_${stamp}_${index}`,
            topic,
            statement: statement || topic,
            entity_ids: [WORLD_SINGLETON_ID],
            category: 'general',
            scope: 'global',
            authority: 'user_canon',
            salience: 0.75,
            created_coord: '0.0',
            valid_from_coord: '0.0',
            parent_canon_id: null,
            status: 'active',
            ...extra(item)
        };
    });
}

/** The text of a document, one fact for each passage about one thing. */
export function documentFacts(text: string, filename: string): CanonEntry[] {
    const passages = chunkLoreText(
        text,
        null,
        null,
        `Imported from ${filename}`,
        loreDocumentTitle(filename)
    );
    return toFacts(passages, 'canon_imp', ({ docTitle, sectionTitle }) => ({
        ...(typeof docTitle === 'string' && docTitle ? { doc_title: docTitle } : {}),
        ...(typeof sectionTitle === 'string' && sectionTitle ? { section_title: sectionTitle } : {})
    }));
}

/** The entries of a lorebook that are switched on and have text. */
export function lorebookFacts(book: ImportedLorebook): CanonEntry[] {
    return toFacts(lorebookToLoreItems(book), 'canon_lb', () => ({ salience: 0.78, doc_title: book.name }));
}

/** The story with the facts added, each tied to the people and places it names. */
export function withWorldFacts<TStory extends { memory?: UnifiedStoryMemory }>(
    story: TStory,
    facts: readonly CanonEntry[]
): TStory {
    const memory: UnifiedStoryMemory =
        story.memory?.version === 1
            ? story.memory
            : migrateLegacyStoryToUnifiedMemory({ ...story } as LegacyMigratableStory);
    const linked = facts.map((fact) => ({
        ...fact,
        entity_ids: linkTextToEntityIds(memory, `${fact.topic || ''} ${fact.statement}`)
    }));
    return { ...story, memory: { ...memory, canon_entries: [...memory.canon_entries, ...linked] } };
}
