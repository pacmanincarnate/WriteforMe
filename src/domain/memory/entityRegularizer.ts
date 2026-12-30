/**
 * @module domain/memory/entityRegularizer
 * Deterministic canonicalization splitting LLM-emitted entity names into bare noun labels,
 * structured `owner_id`, and non-identifying `qualifiers`.
 */

import type { EntityCandidateInput, EntityPrimitive, TrackedEntity, UnifiedStoryMemory } from '@/types/memory';
import {
    LEADING_ARTICLE_RX,
    extractLeadingNamedPossessiveOwner,
    mergeQualifiers
} from './entityNameHelpers';

const LEADING_COUNT_RX = /^(?:two|three|four|five|six|seven|eight|nine|ten|several|few|pair\s+of|[2-9]|1\d)\s+/i;
const LEADING_STATE_ADJ_RX = /^(?:open|opened|closed|shut|empty|half[- ]empty|unwashed|gaped|unzipped|zipped|cooked|wet|dirty|clean|cracked)\s+/i;
const TRAILING_OBJECT_CLAUSE_RX = /\s+(?:from|with|in|at|on)\s+(?:the\s+|a\s+|an\s+|[a-z0-9'’]+(?:'s|’s)\s+)?[a-z0-9'’\s-]+$/i;
const INTERIOR_ROOM_WORD_RX =
    /\b(?:kitchen|bedroom|bathroom|basement|family room|living room|dining room|attic|mudroom|garage|hallway|office|study|parlor|cellar|foyer)\b/i;
const PLACE_FIXTURE_BUNDLE_RX = /\s+(?:and|off\s+the)\s+([a-z0-9'’\s-]+)$/i;
const PARENTHETICAL_SUFFIX_RX = /\s*\(([^)]+)\)\s*$/;

function countMeaningfulWords(text: string): number {
    return text
        .toLowerCase()
        .replace(LEADING_ARTICLE_RX, '')
        .split(/\s+/)
        .filter((w) => w.length > 0 && w !== 'the' && w !== 'a' && w !== 'an').length;
}

/** Resolves a possessive first name or full name unambiguously to a live `character_ref` entity ID. */
export function resolveOwnerEntityByName(
    memory: UnifiedStoryMemory,
    rawOwnerName: string | null | undefined
): string | null {
    const clean = String(rawOwnerName || '').trim().toLowerCase();
    if (clean.length < 2) return null;
    const chars = Object.values(memory.entities).filter(
        (e) => !e.merged_into_id && e.primitive === 'character_ref'
    );
    const exactFull = chars.filter(
        (c) =>
            c.canonical_name.toLowerCase() === clean ||
            c.aliases.some((al) => al.toLowerCase() === clean)
    );
    if (exactFull.length === 1) return exactFull[0].id;
    const byFirst = chars.filter((c) => {
        const first = c.canonical_name.trim().toLowerCase().split(/\s+/)[0];
        return first === clean;
    });
    return byFirst.length === 1 ? byFirst[0].id : null;
}

/** Returns a short lowercase slug of an owner's first name for readable object IDs. */
export function ownerIdToSlug(memory: UnifiedStoryMemory, ownerId?: string | null): string | null {
    if (!ownerId) return null;
    const owner: TrackedEntity | undefined = memory.entities[ownerId];
    if (!owner || owner.merged_into_id) return null;
    const first = owner.canonical_name.trim().split(/\s+/)[0] || '';
    const slug = first.toLowerCase().replace(/[^a-z0-9]+/g, '');
    return slug.length >= 2 ? slug.slice(0, 16) : null;
}

function regularizeObjectName(
    memory: UnifiedStoryMemory,
    rawName: string,
    explicitOwnerId?: string | null
): { name: string; ownerId: string | null; qualifiers: string[] } {
    let cur = rawName.trim().replace(/\s+/g, ' ');
    let ownerId: string | null = explicitOwnerId || null;
    const qualifiers: string[] = [];

    // Strip leading article once before owner/count/state extraction
    cur = cur.replace(LEADING_ARTICLE_RX, '').trim();

    // Extract leading named possessive owner when it resolves unambiguously to a live character
    const ownerToken = extractLeadingNamedPossessiveOwner(cur);
    if (ownerToken) {
        const resolvedOwner = resolveOwnerEntityByName(memory, ownerToken);
        const ownerMatch = /^(?:[a-z0-9]+['’]s)\s+/i.exec(cur);
        const ownerAgrees = !explicitOwnerId || !resolvedOwner || resolvedOwner === explicitOwnerId;
        if (ownerMatch && ownerAgrees && (resolvedOwner || explicitOwnerId)) {
            if (!ownerId && resolvedOwner) ownerId = resolvedOwner;
            const remainder = cur.slice(ownerMatch[0].length).trim();
            if (remainder.length >= 2 && (ownerId || resolvedOwner)) {
                cur = remainder;
            }
        }
    }

    // Re-strip leading article after possessive (rare) and extract trailing parenthetical note
    cur = cur.replace(LEADING_ARTICLE_RX, '').trim();
    const paren = PARENTHETICAL_SUFFIX_RX.exec(cur);
    if (paren) {
        const prefix = cur.slice(0, paren.index).trim();
        if (countMeaningfulWords(prefix) >= 1) {
            qualifiers.push(paren[1].trim());
            cur = prefix;
        }
    }

    // Extract leading quantity (never 4-digit years like "2009")
    const countMatch = LEADING_COUNT_RX.exec(cur);
    if (countMatch) {
        const remainder = cur.slice(countMatch[0].length).trim();
        if (countMeaningfulWords(remainder) >= 1) {
            qualifiers.push(countMatch[0].trim().toLowerCase());
            cur = remainder;
        }
    }

    // Extract leading transient state adjectives (loop up to 2, e.g. "open unwashed")
    for (let i = 0; i < 2; i++) {
        const stateMatch = LEADING_STATE_ADJ_RX.exec(cur);
        if (!stateMatch) break;
        const remainder = cur.slice(stateMatch[0].length).trim();
        if (countMeaningfulWords(remainder) >= 1) {
            qualifiers.push(stateMatch[0].trim().toLowerCase());
            cur = remainder;
        } else {
            break;
        }
    }

    // Extract trailing location/origin/wrapping clause when at least 2 meaningful head words remain
    const tailMatch = TRAILING_OBJECT_CLAUSE_RX.exec(cur);
    if (tailMatch) {
        const prefix = cur.slice(0, tailMatch.index).trim();
        if (countMeaningfulWords(prefix) >= 2) {
            qualifiers.push(tailMatch[0].trim());
            cur = prefix;
        }
    }

    return { name: cur || rawName.trim(), ownerId, qualifiers };
}

function regularizePlaceName(rawName: string): { name: string; qualifiers: string[] } {
    const clean = rawName.trim().replace(/\s+/g, ' ');
    const match = PLACE_FIXTURE_BUNDLE_RX.exec(clean);
    if (!match) return { name: clean, qualifiers: [] };
    const prefix = clean.slice(0, match.index).trim();
    const suffix = match[1].trim();
    // Preserve multi-room compounds ("the kitchen and basement office") and address/parenthetical names
    if (/\([^)]*\)/.test(clean)) return { name: clean, qualifiers: [] };
    if (!INTERIOR_ROOM_WORD_RX.test(prefix)) return { name: clean, qualifiers: [] };
    if (INTERIOR_ROOM_WORD_RX.test(suffix) && !/\boff\s+the\b/i.test(match[0])) {
        return { name: clean, qualifiers: [] };
    }
    if (countMeaningfulWords(prefix) < 2) return { name: clean, qualifiers: [] };
    return {
        name: prefix,
        qualifiers: [/\boff\s+the\b/i.test(match[0]) ? match[0].trim() : suffix]
    };
}

const FURNITURE_PLACE_HEAD_RX =
    /\b(?:side\s+table|end\s+table|coffee\s+table|nightstand|table|desk|armchair|chair|couch|sofa|stool|counter|island|windowsill|sill|shelf|bookshelf|dresser|wardrobe|cabinet|bed)\s*$/i;

/** Returns true when a label names standalone furniture/fixture rather than a traversable room. */
export function isLikelyFurniturePlace(canonicalName: string): boolean {
    const clean = String(canonicalName || '').trim().replace(LEADING_ARTICLE_RX, '');
    if (!clean) return false;
    return FURNITURE_PLACE_HEAD_RX.test(clean);
}

/**
 * Deterministically splits a candidate's `canonical_name` into a clean bare noun label,
 * structured `owner_id`, and non-identifying `qualifiers` (idempotent on re-runs).
 */
export function regularizeEntityCandidate(
    memory: UnifiedStoryMemory,
    candidate: EntityCandidateInput
): EntityCandidateInput {
    const primitive: EntityPrimitive = candidate.primitive;
    const rawName = String(candidate.canonical_name || '').trim().replace(/\s+/g, ' ');
    if (!rawName) return candidate;

    if (primitive === 'object') {
        const { name, ownerId, qualifiers } = regularizeObjectName(memory, rawName, candidate.owner_id);
        const mergedQualifiers = mergeQualifiers(candidate.qualifiers, qualifiers.join('; '));
        return {
            ...candidate,
            canonical_name: name,
            ...(ownerId ? { owner_id: ownerId } : {}),
            ...(mergedQualifiers ? { qualifiers: mergedQualifiers } : {})
        };
    }

    if (primitive === 'place') {
        const { name, qualifiers } = regularizePlaceName(rawName);
        const mergedQualifiers = mergeQualifiers(candidate.qualifiers, qualifiers.join('; '));
        return {
            ...candidate,
            canonical_name: name,
            ...(mergedQualifiers ? { qualifiers: mergedQualifiers } : {})
        };
    }

    return { ...candidate, canonical_name: rawName };
}
