/**
 * @module domain/serial/serialScenePlanning
 * Sequence-level serial episode planning and prompt directive formatting.
 */

import { buildEndingContract, formatEndingContract } from '@/domain/series/contract';
import { formatSeriesContinuityAddendum, formatSeriesSceneDirectives } from '@/domain/series/seriesPromptBlocks';
import { isThreadOpen } from '@/domain/series/seriesThreads';
import { storySequenceCount } from '@/domain/story/form';
import { SERIAL_PROMPTS } from '@/prompts/tiers/serialPrompts';
import type { EpisodePlan, OpenThread, SerialInfo, Story } from '@/types';
import { planArcCast } from './serialCast';
import { formatSerialContext } from './promptBlock';
import { phaseOf, scheduleAhead, scheduleEpisode } from './scheduler';
import {
    arcWindowOf,
    episodeOfScene,
    episodesOfSequence,
    isSerialStory,
    lower,
    serialStateOf,
    syncSerial,
    type SerialStory
} from './serialStoryState';

export interface SerialSequencePlan {
    plans: EpisodePlan[];
    /** Fields to merge into the story once the sequence's scenes are saved. */
    patch: { serial: SerialInfo; open_threads: OpenThread[] };
}

/**
 * Plans the episodes of one sequence, because scenes are planned a sequence at a time. From the
 * wrap-up on it also picks the next arc's cast, so this arc can settle the business of whoever
 * is about to leave.
 */
export function planSerialSequence(
    story: Partial<Story> | null | undefined,
    seqNum: number,
    sequenceCount = storySequenceCount(story)
): SerialSequencePlan | null {
    if (!isSerialStory(story)) return null;
    const eps = episodesOfSequence(story, seqNum);
    let serial = syncSerial(story, eps[0]);
    let live: SerialStory = { ...story, serial };
    const p = serial.policy.threads;
    const window = arcWindowOf(live, sequenceCount);
    const ending = eps.some((e) => phaseOf(e, window, p) !== 'opening' && phaseOf(e, window, p) !== 'middle');
    if (ending && !serial.next_cast && serial.roster.length > 0) {
        serial = { ...serial, next_cast: planArcCast(serialStateOf(live, eps[0]), []) };
        live = { ...story, serial };
    }
    const plans = scheduleAhead(serialStateOf(live, eps[0]), eps.length, arcWindowOf(live, sequenceCount));
    const stored = { ...serial.plans };
    plans.forEach((plan) => (stored[String(plan.episode)] = plan));
    // A thread the plan closes may resolve under the series ending contract.
    const closing = new Set(plans.flatMap((plan) => plan.close));
    const open_threads = (story.open_threads || []).map((t) => (closing.has(t.id) && isThreadOpen(t) ? { ...t, intent: 'pay_off' as const } : t));
    return { plans, patch: { serial: { ...serial, plans: stored }, open_threads } };
}

/**
 * Merges a sequence plan into the story as it is when the scenes are saved, which may be later
 * than when the plan was made. Returns nothing to merge for a story that is not a serial.
 */
export function applySerialSequencePlan(story: Partial<Story> | null | undefined, planned: SerialSequencePlan | null | undefined): { serial?: SerialInfo; open_threads?: OpenThread[] } {
    if (!planned || !isSerialStory(story) || planned.plans.length === 0) return {};
    const serial = syncSerial(story, planned.plans[0].episode);
    const plans = { ...serial.plans };
    planned.plans.forEach((plan) => (plans[String(plan.episode)] = plan));
    const closing = new Set(planned.plans.flatMap((plan) => plan.close));
    return {
        serial: { ...serial, plans, next_cast: serial.next_cast ?? planned.patch.serial.next_cast },
        open_threads: (story.open_threads || []).map((t) => (closing.has(t.id) && isThreadOpen(t) ? { ...t, intent: 'pay_off' as const } : t))
    };
}

/** The plan for one episode: the one the scene planner saw, or a fresh one when none was stored. */
export function episodePlanFor(
    story: SerialStory,
    episode: number,
    sequenceCount = storySequenceCount(story)
): EpisodePlan {
    const stored = story.serial.plans[String(episode)];
    if (stored) return stored;
    return scheduleEpisode(serialStateOf(story, episode), 'main', arcWindowOf(story, sequenceCount));
}

// --- prompts ----------------------------------------------------------------------------

function endingContractBlock(story: SerialStory, seqNum: number, audience: 'planner' | 'prose', sequenceCount: number): string {
    if (seqNum < sequenceCount - 1) return '';
    return formatEndingContract(buildEndingContract(story), audience);
}

/**
 * Scene planning and prose directives for a series book or a serial arc. A serial gets its
 * episode plan in place of the series thread schedule; any other story gets exactly what
 * `formatSeriesSceneDirectives` returns (an empty string for a standalone book).
 */
export function formatLongformSceneDirectives(
    story: Partial<Story> | null | undefined,
    seqNum: number | string,
    audience: 'planner' | 'prose' = 'planner',
    sequenceCount = storySequenceCount(story),
    scene?: { index: number; count: number },
    plans?: EpisodePlan[]
): string {
    if (!isSerialStory(story)) return formatSeriesSceneDirectives(story, seqNum, audience, sequenceCount);
    const seq = Number(seqNum) || 1;
    const eps = episodesOfSequence(story, seq);
    const parts: string[] = [];
    if (audience === 'planner') {
        const state = serialStateOf(story, eps[0]);
        const list = plans && plans.length > 0 ? plans : eps.map((e) => episodePlanFor(story, e, sequenceCount));
        const split =
            eps.length === 1
                ? `Sequence ${seq} is episode ${eps[0]}.`
                : `Sequence ${seq} holds episodes ${eps.join(', ')}. Split the scenes evenly and in order between them.`;
        parts.push(
            `<serial_episodes sequence="${seq}">\n${SERIAL_PROMPTS.serialEpisodePlanner.trim()}\n${split}\n${list
                .map((plan) => formatSerialContext(state, plan, '').trimEnd())
                .join('\n')}\n</serial_episodes>`
        );
    } else {
        const count = scene?.count || 1;
        const at = episodeOfScene(story, { seqNum: seq, sceneIdx: scene?.index ?? 0, sceneCount: count, sequenceCount });
        const plan = episodePlanFor(story, at.episode, sequenceCount);
        const place = at.isLast
            ? `This is the last scene of episode ${at.episode}: end it on the planned hook.`
            : `Episode ${at.episode} continues after this scene: do not land the episode's ending yet.`;
        parts.push(
            `${formatSerialContext(serialStateOf(story, at.episode), plan, SERIAL_PROMPTS.serialEpisodeWriter).trimEnd()}\n${place}`
        );
    }
    const contract = endingContractBlock(story, seq, audience, sequenceCount);
    if (contract) parts.push(contract);
    return `${parts.join('\n')}\n\n`;
}

/** Extra output fields for the continuity pass. A serial adds one array to the series ones. */
export function formatLongformContinuityAddendum(story: Partial<Story> | null | undefined): string {
    const series = formatSeriesContinuityAddendum(story);
    if (!isSerialStory(story)) return series;
    return `${series}${SERIAL_PROMPTS.serialContinuity.trim()}\n`;
}

/** Tells the cast step who the rotation seated for this arc. Empty for anything but a new serial arc. */
export function formatSerialCastBlock(story: Partial<Story> | null | undefined): string {
    if (!isSerialStory(story) || !story.serial.seated) return '';
    const plan = story.serial.seated;
    const owned = (story.open_threads || [])
        .filter((t) => isThreadOpen(t) && (t.owners || []).some((o) => plan.active.some((n) => lower(n) === lower(o))))
        .map((t) => `${t.id} "${t.title}" (${(t.owners || []).join(', ')})`);
    return `<serial_cast_plan arc="${story.series.book_number}">
This is a serial with a rotating cast. Cast these returning characters in this arc: ${plan.active.join(', ') || '(none)'}.${
        plan.anchors.length > 0 ? `\nAlways present: ${plan.anchors.join(', ')}.` : ''
    }${plan.resting.length > 0 ? `\nResting this arc. Do not cast them; they may be mentioned: ${plan.resting.join(', ')}.` : ''}
You may introduce up to ${plan.introductions} new character(s). Each one must own or serve a plot thread.${
        owned.length > 0 ? `\nUnfinished threads these characters bring back: ${owned.join('; ')}.` : ''
    }
</serial_cast_plan>

`;
}
