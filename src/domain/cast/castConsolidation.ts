/**
 * @module domain/cast/castConsolidation
 * Load-time consolidation of legacy cast member aliases into canonical CastMember shape.
 */

import type { CastDetails, CastMember } from '@/types';
import {
    LEGACY_CHAR_BOOLEAN_LOCKS,
    normalizeLockField,
    resolveCastIdentifier,
    sanitizeInterviewTranscript
} from './castFieldLocks';
import {
    deduplicateLegacyEntries,
    parseLegacyTimelineLines,
    renderCastTimelineText
} from './castTimeline';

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
    memberIndex: number,
    userEdited: Record<string, boolean>
): CastMember => {
    const rawDetails =
        raw.details && typeof raw.details === 'object' && !Array.isArray(raw.details)
            ? { ...(raw.details as Record<string, unknown>) }
            : {};

    const name = typeof raw.name === 'string' ? raw.name.trim() : String(raw.name || '').trim();
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : undefined;
    const idOrName = resolveCastIdentifier({ id, name }, memberIndex);

    // 1. Fold legacy per-character lock booleans and legacy index/dot keys into canonical userEdited keys
    for (const [prop, mappedField] of LEGACY_CHAR_BOOLEAN_LOCKS) {
        if (raw[prop]) {
            userEdited[`cast:${idOrName}:${mappedField}`] = true;
        }
    }

    const legacyPrefixes = [`cast:${memberIndex}:`, `cast.${memberIndex}.`];
    if (name) legacyPrefixes.push(`cast.${name}.`);

    const goalsWasLocked = Boolean(
        raw.user_edited_goals ||
            userEdited[`cast:${memberIndex}:goals`] ||
            userEdited[`cast.${memberIndex}.goals`] ||
            (name && userEdited[`cast.${name}.goals`])
    );

    const desireWasLocked = Boolean(
        userEdited[`cast:${idOrName}:core_desire`] ||
            (name && userEdited[`cast:${name}:core_desire`]) ||
            (name && userEdited[`cast.${name}.core_desire`]) ||
            userEdited[`cast:${memberIndex}:core_desire`] ||
            userEdited[`cast.${memberIndex}.core_desire`]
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
