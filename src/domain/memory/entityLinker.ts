/**
 * @module domain/memory/entityLinker
 * Zero-LLM entity auto-linker mapping canon entry text to canonical entity IDs
 * so imported docs, World Builder output, and manual entries feed Stage 2 pulls.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import type { UnifiedStoryMemory } from '@/types/memory';

function escapeRegex(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function textMatchesLabel(text: string, label: string): boolean {
    const clean = label.trim();
    if (clean.length < 3) return false;
    const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(clean)}(?:$|[^a-z0-9])`, 'i');
    return rx.test(text);
}

/** Matches free text against live non-world entity canonical names and aliases. */
export function linkTextToEntityIds(
    memory: UnifiedStoryMemory,
    text: string,
    maxLinks = 6
): string[] {
    const clean = String(text || '').trim();
    if (!clean) return [WORLD_SINGLETON_ID];

    const matched: string[] = [];
    for (const ent of Object.values(memory.entities)) {
        if (!ent || ent.merged_into_id || ent.primitive === 'world') continue;
        const labels = [ent.canonical_name, ...ent.aliases];
        if (labels.some((lbl) => textMatchesLabel(clean, lbl))) {
            matched.push(ent.id);
            if (matched.length >= maxLinks) break;
        }
    }

    return matched.length > 0 ? matched : [WORLD_SINGLETON_ID];
}

/**
 * Re-links active `canon_entries` currently tagged only to `world_main` after new
 * places/groups/objects are seeded (e.g., following World Builder or Init).
 */
export function relinkWorldOnlyCanonEntries(memory: UnifiedStoryMemory): number {
    let updated = 0;
    for (const entry of memory.canon_entries) {
        if (!entry || entry.status !== 'active') continue;
        const isWorldOnly =
            entry.entity_ids.length === 0 ||
            (entry.entity_ids.length === 1 && entry.entity_ids[0] === WORLD_SINGLETON_ID);
        if (!isWorldOnly) continue;
        const linked = linkTextToEntityIds(
            memory,
            `${entry.topic || ''} ${entry.statement}`
        );
        if (!(linked.length === 1 && linked[0] === WORLD_SINGLETON_ID)) {
            entry.entity_ids = linked;
            updated++;
        }
    }
    return updated;
}
