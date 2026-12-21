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

/** Extracts the best transition text from a scene blueprint (with legacy field fallbacks). */
export function extractSceneTransitionText(
    scene: Record<string, unknown> | null | undefined
): string {
    if (!scene) return '';
    for (const key of ['transition_from_prev', 'opening_bridge', 'transition_jump']) {
        const val = scene[key];
        if (typeof val === 'string' && val.trim().length > 0) {
            return val.trim();
        }
    }
    return '';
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
    if (bestDay !== null) return bestDay;
    return Number.isFinite(memory.world_clock?.story_day) ? memory.world_clock.story_day : 0;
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

const TIME_OF_DAY_PATTERNS: ReadonlyArray<{ tod: TimeOfDay; rx: RegExp }> = [
    { tod: 'midnight', rx: /\b(?:midnight|12\s*(?:am|a\.m\.))\b/i },
    { tod: 'dawn', rx: /\b(?:dawn|daybreak|sunrise|first\s+light|before\s+dawn)\b/i },
    { tod: 'midday', rx: /\b(?:midday|noon|lunchtime|high\s+noon)\b/i },
    { tod: 'morning', rx: /\b(?:morning|breakfast)\b/i },
    { tod: 'afternoon', rx: /\b(?:afternoon)\b/i },
    { tod: 'evening', rx: /\b(?:evening|dusk|sunset|twilight|supper|dinner)\b/i },
    { tod: 'night', rx: /\b(?:night|tonight|nightfall|after\s+dark)\b/i }
];

/** Extracts an explicit weekday index (`0 = Sun .. 6 = Sat`) from free text, if present. */
export function parseWeekday(text: string | null | undefined): number | null {
    const clean = String(text ?? '');
    if (!clean) return null;
    for (let i = 0; i < WEEKDAY_NAMES.length; i++) {
        if (new RegExp(`\\b${WEEKDAY_NAMES[i]}\\b`, 'i').test(clean)) return i;
    }
    return null;
}

/** Extracts the last explicit time-of-day cue in text (so "after midnight, the next morning" -> "morning"). */
export function parseTimeOfDay(text: string | null | undefined): TimeOfDay | null {
    const clean = String(text ?? '');
    if (!clean) return null;
    let best: { tod: TimeOfDay; endIdx: number } | null = null;
    for (const { tod, rx } of TIME_OF_DAY_PATTERNS) {
        const globalRx = new RegExp(rx.source, 'gi');
        let match: RegExpExecArray | null;
        while ((match = globalRx.exec(clean)) !== null) {
            const endIdx = match.index + match[0].length;
            if (!best || endIdx >= best.endIdx) {
                best = { tod, endIdx };
            }
        }
    }
    return best ? best.tod : null;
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
    effectiveWeekday: number | null;
    effectiveTimeOfDay: TimeOfDay | null;
}

/** Validates a scene's transition/setting cues against the prior clock state on linear timelines. */
export function validateTransitionClock(args: {
    prevClock: Partial<WorldClockState> | null | undefined;
    nextDay: number;
    transitionText: string;
    settingText?: string;
    timelineMode: TimelineMode;
}): ClockValidationResult {
    const { prevClock, nextDay, transitionText, settingText = '', timelineMode } = args;
    const prevDay = Number.isFinite(prevClock?.story_day) ? Number(prevClock!.story_day) : 0;
    const prevWeekday =
        typeof prevClock?.weekday === 'number' && prevClock.weekday >= 0 && prevClock.weekday <= 6
            ? prevClock.weekday
            : null;
    const prevTod = prevClock?.time_of_day ?? null;

    const explicitWeekday = parseWeekday(transitionText) ?? parseWeekday(settingText);
    const transTod = parseTimeOfDay(transitionText);
    const explicitTod = transTod ?? parseTimeOfDay(settingText);
    const dayDelta = nextDay - prevDay;

    const derivedWeekday =
        prevWeekday !== null && timelineMode === 'linear' && dayDelta >= 0
            ? (prevWeekday + dayDelta) % 7
            : null;
    const effectiveWeekday = explicitWeekday ?? derivedWeekday ?? prevWeekday;
    const effectiveTimeOfDay = explicitTod ?? (dayDelta === 0 ? prevTod : null);

    if (timelineMode === 'linear') {
        // Only warn on backward same-day jumps when transitionText itself explicitly names the time.
        if (dayDelta === 0 && prevTod && transTod && TIME_OF_DAY_ORDER[transTod] < TIME_OF_DAY_ORDER[prevTod]) {
            return {
                ok: false,
                warning: `Clock anomaly: same-day linear transition moved backwards (${prevTod} -> ${transTod}) on Day ${nextDay}.`,
                effectiveWeekday,
                effectiveTimeOfDay: transTod
            };
        }
        if (prevWeekday !== null && explicitWeekday !== null && dayDelta > 0) {
            const expectedWeekday = (prevWeekday + dayDelta) % 7;
            if (expectedWeekday !== explicitWeekday) {
                return {
                    ok: false,
                    warning: `Clock anomaly: +${dayDelta} day(s) from ${WEEKDAY_SHORT[prevWeekday]} lands on ${WEEKDAY_SHORT[expectedWeekday]}, but scene says ${WEEKDAY_SHORT[explicitWeekday]}.`,
                    effectiveWeekday: explicitWeekday,
                    effectiveTimeOfDay
                };
            }
        }
    }

    return { ok: true, effectiveWeekday, effectiveTimeOfDay };
}

/** Advances the `season` enum deterministically on large jumps (`>= 90` days). */
export function nextSeasonForDayDelta(currentSeason: string | undefined, dayDelta: number): string | null {
    if (!currentSeason || dayDelta < 90) return null;
    const idx = SEASONS.indexOf(currentSeason.toLowerCase().trim() as (typeof SEASONS)[number]);
    if (idx === -1) return null;
    const steps = Math.floor(dayDelta / 90);
    return SEASONS[(idx + steps) % SEASONS.length];
}
