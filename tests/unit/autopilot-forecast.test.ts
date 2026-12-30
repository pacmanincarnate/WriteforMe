import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { describeForecast, forecastRun, withScene, type Pace } from '@/domain/autopilot/forecast';
import { listPriceFor } from '@/domain/story';
import { runSpending, timeScene } from '@/pipeline/autopilotForecast';
import { closeUsageMeter, getUsageMeter, noteModelUsageFrom, resetUsageMeter } from '@/services/llm';
import { useSettingsStore } from '@/stores';

const sonnet = listPriceFor('anthropic', 'claude-sonnet-5-6');
const prices = { planning: sonnet, writing: sonnet };
const wholeStory = { needsFoundation: true, sequencesToPlan: 6, scenesToWrite: 25 };

describe('forecastRun', () => {
    it('covers the run it was measured on', () => {
        const { usd, minutes } = forecastRun(wholeStory, prices, null);
        // 25 scenes over 6 sequences came to $12.27 and about 95 minutes.
        expect(usd![0]).toBeLessThan(12.27);
        expect(usd![1]).toBeGreaterThan(12.27);
        expect(minutes![0]).toBeLessThan(95);
        expect(minutes![1]).toBeGreaterThan(95);
    });

    it('uses the averages of scenes already written once there are enough', () => {
        const pace: Pace = { scenes: 4, secondsPerScene: 180, usdPerScene: 0.5 };
        const left = { needsFoundation: false, sequencesToPlan: 0, scenesToWrite: 10 };
        const paced = forecastRun(left, prices, pace);
        expect(paced.usd).toEqual([4, 6.5]);
        expect(paced.minutes).toEqual([24, 39]);
        const one = forecastRun(left, prices, { ...pace, scenes: 1 });
        expect(one.usd![1] / one.usd![0]).toBeGreaterThan(3);
    });

    it('gives no price when a model has none', () => {
        const forecast = forecastRun(wholeStory, { planning: sonnet, writing: null }, null);
        expect(forecast.usd).toBeNull();
        expect(forecast.minutes).not.toBeNull();
    });
});

describe('describeForecast', () => {
    it('rounds to what a person plans by, and never inwards', () => {
        expect(describeForecast({ usd: [7.6, 21.4], minutes: [72, 228] })).toBe('$7 to $25 and 1 to 4 hours');
        expect(describeForecast({ usd: [0.43, 1.34], minutes: [3.2, 41] })).toBe('$0.40 to $2 and 3 to 45 minutes');
        expect(describeForecast({ usd: [0.004, 0.97], minutes: null })).toBe('$0.01 to $1');
        expect(describeForecast({ usd: [5, 5], minutes: [30, 30] })).toBe('about $5 and about 30 minutes');
        expect(describeForecast({ usd: null, minutes: [40, 130] })).toBe('40 minutes to 2.5 hours');
        expect(describeForecast({ usd: null, minutes: null })).toBe('');
    });
});

describe('withScene', () => {
    it('averages, and lets new scenes outweigh old ones', () => {
        let pace = withScene(null, { seconds: 100, usd: 1 });
        pace = withScene(pace, { seconds: 200, usd: 3 });
        expect(pace).toEqual({ scenes: 2, secondsPerScene: 150, usdPerScene: 2 });
        for (let i = 0; i < 60; i++) pace = withScene(pace, { seconds: 300, usd: 0.1 });
        expect(pace.secondsPerScene).toBeGreaterThan(299);
    });
});

describe('runSpending', () => {
    const work = { needsFoundation: false, sequencesToPlan: 2, scenesToWrite: 10 };
    const pick = (planning: [string, string], writing = planning, reviewing = planning) =>
        useSettingsStore.setState({
            devProvider: planning[0],
            devModel: planning[1],
            proseProvider: writing[0],
            proseModel: writing[1],
            reviewProvider: reviewing[0],
            reviewModel: reviewing[1],
            enableReview: true
        } as never);
    const SONNET: [string, string] = ['anthropic', 'claude-sonnet-5-6'];
    const UNKNOWN: [string, string] = ['anthropic', 'claude-unheard-of'];
    const LOCAL: [string, string] = ['koboldcpp', 'some-local-model'];
    const nothing = { usd: null, minutes: null };
    const before = useSettingsStore.getState();
    beforeEach(() => {
        localStorage.clear();
        resetUsageMeter();
    });
    afterEach(() => useSettingsStore.setState(before, true));

    const writeScene = (model: [string, string]) => {
        const note = timeScene();
        noteModelUsageFrom({ promptTokens: 100_000, responseTokens: 20_000 }, { provider: model[0], model: model[1] });
        note();
    };

    it('goes by the scenes Autopilot has written on the same model and settings', () => {
        pick(SONNET);
        // $0.20 in and $0.20 out for each scene.
        writeScene(SONNET);
        writeScene(SONNET);
        expect(getUsageMeter().usd).toBeCloseTo(0.8, 5);
        const { forecast } = runSpending({ ...work, sequencesToPlan: 0 }, false);
        expect(forecast.usd![0]).toBeCloseTo(3.2, 5);
        expect(forecast.usd![1]).toBeCloseTo(5.2, 5);
        useSettingsStore.setState({ enableReview: false });
        const other = runSpending({ ...work, sequencesToPlan: 0 }, false).forecast.usd!;
        expect(other[1] / other[0]).toBeGreaterThan(3);
    });

    it('says which paid models the cap can count', () => {
        pick(SONNET);
        expect(runSpending(work, false)).toMatchObject({ capCounts: 'all', unpricedModel: '' });
        pick(SONNET, SONNET, UNKNOWN);
        expect(runSpending(work, false)).toMatchObject({ capCounts: 'some', unpricedModel: UNKNOWN[1] });
        pick(UNKNOWN);
        expect(runSpending(work, false)).toMatchObject({ capCounts: 'none', unpricedModel: UNKNOWN[1] });
        expect(runSpending(work, false).forecast.usd).toBeNull();
        // The account itself says what was spent.
        pick(['openrouter', 'vendor/new-model']);
        expect(runSpending(work, false)).toMatchObject({ capCounts: 'all', unpricedModel: 'vendor/new-model' });
    });

    it('prices a local model at nothing, and says nothing of its speed', () => {
        pick(LOCAL);
        expect(runSpending(work, true)).toMatchObject({ forecast: nothing, unpricedModel: '', hasPaidCheck: false });
        pick(LOCAL, SONNET, LOCAL);
        const { forecast } = runSpending(work, true);
        expect(forecast.usd![0]).toBeGreaterThan(1);
        expect(forecast.minutes).toBeNull();
    });

    it('does not average in a scene with calls nobody can price', () => {
        pick(UNKNOWN);
        writeScene(UNKNOWN);
        writeScene(UNKNOWN);
        expect(getUsageMeter()).toMatchObject({ usd: 0, unpricedCalls: 2 });
        expect(runSpending(work, false).forecast.usd).toBeNull();
    });
});

describe('the usage meter', () => {
    it('counts only while a run is going', () => {
        resetUsageMeter();
        const asked = { provider: 'anthropic', model: 'claude-sonnet-5-6' };
        noteModelUsageFrom({ promptTokens: 100, responseTokens: 10 }, asked);
        closeUsageMeter();
        noteModelUsageFrom({ promptTokens: 100, responseTokens: 10 }, asked);
        expect(getUsageMeter()).toMatchObject({ calls: 1, tokens: 110, isOpen: false });
    });
});
