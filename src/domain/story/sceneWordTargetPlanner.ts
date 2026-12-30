/**
 * @module domain/story/sceneWordTargetPlanner
 * Inner-loop per-scene target word count planner and prompt length/pacing block formatters.
 */

import type { ProseEntry, SceneBlueprint, Sequence, Story } from '@/types';
import {
    LENGTH_CONTROL,
    measureNovelLength,
    type PacingRegister,
    type SceneWordTarget,
    type SequenceLengthPlan
} from './bookLengthSpecs';
import { computeSequenceLengthPlan, sceneCountRange } from './novelLengthCalculator';
import { formOf, formSequenceCount, formSequenceWeights } from './form';

/**
 * Inner loop: computes target word count and authorial pacing register for a single scene.
 */
export function computeSceneWordTarget(
    story: (Partial<Story> & Record<string, unknown>) | null | undefined,
    sequenceIndex: number | string = 0,
    sceneIdx: number | string = 0
): SceneWordTarget {
    const form = formOf(story);
    const safeSeq = Math.max(0, Math.min(formSequenceCount(form) - 1, parseInt(String(sequenceIndex), 10) || 0));
    const safeSc = Math.max(0, parseInt(String(sceneIdx), 10) || 0);

    const lcSeqs = (story?.length_control as { sequences?: SequenceLengthPlan[] } | undefined)?.sequences;
    let seqPlan = lcSeqs?.[safeSeq];
    if (!seqPlan || typeof seqPlan.sequenceBudget !== 'number') {
        seqPlan = computeSequenceLengthPlan(story, safeSeq);
    }

    const measure = measureNovelLength(story);
    const r = seqPlan.biasRatio || measure.biasRatio || 1.15;
    const seqBudget =
        seqPlan.sequenceBudget ||
        LENGTH_CONTROL.DEFAULT_TARGET_WORDS * (formSequenceWeights(form)[safeSeq] || 1 / formSequenceCount(form));
    const wordsWrittenInSeq = measure.perSequenceWords[safeSeq] || 0;
    const remainingBudget = Math.max(Math.min(1000, seqBudget), seqBudget - wordsWrittenInSeq);

    const scenesMap = (story?.scenes || {}) as Record<string, SceneBlueprint[]>;
    const seqScenes = scenesMap[`${safeSeq}`] || scenesMap[safeSeq] || [];
    let unwrittenScenesCount = 0;
    seqScenes.forEach((_sc, idx) => {
        if (idx >= safeSc) {
            unwrittenScenesCount++;
        }
    });
    const effectiveRemainingScenes =
        seqScenes.length > 0 ? Math.max(1, unwrittenScenesCount) : Math.max(1, seqPlan.idealScenes || 1);

    const neededPerScene = remainingBudget / (effectiveRemainingScenes * r);
    const baseTarget = seqPlan.sceneWordTarget || LENGTH_CONTROL.NOMINAL_SCENE_WORDS;

    const rawRatio = baseTarget > 0 ? neededPerScene / baseTarget : 1.0;
    const dampedFactor = Math.max(
        LENGTH_CONTROL.INNER_MIN,
        Math.min(LENGTH_CONTROL.INNER_MAX, Math.sqrt(rawRatio))
    );

    let targetWords = Math.round(baseTarget * dampedFactor);
    targetWords = Math.max(
        Math.min(LENGTH_CONTROL.WORDS_ABS_MIN, baseTarget),
        Math.min(LENGTH_CONTROL.WORDS_ABS_MAX, targetWords)
    );

    if (safeSc > 0) {
        const prevSceneKey = `${safeSeq}-${safeSc - 1}`;
        const proseMap = (story?.prose || {}) as Record<string, ProseEntry | string>;
        const prevRaw = proseMap[prevSceneKey] || proseMap[`${safeSeq}-0-${safeSc - 1}`];
        const prevEntry = prevRaw && typeof prevRaw === 'object' ? prevRaw : null;
        if (prevEntry && prevEntry.target_words) {
            const maxShift = Math.round(prevEntry.target_words * LENGTH_CONTROL.INNER_SLEW);
            targetWords = Math.max(
                prevEntry.target_words - maxShift,
                Math.min(prevEntry.target_words + maxShift, targetWords)
            );
        }
    }

    targetWords = Math.round(targetWords / 50) * 50;

    const pageCount = Math.max(1, Math.round(targetWords / 250));
    const minWords = Math.round((targetWords * 0.9) / 50) * 50;
    const maxWords = Math.round((targetWords * 1.1) / 50) * 50;

    const ratioToNominal = targetWords / LENGTH_CONTROL.NOMINAL_SCENE_WORDS;
    let register: PacingRegister = {
        name: 'BALANCED',
        directive:
            'Give the scene its natural dramatic space, balancing atmospheric staging, character voice, and conflict.'
    };
    if (ratioToNominal < 0.88) {
        register = {
            name: 'TIGHT',
            directive:
                'Enter late at the immediate point of tension. Keep internal reflections brief and tied to action. Cut lingering transitions and exit promptly once the value shift and exit hook land.'
        };
    } else if (ratioToNominal < 0.96) {
        register = {
            name: 'LEAN',
            directive:
                'Drive directly toward the core conflict. Prioritize active dialogue and immediate sensory details over extended atmospheric description.'
        };
    } else if (ratioToNominal > 1.15) {
        register = {
            name: 'EXPANSIVE',
            directive:
                "Dramatize the scene with immersive depth. Draw richly upon the atmospheric overview, explore the character's internal sensory experience, and let pivotal exchanges unfold with full dramatic weight. Do not summarize turning points."
        };
    } else if (ratioToNominal > 1.04) {
        register = {
            name: 'RICH',
            directive:
                'Let character reactions and subtext breathe. Allow dialogue exchanges room for pushback and psychological defenses before resolving the scene.'
        };
    }

    return {
        targetWords,
        minWords,
        maxWords,
        pageCount,
        register,
        sequenceBudget: seqBudget,
        remainingBudget: Math.round(remainingBudget),
        effectiveRemainingScenes
    };
}

/** Builds `<scene_count_target>` prompt block for the Scene Planner Agent. */
export function buildSceneCountTargetBlock(
    plan: SequenceLengthPlan,
    sequenceIndex: number,
    sequence: Partial<Sequence> = {}
): string {
    const seqNumber = sequence.number || sequenceIndex + 1;
    const seqTitle = sequence.title || `Sequence ${seqNumber}`;
    return `<scene_count_target>
Target Scene Count: Plan approximately ${sceneCountRange(plan.idealScenes, plan.idealScenes)} for Sequence ${seqNumber}: ${seqTitle}.
Acceptable Range: ${plan.rangeMax > plan.rangeMin ? `You may plan between ${plan.rangeMin} and ${plan.rangeMax} scenes, but never fewer than ${plan.floor}` : `Exactly ${sceneCountRange(plan.rangeMin, plan.rangeMax)}: this is a short book, and one more would overrun its length`}.
Scene Length: Each scene will be drafted at approximately ${plan.sceneWordTarget.toLocaleString()} words. Please ensure every scene you plan has enough substance to support this length.
Pacing Directive: ${plan.sceneRegister.name}. ${plan.sceneRegister.directive}
</scene_count_target>`;
}

/** Builds TARGET LENGTH and PACING REGISTER prompt blocks for the Writing Agent. */
export function buildLengthMandateBlock(
    sceneTarget: SceneWordTarget,
    { isAudioDrama = false }: { isAudioDrama?: boolean } = {}
): string {
    const audioDramaDirectives: Record<string, string> = {
        TIGHT: 'Enter late at the immediate point of tension. Fulfill the full TARGET LENGTH through rapid-fire, high-stakes character exchanges across 35–50+ turns and unified single-chunk Narrator staging, exiting cleanly once the value shift and exit hook land.',
        LEAN: 'Drive directly toward the core conflict, fulfilling the full TARGET LENGTH through sharp, multi-beat spoken character exchanges (2–4 sentences per substantive turn) and unified single-chunk Narrator transitions.',
        BALANCED:
            'Give the scene its full dramatic weight and reach the full TARGET LENGTH through 40–65+ lively character turns (letting argumentative, persuasive, or emotional turns span 2–4 breath-unit sentences with mid-line pivots) paired with unified single-chunk Narrator staging.',
        RICH: 'Let character reactions, vocal pushback, and subtext breathe across extended 45–70+ turn spoken dialogue exchanges (2–4+ sentences per substantive turn) to fulfill the full TARGET LENGTH, keeping Narrator staging unified in single chunks.',
        EXPANSIVE:
            'Dramatize the scene with full acoustic depth to fulfill the entire TARGET LENGTH through extended 50–75+ turn character exchanges, multi-sentence vocal sparring, layered subtext, and full-weight dramatic reversals on-mic, while keeping essential Narrator staging consolidated into unified single-chunk turns.'
    };
    const registerName = sceneTarget?.register?.name || 'BALANCED';
    const registerDirective = isAudioDrama
        ? audioDramaDirectives[registerName] || sceneTarget.register.directive
        : sceneTarget.register.directive;
    return `TARGET LENGTH: Write approximately ${sceneTarget.targetWords.toLocaleString()} words (roughly ${sceneTarget.pageCount} manuscript pages). You may write anywhere between ${sceneTarget.minWords.toLocaleString()} and ${sceneTarget.maxWords.toLocaleString()} words as needed.
PACING REGISTER: ${registerName}. ${registerDirective}`;
}
