/**
 * @module domain/cast/canonicalCast
 * Canonical character schema helpers: lock keys, interview transcript sanitization,
 * and load-time consolidation of legacy cast aliases into canonical CastMember fields.
 */

import type { CastDetails, CastMember, Story } from '@/types';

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

const LEGACY_CHAR_BOOLEAN_LOCKS: Array<[string, LockableCastField]> = [
    ['is_user_edited', 'all'],
    ['user_edited', 'all'],
    ['user_edited_cadence', 'vocal_cadence'],
    ['user_edited_goals', 'core_desire'],
    ['user_edited_flaw', 'core_flaw'],
    ['user_edited_role', 'role'],
    ['user_edited_reference_text', 'reference_text']
];

function resolveCastIdentifier(char: Pick<CastMember, 'id'> & { name?: string }, fallbackIdx?: number): string {
    const id = typeof char.id === 'string' ? char.id.trim() : '';
    if (id) return id;
    const name = typeof char.name === 'string' ? char.name.trim() : '';
    if (name) return name;
    return typeof fallbackIdx === 'number' ? `cast_${fallbackIdx}` : '';
}

function normalizeLockField(rawField: string): LockableCastField | null {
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
        /<\/?(?:response|character_registry|vocal_cadence|core_yearning|first_person_interview)(?:\s+[^>]*)?>/i.test(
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
        .replace(/<\/?(?:response|first_person_interview)(?:\s+[^>]*)?>/gi, '');

    return text.trim();
};

function firstNonEmptyString(...values: unknown[]): string {
    for (const val of values) {
        if (typeof val === 'string' && val.trim()) return val.trim();
    }
    return '';
}

function stripCoreFlawFromHistory(history: unknown, coreFlaw: string): string {
    if (typeof history !== 'string') return '';
    const trimmedHist = history.trim();
    const flaw = coreFlaw.trim();
    if (!flaw || !trimmedHist) return trimmedHist;
    if (trimmedHist === flaw) return '';
    if (trimmedHist.startsWith(flaw)) {
        const rest = trimmedHist.slice(flaw.length);
        if (/^(?:\r?\n)+/.test(rest)) {
            return rest.replace(/^(?:\r?\n)+/, '').trim();
        }
    }
    return trimmedHist;
}

/**
 * Consolidates a legacy or partially-migrated cast member record into canonical `CastMember` shape,
 * folding all known aliases, sanitizing `details.deep_profile`, stripping duplicated `core_flaw`
 * prefixes from `details.history`, and migrating per-character/index lock flags into `userEdited`.
 */
export const consolidateCastMember = (
    raw: Record<string, unknown>,
    idx: number,
    userEdited: Record<string, boolean>
): CastMember => {
    const rawDetails =
        raw.details && typeof raw.details === 'object' && !Array.isArray(raw.details)
            ? { ...(raw.details as Record<string, unknown>) }
            : {};

    const name = typeof raw.name === 'string' ? raw.name.trim() : String(raw.name || '').trim();
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : undefined;
    const idOrName = resolveCastIdentifier({ id, name }, idx);

    // 1. Fold legacy per-character lock booleans and legacy index/dot keys into canonical userEdited keys
    for (const [prop, mappedField] of LEGACY_CHAR_BOOLEAN_LOCKS) {
        if (raw[prop]) {
            userEdited[`cast:${idOrName}:${mappedField}`] = true;
        }
    }

    const legacyPrefixes = [`cast:${idx}:`, `cast.${idx}.`];
    if (name) legacyPrefixes.push(`cast.${name}.`);

    const goalsWasLocked = Boolean(
        raw.user_edited_goals ||
            userEdited[`cast:${idx}:goals`] ||
            userEdited[`cast.${idx}.goals`] ||
            (name && userEdited[`cast.${name}.goals`])
    );

    const desireWasLocked = Boolean(
        userEdited[`cast:${idOrName}:core_desire`] ||
            (name && userEdited[`cast:${name}:core_desire`]) ||
            (name && userEdited[`cast.${name}.core_desire`]) ||
            userEdited[`cast:${idx}:core_desire`] ||
            userEdited[`cast.${idx}.core_desire`]
    );

    for (const key of Object.keys(userEdited)) {
        for (const prefix of legacyPrefixes) {
            if (key.startsWith(prefix)) {
                const rawField = key.slice(prefix.length);
                const canonicalField = normalizeLockField(rawField);
                if (canonicalField && userEdited[key]) {
                    userEdited[`cast:${idOrName}:${canonicalField}`] = true;
                }
                delete userEdited[key];
                break;
            }
        }
    }

    // 2. Fold vocal_cadence aliases
    const vocalCadence = firstNonEmptyString(
        raw.vocal_cadence,
        raw.vocal_profile,
        raw.voice_profile,
        raw.voice_description,
        rawDetails.vocal_profile
    );

    // 3. Fold deep_profile aliases and sanitize interview transcript
    const rawDeepProfile = firstNonEmptyString(
        rawDetails.deep_profile,
        raw.interview_psychology,
        raw.deep_profile,
        raw.canonical_interview_voice,
        rawDetails.personality
    );
    const sanitizedDeepProfile = sanitizeInterviewTranscript(rawDeepProfile);

    // 4. Fold details.goals -> core_desire (prefer non-empty updated goals unless core_desire was explicitly locked without goals)
    const rawCoreDesire = typeof raw.core_desire === 'string' ? raw.core_desire.trim() : '';
    const rawGoals = typeof rawDetails.goals === 'string' ? rawDetails.goals.trim() : '';
    let coreDesire = rawCoreDesire;
    if (rawGoals) {
        if (!rawCoreDesire || goalsWasLocked || !desireWasLocked) {
            coreDesire = rawGoals;
        }
    }

    // 5. Strip core_flaw from details.history if duplicated
    const coreFlaw = typeof raw.core_flaw === 'string' ? raw.core_flaw.trim() : '';
    if (typeof rawDetails.history === 'string') {
        rawDetails.history = stripCoreFlawFromHistory(rawDetails.history, coreFlaw);
    }

    // 6. Delete all legacy alias fields from details & top-level
    delete rawDetails.vocal_profile;
    delete rawDetails.personality;
    delete rawDetails.goals;
    if (sanitizedDeepProfile) {
        rawDetails.deep_profile = sanitizedDeepProfile;
    }

    const consolidated: Record<string, unknown> = {
        ...raw,
        ...(id ? { id } : {}),
        name,
        ...(coreDesire ? { core_desire: coreDesire } : {}),
        ...(vocalCadence ? { vocal_cadence: vocalCadence } : {}),
        details: rawDetails as CastDetails
    };

    delete consolidated.vocal_profile;
    delete consolidated.voice_profile;
    delete consolidated.voice_description;
    delete consolidated.interview_psychology;
    delete consolidated.deep_profile;
    delete consolidated.canonical_interview_voice;
    for (const [prop] of LEGACY_CHAR_BOOLEAN_LOCKS) {
        delete consolidated[prop];
    }

    return consolidated as CastMember;
};
