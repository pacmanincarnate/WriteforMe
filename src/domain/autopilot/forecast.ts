/**
 * @module domain/autopilot/forecast
 * What an Autopilot run will roughly cost and how long it will take. Pure.
 *
 * Two sources. Once a few scenes have been timed on the same model, their averages are used
 * (`Pace`). Until then the figures come from a run that was measured with Claude Sonnet 5.6 on
 * 2026-12-24 (25 scenes, 219 calls, 3.86M tokens in and 718K out), priced for the chosen models.
 * The reasoning level and the review settings move the real figure a lot, so that one is a range.
 */

import { costOfCall, type CallUsage, type ResolvedPrice } from '@/domain/story/callCost';

/** Averages of the scenes written lately on one model. */
export interface Pace {
    scenes: number;
    secondsPerScene: number;
    /** 0 when no price is known. */
    usdPerScene: number;
}

export interface ForecastWork {
    /** True when the cast, the world, the arc and the acts have to be made first. */
    needsFoundation: boolean;
    /** Sequences that have no scenes yet. */
    sequencesToPlan: number;
    scenesToWrite: number;
}

type Range = [low: number, high: number];

export interface Forecast {
    usd: Range | null;
    minutes: Range | null;
}

/** Fewer than this say little about the next ones. */
const MIN_PACE_SCENES = 2;

type Part = 'foundation' | 'sequence' | 'scene';
const MEASURED: Record<Part, CallUsage & { minutes: number }> = {
    foundation: {
        promptTokens: 600_000,
        cachedTokens: 200_000,
        cacheWriteTokens: 220_000,
        responseTokens: 150_000,
        minutes: 20
    },
    sequence: {
        promptTokens: 180_000,
        cachedTokens: 60_000,
        cacheWriteTokens: 65_000,
        responseTokens: 38_000,
        minutes: 4
    },
    scene: {
        promptTokens: 90_000,
        cachedTokens: 32_000,
        cacheWriteTokens: 28_000,
        responseTokens: 13_400,
        minutes: 2
    }
};

type Spread = [low: number, high: number];
/** From a light set-up (low reasoning, few reviews) to a thorough one. */
const UNMEASURED: Spread = [0.8, 2.5];
/** Around the averages of the scenes already written. */
const PACED: Spread = [0.8, 1.3];

/** The planning and the scenes, each as a range. `perScene` is null until scenes were timed. */
function total(plan: number, scenes: number, measuredScene: number, perScene: number | null): Range {
    if (perScene === null) return UNMEASURED.map((f) => (plan + scenes * measuredScene) * f) as Range;
    // The scenes show how this set-up compares with the measured one, so the plan follows them.
    const scaledPlan = measuredScene > 0 ? (plan * perScene) / measuredScene : plan;
    return PACED.map((f) => (scaledPlan + scenes * perScene) * f) as Range;
}

/** True once enough scenes were timed for their averages to be used. */
export const isPaceKnown = (pace: Pace | null | undefined): pace is Pace =>
    Boolean(pace && pace.scenes >= MIN_PACE_SCENES);

export function forecastRun(
    work: ForecastWork,
    prices: { planning: ResolvedPrice | null; writing: ResolvedPrice | null },
    pace: Pace | null
): Forecast {
    const known = isPaceKnown(pace) ? pace : null;
    const foundations = work.needsFoundation ? 1 : 0;
    const hasPlanning = foundations + work.sequencesToPlan > 0;
    const planOf = (part: (name: Part) => number): number =>
        foundations * part('foundation') + work.sequencesToPlan * part('sequence');

    const minutes = total(
        planOf((part) => MEASURED[part].minutes),
        work.scenesToWrite,
        MEASURED.scene.minutes,
        known ? known.secondsPerScene / 60 : null
    );

    const cost = (price: ResolvedPrice | null, part: Part): number =>
        price ? costOfCall(price, MEASURED[part]) || 0 : 0;
    const usd = total(
        planOf((part) => cost(prices.planning, part)),
        work.scenesToWrite,
        cost(prices.writing, 'scene'),
        known?.usdPerScene || null
    );
    const isPriced =
        (!hasPlanning || prices.planning !== null) &&
        (work.scenesToWrite === 0 || prices.writing !== null || Boolean(known?.usdPerScene));
    return {
        usd: isPriced && usd[0] > 0 ? usd : null,
        minutes: minutes[0] > 0 ? minutes : null
    };
}

/** Rolls one finished scene into the averages; the last ten or so weigh the most. */
export function withScene(pace: Pace | null, scene: { seconds: number; usd: number }): Pace {
    if (!pace || pace.scenes <= 0) {
        return { scenes: 1, secondsPerScene: scene.seconds, usdPerScene: scene.usd };
    }
    const share = Math.max(0.1, 1 / (pace.scenes + 1));
    const mix = (was: number, now: number): number => was + (now - was) * share;
    return {
        scenes: pace.scenes + 1,
        secondsPerScene: mix(pace.secondsPerScene, scene.seconds),
        usdPerScene: mix(pace.usdPerScene, scene.usd)
    };
}

type Round = (n: number) => number;

/** To the nearest step below for the low end, above for the high end, so the range stays true. */
const toStep = (value: number, step: number, round: Round): number =>
    round(Number((value / step).toFixed(3))) * step;

/** "$0.40", "$4", "$25": nobody plans by the cents of twelve dollars. */
function writeUsd(usd: number, round: Round): string {
    if (usd < 1) {
        const cents = toStep(usd, usd < 0.1 ? 0.01 : 0.1, round);
        return cents < 1 ? `$${Math.max(0.01, cents).toFixed(2)}` : '$1';
    }
    return `$${toStep(usd, usd < 20 ? 1 : 5, round)}`;
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

function writeTime(minutes: number, round: Round): string {
    const rounded = Math.max(1, toStep(minutes, minutes < 10 ? 1 : 5, round));
    if (rounded < 60) return plural(rounded, 'minute');
    return plural(Math.max(1, toStep(minutes / 60, minutes < 300 ? 0.5 : 1, round)), 'hour');
}

/** "about $5" for one figure; "$8 to $25" or "2 to 5 hours" for a range. */
function writeRange(range: Range, write: (n: number, round: Round) => string): string {
    const low = write(range[0], Math.floor);
    const high = write(range[1], Math.ceil);
    if (low === high) return `about ${low}`;
    const [lowNumber, lowUnit = ''] = low.split(' ');
    const isSameUnit = lowUnit !== '' && high.includes(lowUnit.replace(/s$/, ''));
    return `${isSameUnit ? lowNumber : low} to ${high}`;
}

/** "$8 to $25 and 2 to 5 hours", or '' when neither is known. */
export function describeForecast(forecast: Forecast): string {
    return [
        forecast.usd && writeRange(forecast.usd, writeUsd),
        forecast.minutes && writeRange(forecast.minutes, writeTime)
    ]
        .filter(Boolean)
        .join(' and ');
}
