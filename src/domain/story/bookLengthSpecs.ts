/**
 * @module domain/story/bookLengthSpecs
 * Novel length control constants, book-type specs, length interfaces, and pure word measurement.
 */

import type { ProseEntry, SceneBlueprint, Story, StoryForm } from '@/types';
import { DEFAULT_STORY_FORM } from '@/config/storyForms';
import { formOf, formSequenceCount, formSequenceWithRole } from './form';

export interface BookTypeSpec {
    label: string;
    words: number;
    sceneFloor: number;
}

export const LENGTH_CONTROL = {
    DEFAULT_TARGET_WORDS: 80000,
    /** The shortest book a target can ask for. */
    MIN_TARGET_WORDS: 1000,
    NOMINAL_SCENE_WORDS: 1500,
    BOOK_TYPES: {
        short_story: { label: 'Short Story', words: 20000, sceneFloor: 2 },
        novella: { label: 'Novella', words: 40000, sceneFloor: 3 },
        popular: { label: 'Popular', words: 80000, sceneFloor: 3 },
        full_length: { label: 'Full Length', words: 100000, sceneFloor: 3 },
        epic: { label: 'Epic', words: 200000, sceneFloor: 4 }
    } as Record<string, BookTypeSpec>,
    DEADBAND: 0.03,
    KP: 0.7,
    MAX_HORIZON_SHARE: 0.4,
    MULTIPLIER_MIN: 0.7,
    MULTIPLIER_MAX: 1.35,
    MULTIPLIER_SLEW: 0.15,
    SCENE_SHARE: 0.6,
    LENGTH_SHARE: 0.4,
    WORDS_ABS_MIN: 1100,
    WORDS_ABS_MAX: 2600,
    /** How short a scene gets when the whole book is short; see `docs/STORY_LENGTH.md`. */
    SHORT_BOOK_WORDS_MIN: 200,
    INNER_MIN: 0.85,
    INNER_MAX: 1.15,
    INNER_SLEW: 0.1,
    BIAS_ALPHA: 0.2,
    BIAS_MIN: 0.8,
    BIAS_MAX: 1.5,
    BIAS_SEED: 1.15,
    ACT_III_MIN_MULTIPLIER: 0.85,
    CLIMAX_MIN_SCENES: 4,
    RESOLUTION_MIN_SCENES: 3
};

export interface NovelLengthMeasurement {
    wordsWritten: number;
    scenesWritten: number;
    perSequenceWords: number[];
    perSequenceScenes: number[];
    perSequenceUnwritten: number[];
    biasRatio: number;
}

export interface PacingRegister {
    name: string;
    directive: string;
}

export interface SequenceLengthPlan {
    seqIdx: number;
    targetWords: number;
    bookType: string;
    multiplier: number;
    mScenes: number;
    mLength: number;
    idealScenes: number;
    rangeMin: number;
    rangeMax: number;
    floor: number;
    sceneWordTarget: number;
    sequenceBudget: number;
    biasRatio: number;
    driftE: number;
    driftState: string;
    sceneRegister: PacingRegister;
    justification: string;
}

export interface SceneWordTarget {
    targetWords: number;
    minWords: number;
    maxWords: number;
    pageCount: number;
    register: PacingRegister;
    sequenceBudget: number;
    remainingBudget: number;
    effectiveRemainingScenes: number;
}

export interface StoryProgressMetrics {
    draftedScenes: number;
    totalWords: number;
    plannedScenes: number;
    sequenceCount: number;
    actCount: number;
    castCount: number;
    loreCount: number;
    hasConcept: boolean;
    score: number;
}

/**
 * A book type's scene floor is set per sequence of the default form. A form with more sequences
 * gets a lower floor per sequence and one with fewer gets a higher one, so the floor for the
 * whole story stays the same. Never under 1.
 */
export function scaledSceneFloor(sceneFloor: number, form: StoryForm): number {
    const scale = formSequenceCount(DEFAULT_STORY_FORM) / formSequenceCount(form);
    return Math.max(1, Math.round(sceneFloor * scale));
}

/** The book's length in words, as the author set it. */
export function storyTargetWords(story: object | null | undefined): number {
    const { target_word_count: asked } = (story ?? {}) as { target_word_count?: unknown };
    const words = parseInt(String(asked ?? ''), 10) || LENGTH_CONTROL.DEFAULT_TARGET_WORDS;
    return Math.max(LENGTH_CONTROL.MIN_TARGET_WORDS, words);
}

/**
 * The fewest scenes a sequence is planned with. The book type and the climax ask for a number, but
 * never for more scenes than the sequence's share of the words can hold: a short story gets one
 * scene for a sequence instead of several times the length that was asked for.
 */
export function sequenceSceneFloor(params: {
    form: StoryForm;
    /** Counted from 1. */
    sequenceNumber: number;
    bookType: string;
    /** The sequence's share of the book, in words. */
    budgetWords: number;
}): number {
    const { form, sequenceNumber, bookType, budgetWords } = params;
    const spec = LENGTH_CONTROL.BOOK_TYPES[bookType] || LENGTH_CONTROL.BOOK_TYPES.popular;
    let wanted = scaledSceneFloor(spec.sceneFloor || 3, form);
    if (sequenceNumber === formSequenceWithRole(form, 'climax')) {
        wanted = Math.max(wanted, LENGTH_CONTROL.CLIMAX_MIN_SCENES);
    } else if (sequenceNumber === formSequenceWithRole(form, 'resolution')) {
        wanted = Math.max(wanted, LENGTH_CONTROL.RESOLUTION_MIN_SCENES);
    }
    const roomFor = Math.max(1, Math.floor(budgetWords / LENGTH_CONTROL.WORDS_ABS_MIN));
    return Math.min(wanted, roomFor);
}

/**
 * Pure measurement function: scans story prose without mutating state.
 */
export function measureNovelLength(
    story: (Partial<Story> & Record<string, unknown>) | null | undefined,
    options: { excludeSceneId?: string | null } = {}
): NovelLengthMeasurement {
    const excludeId = options.excludeSceneId || null;
    let wordsWritten = 0;
    let scenesWritten = 0;
    const seqCount = formSequenceCount(formOf(story));
    const perSequenceWords: number[] = new Array(seqCount).fill(0);
    const perSequenceScenes: number[] = new Array(seqCount).fill(0);
    const perSequenceUnwritten: number[] = new Array(seqCount).fill(0);
    let biasRatio = LENGTH_CONTROL.BIAS_SEED;

    const scenesMap = (story?.scenes || {}) as Record<string, SceneBlueprint[]>;
    const proseMap = (story?.prose || {}) as Record<string, ProseEntry | string>;

    for (let sq = 0; sq < seqCount; sq++) {
        const seqScenes = scenesMap[`${sq}`] || scenesMap[sq] || [];
        if (Array.isArray(seqScenes)) {
            seqScenes.forEach((sc, scIdx) => {
                const sId = sc.id || `${sq + 1}.${scIdx + 1}`;
                if (
                    excludeId &&
                    (sId === excludeId ||
                        `${sq}-${scIdx}` === excludeId ||
                        `${sq}-0-${scIdx}` === excludeId)
                ) {
                    perSequenceUnwritten[sq]++;
                    return;
                }

                const proseObj = proseMap[sId] || proseMap[`${sq}-${scIdx}`] || proseMap[`${sq}-0-${scIdx}`];
                const text =
                    typeof proseObj === 'string'
                        ? proseObj
                        : proseObj?.final || proseObj?.draft || proseObj?.prose || '';
                const wordCount = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;

                if (wordCount > 0) {
                    wordsWritten += wordCount;
                    scenesWritten++;
                    perSequenceWords[sq] += wordCount;
                    perSequenceScenes[sq]++;

                    const requested =
                        proseObj && typeof proseObj === 'object' && proseObj.target_words
                            ? proseObj.target_words
                            : LENGTH_CONTROL.NOMINAL_SCENE_WORDS;
                    const ratio = Math.max(
                        LENGTH_CONTROL.BIAS_MIN,
                        Math.min(LENGTH_CONTROL.BIAS_MAX, wordCount / Math.max(500, requested))
                    );
                    biasRatio = biasRatio + LENGTH_CONTROL.BIAS_ALPHA * (ratio - biasRatio);
                } else {
                    perSequenceUnwritten[sq]++;
                }
            });
        }
    }

    return {
        wordsWritten,
        scenesWritten,
        perSequenceWords,
        perSequenceScenes,
        perSequenceUnwritten,
        biasRatio: Math.max(LENGTH_CONTROL.BIAS_MIN, Math.min(LENGTH_CONTROL.BIAS_MAX, biasRatio))
    };
}
