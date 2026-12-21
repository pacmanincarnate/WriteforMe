/**
 * @module domain/memory/chronology
 * Zero-LLM extraction, sorting, and numeric conflict detection for historical canon entries.
 */

import type { CanonChronology, CanonEntry } from '@/types/memory';

const WORD_NUMS: Readonly<Record<string, number>> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
    hundred: 100
};

function parseSmallNumber(raw: string): number | null {
    const clean = raw.toLowerCase().trim();
    if (/^\d+$/.test(clean)) return parseInt(clean, 10);
    return WORD_NUMS[clean] ?? null;
}

const STOP_WORDS = new Set([
    'the', 'and', 'for', 'that', 'this', 'with', 'from', 'were', 'was', 'has', 'had',
    'have', 'into', 'over', 'after', 'before', 'about', 'ago', 'year', 'years', 'ended',
    'began', 'since', 'last', 'during', 'when', 'where', 'which', 'their', 'there',
    'him', 'her', 'his', 'hers', 'she', 'they', 'them', 'theirs', 'you', 'your',
    'our', 'ours', 'its', 'who', 'whom', 'whose', 'what', 'here', 'been', 'being',
    'are', 'not', 'but', 'all', 'any', 'can', 'could', 'would', 'should', 'will',
    'did', 'does', 'done', 'also', 'only', 'even', 'just', 'still', 'now', 'then',
    'same', 'very', 'too', 'than', 'more', 'most', 'some', 'such', 'ever', 'never',
    'always', 'long', 'time', 'every', 'each', 'both', 'back', 'away', 'out', 'off',
    'own', 'said', 'told', 'went', 'came', 'made', 'kept', 'take', 'took', 'give',
    'gave', 'put', 'get', 'got', 'see', 'saw', 'like', 'whole', 'until', 'while',
    'because', 'through', 'between', 'against', 'under', 'again'
]);

function eventTokens(text: string, ignoredTokens?: ReadonlySet<string>): Set<string> {
    return new Set(
        String(text || '')
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter(
                (t) =>
                    t.length >= 3 &&
                    !/^\d+$/.test(t) &&
                    !STOP_WORDS.has(t) &&
                    !(t in WORD_NUMS) &&
                    !ignoredTokens?.has(t)
            )
    );
}

export interface ChronologySignals {
    yearsAgo: number | null;
    calendarYear: number | null;
    dateLabel: string | null;
}

/** Extracts relative ages ("40 years ago") and explicit calendar years ("in 1842") from text. */
export function extractChronologySignals(text: string): ChronologySignals {
    const clean = String(text || '');
    const relMatch = clean.match(
        /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|hundred)\s+years?\s+ago\b/i
    );
    const yearsAgo = relMatch ? parseSmallNumber(relMatch[1]) : null;
    const calMatch = clean.match(/\b(?:in|year|since|dated?)\s+(\d{3,4})\b/i);
    const calendarYear = calMatch ? parseInt(calMatch[1], 10) : null;
    const dateLabel = relMatch?.[0] || (calendarYear !== null ? String(calendarYear) : null);
    return { yearsAgo, calendarYear, dateLabel };
}

/** Merges explicit chronology fields with zero-LLM signals inferred from `statement`. */
export function inferCanonChronology(
    statement: string,
    existing?: CanonChronology
): CanonChronology | undefined {
    const signals = extractChronologySignals(statement);
    const yearOffset =
        typeof existing?.year_offset === 'number' && Number.isFinite(existing.year_offset)
            ? existing.year_offset
            : signals.yearsAgo !== null
              ? -Math.abs(signals.yearsAgo)
              : undefined;
    const dateLabel = existing?.date_label?.trim() || signals.dateLabel || undefined;
    const era = existing?.era?.trim() || undefined;
    const orderHint =
        typeof existing?.order_hint === 'number' && Number.isFinite(existing.order_hint)
            ? existing.order_hint
            : signals.calendarYear ?? undefined;

    if (yearOffset === undefined && !dateLabel && !era && orderHint === undefined) {
        return undefined;
    }
    return {
        ...(era ? { era } : {}),
        ...(yearOffset !== undefined ? { year_offset: yearOffset } : {}),
        ...(dateLabel ? { date_label: dateLabel } : {}),
        ...(orderHint !== undefined ? { order_hint: orderHint } : {})
    };
}

/** Sorts historical canon entries chronologically (oldest first, undated entries last). */
export function sortHistoryCanonChronologically(entries: readonly CanonEntry[]): CanonEntry[] {
    return entries
        .filter((e) => e && e.status === 'active' && e.category === 'history')
        .slice()
        .sort((a, b) => {
            const ao = a.chronology?.year_offset ?? a.chronology?.order_hint;
            const bo = b.chronology?.year_offset ?? b.chronology?.order_hint;
            if (typeof ao === 'number' && typeof bo === 'number') return ao - bo;
            if (typeof ao === 'number') return -1;
            if (typeof bo === 'number') return 1;
            return (a.topic || a.statement).localeCompare(b.topic || b.statement);
        });
}

export interface ChronologyConflictResult {
    conflict: boolean;
    existing?: CanonEntry;
    reason?: string;
}

/**
 * Flags numeric timeline contradictions between a candidate historical fact and existing
 * active canon sharing strong topic/event overlap (e.g. "20 years ago" vs "40 years ago").
 */
export function detectChronologyConflicts(
    candidate: { statement: string; topic?: string; entity_ids?: readonly string[]; chronology?: CanonChronology },
    existingEntries: readonly CanonEntry[],
    options: { ignoredNames?: readonly string[] } = {}
): ChronologyConflictResult {
    const candSignals = extractChronologySignals(`${candidate.topic || ''} ${candidate.statement}`);
    const candOffset =
        typeof candidate.chronology?.year_offset === 'number'
            ? candidate.chronology.year_offset
            : candSignals.yearsAgo !== null
              ? -Math.abs(candSignals.yearsAgo)
              : null;
    const candYear = candSignals.calendarYear;
    if (candOffset === null && candYear === null) return { conflict: false };

    const ignoredTokens = new Set<string>();
    for (const rawName of options.ignoredNames || []) {
        for (const tok of String(rawName || '').toLowerCase().split(/[^a-z0-9]+/)) {
            if (tok.length >= 3) ignoredTokens.add(tok);
        }
    }

    const candTokens = eventTokens(`${candidate.topic || ''} ${candidate.statement}`, ignoredTokens);
    if (candTokens.size === 0) return { conflict: false };

    for (const existing of existingEntries) {
        if (!existing || existing.status !== 'active') continue;
        if (existing.category !== 'history' && !existing.chronology) continue;

        const exSignals = extractChronologySignals(`${existing.topic || ''} ${existing.statement}`);
        const exOffset =
            typeof existing.chronology?.year_offset === 'number'
                ? existing.chronology.year_offset
                : exSignals.yearsAgo !== null
                  ? -Math.abs(exSignals.yearsAgo)
                  : null;
        const exYear = exSignals.calendarYear;

        const exTokens = eventTokens(`${existing.topic || ''} ${existing.statement}`, ignoredTokens);
        let shared = 0;
        for (const t of candTokens) {
            if (exTokens.has(t)) shared++;
        }
        const minOverlap = Math.min(2, Math.min(candTokens.size, exTokens.size));
        if (shared < minOverlap || minOverlap === 0) continue;

        if (candOffset !== null && exOffset !== null && Math.abs(candOffset - exOffset) >= 2) {
            return {
                conflict: true,
                existing,
                reason: `Timeline mismatch (${candOffset} yrs vs existing ${exOffset} yrs on "${existing.topic || existing.id}").`
            };
        }
        if (candYear !== null && exYear !== null && candYear !== exYear) {
            return {
                conflict: true,
                existing,
                reason: `Year mismatch (${candYear} vs existing ${exYear} on "${existing.topic || existing.id}").`
            };
        }
    }

    return { conflict: false };
}
