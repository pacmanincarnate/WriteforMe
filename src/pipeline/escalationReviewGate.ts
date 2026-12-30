/**
 * @module pipeline/escalationReviewGate
 * Reviewer LLM gate: runs the review call (with anomaly retry), spawns reviewer-suggested
 * characters, and resolves PASS / flag-only acceptance or rejection reasons.
 */

import { tierWork } from '@/config';
import { extractReviewStatus, type ExtractedReviewStatus } from '@/domain/validation';
import { PROMPTS, stripNarrativeLensSchemaLine } from '@/prompts';
import { getFeatureOptions } from '@/stores';
import { asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { clearFeedbackForTier } from './escalationAcceptance';
import { tryLog } from './escalationLog';
import type { EscalationCharacterBrief } from './escalationTypes';

export async function runReviewerAttempt(args: {
    ctx: PipelineRuntimeContext;
    tierName: string;
    attempt: number;
    chunkPrefix: string;
    genOutput: string;
    reviewerPromptFn: (genOutput: string) => string;
    reviewerSystemPrompt: string;
    currentStory: PipelineStory;
    enableNarrativeLenses: boolean;
    activeActNum: number;
    activeSceneNum: number;
    spawnBriefs: (briefs: EscalationCharacterBrief[]) => Promise<void>;
}): Promise<
    | { accepted: true }
    | {
          accepted: false;
          reasons: string[];
          critique: string;
          reviewResult: ExtractedReviewStatus;
          reviewOutput: string;
      }
> {
    const {
        ctx,
        tierName,
        attempt,
        chunkPrefix,
        genOutput,
        reviewerPromptFn,
        reviewerSystemPrompt,
        currentStory,
        enableNarrativeLenses,
        spawnBriefs
    } = args;
    const log = tryLog({ ctx, tierName, attempt, chunkPrefix });
    ctx.setLoadingStep('Checking it');
    const reviewPrompt = reviewerPromptFn(genOutput);
    let activeReviewerPrompt = reviewerSystemPrompt;
        if (
        tierName === 'Writing Agent' &&
        attempt === 3 &&
        asString(currentStory.writing_mode) !== 'audio_drama'
    ) {
        activeReviewerPrompt = enableNarrativeLenses
            ? PROMPTS.writingReviewRelaxed
            : stripNarrativeLensSchemaLine(PROMPTS.writingReviewRelaxed);
    }

    let reviewOutput = await ctx.callAI(
        reviewPrompt,
        activeReviewerPrompt,
        false,
        `${tierName} Reviewer (Attempt ${attempt}/3)${chunkPrefix}`,
        'review'
    );
    let reviewResult = extractReviewStatus(reviewOutput);

    if (!reviewResult.isValid) {
        console.warn(`[${tierName}] Review output anomalous. Retrying review...`);
        reviewOutput = await ctx.callAI(
            reviewPrompt,
            activeReviewerPrompt,
            false,
            `${tierName} Reviewer (Attempt ${attempt}/3, Retry)${chunkPrefix}`,
            'review'
        );
        reviewResult = extractReviewStatus(reviewOutput);
    }

    const reviewStatus = reviewResult.status || 'FAIL';
    const reasons = reviewResult.reasons || [];
    const critique = reviewResult.critique || '';

    console.log('Review Status:', reviewStatus);
    console.log('Review Critique:', critique);
    console.log('Review reasons:', reasons);

    const reviewBriefs = reviewResult.briefs || [];
    await spawnBriefs(reviewBriefs);

    if (reviewStatus.trim().toUpperCase() === 'PASS') {
        console.log(`[Pipeline - ${tierName}${chunkPrefix}] PASS on attempt ${attempt}`);
        log.passed('Review Result', critique || 'Passed, with no notes.');
        clearFeedbackForTier(ctx, tierName);
        return { accepted: true };
    }

    const reviewFlagOnly = getFeatureOptions().reviewFlagOnly;
    const findings = reasons.length > 0 ? reasons : [critique || 'The reviewer said no and gave no reason.'];
    log.failed(
        'Review Result',
        findings,
        reviewFlagOnly ? 'Checks are set to flag, so it was kept as written.' : 'It went back with these notes.',
        critique
    );

    // Review set to Flag: the reviewer's notes are in the log; nothing is repaired or redone.
    if (reviewFlagOnly) {
        const notes = findings.length === 1 ? 'a note' : `${findings.length} notes`;
        ctx.showToast(`Kept ${tierWork(tierName)} as written. The check had ${notes}`, 'warning', { goTo: 'logs' });
        clearFeedbackForTier(ctx, tierName);
        return { accepted: true };
    }

    return { accepted: false, reasons, critique, reviewResult, reviewOutput };
}
