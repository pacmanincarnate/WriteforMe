/**
 * @module domain/autopilot/runSummary
 * What the author is told before an Autopilot run starts: what is left to do, how long it is,
 * which model does it, what it will take and what would stop it. Pure.
 */

import { describeForecast, type Forecast } from './forecast';
import { AUTOPILOT_PAUSE_CHOICES, type AutopilotPauseAt } from './limits';

/** What is known about the money a run takes, and about the cap on it. */
export interface AutopilotSpending {
    forecast: Forecast;
    /** Dollars one run may spend; 0 for no cap. */
    cap: number;
    /** Whether the cap can count every paid model of the run, some of them or none. */
    capCounts: 'all' | 'some' | 'none';
    /** A paid model whose price is not known, or ''. */
    unpricedModel: string;
    /** True when polishing calls models too; nothing says what that takes. */
    hasPaidCheck: boolean;
}

export interface AutopilotRunFacts {
    title: string;
    /** Whether anything of the story exists yet beyond its idea. */
    isStarted: boolean;
    /** Scenes without text, planned or not. 0 means only polishing is left. */
    scenesLeft: number;
    /** How many of those are in the outline already. */
    plannedScenesLeft: number;
    wordsLeft: number;
    /** The model that plans, and the one that writes the text. */
    planningModel: string;
    writingModel: string;
    pauseAt: AutopilotPauseAt;
    spending?: AutopilotSpending;
}

/** A model id without the service in front of it: "google/gemini-3-pro" is "gemini-3-pro". */
const shortModel = (id: string): string => id.slice(id.lastIndexOf('/') + 1);

/** Close enough to plan by: to the nearest hundred, or thousand from ten thousand up. */
function roundWords(words: number): string {
    const step = words >= 10_000 ? 1000 : 100;
    return (Math.round(words / step) * step).toLocaleString('en-US');
}

function describeCap(spending: AutopilotSpending, isWholeRun: boolean): string {
    const { cap, capCounts, forecast } = spending;
    const model = shortModel(spending.unpricedModel);
    const amount = `$${cap.toFixed(2).replace(/\.00$/, '')}`;
    if (!cap) return model && `The price of ${model} is not known.`;
    if (capCounts === 'none') return `Your ${amount} cap cannot stop it: the price of ${model} is not known.`;
    if (capCounts === 'some') return `Your ${amount} cap does not count ${model}: its price is not known.`;
    const [low, high] = forecast.usd || [0, 0];
    if (isWholeRun && cap < high) {
        return `Your ${amount} cap ${cap < low ? 'will likely' : 'may'} pause it before the end.`;
    }
    return [model && `The price of ${model} is not known.`, `Pauses when it has spent ${amount}.`]
        .filter(Boolean)
        .join(' ');
}

/** What it takes, and what would stop it. */
function describeSpending(facts: AutopilotRunFacts): string {
    const { spending } = facts;
    if (!spending) return '';
    const isWholeRun = facts.pauseAt === 'never';
    const expected = describeForecast(spending.forecast);
    const check = spending.hasPaidCheck
        ? expected
            ? ', plus polishing'
            : 'What polishing takes is not known in advance.'
        : '';
    return [
        // A run that pauses on the way takes only a part of it.
        expected ? `Expect ${expected}${isWholeRun ? '' : ' in all'}${check}.` : check,
        describeCap(spending, isWholeRun)
    ]
        .filter(Boolean)
        .join(' ');
}

export function describeAutopilotRun(facts: AutopilotRunFacts): string {
    const planning = shortModel(facts.planningModel);
    const writing = shortModel(facts.writingModel);
    const models =
        planning === writing ? `with ${writing}` : `with ${planning} for the plan and ${writing} for the text`;
    const words = facts.wordsLeft >= 100 ? `, about ${roundWords(facts.wordsLeft)} words` : '';
    const title = `“${facts.title}”`;
    const work = !facts.isStarted
        ? `Plans and writes ${title}${words}, ${models}.`
        : facts.scenesLeft > 0
          ? `Writes the rest of ${title}: ${facts.scenesLeft} more ${facts.scenesLeft === 1 ? 'scene' : 'scenes'}${words}, ${models}.${facts.plannedScenesLeft > 0 ? ' The scenes you planned are kept.' : ''}`
          : `Every scene of ${title} is written. Checks the whole story and corrects what it finds, ${models}.`;
    const pause = AUTOPILOT_PAUSE_CHOICES.find((choice) => choice.value === facts.pauseAt);
    const plan =
        pause && facts.pauseAt !== 'never' && facts.scenesLeft > 0
            ? `${work} Pauses ${pause.label.toLowerCase()}.`
            : work;
    return [plan, describeSpending(facts)].filter(Boolean).join('\n\n');
}
