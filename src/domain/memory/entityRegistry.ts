/**
 * @module domain/memory/entityRegistry
 * Genre-filtered view of the canonical entity subtypes and temporal state slots.
 */

import {
    ENTITY_SLOT_SPECS,
    ENTITY_SUBTYPES,
    type EntitySubtypeSpec,
    type SlotSpec
} from '@/config/entityRegistry';
import type { EntityPrimitive } from '@/types/memory';

export interface FilteredEntityRegistry {
    subtypes: EntitySubtypeSpec[];
    slots: SlotSpec[];
}

function normalizeGenreTokens(genreInput: string | readonly string[] | null | undefined): string[] {
    if (!genreInput) return [];
    const list = Array.isArray(genreInput) ? genreInput : [genreInput];
    return list
        .flatMap((entry) => String(entry || '').toLowerCase().split(/[,/|;&]+/))
        .map((t) => t.trim())
        .filter(Boolean);
}

function matchesGenres(
    specGenres: readonly string[] | undefined,
    storyTokens: readonly string[]
): boolean {
    if (!specGenres || specGenres.length === 0) return true;
    if (storyTokens.length === 0) return false;
    return specGenres.some((g) => {
        const gl = g.toLowerCase();
        return storyTokens.some((st) => st.includes(gl) || gl.includes(st));
    });
}

/** Filters subtypes and slot specs for the active story's genre tags. */
export function filterRegistryForGenres(
    genreInput: string | readonly string[] | null | undefined
): FilteredEntityRegistry {
    const tokens = normalizeGenreTokens(genreInput);
    return {
        subtypes: ENTITY_SUBTYPES.filter((s) => matchesGenres(s.genres, tokens)),
        slots: ENTITY_SLOT_SPECS.filter((s) => matchesGenres(s.genres, tokens))
    };
}

/** Resolves the slot specification for `(primitive, subtype, slotKey)`. */
export function resolveSlotSpec(
    primitive: EntityPrimitive,
    subtype: string | undefined,
    slotKey: string
): SlotSpec | null {
    const key = String(slotKey || '').trim().toLowerCase();
    if (!key) return null;
    const sub = String(subtype || '').trim().toLowerCase();
    let fallback: SlotSpec | null = null;
    for (const spec of ENTITY_SLOT_SPECS) {
        if (spec.slot_key !== key) continue;
        if (!spec.primitives.includes(primitive)) continue;
        if (spec.subtypes && spec.subtypes.length > 0) {
            if (sub && spec.subtypes.includes(sub)) return spec;
            continue;
        }
        fallback = spec;
    }
    return fallback;
}

/** Computes `expires_at_day` from a slot spec and value (`null` when time-immune or permanent). */
export function computeSlotExpiryDay(
    spec: SlotSpec,
    value: string,
    storyDay: number
): number | null {
    const cleanVal = String(value || '').trim().toLowerCase();
    if (spec.time_immune_values?.some((v) => v.toLowerCase() === cleanVal)) {
        return null;
    }
    if (spec.tiered_ttl_days && Object.prototype.hasOwnProperty.call(spec.tiered_ttl_days, cleanVal)) {
        const tiered = spec.tiered_ttl_days[cleanVal];
        return typeof tiered === 'number' ? storyDay + tiered : null;
    }
    return typeof spec.ttl_days === 'number' ? storyDay + spec.ttl_days : null;
}

/** Formats the genre-filtered registry compactly for the post-scene extractor prompt. */
export function formatActiveRegistryForPrompt(registry: FilteredEntityRegistry): string {
    const subtypesByPrimitive = new Map<EntityPrimitive, string[]>();
    for (const s of registry.subtypes) {
        if (s.primitive === 'world' || s.primitive === 'character_ref') continue;
        const list = subtypesByPrimitive.get(s.primitive) || [];
        list.push(s.subtype);
        subtypesByPrimitive.set(s.primitive, list);
    }
    const subtypeLines = Array.from(subtypesByPrimitive.entries()).map(
        ([prim, list]) => `  - ${prim}: ${list.join(', ')}`
    );
    const slotLines = registry.slots.map(
        (s) =>
            `  - ${s.slot_key} (${s.primitives.join('|')}): [${s.allowed_values.join('|')}] default=${s.default_value}`
    );
    return [
        'Subtypes:',
        ...subtypeLines,
        'State Slots:',
        ...slotLines
    ].join('\n');
}
