/**
 * @module domain/continuity/ledgerPersistence
 * Reliability-over-specificity persistence classification for transient attire/condition,
 * movable object placements, and permanent traits, plus canonical supersession slots.
 */

import type { FactPersistence } from './ledgerTypes';

const PERMANENT_TRAIT_PATTERN =
    /\b(hair\s*color|eye\s*color|scar|scars|tattoo|tattoos|height|build|birthmark|prosthetic|chronic)\b/i;

const TRANSIENT_CATEGORY_SET = new Set([
    'appearance',
    'condition',
    'attire',
    'posture',
    'state'
]);

const PERMANENT_CATEGORY_SET = new Set([
    'agreement',
    'promise',
    'discovery',
    'place',
    'object',
    'lore',
    'rule',
    'history'
]);

const TRANSIENT_DETAIL_PATTERN =
    /\b(attire|clothing|outfit|shirt|tie|bathrobe|wet|wetness|sweat|sweating|tears|smudge|bruise|naked|in\s+bed|resting)\b/i;

const INTRINSIC_OBJECT_PATTERN =
    /\b(engraved|inscribed|made\s+of|heirloom|serial\s+number|monogrammed|forged\s+from|carved\s+with)\b/i;

const OBJECT_PLACEMENT_PATTERN =
    /\b(location|position|setup|sits|sitting|lies|lying|placed|left\s+on|hidden|propped|resting|pocket|nightstand|counter|table|floor|bed|hand|carries|holding|tucked|dropped)\b/i;

const CONSUMABLE_OBJECT_PATTERN =
    /\b(omelet|coffee(?!\s+table)|tea(?!\s+table)|water\s+glass|glass\s+of|mug|plate|bowl|meal|drink|snack|food)\b/i;

/**
 * Classifies continuity fact persistence with a reliability-over-specificity bias:
 * transient attire/condition/posture defaults to `'scene'`, movable object placements
 * default to `'sequence'` (or `'scene'` for consumables), and intrinsic/structural facts stay `'permanent'`.
 */
export function classifyFactPersistence(
    category: string,
    key: string,
    detail: string,
    explicitPersistence?: string
): FactPersistence {
    const explicit = (explicitPersistence || '').trim().toLowerCase();
    if (explicit === 'permanent' || explicit === 'sequence' || explicit === 'scene') {
        return explicit;
    }

    const combined = `${key || ''} ${detail || ''}`;
    if (PERMANENT_TRAIT_PATTERN.test(combined)) {
        return 'permanent';
    }

    const cat = (category || '').trim().toLowerCase();
    if (TRANSIENT_CATEGORY_SET.has(cat)) {
        return 'scene';
    }
    if (cat === 'object' && !INTRINSIC_OBJECT_PATTERN.test(combined)) {
        if (OBJECT_PLACEMENT_PATTERN.test(combined)) {
            return CONSUMABLE_OBJECT_PATTERN.test(combined) ? 'scene' : 'sequence';
        }
    }
    if (PERMANENT_CATEGORY_SET.has(cat)) {
        return 'permanent';
    }

    return TRANSIENT_DETAIL_PATTERN.test(combined) ? 'scene' : 'permanent';
}

const ATTIRE_SLOT_PATTERN =
    /\b(attire|clothing|clothes|outfit|wardrobe|shirt|tie|suit|coat|jacket|dress|bathrobe|robe|shoes|boots|hat|glasses|wearing)\b/i;
const PHYSICAL_CONDITION_SLOT_PATTERN =
    /\b(condition|physical|state|posture|sweat|smudge|stain|wet|tears|bruise|injury|wound|fatigue|tired|exhausted|naked|resting|appearance)\b/i;

function normalizeObjectSlotStem(entityId: string, key: string): string {
    let k = (key || '')
        .toLowerCase()
        .replace(/['’]s\b/g, '')
        .replace(/[^a-z0-9\s]+/g, ' ')
        .trim();
    const entClean = (entityId || '')
        .toLowerCase()
        .replace(/^char_/, '')
        .replace(/[^a-z0-9\s]+/g, ' ')
        .trim();
    if (entClean) {
        for (const tok of entClean.split(/\s+/).filter((t) => t.length > 2)) {
            k = k.replace(new RegExp(`\\b${tok}\\b`, 'g'), ' ');
        }
    }
    k = k
        .replace(/\b(?:cell\s+phone|cellphone|smartphone|mobile\s+phone)\b/g, 'phone')
        .replace(
            /\b(?:location|setup|layout|status|state|detail|details|position|condition|hidden|screen|current)\b/g,
            ' '
        )
        .replace(/\s+/g, '_')
        .replace(/^_+|_+$/g, '');
    return k;
}

/**
 * Maps transient entity appearance/attire/condition and movable object facts onto a canonical supersession slot.
 */
export function canonicalizeTrackingSlot(
    category: string,
    entityId: string,
    key: string,
    persistence: FactPersistence
): string | null {
    const cleanEntity = (entityId || '').trim();
    if (persistence === 'permanent' || !cleanEntity) return null;

    const cat = (category || '').trim().toLowerCase();
    const k = (key || '').trim();
    if (cat === 'attire' || ATTIRE_SLOT_PATTERN.test(k)) {
        return `entity:${cleanEntity}:slot:attire`;
    }
    if (cat === 'object') {
        const stem = normalizeObjectSlotStem(cleanEntity, k);
        if (!stem) return null;
        const entitySlug = cleanEntity.toLowerCase().replace(/\s+/g, '_');
        return `entity:${entitySlug}:slot:object:${stem}`;
    }
    if (
        TRANSIENT_CATEGORY_SET.has(cat) ||
        PHYSICAL_CONDITION_SLOT_PATTERN.test(k)
    ) {
        return `entity:${cleanEntity}:slot:physical_condition`;
    }
    return null;
}
