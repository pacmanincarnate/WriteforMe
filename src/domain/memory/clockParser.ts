/**
 * @module domain/memory/clockParser
 * Stage 1 deterministic transition clock parser: zero LLM, pure regex/keyword rules.
 */

import { TRANSITION_CLOCK_RULES } from '@/config/entityRegistry';
import { compareSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type { TimelineMode, UnifiedStoryMemory } from '@/types/memory';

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

/** Advances the `season` enum deterministically on large jumps (`>= 90` days). */
export function nextSeasonForDayDelta(currentSeason: string | undefined, dayDelta: number): string | null {
    if (!currentSeason || dayDelta < 90) return null;
    const idx = SEASONS.indexOf(currentSeason.toLowerCase().trim() as (typeof SEASONS)[number]);
    if (idx === -1) return null;
    const steps = Math.floor(dayDelta / 90);
    return SEASONS[(idx + steps) % SEASONS.length];
}
