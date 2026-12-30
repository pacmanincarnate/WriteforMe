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
        ctx.setLoadingStep('Choosing who says each line');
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
                { tierName: 'Performance Tagger' }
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
                onEnhanceStart: () => ctx.setLoadingStep('Adding performance notes')
            });
            const isDirected =
                dirRes?.status === 'ENHANCED' && Boolean(dirRes.prose) && dirRes.prose !== finalProseText;
            if (isDirected && dirRes.prose) finalProseText = dirRes.prose;
            ctx.logPipelineValidation(
                `Voice Director Check (Sequence ${seq + 1}, Scene ${s + 1})`,
                true,
                isDirected
                    ? (dirRes.summary ?? '')
                    : dirRes?.status === 'SKIPPED_SUFFICIENT'
                      ? 'The script had enough performance notes.'
                      : 'The script is kept as it was.',
                null,
                { tierName: 'Voice Director' }
            );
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
