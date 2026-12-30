/**
 * @module domain/audio/missingAudioQuestion
 * What is asked before an MP3 is put together from fewer scenes than the outline has.
 */

import type { SequenceAudioPlanResult, StoryAudioExportPlan } from './voiceProfileTypes';

export interface MissingAudioQuestion {
    title: string;
    message: string;
    confirmLabel: string;
    /** Set when the missing scenes can be recorded first: this button leaves them out. */
    secondaryLabel?: string;
}

const inWords = (names: string[]): string =>
    names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** "scene 1.2", "scenes 1.2 and 1.3" */
const counted = (what: string, names: string[]): string =>
    `${what}${names.length === 1 ? '' : 's'} ${inWords(names)}`;

/** Scenes of one sequence by their numbers; '' for none. */
export const scenesInWords = (seqNum: number, sceneIndices: number[]): string =>
    sceneIndices.length
        ? counted(
              'scene',
              sceneIndices.map((sceneIdx) => `${seqNum}.${sceneIdx + 1}`)
          )
        : '';

/** Three numbers or more in a row are told as "2 to 5". */
function runsOf(numbers: number[]): string[] {
    const runs: number[][] = [];
    for (const number of numbers) {
        const run = runs[runs.length - 1];
        if (run && run[run.length - 1] === number - 1) run.push(number);
        else runs.push([number]);
    }
    return runs.flatMap((run) =>
        run.length > 2 ? [`${run[0]} to ${run[run.length - 1]}`] : run.map(String)
    );
}

/** Names that fit in a sentence; more of them are only counted. */
const MOST_NAMES = 6;
/** "Scenes 1.2 and 1.4 to 1.7 are out of date.", from the scene numbers of each sequence. */
function outOfDate(scenes: Array<[seqNum: number, numbers: number[]]>): string {
    const count = scenes.reduce((sum, [, numbers]) => sum + numbers.length, 0);
    if (count === 0) return '';
    const names = scenes.flatMap(([seqNum, numbers]) =>
        runsOf(numbers).map((run) => `${seqNum}.${run.replace(' to ', ` to ${seqNum}.`)}`)
    );
    const which = names.length > MOST_NAMES ? `${count} scenes` : `Scene${count === 1 ? '' : 's'} ${inWords(names)}`;
    return ` ${which} ${count === 1 ? 'is' : 'are'} out of date.`;
}

/** `toRecord` holds the places of the missing scenes that have text, `old` those out of date. */
export function askAboutSequenceGaps(
    plan: SequenceAudioPlanResult,
    toRecord: number[],
    old: number[] = []
): MissingAudioQuestion {
    const name = (sceneIdx: number) => `${plan.seqNum}.${sceneIdx + 1}`;
    const has = `${plan.coveredSceneIndices.length} of ${plan.totalScenes} scenes are recorded.`;
    const unwritten = plan.missingIndices.filter((sceneIdx) => !toRecord.includes(sceneIdx)).map(name);
    const noText = unwritten.length
        ? ` ${counted('Scene', unwritten)} ${unwritten.length === 1 ? 'has' : 'have'} no text yet.`
        : '';
    const again = outOfDate([[plan.seqNum, old.map((sceneIdx) => sceneIdx + 1)]]);
    const count = toRecord.length + old.length;
    if (count === 0) {
        return {
            title: `Download sequence ${plan.seqNum} with scenes missing?`,
            message: `${has}${noText}`,
            confirmLabel: 'Download'
        };
    }
    const confirmLabel = 'Record and download';
    if (toRecord.length === 0) {
        return {
            title: count === 1 ? `Record scene ${name(old[0])} again first?` : `Record ${count} scenes again first?`,
            message: `${again}${noText}`.trim(),
            confirmLabel,
            secondaryLabel: 'Download as it is'
        };
    }
    const missing = `${has} Missing: ${inWords(toRecord.map(name))}.${again}${noText}`;
    if (old.length > 0) {
        return {
            title: `Record ${count} scenes first?`,
            message: missing,
            confirmLabel,
            secondaryLabel: 'Download as it is'
        };
    }
    return {
        title: count === 1 ? 'Record the missing scene first?' : 'Record the missing scenes first?',
        message: missing,
        confirmLabel,
        secondaryLabel: count === 1 ? 'Download without it' : 'Download without them'
    };
}

/**
 * `old` holds the places ("0-2") of recordings that are out of date. Sequences without scenes are
 * named only when nothing else is missing: no audio can exist for them.
 */
export function askAboutStoryGaps(plan: StoryAudioExportPlan, old: string[] = []): MissingAudioQuestion {
    const title = 'Download the story with scenes missing?';
    const confirmLabel = 'Download';
    const numbersOf = (sequences: SequenceAudioPlanResult[]) => runsOf(sequences.map(({ seqNum }) => seqNum));
    const withScenes = plan.seqPlans.filter(({ totalScenes }) => totalScenes > 0);
    const scenes = withScenes
        .filter(({ items }) => items.length > 0)
        .flatMap(({ seqNum, missingIndices }) =>
            missingIndices.map((sceneIdx) => `${seqNum}.${sceneIdx + 1}`)
        );
    const silent = withScenes.filter(({ items }) => items.length === 0);
    const missing = [
        ...(scenes.length ? [counted('scene', scenes)] : []),
        ...(silent.length
            ? [`${silent.length === 1 ? 'sequence' : 'sequences'} ${inWords(numbersOf(silent))}`]
            : [])
    ].join(', ');
    const again = outOfDate(
        plan.seqPlans.map(({ seqNum }, sequence) => [
            seqNum,
            old.filter((place) => place.startsWith(`${sequence}-`)).map((place) => Number(place.split('-')[1]) + 1)
        ])
    );
    if (!missing && again) {
        const title = 'Download the story with scenes out of date?';
        return { title, message: `${again.trim()} Audio Autopilot records them again.`, confirmLabel };
    }
    if (!missing) {
        const unplanned = plan.seqPlans.filter(({ totalScenes }) => totalScenes === 0);
        const which = `${unplanned.length === 1 ? 'Sequence' : 'Sequences'} ${inWords(numbersOf(unplanned))}`;
        const message = `${which} ${unplanned.length === 1 ? 'has' : 'have'} no scenes yet.`;
        return { title: 'Download the story so far?', message, confirmLabel };
    }
    const covered = plan.coveredSceneCount;
    return {
        title,
        message: `${covered} of ${plan.totalOutlinedScenes} scenes are recorded. Missing: ${missing}. Audio Autopilot records those that have text.${again}`,
        confirmLabel
    };
}
