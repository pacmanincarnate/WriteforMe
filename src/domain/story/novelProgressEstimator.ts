/**
 * @module domain/story/novelProgressEstimator
 * Overall novel completion %, per-phase percentages, per-sequence breakdown, and Next Up target.
 */

import type { Story } from '@/types';
import { LENGTH_CONTROL } from './bookLengthSpecs';
import { computeSequenceLengthPlan } from './novelLengthCalculator';
import { actForSequence, parseActNumber } from './storySequenceReindex';
import { formActCount, formOf, formSequenceCount } from './form';

export interface SequenceProgressItem {
    index: number;
    number: number;
    actNumber: number;
    title: string;
    isWoven: boolean;
    plannedScenes: number;
    estimatedScenes: number;
    completedScenes: number;
    draftedOnlyScenes: number;
    wordsWritten: number;
    pct: number;
    status: 'complete' | 'in_progress' | 'planned' | 'pending' | string;
}

export interface PhaseProgressItem {
    pct: number;
    status: 'complete' | 'in_progress' | 'pending' | 'skipped';
    label: string;
}

export interface NovelProgressEstimate {
    overallPct: number;
    phases: Record<number, PhaseProgressItem>;
    sequences: SequenceProgressItem[];
    plannedTotalScenes: number;
    estimatedTotalScenes: number;
    isSceneCountEstimated: boolean;
    completedScenes: number;
    draftedOnlyScenes: number;
    wordsWritten: number;
    targetWords: number;
    castCount: number;
    interviewedCount: number;
    actsCount: number;
    seqCount: number;
    /** How many acts and sequences the story's form calls for. */
    formActCount: number;
    formSeqCount: number;
    wovenSeqCount: number;
    editorialDone: boolean;
    enableEditorialHarness: boolean;
    nextUp: Record<string, unknown>;
}

/**
 * Estimates overall novel completion %, per-phase percentages, per-sequence breakdown,
 * and the deterministic "Next Up" autopilot target.
 */
export function computeNovelProgressEstimate(
    story: (Partial<Story> & Record<string, unknown>) | null | undefined,
    opts: {
        enableEditorialHarness?: boolean;
        isRunningEditorialHarness?: boolean;
        editorialHarnessProgress?: number;
    } = {}
): NovelProgressEstimate {
    const enableEditorialHarness = opts?.enableEditorialHarness !== false;
    const isRunningEditorialHarness = Boolean(opts?.isRunningEditorialHarness);
    const editorialHarnessProgress = Number(opts?.editorialHarnessProgress) || 0;

    const defaultTargetWords = LENGTH_CONTROL.DEFAULT_TARGET_WORDS || 80000;
    const targetWords = Math.max(
        10000,
        parseInt(String(story?.target_word_count || ''), 10) || defaultTargetWords
    );

    const form = formOf(story);
    const formActs = formActCount(form);
    const formSeqs = formSequenceCount(form);

    const emptySequences: SequenceProgressItem[] = Array.from({ length: formSeqs }, (_, sq) => ({
        index: sq,
        number: sq + 1,
        actNumber: actForSequence(sq + 1, form),
        title: `Sequence ${sq + 1}`,
        isWoven: false,
        plannedScenes: 0,
        estimatedScenes: 3,
        completedScenes: 0,
        draftedOnlyScenes: 0,
        wordsWritten: 0,
        pct: 0,
        status: 'pending'
    }));

    if (!story || typeof story !== 'object') {
        return {
            overallPct: 0,
            phases: {
                1: { pct: 0, status: 'pending', label: 'Pending' },
                2: { pct: 0, status: 'pending', label: 'Pending' },
                3: { pct: 0, status: 'pending', label: 'Pending' },
                4: { pct: 0, status: 'pending', label: 'Pending' },
                5: { pct: 0, status: 'pending', label: 'Pending' }
            },
            sequences: emptySequences,
            plannedTotalScenes: 0,
            estimatedTotalScenes: emptySequences.reduce((sum, s) => sum + s.estimatedScenes, 0),
            isSceneCountEstimated: true,
            completedScenes: 0,
            draftedOnlyScenes: 0,
            wordsWritten: 0,
            targetWords,
            castCount: 0,
            interviewedCount: 0,
            actsCount: 0,
            seqCount: 0,
            formActCount: formActs,
            formSeqCount: formSeqs,
            wovenSeqCount: 0,
            editorialDone: false,
            enableEditorialHarness,
            nextUp: {
                phase: 1,
                elementType: 'story',
                title: 'Initialize Story Bible & Cast',
                detail: 'Tier 0.1 Concept Development & Tier 0.2 Cast Interviews'
            }
        };
    }

    const cast = Array.isArray(story.cast) ? story.cast : [];
    const acts = Array.isArray(story.acts) ? story.acts : [];
    const sequences = Array.isArray(story.sequences) ? story.sequences : [];
    const scenesMap = (story.scenes || {}) as Record<string, Array<Record<string, unknown>>>;
    const proseMap = (story.prose || {}) as Record<string, unknown>;

    const bibleInitDone = Boolean(
        story.status_quo ||
            story.heart_of_the_dilemma ||
            cast.length > 0 ||
            acts.length > 0 ||
            sequences.length > 0
    );
    const arcDone = Boolean(story.core_thematic_argument);
    const phase1Pct = (bibleInitDone ? 50 : 0) + (arcDone ? 50 : 0);

    const interviewedCount = cast.filter((c) =>
        Boolean(c && (c.voice_sample || c.details?.deep_profile || c.sample_dialogue))
    ).length;
    const phase2Pct =
        cast.length === 0 ? 0 : Math.min(100, Math.round(30 + (interviewedCount / cast.length) * 70));

    const sequenceBreakdown: SequenceProgressItem[] = [];
    let plannedTotalScenes = 0;
    let estimatedTotalScenes = 0;
    let totalCompletedScenes = 0;
    let totalDraftedOnlyScenes = 0;
    let wordsWritten = 0;
    let wovenSeqCount = 0;

    for (let sq = 0; sq < formSeqs; sq++) {
        const seqObj = sequences[sq] || null;
        const rawScenes = scenesMap[`${sq}`] || scenesMap[sq] || [];
        const sceneList = Array.isArray(rawScenes) ? rawScenes : [];
        const isWoven = sceneList.length > 0;
        if (isWoven) wovenSeqCount++;

        const actNumber = parseActNumber(seqObj?.parent_act, actForSequence(sq + 1, form));

        let seqEstimatedScenes = sceneList.length;
        if (!isWoven) {
            try {
                const plan = computeSequenceLengthPlan(story, sq);
                seqEstimatedScenes = Math.max(2, Number(plan?.idealScenes) || 3);
            } catch {
                seqEstimatedScenes = 3;
            }
        }

        let seqCompleted = 0;
        let seqDraftedOnly = 0;
        let seqWords = 0;
        sceneList.forEach((_, scIdx) => {
            const proseObj = proseMap[`${sq}-${scIdx}`];
            if (!proseObj) return;
            if (typeof proseObj === 'string') {
                const trimmed = proseObj.trim();
                if (trimmed) {
                    seqCompleted++;
                    seqWords += trimmed.split(/\s+/).filter(Boolean).length;
                }
            } else if (typeof proseObj === 'object') {
                const rec = proseObj as Record<string, unknown>;
                const finalStr = typeof rec.final === 'string' ? rec.final.trim() : '';
                const draftStr = typeof rec.draft === 'string' ? rec.draft.trim() : '';
                if (finalStr) {
                    seqCompleted++;
                    seqWords += finalStr.split(/\s+/).filter(Boolean).length;
                } else if (draftStr) {
                    seqDraftedOnly++;
                    seqWords += draftStr.split(/\s+/).filter(Boolean).length;
                }
            }
        });

        plannedTotalScenes += sceneList.length;
        estimatedTotalScenes += seqEstimatedScenes;
        totalCompletedScenes += seqCompleted;
        totalDraftedOnlyScenes += seqDraftedOnly;
        wordsWritten += seqWords;

        const seqPct = isWoven
            ? Math.min(100, Math.round(((seqCompleted + seqDraftedOnly * 0.5) / sceneList.length) * 100))
            : 0;
        const seqStatus =
            isWoven && seqCompleted >= sceneList.length
                ? 'complete'
                : seqCompleted > 0 || seqDraftedOnly > 0
                  ? 'in_progress'
                  : isWoven
                    ? 'planned'
                    : 'pending';

        sequenceBreakdown.push({
            index: sq,
            number: seqObj?.number || sq + 1,
            actNumber,
            title: seqObj?.title || `Sequence ${sq + 1}`,
            isWoven,
            plannedScenes: sceneList.length,
            estimatedScenes: seqEstimatedScenes,
            completedScenes: seqCompleted,
            draftedOnlyScenes: seqDraftedOnly,
            wordsWritten: seqWords,
            pct: seqPct,
            status: seqStatus
        });
    }

    const actsRatio = Math.min(acts.length, formActs) / formActs;
    const seqsRatio = Math.min(sequences.length, formSeqs) / formSeqs;
    const phase3Pct = Math.min(
        100,
        Math.round(actsRatio * 20 + seqsRatio * 27 + (wovenSeqCount / formSeqs) * 53)
    );

    const isSceneCountEstimated = wovenSeqCount < formSeqs;
    const sceneUnits = totalCompletedScenes + totalDraftedOnlyScenes * 0.5;
    const phase4Pct =
        estimatedTotalScenes > 0 ? Math.min(100, Math.round((sceneUnits / estimatedTotalScenes) * 100)) : 0;

    const eh = story.editorial_harness as Record<string, unknown> | undefined;
    const editorialDone = Boolean(eh?.autopilotCompleted || eh?.completedAt || eh?.summary);
    const phase5Pct = editorialDone
        ? 100
        : isRunningEditorialHarness
          ? Math.max(5, Math.min(99, Math.round(editorialHarnessProgress)))
          : 0;

    const weights = {
        p1: 5,
        p2: 5,
        p3: 15,
        p4: enableEditorialHarness ? 65 : 75,
        p5: enableEditorialHarness ? 10 : 0
    };

    const hasAnyWork = Boolean(
        bibleInitDone ||
            arcDone ||
            cast.length > 0 ||
            acts.length > 0 ||
            sequences.length > 0 ||
            plannedTotalScenes > 0 ||
            totalCompletedScenes > 0 ||
            totalDraftedOnlyScenes > 0 ||
            editorialDone
    );

    let overallPct = hasAnyWork
        ? Math.min(
              100,
              Math.round(
                  (phase1Pct * weights.p1 +
                      phase2Pct * weights.p2 +
                      phase3Pct * weights.p3 +
                      phase4Pct * weights.p4 +
                      phase5Pct * weights.p5) /
                      100
              )
          )
        : 0;

    if (
        wovenSeqCount >= formSeqs &&
        plannedTotalScenes > 0 &&
        totalCompletedScenes >= plannedTotalScenes &&
        (!enableEditorialHarness || editorialDone)
    ) {
        overallPct = 100;
    }

    let nextUp: Record<string, unknown> | null = null;
    if (!bibleInitDone) {
        nextUp = {
            phase: 1,
            elementType: 'story',
            title: 'Initialize Story Bible & Cast',
            detail: 'Tier 0.1 Concept Development & Tier 0.2 Cast Interviews'
        };
    } else if (!arcDone) {
        nextUp = {
            phase: 1,
            elementType: 'arc',
            title: 'Establish Story Arc & Thematic Thesis',
            detail: 'Tier 1.1 Story Arc Planner'
        };
    } else if (sequences.length === 0) {
        nextUp = {
            phase: 3,
            elementType: 'act',
            title:
                acts.length >= formActs
                    ? `Weave ${formSeqs} Narrative Sequences`
                    : `Structure ${formActs} Acts & ${formSeqs} Sequences`,
            detail: 'Tier 2.1–3.2 Narrative Architecture'
        };
    } else {
        for (let sq = 0; sq < formSeqs; sq++) {
            const seqInfo = sequenceBreakdown[sq];
            if (!seqInfo.isWoven) {
                nextUp = {
                    phase: 3,
                    elementType: 'sequence',
                    actNumber: seqInfo.actNumber,
                    seqIdx: sq,
                    seqNumber: seqInfo.number,
                    title: `Weave Scenes · Sequence ${seqInfo.number}`,
                    detail: `Act ${seqInfo.actNumber} · ${seqInfo.title}`
                };
                break;
            }
            const sceneList = scenesMap[`${sq}`] || scenesMap[sq] || [];
            for (let scIdx = 0; scIdx < sceneList.length; scIdx++) {
                const proseObj = proseMap[`${sq}-${scIdx}`];
                const hasFinal = Boolean(
                    (typeof proseObj === 'string' && proseObj.trim()) ||
                        (proseObj &&
                            typeof proseObj === 'object' &&
                            typeof (proseObj as Record<string, unknown>).final === 'string' &&
                            ((proseObj as Record<string, unknown>).final as string).trim())
                );
                if (!hasFinal) {
                    const scnTitle = sceneList[scIdx]?.title || `Scene ${scIdx + 1}`;
                    const scLabel = `${seqInfo.number}.${scIdx + 1}`;
                    nextUp = {
                        phase: 4,
                        elementType: 'scene',
                        actNumber: seqInfo.actNumber,
                        seqIdx: sq,
                        seqNumber: seqInfo.number,
                        sceneIdx: scIdx,
                        sceneLabel: scLabel,
                        title: `Draft Scene ${scLabel}: ${scnTitle}`,
                        detail: `Act ${seqInfo.actNumber} · Seq ${seqInfo.number}: ${seqInfo.title}`
                    };
                    break;
                }
            }
            if (nextUp) break;
        }
    }

    if (!nextUp) {
        if (enableEditorialHarness && !editorialDone) {
            nextUp = {
                phase: 5,
                elementType: 'editorial',
                title: 'Run Autonomous Editorial Harness',
                detail: '5-Phase Adversarial Tribunal & 3-Wave Literary CI/CD'
            };
        } else {
            nextUp = {
                phase: 5,
                elementType: 'complete',
                title: 'Full Novel Complete',
                detail: 'All sequences drafted and verified'
            };
        }
    }

    const phaseStatusObj = (
        pct: number,
        doneLabel = 'Complete',
        progLabel = 'In Progress',
        pendLabel = 'Pending'
    ): PhaseProgressItem => ({
        pct,
        status: pct >= 100 ? 'complete' : pct > 0 ? 'in_progress' : 'pending',
        label: pct >= 100 ? doneLabel : pct > 0 ? progLabel : pendLabel
    });

    return {
        overallPct,
        phases: {
            1: phaseStatusObj(phase1Pct, 'Established'),
            2: phaseStatusObj(phase2Pct, `${cast.length} Cast Ready`),
            3: phaseStatusObj(phase3Pct, `All ${formSeqs} Woven`),
            4: phaseStatusObj(phase4Pct, `${totalCompletedScenes} Drafted`),
            5: enableEditorialHarness
                ? phaseStatusObj(phase5Pct, 'Verified', 'Polishing', 'Standing By')
                : { pct: 100, status: 'skipped', label: 'Skipped (Setting)' }
        },
        sequences: sequenceBreakdown,
        plannedTotalScenes,
        estimatedTotalScenes,
        isSceneCountEstimated,
        completedScenes: totalCompletedScenes,
        draftedOnlyScenes: totalDraftedOnlyScenes,
        wordsWritten,
        targetWords,
        castCount: cast.length,
        interviewedCount,
        actsCount: acts.length,
        seqCount: sequences.length,
        formActCount: formActs,
        formSeqCount: formSeqs,
        wovenSeqCount,
        editorialDone,
        enableEditorialHarness,
        nextUp
    };
}
