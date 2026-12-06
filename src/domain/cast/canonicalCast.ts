/**
 * @module domain/cast/canonicalCast
 * Canonical character schema helpers: lock keys, interview transcript sanitization,
 * and load-time consolidation of legacy cast aliases into canonical CastMember fields.
 */

import type { CastDetails, CastEventsDigest, CastMember, CastTimelineEntry } from '@/types';

export type CastTimelineField = 'history' | 'story_events';

export interface CastTimelineStoryState {
    sequences?: Array<{ number?: number; parent_act?: number }>;
    [key: string]: unknown;
}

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

    // 5b. Backfill structured timeline entries from legacy [New]: / - markers when present
    if (!Array.isArray(rawDetails.history_entries) && typeof rawDetails.history === 'string' && rawDetails.history.trim()) {
        const { baseline, legacyEntries } = parseLegacyTimelineLines(rawDetails.history, 'history');
        if (legacyEntries.length > 0) {
            const entries = deduplicateLegacyEntries(baseline, legacyEntries);
            rawDetails.history_entries = entries;
            rawDetails.history = renderCastTimelineText(baseline, entries, 'history');
        }
    }
    if (
        !Array.isArray(rawDetails.story_event_entries) &&
        typeof rawDetails.story_events === 'string' &&
        rawDetails.story_events.trim()
    ) {
        const { baseline, legacyEntries } = parseLegacyTimelineLines(rawDetails.story_events, 'story_events');
        if (legacyEntries.length > 0) {
            const entries = deduplicateLegacyEntries(baseline, legacyEntries);
            rawDetails.story_event_entries = entries;
            rawDetails.story_events = renderCastTimelineText(baseline, entries, 'story_events');
        }
    }

    // 6. Delete all legacy alias fields & retired dead fields from details & top-level
    delete rawDetails.vocal_profile;
    delete rawDetails.personality;
    delete rawDetails.goals;
    delete rawDetails.evolution;
    delete rawDetails.relationships;
    delete rawDetails.extra_notes;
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
    delete consolidated.super_objective;
    for (const [prop] of LEGACY_CHAR_BOOLEAN_LOCKS) {
        delete consolidated[prop];
    }

    return consolidated as CastMember;
};

// ---------------------------------------------------------------------------
// Coordinate-Scoped Character History & Story-Events Timeline Helpers
// ---------------------------------------------------------------------------

export function isBaselineOrUserCoord(coord: unknown): boolean {
    if (coord === 0 || coord === '0' || coord === '0.0' || coord === '0.0.0' || coord === '0-0') {
        return true;
    }
    if (typeof coord !== 'string') return false;
    const norm = coord.trim().toLowerCase();
    return norm === '0.0' || norm === '0.0.0' || norm === '0-0' || norm === '0' || norm === 'baseline' || norm === 'user';
}

function parseCastTimelineCoord(coord: unknown): { sequence: number; scene: number } {
    if (coord === null || coord === undefined) return { sequence: 1, scene: 1 };
    if (isBaselineOrUserCoord(coord)) return { sequence: 0, scene: 0 };
    if (typeof coord === 'number') return { sequence: 1, scene: coord || 1 };

    if (typeof coord === 'object') {
        const obj = coord as Record<string, unknown>;
        const rawSeq = obj.sequence ?? obj.seq ?? obj.valid_from_sequence ?? obj.parent_sequence;
        const rawScn = obj.scene ?? obj.scn ?? obj.valid_from_scene;
        const seq = typeof rawSeq === 'number' ? rawSeq : Number(rawSeq);
        const scn = typeof rawScn === 'number' ? rawScn : Number(rawScn);
        if (Number.isFinite(seq) || Number.isFinite(scn)) {
            const finalSeq = Number.isFinite(seq) ? seq : 1;
            const finalScn = Number.isFinite(scn) ? scn : 1;
            if (finalSeq === 0 && finalScn === 0) return { sequence: 0, scene: 0 };
            return { sequence: finalSeq || 1, scene: finalScn || 1 };
        }
        if (obj.number !== undefined || obj.id !== undefined) {
            return parseCastTimelineCoord(obj.number ?? obj.id);
        }
        return { sequence: 1, scene: 1 };
    }

    const str = String(coord).trim();
    const seqSceneMatch = str.match(/(?:(?:Seq|Sequence)\s*(\d+)[,\s]+)?(?:Scene\s*)?(\d+)\.(\d+)/i);
    if (seqSceneMatch) {
        const seq = parseInt(seqSceneMatch[2], 10);
        const scn = parseInt(seqSceneMatch[3], 10);
        if (seq === 0 && scn === 0) return { sequence: 0, scene: 0 };
        return { sequence: Number.isNaN(seq) ? 1 : seq, scene: Number.isNaN(scn) ? 1 : scn };
    }

    const seqAndSceneMatch = str.match(/(?:Seq|Sequence)\s*(\d+)[,\s]+Scene\s*(\d+)/i);
    if (seqAndSceneMatch) {
        return {
            sequence: parseInt(seqAndSceneMatch[1], 10) || 1,
            scene: parseInt(seqAndSceneMatch[2], 10) || 1
        };
    }

    const hyphenMatch = str.match(/^(?:scene[-_\s]*)?(\d+)[-_](\d+)$/i);
    if (hyphenMatch) {
        const seq = parseInt(hyphenMatch[1], 10);
        const scn = parseInt(hyphenMatch[2], 10);
        if (seq === 0 && scn === 0) return { sequence: 0, scene: 0 };
        return { sequence: seq || 1, scene: scn || 1 };
    }

    const sceneOnlyMatch = str.match(/^(?:Scene\s*)?(\d+)$/i);
    if (sceneOnlyMatch) {
        return { sequence: 1, scene: parseInt(sceneOnlyMatch[1], 10) || 1 };
    }

    return { sequence: 1, scene: 1 };
}

export function compareCastTimelineCoords(
    coordA: unknown,
    coordB: unknown,
    storyState?: CastTimelineStoryState
): -1 | 0 | 1 {
    void storyState;
    const a = parseCastTimelineCoord(coordA);
    const b = parseCastTimelineCoord(coordB);
    if (a.sequence !== b.sequence) return a.sequence < b.sequence ? -1 : 1;
    if (a.scene !== b.scene) return a.scene < b.scene ? -1 : 1;
    return 0;
}

/** Marks the line that stands for a character's older, condensed story events. */
export const EVENTS_DIGEST_PREFIX = '[So far]: ';
const EVENTS_DIGEST_LINE = /^\s*\[So far\]:/i;

/** The digest on `details`, when it is well formed. */
export function eventsDigestOf(details: CastDetails | undefined | null): CastEventsDigest | undefined {
    const d = details?.story_events_digest;
    if (!d || typeof d !== 'object') return undefined;
    if (typeof d.text !== 'string' || !d.text.trim() || typeof d.through !== 'string') return undefined;
    return d;
}

function parseLegacyTimelineLines(
    raw: string | undefined | null,
    field: CastTimelineField
): { baseline: string; legacyEntries: string[] } {
    if (typeof raw !== 'string' || !raw.trim()) {
        return { baseline: '', legacyEntries: [] };
    }

    const markerRegex = field === 'history' ? /^\s*\[New\]:\s*(.*)$/i : /^\s*-\s+(.*)$/;
    const baselineLines: string[] = [];
    const legacyEntries: string[] = [];

    for (const line of raw.split(/\r?\n/)) {
        // The digest line is rendered from `story_events_digest`, so it is neither baseline nor an entry.
        if (field === 'story_events' && EVENTS_DIGEST_LINE.test(line)) continue;
        const match = markerRegex.exec(line);
        if (match) {
            const entryText = match[1].trim();
            if (entryText) {
                legacyEntries.push(entryText);
            }
        } else {
            baselineLines.push(line);
        }
    }

    return {
        baseline: baselineLines.join('\n').trim(),
        legacyEntries
    };
}

function isDuplicateTimelineText(
    candidate: string,
    baseline: string,
    existingEntries: ReadonlyArray<CastTimelineEntry>
): boolean {
    const trimmed = candidate.trim();
    if (!trimmed) return true;
    if (baseline && baseline.includes(trimmed)) return true;
    return existingEntries.some((entry) => entry.text.trim() === trimmed);
}

function deduplicateLegacyEntries(baseline: string, legacyLines: ReadonlyArray<string>): CastTimelineEntry[] {
    const entries: CastTimelineEntry[] = [];
    for (const line of legacyLines) {
        const trimmed = line.trim();
        if (!trimmed || isDuplicateTimelineText(trimmed, baseline, entries)) continue;
        entries.push({ coord: '0.0', text: trimmed, source: 'init' });
    }
    return entries;
}

/**
 * Splits baseline prose from legacy `[New]: ...` (history) or `- ...` (story_events)
 * marker lines without dropping any baseline backstory.
 */
export const extractBaselineText = (
    raw: string | undefined | null,
    field: CastTimelineField
): string => parseLegacyTimelineLines(raw, field).baseline;

/**
 * Renders a `details.history` or `details.story_events` string from baseline prose
 * and coordinate-ordered `CastTimelineEntry` items.
 */
export const renderCastTimelineText = (
    baseline: string,
    entries: ReadonlyArray<CastTimelineEntry>,
    field: CastTimelineField,
    digest?: CastEventsDigest
): string => {
    const cleanBase = typeof baseline === 'string' ? baseline.trim() : '';
    const prefix = field === 'history' ? '[New]: ' : '- ';
    const useDigest = field === 'story_events' ? digest : undefined;
    const sorted = [...entries]
        .filter((e) => typeof e.text === 'string' && e.text.trim().length > 0)
        // Events the digest already stands for are kept in the entries but not listed again.
        .filter(
            (e) =>
                !useDigest ||
                isBaselineOrUserCoord(e.coord) ||
                compareCastTimelineCoords(e.coord, useDigest.through) > 0
        )
        .sort((a, b) => compareCastTimelineCoords(a.coord, b.coord));

    const lines = sorted.map((e) => `${prefix}${e.text.trim()}`);
    if (useDigest) lines.unshift(`${EVENTS_DIGEST_PREFIX}${useDigest.text.trim()}`);
    if (cleanBase && lines.length > 0) return `${cleanBase}\n${lines.join('\n')}`;
    if (cleanBase) return cleanBase;
    return lines.join('\n');
};

/**
 * Inserts or replaces a coordinate-scoped timeline entry on `details.history_entries`
 * or `details.story_event_entries`, backfills legacy marker lines if uninitialized,
 * deduplicates against baseline/earlier entries, and re-renders the flat text field.
 */
export const upsertCastTimelineEntry = (
    details: CastDetails | undefined,
    field: CastTimelineField,
    coord: string,
    text: string,
    source?: CastTimelineEntry['source']
): CastDetails => {
    const nextDetails: CastDetails = { ...(details || {}) };
    const trimmedText = typeof text === 'string' ? text.trim() : '';
    if (!trimmedText) return nextDetails;

    const entriesKey = field === 'history' ? 'history_entries' : 'story_event_entries';
    const rawText = typeof nextDetails[field] === 'string' ? (nextDetails[field] as string) : '';
    const { baseline, legacyEntries } = parseLegacyTimelineLines(rawText, field);

    let entries: CastTimelineEntry[];
    if (Array.isArray(nextDetails[entriesKey])) {
        entries = (nextDetails[entriesKey] as CastTimelineEntry[]).map((e) => ({ ...e }));
    } else {
        entries = deduplicateLegacyEntries(baseline, legacyEntries);
    }

    const trimmedCoord = String(coord || '0.0').trim() || '0.0';
    const isTargetBaselineOrUser = isBaselineOrUserCoord(trimmedCoord);

    // Replace any existing entry at the exact same coordinate (keeping '0.0' and 'user' distinct)
    entries = entries.filter((existing) => {
        const existingCoord = String(existing.coord || '').trim();
        if (existingCoord.toLowerCase() === trimmedCoord.toLowerCase()) {
            return false;
        }
        if (!isTargetBaselineOrUser && !isBaselineOrUserCoord(existingCoord)) {
            return compareCastTimelineCoords(existingCoord, trimmedCoord) !== 0;
        }
        return true;
    });

    if (!isDuplicateTimelineText(trimmedText, baseline, entries)) {
        entries.push({
            coord: trimmedCoord,
            text: trimmedText,
            ...(source ? { source } : {})
        });
    }

    entries.sort((a, b) => compareCastTimelineCoords(a.coord, b.coord));

    // An event written inside the span the digest covers (a rewritten scene) makes the digest stale.
    const digest = eventsDigestOf(nextDetails);
    if (
        field === 'story_events' &&
        digest &&
        !isTargetBaselineOrUser &&
        compareCastTimelineCoords(trimmedCoord, digest.through) <= 0
    ) {
        delete nextDetails.story_events_digest;
    }

    nextDetails[entriesKey] = entries;
    nextDetails[field] = renderCastTimelineText(baseline, entries, field, eventsDigestOf(nextDetails));
    return nextDetails;
};

/**
 * Filters `CastTimelineEntry` items up to `targetCoord` (inclusive),
 * always preserving `'0.0'` and `'user'` baseline entries.
 */
export const filterCastEntriesUpToCoord = (
    entries: ReadonlyArray<CastTimelineEntry> | undefined,
    targetCoord: unknown,
    storyState?: CastTimelineStoryState
): CastTimelineEntry[] => {
    if (!Array.isArray(entries)) return [];
    return entries
        .filter((entry) => {
            if (isBaselineOrUserCoord(entry.coord)) return true;
            return compareCastTimelineCoords(entry.coord, targetCoord, storyState) <= 0;
        })
        .map((entry) => ({ ...entry }));
};

/**
 * Immutably rolls back a `CastMember`'s `history_entries` and `story_event_entries`
 * to `targetCoord` (inclusive) and re-renders `details.history` / `details.story_events`
 * while preserving baseline backstory verbatim.
 */
export const rollbackCastTimelineToCoord = (
    char: CastMember,
    targetCoord: unknown,
    storyState?: CastTimelineStoryState
): CastMember => {
    if (!char.details) return { ...char };

    const nextDetails: CastDetails = { ...char.details };

    if (Array.isArray(nextDetails.history_entries)) {
        const baselineHistory = extractBaselineText(nextDetails.history, 'history');
        const filteredHistory = filterCastEntriesUpToCoord(
            nextDetails.history_entries,
            targetCoord,
            storyState
        );
        nextDetails.history_entries = filteredHistory;
        nextDetails.history = renderCastTimelineText(baselineHistory, filteredHistory, 'history');
    }

    if (Array.isArray(nextDetails.story_event_entries)) {
        const baselineEvents = extractBaselineText(nextDetails.story_events, 'story_events');
        const filteredEvents = filterCastEntriesUpToCoord(
            nextDetails.story_event_entries,
            targetCoord,
            storyState
        );
        nextDetails.story_event_entries = filteredEvents;
        // Rolling back to before the digest's last event drops it; the events it stood for return.
        const digest = eventsDigestOf(nextDetails);
        if (digest && compareCastTimelineCoords(digest.through, targetCoord, storyState) > 0) {
            delete nextDetails.story_events_digest;
        }
        nextDetails.story_events = renderCastTimelineText(
            baselineEvents,
            filteredEvents,
            'story_events',
            eventsDigestOf(nextDetails)
        );
    }

    return {
        ...char,
        details: nextDetails
    };
};
