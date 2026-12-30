/**
 * @module pipeline/autopilotForecast
 * What the question before an Autopilot run says about money and time: a forecast for the chosen
 * models, and whether the spend cap can stop them. Scenes written by Autopilot are timed and
 * priced per model (`autopilotPace`), so the next forecast goes by them.
 */

import { STORAGE_KEYS } from '@/config';
import {
    forecastRun,
    isPaceKnown,
    withScene,
    type ForecastWork,
    type Pace
} from '@/domain/autopilot/forecast';
import type { AutopilotSpending } from '@/domain/autopilot/runSummary';
import type { ResolvedPrice } from '@/domain/story/callCost';
import {
    getEffectiveModelConfig,
    getUsageMeter,
    priceOfModel,
    providerHasBalance
} from '@/services/llm';
import { getFeatureOptions, useSettingsStore } from '@/stores';
import { isCliBridgeProvider, isLocalProvider } from '@/types';

/** Models and settings remembered; the oldest gives way. */
const MODELS_KEPT = 12;

function readPaces(): Record<string, Pace> {
    try {
        const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEYS.autopilotPace) || '{}');
        return saved && typeof saved === 'object' ? (saved as Record<string, Pace>) : {};
    } catch {
        return {};
    }
}

interface ChosenModel {
    provider: string;
    model: string;
}

function chosenModel(role: 'dev' | 'prose' | 'review'): ChosenModel {
    const { provider, model } = getEffectiveModelConfig(
        role,
        useSettingsStore.getState().getModelSettingsSnapshot()
    );
    return { provider, model };
}

/** Averages are kept per writing model and per setting that changes what a scene takes. */
function paceKey({ provider, model }: ChosenModel): string {
    const { thinkingBudgetWriting, enableReview } = useSettingsStore.getState();
    return `${provider}/${model} ${thinkingBudgetWriting} ${enableReview ? 'reviewed' : 'plain'}`;
}

/** Starts timing a scene; the returned function files it once the scene is written. */
export function timeScene(): () => void {
    const began = performance.now();
    const before = getUsageMeter();
    return () => {
        const after = getUsageMeter();
        const key = paceKey(chosenModel('prose'));
        const { [key]: pace, ...others } = readPaces();
        const next = withScene(pace || null, {
            seconds: (performance.now() - began) / 1000,
            // A scene with calls nobody can price would look cheaper than it was.
            usd: after.unpricedCalls > before.unpricedCalls ? 0 : Math.max(0, after.usd - before.usd)
        });
        try {
            localStorage.setItem(
                STORAGE_KEYS.autopilotPace,
                JSON.stringify({ ...Object.fromEntries(Object.entries(others).slice(1 - MODELS_KEPT)), [key]: next })
            );
        } catch {
            // Storage can be blocked; the forecast then stays with the measured figures.
        }
    };
}

const FREE: ResolvedPrice = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, thinkingBilledApart: false };

/** Runs on this computer, is paid by plan, or is given away: no call adds to the bill. */
const isFree = ({ provider, model }: ChosenModel): boolean =>
    isLocalProvider(provider) || isCliBridgeProvider(provider) || /:free$/i.test(model);

const priceOf = (chosen: ChosenModel): ResolvedPrice | null =>
    isFree(chosen) ? FREE : priceOfModel(chosen.provider, chosen.model);

export function runSpending(work: ForecastWork, hasPaidCheck: boolean): AutopilotSpending {
    const planning = chosenModel('dev');
    const writing = chosenModel('prose');
    const pace = readPaces()[paceKey(writing)] || null;
    const forecast = forecastRun(work, { planning: priceOf(planning), writing: priceOf(writing) }, pace);
    // The measured run says nothing about the speed of this computer.
    const isTimeKnown = isPaceKnown(pace)
        ? planning.provider === writing.provider || !isLocalProvider(planning.provider)
        : !isLocalProvider(planning.provider) && !isLocalProvider(writing.provider);

    const reviewing = useSettingsStore.getState().enableReview ? [chosenModel('review')] : [];
    const paid = [planning, writing, ...reviewing].filter((chosen) => !isFree(chosen));
    const unpriced = paid.filter((chosen) => priceOf(chosen) === null);
    // OpenRouter and nano-GPT say what the account has spent, whatever the model costs.
    const uncounted = unpriced.filter((chosen) => !providerHasBalance(chosen.provider));
    return {
        forecast: isTimeKnown ? forecast : { ...forecast, minutes: null },
        cap: getFeatureOptions().autopilotSpendCap,
        capCounts: uncounted.length === 0 ? 'all' : uncounted.length < paid.length ? 'some' : 'none',
        unpricedModel: (uncounted[0] || unpriced[0])?.model || '',
        hasPaidCheck: hasPaidCheck && paid.length > 0
    };
}
