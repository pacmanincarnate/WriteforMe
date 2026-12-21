/**
 * @module domain/memory/entityLinker
 * Zero-LLM entity auto-linker mapping canon entry text to canonical entity IDs
 * so imported docs, World Builder output, and manual entries feed Stage 2 pulls.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import type { TrackedEntity, UnifiedStoryMemory } from '@/types/memory';

function escapeRegex(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Word-boundary case-insensitive label match (avoids `"the tab"` hitting `"the table"`). */
export function textMatchesEntityLabel(text: string, label: string): boolean {
    const clean = label.trim();
    if (clean.length < 3) return false;
    const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(clean)}(?:$|[^a-z0-9])`, 'i');
    return rx.test(text);
}

/** Splits long `Status Quo Setting` text into paragraph chunks while merging tiny headings/tails. */
export function splitStatusQuoParagraphs(fullStatement: string): string[] {
    const clean = String(fullStatement || '').trim();
    if (!clean) return [];
    if (clean.length <= 900) return [clean];
    const paragraphs = clean
        .split(/\n\s*\n+/)
        .map((p) => p.trim())
        .filter(Boolean)
        .reduce<string[]>((acc, p) => {
            if (acc.length > 0 && p.length < 80) {
                acc[acc.length - 1] = `${acc[acc.length - 1]}\n\n${p}`;
            } else {
                acc.push(p);
            }
            return acc;
        }, []);
    return paragraphs.length >= 2 ? paragraphs : [clean];
}

/**
 * Adds parenthetical-stripped base aliases (e.g. `"62 Wickliffe Place (the Schulman house)"`
 * -> `"62 Wickliffe Place"`) so canon auto-linking and setting resolution match clean addresses.
 */
export function addParentheticalAliases(
    memory: UnifiedStoryMemory,
    entityIds: readonly string[]
): number {
    let added = 0;
    for (const id of entityIds) {
        const ent = memory.entities[id];
        if (!ent || ent.merged_into_id || ent.primitive !== 'place') continue;
        if (!/\([^)]+\)/.test(ent.canonical_name)) continue;
        const base = ent.canonical_name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
        if (base.length < 4) continue;
        if (base.toLowerCase() === ent.canonical_name.toLowerCase()) continue;
        if (ent.aliases.some((a) => a.toLowerCase() === base.toLowerCase())) continue;
        ent.aliases.push(base);
        added++;
    }
    return added;
}

function createsPlaceParentCycle(
    memory: UnifiedStoryMemory,
    childId: string,
    parentId: string
): boolean {
    if (childId === parentId) return true;
    const seen = new Set<string>([childId]);
    let cur: string | null | undefined = parentId;
    while (cur && !seen.has(cur)) {
        seen.add(cur);
        const ent: TrackedEntity | undefined = memory.entities[cur];
        if (!ent?.parent_place_id) return false;
        if (ent.parent_place_id === childId) return true;
        cur = ent.parent_place_id;
    }
    return cur === childId;
}

/**
 * Deterministically links newly seeded sub-sites (e.g. `"the kitchen and basement office
 * at 62 Wickliffe Place"`) under their containing seeded parent place (`"62 Wickliffe Place"`).
 */
export function inferInitialPlaceParents(
    memory: UnifiedStoryMemory,
    placeIds: readonly string[]
): number {
    const places = placeIds
        .map((id) => memory.entities[id])
        .filter((e): e is NonNullable<typeof e> => Boolean(e && !e.merged_into_id && e.primitive === 'place'));
    let linked = 0;
    for (const child of places) {
        if (child.parent_place_id) continue;
        let bestParentId: string | null = null;
        let bestLen = 0;
        for (const parent of places) {
            if (parent.id === child.id) continue;
            if (createsPlaceParentCycle(memory, child.id, parent.id)) continue;
            const labels = [parent.canonical_name, ...parent.aliases].filter((lbl) => lbl.trim().length >= 6);
            for (const lbl of labels) {
                const trimmed = lbl.trim();
                if (trimmed.length >= child.canonical_name.length) continue;
                if (textMatchesEntityLabel(child.canonical_name, trimmed) && trimmed.length > bestLen) {
                    bestParentId = parent.id;
                    bestLen = trimmed.length;
                }
            }
        }
        if (bestParentId) {
            child.parent_place_id = bestParentId;
            linked++;
        }
    }
    return linked;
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
        if (labels.some((lbl) => textMatchesEntityLabel(clean, lbl))) {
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
