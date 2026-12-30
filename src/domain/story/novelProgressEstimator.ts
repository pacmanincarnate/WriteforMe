/**
 * @module domain/story/novelProgressEstimator
 * How far along a story is: the share of its scenes that are written, whole and per sequence.
 * This is the one figure the Bookshelf, the Overview and Live Progress show.
 * See `docs/STORY_PROGRESS.md`.
 */

import type { Story } from '@/types';
import { storyTargetWords } from './bookLengthSpecs';
import { computeSequenceLengthPlan } from './novelLengthCalculator';
import { proseEntryText } from './sceneEditing';
import { actForSequence, parseActNumber } from './storySequenceReindex';
import { formOf, formSequenceCount } from './form';
import { sequenceTitle } from './partTitles';

export interface SequenceProgressItem {
    index: number;
    number: number;
    actNumber: number;
    /** Its own title, without the number, or '' while it has none. */
    title: string;
    /** True once the sequence has scenes in the outline. */
    isWoven: boolean;
    /** Scenes in the outline, or how many it will probably get. */
    totalScenes: number;
    writtenScenes: number;
}

export interface NovelProgressEstimate {
    /** Written scenes of all the scenes the story will have, 0 to 100. */
    writtenPct: number;
    writtenScenes: number;
    /** Scenes in the outline, plus an estimate for the sequences that have none yet. */
    totalScenes: number;
    /** True while part of `totalScenes` is an estimate. */
    isSceneCountEstimated: boolean;
    wordsWritten: number;
    targetWords: number;
    sequences: SequenceProgressItem[];
    seqCount: number;
    /** How many sequences the story's form calls for. */
    formSeqCount: number;
    wovenSeqCount: number;
}

type StoryInput = (Partial<Story> & Record<string, unknown>) | null | undefined;

const wordsIn = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** Never 0 once something is written, and never 100 while something is missing. */
export function progressPct(done: number, total: number): number {
    if (total <= 0 || done <= 0) return 0;
    return done >= total ? 100 : Math.min(99, Math.max(1, Math.round((done / total) * 100)));
}

function scenesToExpect(story: StoryInput, sequence: number): number {
    try {
        return Math.max(1, Number(computeSequenceLengthPlan(story, sequence)?.idealScenes) || 3);
    } catch {
        return 3;
    }
}

export function computeNovelProgressEstimate(story: StoryInput): NovelProgressEstimate {
    const form = formOf(story);
    const formSeqCount = formSequenceCount(form);
    const planned = Array.isArray(story?.sequences) ? story.sequences : [];
    // While the sequences are being planned, those that are ready show under their own names.
    const inPlanning = story?.acts?.length ? story.sequence_draft?.sequences : undefined;
    const named = planned.length > 0 ? planned : inPlanning || [];
    const scenesBySequence = (story?.scenes || {}) as Record<string, unknown>;
    const prose = (story?.prose || {}) as Record<string, unknown>;

    let wordsWritten = 0;
    const sequences = Array.from({ length: Math.max(formSeqCount, planned.length) }, (_, index) => {
        const sequence = named[index];
        const scenes = scenesBySequence[`${index}`];
        const sceneCount = Array.isArray(scenes) ? scenes.length : 0;
        let writtenScenes = 0;
        for (let scene = 0; scene < sceneCount; scene++) {
            const text = proseEntryText(prose[`${index}-${scene}`]).trim();
            if (!text) continue;
            writtenScenes++;
            wordsWritten += wordsIn(text);
        }
        return {
            index,
            number: Number(sequence?.number) || index + 1,
            actNumber: parseActNumber(sequence?.parent_act, actForSequence(index + 1, form)),
            title: sequenceTitle(sequence?.title),
            isWoven: sceneCount > 0,
            totalScenes: sceneCount || scenesToExpect(story, index),
            writtenScenes
        };
    });

    const totalScenes = sequences.reduce((sum, sequence) => sum + sequence.totalScenes, 0);
    const writtenScenes = sequences.reduce((sum, sequence) => sum + sequence.writtenScenes, 0);
    return {
        writtenPct: progressPct(writtenScenes, totalScenes),
        writtenScenes,
        totalScenes,
        isSceneCountEstimated: sequences.some((sequence) => !sequence.isWoven),
        wordsWritten,
        targetWords: storyTargetWords(story),
        sequences,
        seqCount: planned.length,
        formSeqCount,
        wovenSeqCount: sequences.filter((sequence) => sequence.isWoven).length
    };
}

/** "3 of about 48 scenes" while part of the outline is missing, "3 of 24 scenes" after that. */
export function describeWrittenScenes(progress: NovelProgressEstimate): string {
    const { writtenScenes, totalScenes, isSceneCountEstimated } = progress;
    const total = `${totalScenes.toLocaleString()} ${totalScenes === 1 ? 'scene' : 'scenes'}`;
    return `${writtenScenes.toLocaleString()} of ${isSceneCountEstimated ? 'about ' : ''}${total}`;
}
