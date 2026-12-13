/**
 * @module domain/cast/castFieldLocks
 * Canonical character lock keys, legacy field lock mapping, and interview transcript sanitization.
 */

import type { CastMember } from '@/types';

export type LockableCastField =
    | 'all'
    | 'vocal_cadence'
    | 'core_desire'
    | 'core_flaw'
    | 'role'
    | 'reference_text'
    | 'deep_profile'
    | 'appearance'
    | 'history'
    | 'story_events';

const LOCKABLE_FIELDS: ReadonlySet<string> = new Set<LockableCastField>([
    'all',
    'vocal_cadence',
    'core_desire',
    'core_flaw',
    'role',
    'reference_text',
    'deep_profile',
    'appearance',
    'history',
    'story_events'
]);

const LEGACY_FIELD_MAP: Record<string, LockableCastField> = {
    goals: 'core_desire',
    cadence: 'vocal_cadence'
};

export const LEGACY_CHAR_BOOLEAN_LOCKS: Array<[string, LockableCastField]> = [
    ['is_user_edited', 'all'],
    ['user_edited', 'all'],
    ['user_edited_cadence', 'vocal_cadence'],
    ['user_edited_goals', 'core_desire'],
    ['user_edited_flaw', 'core_flaw'],
    ['user_edited_role', 'role'],
    ['user_edited_reference_text', 'reference_text']
];

export function resolveCastIdentifier(char: Pick<CastMember, 'id'> & { name?: string }, fallbackIdx?: number): string {
    const id = typeof char.id === 'string' ? char.id.trim() : '';
    if (id) return id;
    const name = typeof char.name === 'string' ? char.name.trim() : '';
    if (name) return name;
    return typeof fallbackIdx === 'number' ? `cast_${fallbackIdx}` : '';
}

export function normalizeLockField(rawField: string): LockableCastField | null {
    const mapped = LEGACY_FIELD_MAP[rawField] || rawField;
    return LOCKABLE_FIELDS.has(mapped) ? (mapped as LockableCastField) : null;
}

/** Returns the canonical `story.user_edited` key for a cast member and field. */
export const castLockKey = (
    char: Pick<CastMember, 'id'> & { name?: string },
    field: LockableCastField
): string => {
    const idOrName = resolveCastIdentifier(char);
    return `cast:${idOrName}:${field}`;
};

/** Checks whether a cast member's field (or the whole character) is locked against AI overwrites. */
export const isCastFieldLocked = (
    story: { user_edited?: Record<string, boolean | undefined> } | null | undefined,
    char: Pick<CastMember, 'id'> & { name?: string },
    field: LockableCastField,
    legacyIdx?: number
): boolean => {
    const map = story?.user_edited;
    const idOrName = resolveCastIdentifier(char, legacyIdx);
    const name = typeof char.name === 'string' ? char.name.trim() : '';

    if (map) {
        if (map[`cast:${idOrName}:${field}`] || map[`cast:${idOrName}:all`]) return true;
        if (name && (map[`cast:${name}:${field}`] || map[`cast:${name}:all`])) return true;
        if (name) {
            if (map[`cast.${name}.${field}`] || map[`cast.${name}.all`]) return true;
            if (field === 'core_desire' && map[`cast.${name}.goals`]) return true;
        }
        if (typeof legacyIdx === 'number') {
            if (
                map[`cast:${legacyIdx}:${field}`] ||
                map[`cast:${legacyIdx}:all`] ||
                map[`cast.${legacyIdx}.${field}`] ||
                map[`cast.${legacyIdx}.all`]
            ) {
                return true;
            }
            if (field === 'core_desire' && (map[`cast:${legacyIdx}:goals`] || map[`cast.${legacyIdx}.goals`])) {
                return true;
            }
        }
    }

    const rawChar = char as Record<string, unknown>;
    if (rawChar.is_user_edited || rawChar.user_edited) return true;
    for (const [prop, mappedField] of LEGACY_CHAR_BOOLEAN_LOCKS) {
        if (mappedField === field && Boolean(rawChar[prop])) return true;
    }
    return false;
};

/** Returns an updated `user_edited` map with the canonical lock key set to `true`. */
export const lockCastField = (
    userEdited: Record<string, boolean> | undefined,
    char: Pick<CastMember, 'id'> & { name?: string },
    field: LockableCastField
): Record<string, boolean> => ({
    ...(userEdited || {}),
    [castLockKey(char, field)]: true
});

/**
 * Cleans an interview transcript (`details.deep_profile`):
 * - Extracts inner `<first_person_interview>` content even if the closing tag was truncated.
 * - Strips leaked `<character_registry>`, `<vocal_cadence>`, `<core_yearning>` blocks and `<response>` wrappers.
 * - Leaves clean prose untouched.
 */
export const sanitizeInterviewTranscript = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
    if (!raw.trim()) return '';

    const hasInterviewTag = /<first_person_interview(?:\s+[^>]*)?>/i.test(raw);
    const hasLeakedXml =
        hasInterviewTag ||
        /<\/?(?:response|character_registry|vocal_cadence|core_yearning|first_person_interview|comment|interview|canonical_facts)(?:\s+[^>]*)?>/i.test(
            raw
        );

    if (!hasLeakedXml) return raw;

    let text = raw;
    if (hasInterviewTag) {
        const match = /<first_person_interview(?:\s+[^>]*)?>([\s\S]*?)(?:<\/first_person_interview>|$)/i.exec(text);
        if (match) {
            text = match[1];
        }
    }

    text = text
        .replace(/<character_registry(?:\s+[^>]*)?>[\s\S]*?<\/character_registry>/gi, '')
        .replace(/<vocal_cadence(?:\s+[^>]*)?>[\s\S]*?<\/vocal_cadence>/gi, '')
        .replace(/<core_yearning(?:\s+[^>]*)?>[\s\S]*?<\/core_yearning>/gi, '')
        .replace(/<\/?(?:response|first_person_interview|comment|interview|canonical_facts)(?:\s+[^>]*)?>/gi, '');

    return text.trim();
};
