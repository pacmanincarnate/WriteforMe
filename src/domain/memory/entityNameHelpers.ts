/**
 * @module domain/memory/entityNameHelpers
 * Pure normalization, subtype validation, alias filtering, and phrase-matching helpers
 * backing `entityCollisionGuard`.
 */

import { ENTITY_ID_PREFIX, ENTITY_SUBTYPES } from '@/config/entityRegistry';
import type { EntityPrimitive, TrackedEntity, UnifiedStoryMemory } from '@/types/memory';

export interface NormalizedEntityName {
    fullKey: string;
    headNounKey: string;
    tokens: string[];
}

export const LEADING_ARTICLE_RX = /^(?:the|a|an)\s+/i;
const LEADING_POSSESSIVE_RX = /^(?:[a-z0-9]+['’]s|his|her|their|its|my|our|your)\s+/i;
const LEADING_NAMED_POSSESSIVE_RX = /^(?:(?:the|a|an)\s+)?([a-z0-9]+)['’]s\s+/i;
const DESCRIPTIVE_CLAUSE_RX = /\s+(?:with|in|at|on|from|behind|near|beside|under|parked|sitting)\b.*$/i;
const TRAILING_OBJECT_LOCATION_RX = /\s+(?:at|on)\s+the\s+[a-z0-9'’\s-]+$/i;

const STATE_ADJECTIVES = new Set([
    'open', 'opened', 'closed', 'shut', 'empty', 'full', 'half', 'wet', 'dry',
    'damaged', 'broken', 'used', 'unused', 'dirty', 'clean', 'unwashed', 'warm', 'cold', 'lit', 'dark'
]);

export const GENERIC_NON_UNIQUE_ALIASES = new Set([
    'bottle', 'chair', 'phone', 'bag', 'bags', 'box', 'boxes', 'room', 'door', 'glass',
    'lamp', 'top', 'hoodie', 'plate', 'knife', 'cup', 'key', 'book', 'note', 'paper'
]);

export const PLACE_INTERIOR_CONTAINMENT_SUBTYPES = new Set([
    'site', 'room', 'building', 'place', 'region', 'settlement'
]);

const GENERIC_POSSESSIVE_PRONOUNS = new Set([
    'it', 'one', 'who', 'somebody', 'someone', 'anybody', 'anyone',
    'everybody', 'everyone', 'nobody', 'he', 'she', 'they', 'his',
    'her', 'its', 'our', 'their', 'your'
]);

const GENERIC_ALIAS_FILLER = new Set([
    'thing', 'stuff', 'item', 'object', 'piece', 'part', 'one', 'other',
    'that', 'this', 'it', 'spot', 'place', 'tab',
    'floor', 'shop', 'mill', 'room', 'house', 'street', 'road',
    'office', 'store', 'building', 'hall', 'yard', 'car', 'sedan'
]);

const NON_HEAD_MODIFIERS = new Set([
    'old', 'new', 'small', 'big', 'large', 'little', 'dark', 'main', 'front', 'back',
    'locked', 'broken', 'brass', 'iron', 'wooden', 'silver', 'gold', 'black', 'white',
    'red', 'blue', 'green', 'hidden', 'secret'
]);

const VALID_SUBTYPES_BY_PRIMITIVE: ReadonlyMap<EntityPrimitive, ReadonlySet<string>> = (() => {
    const map = new Map<EntityPrimitive, Set<string>>();
    for (const spec of ENTITY_SUBTYPES) {
        const set = map.get(spec.primitive) || new Set<string>();
        set.add(spec.subtype.toLowerCase());
        map.set(spec.primitive, set);
    }
    return map;
})();

export function defaultSubtypeFor(primitive: EntityPrimitive): string {
    switch (primitive) {
        case 'world':
            return 'global';
        case 'place':
            return 'site';
        case 'connector':
            return 'door';
        case 'object':
            return 'tool';
        case 'group':
            return 'faction';
        case 'character_ref':
            return 'cast';
    }
}

/** Validates a candidate subtype against `ENTITY_SUBTYPES`, falling back to primitive default. */
export function sanitizeEntitySubtype(primitive: EntityPrimitive, rawSubtype?: string | null): string {
    const clean = String(rawSubtype || '').trim().toLowerCase();
    const valid = VALID_SUBTYPES_BY_PRIMITIVE.get(primitive);
    if (clean && valid?.has(clean)) return clean;
    return defaultSubtypeFor(primitive);
}

/**
 * Strips trailing transient location phrases from object names (e.g.
 * `"the three duffel bags at the hedge gap"` -> `"the three duffel bags"`)
 * while preserving names whose head phrase is shorter than two meaningful words.
 */
export function stripObjectLocationSuffix(rawName: string): string {
    const clean = String(rawName || '').trim().replace(/\s+/g, ' ');
    if (!clean) return clean;
    const match = TRAILING_OBJECT_LOCATION_RX.exec(clean);
    if (!match) return clean;
    const prefix = clean.slice(0, match.index).trim();
    const meaningfulWords = prefix
        .toLowerCase()
        .replace(LEADING_ARTICLE_RX, '')
        .split(/\s+/)
        .filter((w) => w.length > 0 && w !== 'the' && w !== 'a' && w !== 'an');
    return meaningfulWords.length >= 2 ? prefix : clean;
}

/** Returns true when another live entity of the same primitive already owns `alias` (preserving named possessives). */
export function isAliasTakenByOtherEntity(
    memory: UnifiedStoryMemory,
    targetEntityId: string,
    alias: string
): boolean {
    const normalize = (s: string) =>
        s.trim().toLowerCase().replace(/[’`]/g, "'").replace(LEADING_ARTICLE_RX, '').trim();
    const clean = normalize(String(alias || ''));
    if (!clean) return false;
    const target = memory.entities[targetEntityId];
    if (!target) return false;
    for (const ent of Object.values(memory.entities)) {
        if (!ent || ent.merged_into_id || ent.id === targetEntityId) continue;
        if (ent.primitive !== target.primitive) continue;
        if ([ent.canonical_name, ...ent.aliases].some((lbl) => normalize(lbl) === clean)) {
            return true;
        }
    }
    return false;
}

export function extractLeadingNamedPossessiveOwner(rawName: string): string | null {
    const clean = String(rawName || '').trim().toLowerCase().replace(/[’`]/g, "'");
    const m = LEADING_NAMED_POSSESSIVE_RX.exec(clean);
    if (!m) return null;
    const owner = m[1];
    if (!owner || owner.length < 2 || GENERIC_POSSESSIVE_PRONOUNS.has(owner)) return null;
    return owner;
}

export function hasConflictingNamedOwner(nameA: string, nameB: string): boolean {
    const a = extractLeadingNamedPossessiveOwner(nameA);
    const b = extractLeadingNamedPossessiveOwner(nameB);
    return Boolean(a && b && a !== b);
}

const LEADING_STREET_ADDR_RX = /^(?:the\s+)?(\d{1,5}[a-z]?)\s+([a-z]{3,})/i;

/**
 * Returns true when both labels start with numeric street addresses sharing the same
 * street name token but using different house numbers (e.g. `214 Kirkside` vs `219 Kirkside`).
 */
export function hasConflictingStreetNumber(alias: string, canonicalName: string): boolean {
    const a = LEADING_STREET_ADDR_RX.exec(String(alias || '').trim());
    const b = LEADING_STREET_ADDR_RX.exec(String(canonicalName || '').trim());
    if (!a || !b) return false;
    return a[2].toLowerCase() === b[2].toLowerCase() && a[1].toLowerCase() !== b[1].toLowerCase();
}

/** Filters poetic/clause-length metaphors, conflicting street-number aliases, and ultra-generic filler aliases. */
export function isAcceptableEntityAlias(alias: string, canonicalName: string): boolean {
    const clean = String(alias || '').trim().replace(/\s+/g, ' ');
    if (clean.length < 3) return false;
    if (clean.toLowerCase() === String(canonicalName || '').trim().toLowerCase()) return false;
    const words = clean.split(' ').filter(Boolean);
    if (words.length > 4 || clean.length > 40) return false;
    const bare = clean.toLowerCase().replace(LEADING_ARTICLE_RX, '').trim();
    if (bare.length < 3 || GENERIC_ALIAS_FILLER.has(bare)) return false;
    if (hasConflictingStreetNumber(clean, canonicalName)) return false;
    return true;
}

/** Strips leading articles and possessives to compute normalized name and head-noun keys. */
export function normalizeEntityName(rawName: string): NormalizedEntityName {
    const rawTrimmed = String(rawName || '').trim().toLowerCase().replace(/[’`]/g, "'");
    const base = rawTrimmed.replace(/[^a-z0-9'\s-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!base) return { fullKey: '', headNounKey: '', tokens: [] };

    const stripLeading = (text: string): string => {
        let cur = text;
        for (let i = 0; i < 3; i++) {
            const next = cur
                .replace(LEADING_ARTICLE_RX, '')
                .replace(LEADING_POSSESSIVE_RX, '')
                .trim();
            if (next === cur) break;
            cur = next;
        }
        return cur;
    };

    const tokenize = (text: string): string[] =>
        text
            .replace(/'s\b/g, '')
            .split(/[\s-]+/)
            .map((t) => t.replace(/[^a-z0-9]/g, ''))
            .filter((t) => t.length > 0 && t !== 'the' && t !== 'a' && t !== 'an');

    const stripped = stripLeading(base);
    const tokens = tokenize(stripped);
    const headRaw = rawTrimmed
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[^a-z0-9'\s-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const headSource = stripLeading(headRaw).replace(DESCRIPTIVE_CLAUSE_RX, '').trim();
    const headBaseTokens = tokenize(headSource || stripped);
    const meaningful = headBaseTokens.filter((t) => !NON_HEAD_MODIFIERS.has(t));
    const headTokens = meaningful.length > 0 ? meaningful : headBaseTokens;
    const headNounKey = headTokens.length > 0 ? headTokens[headTokens.length - 1] : '';
    return { fullKey: tokens.join(' '), headNounKey, tokens };
}

/** Builds a prefixed canonical entity ID for a given primitive, display name, and optional owner slug. */
export function makePrefixedEntityId(
    primitive: EntityPrimitive,
    name: string,
    ownerSlug?: string | null
): string {
    const prefix = ENTITY_ID_PREFIX[primitive] || 'obj_';
    const baseSlug = normalizeEntityName(name).tokens.join('_').slice(0, 40) || 'entity';
    if (primitive === 'object' && ownerSlug) {
        const cleanOwner = ownerSlug.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 16);
        if (cleanOwner && !baseSlug.startsWith(`${cleanOwner}_`)) {
            return `${prefix}${cleanOwner}_${baseSlug}`.slice(0, 56);
        }
    }
    return `${prefix}${baseSlug}`;
}

/** Merges semicolon-separated qualifier strings without duplicate entries. */
export function mergeQualifiers(existing?: string, incoming?: string): string | undefined {
    const parts: string[] = [];
    const seen = new Set<string>();
    for (const src of [existing, incoming]) {
        if (!src) continue;
        for (const piece of src.split(';')) {
            const clean = piece.trim();
            if (!clean) continue;
            const key = clean.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            parts.push(clean);
        }
    }
    return parts.length > 0 ? parts.join('; ') : undefined;
}

/** Formats an entity for `<story_state>` / `<active_state>` showing owner without stale creation qualifiers. */
export function formatEntityDisplayLabel(
    memory: UnifiedStoryMemory,
    entity: TrackedEntity | undefined,
    fallbackId?: string
): string {
    if (!entity) return fallbackId || '';
    if (!entity.owner_id) return entity.canonical_name;
    const owner = memory.entities[entity.owner_id];
    if (!owner || owner.merged_into_id) return entity.canonical_name;
    const ownerFirst = owner.canonical_name.trim().split(/\s+/)[0] || owner.canonical_name;
    const lowerName = entity.canonical_name.toLowerCase();
    if (lowerName.includes(ownerFirst.toLowerCase())) return entity.canonical_name;
    return `${entity.canonical_name} (${ownerFirst}'s)`;
}

export function addAliasUnique(entity: TrackedEntity, alias: string): void {
    const clean = String(alias || '').trim();
    if (!clean) return;
    const normClean = clean.toLowerCase();
    if (entity.canonical_name.toLowerCase() === normClean) return;
    if (entity.aliases.some((a) => a.toLowerCase() === normClean)) return;
    entity.aliases.push(clean);
}

export function tokenJaccard(a: readonly string[], b: readonly string[]): number {
    if (a.length === 0 || b.length === 0) return 0;
    const setA = new Set(a);
    const setB = new Set(b);
    let shared = 0;
    for (const tok of setA) {
        if (setB.has(tok)) shared++;
    }
    return shared / (setA.size + setB.size - shared);
}

function hasNumericMismatch(a: readonly string[], b: readonly string[]): boolean {
    const numsA = new Set(a.filter((t) => /^\d+$/.test(t)));
    const numsB = new Set(b.filter((t) => /^\d+$/.test(t)));
    if (numsA.size === 0 || numsB.size === 0) return false;
    for (const n of numsA) {
        if (!numsB.has(n)) return true;
    }
    return false;
}

function sharedPrefixLength(a: readonly string[], b: readonly string[]): number {
    const max = Math.min(a.length, b.length);
    let len = 0;
    while (len < max && a[len] === b[len]) len++;
    return len;
}

/** Detects duplicate room/site labels like `"master bedroom"` vs `"master bedroom and walk-in shower"`. */
export function isCompatiblePlacePhrase(aTokens: readonly string[], bTokens: readonly string[]): boolean {
    if (aTokens.length < 2 || bTokens.length < 2) return false;
    if (hasNumericMismatch(aTokens, bTokens)) return false;
    const prefixLen = sharedPrefixLength(aTokens, bTokens);
    const minLen = Math.min(aTokens.length, bTokens.length);
    return prefixLen >= 2 && prefixLen / minLen >= 0.5;
}

/** Detects duplicate object labels ignoring transient state adjectives (e.g. `"open bottle of red wine"` vs `"bottle of red wine"`). */
export function isCompatibleObjectCore(aTokens: readonly string[], bTokens: readonly string[]): boolean {
    const strip = (toks: readonly string[]) => toks.filter((t) => t !== 'of' && !STATE_ADJECTIVES.has(t));
    const aCore = strip(aTokens);
    const bCore = strip(bTokens);
    if (aCore.length < 2 || bCore.length < 2) return false;
    if (hasNumericMismatch(aCore, bCore)) return false;
    return tokenJaccard(aCore, bCore) >= 0.75;
}

export function sameContext(
    a: TrackedEntity,
    parentPlaceId?: string | null,
    attachedTo?: string | null
): boolean {
    if (a.primitive === 'object') {
        if (attachedTo && a.attached_to) return a.attached_to === attachedTo;
        if (parentPlaceId && a.parent_place_id) return a.parent_place_id === parentPlaceId;
        return false;
    }
    if (a.primitive === 'place') {
        return (a.parent_place_id || null) === (parentPlaceId || null);
    }
    return true;
}

export function isParentCompatibleForPlaceMerge(
    aParent: string | null | undefined,
    bParent: string | null | undefined
): boolean {
    const a = aParent || null;
    const b = bParent || null;
    return a === b || a === null || b === null;
}
