/**
 * @module pipeline/proseAudioPasses
 * Phase 4D Full-Cast Performance Sheet tagging, Phase 4C Audio Drama Voice Director
 * surgical enhancement pass, and final prose quality analysis + script normalization.
 */

import {
    isAudioDramaScriptText,
    isFullCastStory,
    normalizeAudioDramaScript,
    type PerformanceSheet
} from '@/domain/audio';
import { type ActiveCastMember } from '@/domain/story';
import { analyzeProseQuality, type ProseQualityAnalysis } from '@/domain/validation';
import type { SlopConfig, Story } from '@/types';
import { type PipelineRuntimeContext, type PipelineStory } from './context';
import { tagScenePerformance } from './performanceSheetPipeline';
import { runAudioDramaVoiceDirectorPass } from './voiceDirector';

export async function runProseAudioAndMetricsPasses(args: {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    scene: Record<string, unknown>;
    sequenceData: Record<string, unknown>;
    seq: number;
    s: number;
    activeCast: Array<ActiveCastMember & Record<string, unknown>>;
    enableAudioDramaDirectionPass: boolean;
    isAudioDramaStory: boolean;
    slopConfig: SlopConfig;
    safeBannedPhrases: string[];
    finalProseText: string;
}): Promise<{
    finalProseText: string;
    performanceSheet: PerformanceSheet | null;
    proseMetrics: ProseQualityAnalysis;
}> {
    const {
        ctx,
        storyToUse,
        scene,
        sequenceData,
        seq,
        s,
        activeCast,
        enableAudioDramaDirectionPass,
        isAudioDramaStory,
        slopConfig,
        safeBannedPhrases
    } = args;
    let finalProseText = args.finalProseText;

    // PHASE 4D: FULL-CAST NOVEL PERFORMANCE SHEET (the prose is not touched)
    let performanceSheet: PerformanceSheet | null = null;
    if (isFullCastStory(storyToUse) && finalProseText && finalProseText.length > 150) {
        ctx.setLoadingStep(`Casting the lines of Sequence ${seq + 1}, Scene ${s + 1}...`);
        const tagRes = await tagScenePerformance(ctx, {
            proseText: finalProseText,
            story: storyToUse,
            seq,
            s
        });
        if (tagRes) {
            performanceSheet = tagRes.sheet;
            ctx.logPipelineValidation(
                `Performance Tagger (Sequence ${seq + 1}, Scene ${s + 1})`,
                true,
                `${tagRes.voiced} of ${tagRes.quotes} spoken lines given to a cast voice${tagRes.tagged ? '' : ' from the prose alone (the model gave no answer)'}.`,
                null,
                {
                    tierName: 'Performance Tagger',
                    type: 'performance_tagger',
                    actionTaken: 'Stored the performance sheet beside the scene; prose unchanged.'
                }
            );
        }
    }

    // PHASE 4C: AUDIO DRAMA VOICE DIRECTOR SURGICAL PASS
    if (
        enableAudioDramaDirectionPass &&
        isAudioDramaStory &&
        finalProseText &&
        finalProseText.length > 150
    ) {
        try {
            const dirRes = await runAudioDramaVoiceDirectorPass(ctx, {
                proseText: finalProseText,
                scene,
                storyObj: storyToUse,
                activeCast,
                sequenceData,
                s,
                seq,
                force: false,
                onEnhanceStart: (audit) => {
                    ctx.setLoadingStep(
                        `Voice Director (${audit.score}/100): Enhancing inline Drama-3 performance cues...`
                    );
                    ctx.showToast(
                        `Audio Drama under-directed (${audit.score}/100) — running Voice Director pass...`,
                        'info'
                    );
                }
            });
            if (
                dirRes &&
                dirRes.status === 'ENHANCED' &&
                dirRes.prose &&
                dirRes.prose !== finalProseText &&
                dirRes.beforeAudit &&
                dirRes.afterAudit
            ) {
                finalProseText = dirRes.prose;
                ctx.logPipelineValidation(
                    `Voice Director Surgical Pass (Sequence ${seq + 1}, Scene ${s + 1})`,
                    true,
                    `Enhanced Drama-3 directing (${dirRes.appliedCount} edits): Score ${dirRes.beforeAudit.score} -> ${dirRes.afterAudit.score} | Directed ${Math.round(dirRes.beforeAudit.directedRatio * 100)}% -> ${Math.round(dirRes.afterAudit.directedRatio * 100)}% | Pivots ${dirRes.beforeAudit.midLineShiftCount} -> ${dirRes.afterAudit.midLineShiftCount} | XML ${dirRes.beforeAudit.xmlTagCount} -> ${dirRes.afterAudit.xmlTagCount} | Sounds/Pauses ${dirRes.beforeAudit.soundPauseCount} -> ${dirRes.afterAudit.soundPauseCount}.`,
                    null,
                    {
                        tierName: 'Voice Director Surgical Editor',
                        type: 'voice_director_pass',
                        actionTaken: `Applied ${dirRes.appliedCount} inline direction edit(s) via prose model (${dirRes.rejectedCount} rejected by invariance guard).`
                    }
                );
                ctx.showToast(
                    `Voice Director enhanced ${dirRes.appliedCount} turn(s) (Score ${dirRes.beforeAudit.score} -> ${dirRes.afterAudit.score})`,
                    'success'
                );
            } else if (dirRes && dirRes.status === 'SKIPPED_SUFFICIENT' && dirRes.beforeAudit) {
                ctx.logPipelineValidation(
                    `Voice Director Audit Gate (Sequence ${seq + 1}, Scene ${s + 1})`,
                    true,
                    `Skipped extra LLM call — writer script passed expressiveness threshold (${dirRes.beforeAudit.summary}).`,
                    null,
                    {
                        tierName: 'Voice Director Surgical Editor',
                        type: 'voice_director_skip',
                        actionTaken: 'Expressiveness sufficient; zero extra LLM call needed.'
                    }
                );
            } else {
                ctx.logPipelineValidation(
                    `Voice Director Audit Gate (Sequence ${seq + 1}, Scene ${s + 1})`,
                    true,
                    `Voice Director completed (${dirRes?.status || 'NO_IMPROVEMENT'}; ${dirRes?.summary || ''}).`,
                    null,
                    {
                        tierName: 'Voice Director Surgical Editor',
                        type: 'voice_director_gate',
                        actionTaken: 'Retained validated script.'
                    }
                );
            }
        } catch (dirErr) {
            console.warn(
                '[writeSceneProse] Voice Director pass warning, continuing with current script:',
                dirErr
            );
        }
    }

    const proseMetrics = analyzeProseQuality(finalProseText, safeBannedPhrases, {
        slopConfig,
        story: storyToUse as Partial<Story>,
        isAudioDrama: isAudioDramaStory
    });

    if (isAudioDramaStory || isAudioDramaScriptText(finalProseText)) {
        finalProseText = normalizeAudioDramaScript(finalProseText);
    }

    return { finalProseText, performanceSheet, proseMetrics };
}
