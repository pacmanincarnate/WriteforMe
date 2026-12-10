/**
 * @module domain/story/novelLengthCalculator
 * Outer-loop sequence length planner, legacy pacing range wrappers, and aggregate progress metrics.
 */

import type { Story } from '@/types';
import {
    LENGTH_CONTROL,
    measureNovelLength,
    scaledSceneFloor,
    type PacingRegister,
    type SequenceLengthPlan,
    type StoryProgressMetrics
} from './bookLengthSpecs';
import { formOf, formSequenceCount, formSequenceWeights, formSequenceWithRole, isFinalActSequence } from './form';

/**
 * Outer loop: runs before planning each sequence and computes target scene count,
 * floor, recommended range, and authorial register.
 */
export function computeSequenceLengthPlan(
    story: (Partial<Story> & Record<string, unknown>) | null | undefined,
    sequenceIndex: number | string = 0
): SequenceLengthPlan {
    const form = formOf(story);
    const seqCount = formSequenceCount(form);
    const safeSeq = Math.max(0, Math.min(seqCount - 1, parseInt(String(sequenceIndex), 10) || 0));
    const targetWords = Math.max(
        10000,
        parseInt(String(story?.target_word_count || ''), 10) || LENGTH_CONTROL.DEFAULT_TARGET_WORDS
    );
    const bookTypeKey = story?.book_type || 'popular';
    const bookTypeConfig = LENGTH_CONTROL.BOOK_TYPES[bookTypeKey] || LENGTH_CONTROL.BOOK_TYPES.popular;
    const weights = formSequenceWeights(form);

    const measure = measureNovelLength(story);
    const r = measure.biasRatio;

    let cumulativeSetpoint = 0;
    for (let i = 0; i < safeSeq; i++) {
        cumulativeSetpoint += targetWords * weights[i];
    }

    let earlierWords = 0;
    for (let i = 0; i < safeSeq; i++) {
        earlierWords += measure.perSequenceWords[i];
        if (measure.perSequenceUnwritten[i] > 0) {
            earlierWords += measure.perSequenceUnwritten[i] * LENGTH_CONTROL.NOMINAL_SCENE_WORDS * r;
        }
    }

    const driftE = earlierWords - cumulativeSetpoint;
    const deadbandWords = LENGTH_CONTROL.DEADBAND * targetWords;
    let filteredDrift = 0;
    if (Math.abs(driftE) > deadbandWords) {
        filteredDrift = driftE > 0 ? driftE - deadbandWords : driftE + deadbandWords;
    }

    let remainingWeight = 0;
    for (let i = safeSeq; i < seqCount; i++) {
        remainingWeight += weights[i];
    }
    const currentWeight = weights[safeSeq];
    const rawShare = remainingWeight > 0 ? currentWeight / remainingWeight : 1.0;
    const horizonShare = Math.min(LENGTH_CONTROL.MAX_HORIZON_SHARE, rawShare);

    const sequenceBudgetIdeal = targetWords * currentWeight;
    let m = 1.0;
    if (sequenceBudgetIdeal > 0) {
        m = 1.0 - (LENGTH_CONTROL.KP * filteredDrift * horizonShare) / sequenceBudgetIdeal;
    }

    if (isFinalActSequence(form, safeSeq + 1)) {
        m = Math.max(m, LENGTH_CONTROL.ACT_III_MIN_MULTIPLIER);
    }

    m = Math.max(LENGTH_CONTROL.MULTIPLIER_MIN, Math.min(LENGTH_CONTROL.MULTIPLIER_MAX, m));
    if (safeSeq > 0) {
        const lcSeqs = (story?.length_control as { sequences?: Array<Partial<SequenceLengthPlan>> } | undefined)
            ?.sequences;
        const prevPlan = lcSeqs?.[safeSeq - 1];
        if (prevPlan && typeof prevPlan.multiplier === 'number') {
            const maxDelta = LENGTH_CONTROL.MULTIPLIER_SLEW;
            m = Math.max(
                prevPlan.multiplier - maxDelta,
                Math.min(prevPlan.multiplier + maxDelta, m)
            );
        }
    }

    const mScenes = Math.pow(m, LENGTH_CONTROL.SCENE_SHARE);
    const mLength = Math.pow(m, LENGTH_CONTROL.LENGTH_SHARE);

    const nominalSceneWords = LENGTH_CONTROL.NOMINAL_SCENE_WORDS;
    const sceneWordTarget = Math.round(
        Math.max(
            LENGTH_CONTROL.WORDS_ABS_MIN,
            Math.min(LENGTH_CONTROL.WORDS_ABS_MAX, nominalSceneWords * mLength)
        )
    );

    const adjustedSeqBudget = sequenceBudgetIdeal * m;
    const idealScenesRaw = adjustedSeqBudget / Math.max(500, sceneWordTarget * r);
    const idealScenes = Math.max(1, Math.round(idealScenesRaw));

    let baseFloor = scaledSceneFloor(bookTypeConfig.sceneFloor || 3, form);
    if (safeSeq + 1 === formSequenceWithRole(form, 'climax')) {
        baseFloor = Math.max(baseFloor, LENGTH_CONTROL.CLIMAX_MIN_SCENES);
    } else if (safeSeq + 1 === formSequenceWithRole(form, 'resolution')) {
        baseFloor = Math.max(baseFloor, LENGTH_CONTROL.RESOLUTION_MIN_SCENES);
    }

    const floor = Math.max(baseFloor, idealScenes - 2);
    const rangeMin = Math.max(floor, idealScenes - 1);
    const rangeMax = Math.max(rangeMin + 1, idealScenes + 1);

    let sceneRegister: PacingRegister = {
        name: 'BALANCED',
        directive: 'Plan the sequence according to its natural dramatic rhythm, maintaining steady momentum.'
    };
    if (mScenes < 0.92) {
        sceneRegister = {
            name: 'CONSOLIDATE',
            directive:
                'The novel is tracking rich and expansive. Plan fewer, high-density scenes. Combine moments that share a location or dramatic goal into single unified scenes. Fold minor connective logistics (travel, brief check-ins) into adjacent scenes rather than giving them standalone blueprints.'
        };
    } else if (mScenes < 0.98) {
        sceneRegister = {
            name: 'FOCUSED',
            directive:
                'Keep the sequence lean and direct. Ensure every scene centers on a distinct, sharp turning point. Handle connective moments efficiently within scenes.'
        };
    } else if (mScenes > 1.08) {
        sceneRegister = {
            name: 'EXPAND',
            directive:
                'The novel has ample structural runway. Give each dramatic turn its own dedicated scene rather than compressing multiple beats into one. Dramatize consequences and explore active subplot threads that would otherwise be summarized.'
        };
    } else if (mScenes > 1.02) {
        sceneRegister = {
            name: 'DEVELOPED',
            directive:
                'Give key dramatic developments room to breathe. Ensure key character reactions and consequences are given dedicated scene space.'
        };
    }

    let driftState = 'On track';
    if (m < 0.95) driftState = 'Running expansive (gently consolidating)';
    else if (m > 1.05) driftState = 'Running lean (gently expanding)';

    const seqLabels = [
        'Setup & Status Quo',
        'Inciting Incident & Lock-In',
        'First Obstacles & Subplots',
        'Escalation & Midpoint Reversal',
        'Midpoint Fallout & Friction',
        'Tightening Net & Dark Night',
        'Climax & Decisive Confrontation',
        'Resolution & Transformed Equilibrium'
    ];

    return {
        seqIdx: safeSeq,
        targetWords,
        bookType: bookTypeKey,
        multiplier: parseFloat(m.toFixed(4)),
        mScenes: parseFloat(mScenes.toFixed(4)),
        mLength: parseFloat(mLength.toFixed(4)),
        idealScenes,
        rangeMin,
        rangeMax,
        floor,
        sceneWordTarget,
        sequenceBudget: Math.round(adjustedSeqBudget),
        biasRatio: parseFloat(r.toFixed(3)),
        driftE: Math.round(driftE),
        driftState,
        sceneRegister,
        justification: `Sequence ${safeSeq + 1} (${seqLabels[safeSeq]}): Calibrated for ${bookTypeConfig.label} format (${targetWords.toLocaleString()} words). Recommended ${rangeMin}–${rangeMax} scenes (${floor} minimum).`
    };
}

/** Backward-compatible wrapper mapping legacy pacing calls to `computeSequenceLengthPlan`. */
export function computePacingRanges(
    arg1: string | number = 80000,
    arg2: number | null = null,
    arg3: number | null = null,
    _arg4 = 0
): Record<string, unknown> {
    void _arg4;
    let targetWordCount: unknown;
    let sequenceIndex: number;
    if (typeof arg1 === 'string' && isNaN(Number(arg1))) {
        targetWordCount = arg2;
        sequenceIndex = arg3 || 0;
    } else {
        targetWordCount = arg1;
        sequenceIndex = arg2 || 0;
    }

    const dummyStory = {
        target_word_count: parseInt(String(targetWordCount), 10) || 80000,
        book_type: 'popular',
        prose: {},
        scenes: {}
    };
    const plan = computeSequenceLengthPlan(dummyStory, sequenceIndex);

    return {
        scenes_per_sequence: {
            min: plan.floor,
            max: plan.rangeMax,
            justification: plan.justification
        },
        beats_per_scene: {
            min: 1,
            max: 1,
            justification: 'Beats deprecated; pacing governed by dynamic scene length controller.'
        },
        _lengthPlan: plan
    };
}

/** Backward-compatible wrapper for `calculateTargetWordCount`. */
export function calculateTargetWordCount(arg1: unknown, arg2?: unknown): string | number {
    if (typeof arg1 === 'string') {
        return insertTargetWordCount(arg1, arg2, LENGTH_CONTROL.NOMINAL_SCENE_WORDS);
    }
    return LENGTH_CONTROL.NOMINAL_SCENE_WORDS;
}

/** Replaces legacy target word count placeholders inside a prompt string. */
export function insertTargetWordCount(
    prompt: string,
    _beatsOrCount?: unknown,
    precalculatedWords?: number
): string;
export function insertTargetWordCount<T>(
    prompt: T,
    _beatsOrCount?: unknown,
    precalculatedWords?: number
): T;
export function insertTargetWordCount(
    prompt: unknown,
    _beatsOrCount?: unknown,
    precalculatedWords?: number
): unknown {
    void _beatsOrCount;
    if (typeof prompt !== 'string') return prompt;
    const words = precalculatedWords || LENGTH_CONTROL.NOMINAL_SCENE_WORDS;
    const formattedWords = words.toLocaleString();

    let result = prompt;
    result = result.replace(/\[TARGET_WORD_COUNT\]/g, formattedWords);
    result = result.replace(/1,500[–-]3,000 words/g, `${formattedWords} words`);
    result = result.replace(/1500[–-]3000 words/g, `${formattedWords} words`);
    result = result.replace(
        /\(aim for approximately 120[–-]200 words per beat\)/g,
        `(target: approximately ${formattedWords} words total)`
    );
    result = result.replace(
        /aim for approximately 120[–-]200 words per beat/g,
        `target: approximately ${formattedWords} words total`
    );
    result = result.replace(
        /120[–-]200 words per beat/g,
        `approximately ${formattedWords} words total`
    );
    return result;
}

/** Extracts text string from a string or structured `ProseEntry` object. */
export function extractStoryProseText(entry: unknown): string {
    if (!entry) return '';
    if (typeof entry === 'string') return entry;
    if (typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        return String(rec.final || rec.text || rec.draft || '');
    }
    return '';
}

/** Computes aggregate completion counts and weighted score for story hydration/ranking. */
export function computeStoryProgressMetrics(
    storyData: (Partial<Story> & Record<string, unknown>) | null | undefined
): StoryProgressMetrics {
    if (!storyData || typeof storyData !== 'object') {
        return {
            draftedScenes: 0,
            totalWords: 0,
            plannedScenes: 0,
            sequenceCount: 0,
            actCount: 0,
            castCount: 0,
            loreCount: 0,
            hasConcept: false,
            score: 0
        };
    }

    let draftedScenes = 0;
    let totalWords = 0;
    const seenKeys = new Set<string>();

    const proseMap =
        storyData.prose && typeof storyData.prose === 'object' ? storyData.prose : {};
    for (const key of Object.keys(proseMap)) {
        const text = extractStoryProseText((proseMap as Record<string, unknown>)[key]).trim();
        if (text) {
            seenKeys.add(key);
            draftedScenes++;
            totalWords += text.split(/\s+/).filter(Boolean).length;
        }
    }

    let plannedScenes = 0;
    const scenesMap =
        storyData.scenes && typeof storyData.scenes === 'object' ? storyData.scenes : {};
    for (const seqKey of Object.keys(scenesMap)) {
        const seqScenes = (scenesMap as Record<string, unknown>)[seqKey];
        if (!Array.isArray(seqScenes)) continue;
        plannedScenes += seqScenes.length;
        seqScenes.forEach((sc, scIdx) => {
            const key = `${seqKey}-${scIdx}`;
            if (seenKeys.has(key) || !sc || typeof sc !== 'object') return;
            const scRec = sc as Record<string, unknown>;
            const inlineText = extractStoryProseText(
                scRec.prose || scRec.final || scRec.text
            ).trim();
            if (inlineText) {
                seenKeys.add(key);
                draftedScenes++;
                totalWords += inlineText.split(/\s+/).filter(Boolean).length;
            }
        });
    }

    const sequenceCount = Array.isArray(storyData.sequences) ? storyData.sequences.length : 0;
    const actCount = Array.isArray(storyData.acts) ? storyData.acts.length : 0;
    const castCount = Array.isArray(storyData.cast) ? storyData.cast.length : 0;
    const loreCount = Array.isArray(storyData.lore) ? storyData.lore.length : 0;
    const title = String(storyData.title || '').trim();
    const hasConcept = Boolean(
        String(storyData.concept || '').trim() ||
            String(storyData.logline || '').trim() ||
            String(storyData.story_so_far || '').trim() ||
            (title && title !== 'Untitled Story')
    );

    const score =
        draftedScenes * 100000 +
        totalWords +
        plannedScenes * 500 +
        sequenceCount * 100 +
        actCount * 50 +
        castCount * 20 +
        loreCount * 10 +
        (hasConcept ? 5 : 0);

    return {
        draftedScenes,
        totalWords,
        plannedScenes,
        sequenceCount,
        actCount,
        castCount,
        loreCount,
        hasConcept,
        score
    };
}
