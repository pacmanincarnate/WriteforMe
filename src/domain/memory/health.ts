/**
 * @module domain/memory/health
 * Pure universal health analyzer for `UnifiedStoryMemory` (orphan places, overdue/stale
 * flags, custody-vs-slot mismatches, likely duplicates, Status Quo duplication, embeddings).
 */

import type { UnifiedStoryMemory } from '@/types/memory';
import { isStatusQuoTopic } from './canonKeyHelpers';
import { isAcceptableEntityAlias, normalizeEntityName } from './entityCollisionGuard';
import { textMatchesEntityLabel } from './entityLinker';

export type MemoryHealthIssueKind =
    | 'embeddings_inactive'
    | 'custody_slot_mismatch'
    | 'orphan_place'
    | 'overdue_flag'
    | 'duplicate_entity'
    | 'low_signal_alias'
    | 'status_quo_duplicate';

export interface MemoryHealthIssue {
    kind: MemoryHealthIssueKind;
    severity: 'warning' | 'info';
    message: string;
    entityId?: string;
    suggestedParentId?: string;
    flagId?: string;
    slotId?: string;
}

export interface MemoryHealthOptions {
    embeddingsConfigured?: boolean;
    embeddingProvider?: string;
    hasMissingEmbeddingKey?: boolean;
}

export interface MemoryHealthReport {
    issues: MemoryHealthIssue[];
    orphanPlaces: number;
    overdueFlags: number;
    custodyMismatches: number;
    duplicateEntities: number;
}

function parseSeq(coord: string | null | undefined): number {
    const m = /^(\d+)\./.exec(String(coord || ''));
    return m ? parseInt(m[1], 10) : 0;
}

function tokenOverlap(a: readonly string[], b: readonly string[]): number {
    if (a.length === 0 || b.length === 0) return 0;
    const sa = new Set(a);
    const sb = new Set(b);
    let shared = 0;
    for (const t of sa) {
        if (sb.has(t)) shared++;
    }
    return shared / (sa.size + sb.size - shared);
}

/** Returns true when a cloud embedding provider is selected without a corresponding API key. */
export function hasMissingCloudEmbeddingKey(
    embeddingProvider: string | null | undefined,
    keys: { apiKey?: string; openRouterKey?: string; nanoGptKey?: string }
): boolean {
    const provider = String(embeddingProvider || '').trim().toLowerCase();
    if (provider === 'gemini') return !String(keys.apiKey || '').trim();
    if (provider === 'openrouter') return !String(keys.openRouterKey || '').trim();
    if (provider === 'nanogpt') return !String(keys.nanoGptKey || '').trim();
    return false;
}

/** Analyzes live `UnifiedStoryMemory` for structural defects across any genre. */
export function analyzeMemoryHealth(
    memory: UnifiedStoryMemory,
    opts: MemoryHealthOptions = {}
): MemoryHealthReport {
    const issues: MemoryHealthIssue[] = [];
    const currentDay = Number.isFinite(memory.world_clock?.story_day) ? memory.world_clock.story_day : 0;
    const currentSeq = parseSeq(memory.world_clock?.last_coord);
    const liveEntities = Object.values(memory.entities).filter((e) => e && !e.merged_into_id);

    if (opts.hasMissingEmbeddingKey) {
        issues.push({
            kind: 'embeddings_inactive',
            severity: 'warning',
            message: `Embeddings (${opts.embeddingProvider || 'cloud'}) have no API key; dense dedup and hybrid canon search are inactive.`
        });
    } else if (opts.embeddingsConfigured === false) {
        issues.push({
            kind: 'embeddings_inactive',
            severity: 'info',
            message: 'Embeddings are inactive; canon search falls back to BM25 and token overlap.'
        });
    }

    // 1. Custody-vs-slot mismatches
    let custodyMismatches = 0;
    for (const slot of memory.state_slots) {
        if (slot.valid_until_coord !== null || slot.slot_key !== 'custody_state' || slot.value !== 'carried') {
            continue;
        }
        const ent = memory.entities[slot.entity_id];
        const holder = ent?.attached_to ? memory.entities[ent.attached_to] : undefined;
        if (holder?.primitive === 'place') {
            custodyMismatches++;
            issues.push({
                kind: 'custody_slot_mismatch',
                severity: 'warning',
                entityId: slot.entity_id,
                slotId: slot.id,
                message: `${ent?.canonical_name || slot.entity_id} is marked "carried" while attached to ${holder.canonical_name}.`
            });
        }
    }

    // 2. Orphan places whose name contains a shorter seeded parent place
    let orphanPlaces = 0;
    const places = liveEntities.filter((e) => e.primitive === 'place');
    for (const child of places) {
        if (child.parent_place_id) continue;
        let bestParentId: string | null = null;
        let bestLen = 0;
        for (const parent of places) {
            if (parent.id === child.id) continue;
            for (const lbl of [parent.canonical_name, ...parent.aliases]) {
                const candidates = [lbl.trim()];
                const parenMatch = /^([^()]+?)\s*\(([^()]+)\)\s*$/.exec(lbl.trim());
                if (parenMatch) {
                    candidates.push(parenMatch[1].trim());
                    candidates.push(parenMatch[2].trim());
                }
                for (const clean of candidates) {
                    if (clean.length < 6 || clean.length >= child.canonical_name.length) continue;
                    if (textMatchesEntityLabel(child.canonical_name, clean) && clean.length > bestLen) {
                        bestParentId = parent.id;
                        bestLen = clean.length;
                    }
                }
            }
        }
        if (bestParentId) {
            orphanPlaces++;
            issues.push({
                kind: 'orphan_place',
                severity: 'warning',
                entityId: child.id,
                suggestedParentId: bestParentId,
                message: `${child.canonical_name} has no parent place (matches ${memory.entities[bestParentId]?.canonical_name || bestParentId}).`
            });
        }
    }

    // 3. Overdue deadline flags & long-lived unresolved flags
    let overdueFlags = 0;
    for (const flag of memory.pinned_flags) {
        if (flag.resolved_at_coord !== null) continue;
        const isPastDue = typeof flag.due_day === 'number' && flag.due_day < currentDay;
        const ageSeq = currentSeq > 0 ? currentSeq - parseSeq(flag.created_coord) : 0;
        const isStale = flag.flag_kind !== 'hazard' && ageSeq >= 3;
        if (isPastDue || isStale) {
            overdueFlags++;
            issues.push({
                kind: 'overdue_flag',
                severity: isPastDue ? 'warning' : 'info',
                flagId: flag.id,
                entityId: flag.entity_id,
                message: isPastDue
                    ? `Past-due flag (due Day ${flag.due_day}, now Day ${currentDay}): ${flag.statement.slice(0, 80)}`
                    : `Open since Scene ${flag.created_coord} (${ageSeq}+ sequences): ${flag.statement.slice(0, 80)}`
            });
        }
    }

    // 4. Duplicate candidate entities (same primitive, high token overlap)
    let duplicateEntities = 0;
    const nonChar = liveEntities.filter((e) => e.primitive !== 'world' && e.primitive !== 'character_ref');
    for (let i = 0; i < nonChar.length; i++) {
        const na = normalizeEntityName(nonChar[i].canonical_name);
        for (let j = i + 1; j < nonChar.length; j++) {
            if (nonChar[i].primitive !== nonChar[j].primitive) continue;
            const nb = normalizeEntityName(nonChar[j].canonical_name);
            if (tokenOverlap(na.tokens, nb.tokens) >= 0.85) {
                duplicateEntities++;
                issues.push({
                    kind: 'duplicate_entity',
                    severity: 'info',
                    entityId: nonChar[j].id,
                    message: `Possible duplicate: "${nonChar[i].canonical_name}" and "${nonChar[j].canonical_name}".`
                });
            }
        }
    }

    // 5. Low-signal aliases
    for (const ent of nonChar) {
        for (const alias of ent.aliases) {
            if (!isAcceptableEntityAlias(alias, ent.canonical_name)) {
                issues.push({
                    kind: 'low_signal_alias',
                    severity: 'info',
                    entityId: ent.id,
                    message: `Low-signal alias "${alias}" on ${ent.canonical_name}.`
                });
            }
        }
    }

    // 6. Status Quo Setting duplicate full copy
    const sqEntries = memory.canon_entries.filter(
        (c) =>
            c.status === 'active' &&
            c.authority === 'user_canon' &&
            isStatusQuoTopic(c.topic)
    );
    if (sqEntries.length >= 2) {
        const firstNorm = sqEntries[0].statement.replace(/\s+/g, ' ').trim();
        const overlapsLater = sqEntries.slice(1).some((later) => {
            const laterNorm = later.statement.replace(/\s+/g, ' ').trim();
            return laterNorm.length >= 60 && firstNorm.includes(laterNorm);
        });
        if (overlapsLater) {
            issues.push({
                kind: 'status_quo_duplicate',
                severity: 'warning',
                message: 'Opening Status Quo Setting canon entry duplicates subsequent chunks.'
            });
        }
    }

    return { issues, orphanPlaces, overdueFlags, custodyMismatches, duplicateEntities };
}
