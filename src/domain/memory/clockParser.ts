/**
 * @module domain/memory/clockParser
 * Stage 1 deterministic transition clock parser: zero LLM, pure regex/keyword rules.
 */

import { TRANSITION_CLOCK_RULES } from '@/config/entityRegistry';
import { compareSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type { TimeOfDay, TimelineMode, UnifiedStoryMemory, WorldClockState } from '@/types/memory';

export interface ParsedTransition {
    dayDelta: number;
    isContinuous: boolean;
    timelineMode: TimelineMode;
}

const NUMBER_WORDS: Readonly<Record<string, number>> = {
    a: 1,
    an: 1,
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
    several: 3,
    few: 3
};

function parseCountToken(token: string | undefined): number {
    if (!token) return 1;
    const lower = token.toLowerCase().trim();
    if (/^\d+$/.test(lower)) return Math.max(1, parseInt(lower, 10));
    return NUMBER_WORDS[lower] ?? 1;
}

/**
 * Parses a scene transition bridge string into a story-day delta, continuity flag,
 * and timeline mode. Lightweight and strictly deterministic.
 */
export function parseTransition(text: string | null | undefined): ParsedTransition {
    const clean = String(text ?? '').trim();
    if (!clean) {
        return { dayDelta: 0, isContinuous: false, timelineMode: 'linear' };
    }

    for (const rule of TRANSITION_CLOCK_RULES) {
        const match = rule.pattern.exec(clean);
        if (!match) continue;
        const delta =
            rule.dayDelta === 'match_multiplier'
                ? parseCountToken(match[1]) * (rule.multiplier ?? 1)
                : rule.dayDelta;
        return {
            dayDelta: delta,
            isContinuous: rule.isContinuous,
            timelineMode: rule.timelineMode
        };
    }

    return { dayDelta: 0, isContinuous: false, timelineMode: 'linear' };
}

/** Extracts the best combined transition text from a scene blueprint (with legacy field fallbacks) so a day jump in `transition_jump` is never shadowed by a generic `transition_from_prev`. */
export function extractSceneTransitionText(
    scene: Record<string, unknown> | null | undefined
): string {
    if (!scene) return '';
    const parts: string[] = [];
    const seen = new Set<string>();
    for (const key of ['transition_jump', 'transition_from_prev', 'opening_bridge']) {
        const val = scene[key];
        if (typeof val === 'string') {
            const trimmed = val.trim();
            const lower = trimmed.toLowerCase();
            if (trimmed.length > 0 && !seen.has(lower)) {
                seen.add(lower);
                parts.push(trimmed);
            }
        }
    }
    return parts.join(' | ');
}

/** Computes the effective story day for a scene given the world clock and parsed transition. */
export function computeEffectiveStoryDay(
    currentStoryDay: number,
    transition: ParsedTransition,
    explicitMode?: TimelineMode
): { effectiveStoryDay: number; nextClockDay: number; timelineMode: TimelineMode } {
    const timelineMode = explicitMode || transition.timelineMode;
    const baseDay = Number.isFinite(currentStoryDay) ? currentStoryDay : 0;
    if (timelineMode === 'flashback') {
        const effective = Math.max(0, baseDay + (transition.dayDelta < 0 ? transition.dayDelta : -1));
        return { effectiveStoryDay: effective, nextClockDay: baseDay, timelineMode };
    }
    if (timelineMode === 'parallel') {
        return { effectiveStoryDay: baseDay, nextClockDay: baseDay, timelineMode };
    }
    const effective = Math.max(0, baseDay + Math.max(0, transition.dayDelta));
    return { effectiveStoryDay: effective, nextClockDay: effective, timelineMode };
}

/**
 * Returns the historical `story_day` at `targetCoord` (for rewriting or inspecting
 * an earlier scene), falling back to `memory.world_clock.story_day` for forward scenes.
 */
export function getStoryDayAtCoord(
    memory: UnifiedStoryMemory,
    targetCoord: string,
    storyState: ContinuityStoryState = {}
): number {
    let bestCoord = '0.0';
    let bestDay: number | null = null;

    for (const h of memory.scene_handoffs) {
        if (compareSceneCoordinates(h.coord, targetCoord, storyState) < 0) {
            if (bestDay === null || compareSceneCoordinates(h.coord, bestCoord, storyState) >= 0) {
                bestCoord = h.coord;
                bestDay = h.story_day;
            }
        }
    }
    for (const s of memory.state_slots) {
        if (compareSceneCoordinates(s.created_coord, targetCoord, storyState) < 0) {
            if (bestDay === null || compareSceneCoordinates(s.created_coord, bestCoord, storyState) > 0) {
                bestCoord = s.created_coord;
                bestDay = s.valid_from_day;
            }
        }
    }
    const clockDay = Number.isFinite(memory.world_clock?.story_day)
        ? memory.world_clock.story_day
        : 0;
    const clockCoord = memory.world_clock?.last_coord || '0.0';
    if (
        clockCoord === '0.0' ||
        compareSceneCoordinates(clockCoord, targetCoord, storyState) < 0
    ) {
        return bestDay !== null ? Math.max(bestDay, clockDay) : clockDay;
    }
    if (bestDay !== null) return bestDay;
    const hasLaterTimelineRecords =
        memory.scene_handoffs.some(
            (h) => compareSceneCoordinates(h.coord, targetCoord, storyState) >= 0
        ) ||
        memory.state_slots.some(
            (s) =>
                s.created_coord !== '0.0' &&
                compareSceneCoordinates(s.created_coord, targetCoord, storyState) >= 0
        );
    return hasLaterTimelineRecords ? 0 : clockDay;
}

const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;

const WEEKDAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const TIME_OF_DAY_ORDER: Readonly<Record<TimeOfDay, number>> = {
    dawn: 0,
    morning: 1,
    midday: 2,
    afternoon: 3,
    evening: 4,
    night: 5,
    midnight: 6
};

const TIME_OF_DAY_PATTERNS: ReadonlyArray<{ tod: TimeOfDay; rx: RegExp; isClockTime?: boolean }> = [
    {
        tod: 'midnight',
        isClockTime: true,
        rx: /\b(?:midnight|(?:twelve|12)(?:\s*(?:[:\s]\s*\d{2}|fifteen|thirty|forty[- ]?five))?\s*(?:a\.m\.|am\b)|past\s+(?:midnight|one|two|three)(?:\s*(?:a\.m\.|am\b|in\s+the\s+morning\b))?|(?:one|two|three|[123])(?:\s*(?:[:\s]\s*\d{2}|fifteen|thirty|forty[- ]?five))?\s*(?:a\.m\.|am\b|o'clock\s+(?:(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s+)?morning\b|in\s+the\s+morning\b))/i
    },
    { tod: 'dawn', rx: /\b(?:dawn|daybreak|sunrise|first\s+light|before\s+dawn)\b/i },
    { tod: 'midday', rx: /\b(?:midday|noon|lunchtime|high\s+noon)\b/i },
    { tod: 'morning', rx: /\b(?:morning|breakfast)\b/i },
    { tod: 'afternoon', rx: /\b(?:afternoon)\b/i },
    { tod: 'evening', rx: /\b(?:evening|dusk|sunset|twilight|supper|dinner)\b/i },
    {
        tod: 'night',
        isClockTime: true,
        rx: /\b(?:(?:[7-9]|1[01])(?::\d{2})?\s*(?:p\.m\.|pm\b))/i
    },
    { tod: 'night', rx: /\b(?:night|tonight|nightfall|after\s+dark)\b/i }
];

const BACKWARD_TIME_REF_RX =
    /\b(?:from|since)\s+(?:dawn|morning|midday|noon|afternoon|evening|night|midnight)\b/gi;

const WEEKDAY_ALT = WEEKDAY_NAMES.join('|');
const WEEKDAY_RANGE_RX = new RegExp(
    `\\b(${WEEKDAY_ALT})\\b(?:\\s+(?:and|to|through|then)|\\s*[–—-]\\s*)\\s*(?:the\\s+next\\s+)?\\b(${WEEKDAY_ALT})\\b`,
    'i'
);

/** Extracts an explicit weekday index (`0 = Sun .. 6 = Sat`), picking the end of weekday ranges or earliest mention in text order. */
export function parseWeekday(text: string | null | undefined): number | null {
    const clean = String(text ?? '');
    if (!clean) return null;
    const rangeMatch = WEEKDAY_RANGE_RX.exec(clean);
    if (rangeMatch) {
        const endIdx = WEEKDAY_NAMES.indexOf(rangeMatch[2].toLowerCase() as (typeof WEEKDAY_NAMES)[number]);
        if (endIdx !== -1) return endIdx;
    }
    const singleRx = new RegExp(`\\b(${WEEKDAY_ALT})\\b`, 'i');
    const singleMatch = singleRx.exec(clean);
    if (!singleMatch) return null;
    const idx = WEEKDAY_NAMES.indexOf(singleMatch[1].toLowerCase() as (typeof WEEKDAY_NAMES)[number]);
    return idx !== -1 ? idx : null;
}

const CLOCK_12H_RX = /\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*(a\.m\.|p\.m\.|am\b|pm\b)/gi;
const CLOCK_24H_RX = /\b(0\d|1[3-9]|2[0-3]):([0-5]\d)(?:\s*(?:hours?|hrs?))?\b(?!\s*(?:a\.m\.|p\.m\.|am\b|pm\b))/gi;

function hourToTimeOfDay(hour24: number): TimeOfDay {
    if (hour24 <= 3) return 'midnight';
    if (hour24 <= 5) return 'dawn';
    if (hour24 <= 11) return 'morning';
    if (hour24 <= 13) return 'midday';
    if (hour24 <= 16) return 'afternoon';
    if (hour24 <= 18) return 'evening';
    return 'night';
}

/** Extracts the best explicit time-of-day cue, preferring explicit clock times (12-hour or 24-hour, e.g. `"twelve thirty a.m."` or `"04:00"`) over trailing adjectives (`"cold night"`) and ignoring backward prop references like `"from noon"`. */
export function parseTimeOfDay(text: string | null | undefined): TimeOfDay | null {
    const clean = String(text ?? '').replace(BACKWARD_TIME_REF_RX, ' ').trim();
    if (!clean) return null;
    let bestClock: { tod: TimeOfDay; endIdx: number } | null = null;
    let bestWord: { tod: TimeOfDay; endIdx: number } | null = null;

    for (const m of clean.matchAll(CLOCK_12H_RX)) {
        const rawHour = parseInt(m[1], 10);
        const isPm = m[3].toLowerCase().startsWith('p');
        const hour24 = isPm ? (rawHour === 12 ? 12 : rawHour + 12) : rawHour === 12 ? 0 : rawHour;
        const endIdx = (m.index ?? 0) + m[0].length;
        if (!bestClock || endIdx >= bestClock.endIdx) {
            bestClock = { tod: hourToTimeOfDay(hour24), endIdx };
        }
    }
    for (const m of clean.matchAll(CLOCK_24H_RX)) {
        const hour24 = parseInt(m[1], 10);
        const endIdx = (m.index ?? 0) + m[0].length;
        if (!bestClock || endIdx >= bestClock.endIdx) {
            bestClock = { tod: hourToTimeOfDay(hour24), endIdx };
        }
    }

    for (const { tod, rx, isClockTime } of TIME_OF_DAY_PATTERNS) {
        const globalRx = new RegExp(rx.source, 'gi');
        let match: RegExpExecArray | null;
        while ((match = globalRx.exec(clean)) !== null) {
            const endIdx = match.index + match[0].length;
            if (isClockTime) {
                if (!bestClock || endIdx >= bestClock.endIdx) bestClock = { tod, endIdx };
            } else {
                if (!bestWord || endIdx >= bestWord.endIdx) bestWord = { tod, endIdx };
            }
        }
    }
    if (bestClock && bestWord) {
        // Keep forward dayparts like "morning" after "midnight", but ignore trailing descriptive "night".
        if (bestWord.endIdx > bestClock.endIdx && bestWord.tod !== 'night') {
            return bestWord.tod;
        }
        return bestClock.tod;
    }
    if (bestClock) return bestClock.tod;
    return bestWord ? bestWord.tod : null;
}

const CONTINUITY_STOP_WORDS = new Set([
    'about', 'after', 'along', 'before', 'house', 'minutes', 'morning', 'afternoon',
    'evening', 'night', 'midnight', 'monday', 'tuesday', 'wednesday', 'thursday',
    'friday', 'saturday', 'sunday', 'delane', 'road', 'still', 'where', 'with'
]);

/**
 * Infers continuity when `transition_from_prev` is omitted between adjacent scenes
 * that share the same weekday (when present) and overlapping setting tokens.
 */
export function inferEmptyTransitionContinuity(
    scene: Record<string, unknown> | null | undefined,
    previousScene: Record<string, unknown> | null | undefined
): boolean {
    if (!scene || !previousScene) return false;
    const curSetting = String(scene.setting || scene.location || '').trim();
    const prevSetting = String(previousScene.setting || previousScene.location || '').trim();
    if (!curSetting || !prevSetting) return false;
    const curWd = parseWeekday(curSetting);
    const prevWd = parseWeekday(prevSetting);
    if (curWd !== null && prevWd !== null && curWd !== prevWd) return false;
    const tokensOf = (s: string) =>
        new Set(
            s
                .toLowerCase()
                .split(/[^a-z0-9]+/)
                .filter((t) => t.length >= 4 && !CONTINUITY_STOP_WORDS.has(t))
        );
    const a = tokensOf(curSetting);
    const b = tokensOf(prevSetting);
    let shared = 0;
    for (const tok of a) {
        if (b.has(tok)) shared++;
    }
    return shared >= 2;
}

/** Formats a compact clock label such as `"Day 3 · Wed night"` when structured fields exist. */
export function formatStoryClockLabel(clock: Partial<WorldClockState> | null | undefined): string {
    const day = Number.isFinite(clock?.story_day) ? Number(clock!.story_day) : 0;
    const parts: string[] = [];
    if (typeof clock?.weekday === 'number' && clock.weekday >= 0 && clock.weekday <= 6) {
        parts.push(WEEKDAY_SHORT[clock.weekday]);
    }
    if (clock?.time_of_day) parts.push(clock.time_of_day);
    return parts.length > 0 ? `Day ${day} · ${parts.join(' ')}` : `Day ${day}`;
}

export interface ClockValidationResult {
    ok: boolean;
    warning?: string;
    effectiveStoryDay: number;
    effectiveWeekday: number | null;
    effectiveTimeOfDay: TimeOfDay | null;
}

/** Validates a scene's transition/setting cues against the prior clock state on linear timelines. */
export function validateTransitionClock(args: {
    prevClock: Partial<WorldClockState> | null | undefined;
    nextDay: number;
    transitionText: string;
    settingText?: string;
    /** Secondary staging/prose text used strictly to seed an unset clock (`prevTod === null` or fresh day) without overriding explicit cues. */
    fallbackText?: string;
    timelineMode: TimelineMode;
}): ClockValidationResult {
    const { prevClock, nextDay, transitionText, settingText = '', fallbackText = '', timelineMode } = args;
    const prevDay = Number.isFinite(prevClock?.story_day) ? Number(prevClock!.story_day) : 0;
    const prevWeekday =
        typeof prevClock?.weekday === 'number' && prevClock.weekday >= 0 && prevClock.weekday <= 6
            ? prevClock.weekday
            : null;
    const prevTod = prevClock?.time_of_day ?? null;

    const explicitWeekday =
        parseWeekday(transitionText) ??
        parseWeekday(settingText) ??
        (prevWeekday === null && fallbackText ? parseWeekday(fallbackText) : null);
    const transTod = parseTimeOfDay(transitionText);
    const settingTod = parseTimeOfDay(settingText);
    const explicitTod = transTod ?? settingTod;
    let effectiveStoryDay = nextDay;
    let dayDelta = effectiveStoryDay - prevDay;

    // Continuous overnight or next-weekday crossings (e.g. Thu night -> Fri night, Wed midnight -> Thu dawn)
    // and non-continuous overnight evening/night -> dawn/morning jumps naturally roll story_day by +1
    // (or by an explicit day jump stated in settingText) when no explicit day jump was parsed from transitionText.
    if (timelineMode === 'linear' && dayDelta === 0) {
        const settingParsed = parseTransition(settingText);
        if (settingParsed.timelineMode === 'linear' && settingParsed.dayDelta > 0) {
            effectiveStoryDay = prevDay + settingParsed.dayDelta;
            dayDelta = settingParsed.dayDelta;
        } else {
            const isContinuousTransition = parseTransition(transitionText).isContinuous;
            const crossedMidnightToDaylight =
                prevTod === 'midnight' && (explicitTod === 'dawn' || explicitTod === 'morning');
            const crossedOvernightToDaylight =
                !isContinuousTransition &&
                !transTod &&
                (prevTod === 'evening' || prevTod === 'night') &&
                (explicitTod === 'dawn' || explicitTod === 'morning');
            const nextCalendarWeekday =
                prevWeekday !== null &&
                explicitWeekday !== null &&
                explicitWeekday === (prevWeekday + 1) % 7;
            if (crossedMidnightToDaylight || crossedOvernightToDaylight || nextCalendarWeekday) {
                effectiveStoryDay = prevDay + 1;
                dayDelta = 1;
            }
        }
    }

    const derivedWeekday =
        prevWeekday !== null && timelineMode === 'linear' && dayDelta >= 0
            ? (prevWeekday + dayDelta) % 7
            : null;
    const effectiveWeekday = explicitWeekday ?? derivedWeekday ?? prevWeekday;
    const seededFallbackTod =
        !explicitTod && (prevTod === null || dayDelta > 0) && fallbackText
            ? parseTimeOfDay(fallbackText)
            : null;
    const rawEffectiveTod = explicitTod ?? seededFallbackTod ?? (dayDelta === 0 ? prevTod : null);
    // Avoid regressing time_of_day on same-day scenes when only descriptive setting prose names an earlier time
    // (e.g. `midnight -> night` or `night -> evening`).
    const effectiveTimeOfDay =
        timelineMode === 'linear' &&
        dayDelta === 0 &&
        !transTod &&
        prevTod &&
        rawEffectiveTod &&
        TIME_OF_DAY_ORDER[rawEffectiveTod] < TIME_OF_DAY_ORDER[prevTod]
            ? prevTod
            : rawEffectiveTod;

    if (timelineMode === 'linear') {
        // Only warn on backward same-day jumps when transitionText itself explicitly names the time.
        if (dayDelta === 0 && prevTod && transTod && TIME_OF_DAY_ORDER[transTod] < TIME_OF_DAY_ORDER[prevTod]) {
            return {
                ok: false,
                warning: `Clock anomaly: same-day linear transition moved backwards (${prevTod} -> ${transTod}) on Day ${effectiveStoryDay}.`,
                effectiveStoryDay,
                effectiveWeekday,
                effectiveTimeOfDay: transTod
            };
        }
        if (prevWeekday !== null && explicitWeekday !== null && dayDelta === 0 && prevWeekday !== explicitWeekday) {
            return {
                ok: false,
                warning: `Clock anomaly: same-day transition changed weekday from ${WEEKDAY_SHORT[prevWeekday]} to ${WEEKDAY_SHORT[explicitWeekday]} on Day ${effectiveStoryDay}.`,
                effectiveStoryDay,
                effectiveWeekday: explicitWeekday,
                effectiveTimeOfDay
            };
        }
        if (prevWeekday !== null && explicitWeekday !== null && dayDelta > 0) {
            const expectedWeekday = (prevWeekday + dayDelta) % 7;
            if (expectedWeekday !== explicitWeekday) {
                return {
                    ok: false,
                    warning: `Clock anomaly: +${dayDelta} day(s) from ${WEEKDAY_SHORT[prevWeekday]} lands on ${WEEKDAY_SHORT[expectedWeekday]}, but scene says ${WEEKDAY_SHORT[explicitWeekday]}.`,
                    effectiveStoryDay,
                    effectiveWeekday: explicitWeekday,
                    effectiveTimeOfDay
                };
            }
        }
    }

    return { ok: true, effectiveStoryDay, effectiveWeekday, effectiveTimeOfDay };
}

/** Advances the `season` enum deterministically on large jumps (`>= 90` days). */
export function nextSeasonForDayDelta(currentSeason: string | undefined, dayDelta: number): string | null {
    if (!currentSeason || dayDelta < 90) return null;
    const idx = SEASONS.indexOf(currentSeason.toLowerCase().trim() as (typeof SEASONS)[number]);
    if (idx === -1) return null;
    const steps = Math.floor(dayDelta / 90);
    return SEASONS[(idx + steps) % SEASONS.length];
}
