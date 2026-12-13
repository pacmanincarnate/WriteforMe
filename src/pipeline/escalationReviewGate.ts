/**
 * @module pipeline/escalationReviewGate
 * Reviewer LLM gate: runs the review call (with anomaly retry), spawns reviewer-suggested
 * characters, and resolves PASS / flag-only acceptance or rejection reasons.
 */

import { RETRY_LIMITS } from '@/config';
import { extractReviewStatus, type ExtractedReviewStatus } from '@/domain/validation';
import { PROMPTS, stripNarrativeLensSchemaLine } from '@/prompts';
import { getFeatureOptions } from '@/stores';
import { asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { clearFeedbackForTier, runPostAcceptLore } from './escalationAcceptance';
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
        activeActNum,
        activeSceneNum,
        spawnBriefs
    } = args;
    ctx.setLoadingStep(`Reviewing ${tierName}${chunkPrefix} output (Attempt ${attempt}/3)...`);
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
        ctx.showToast('Using relaxed Writing Review Agent for final attempt...', 'info');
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
        ctx.showToast('Review output anomalous. Retrying review...', 'info');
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
        ctx.showToast(`${tierName} passed review!`);
        console.log(`[Pipeline - ${tierName}${chunkPrefix}] PASS on attempt ${attempt}`);
        ctx.logPipelineValidation(
            `${tierName} Review Gate (Attempt ${attempt}/3)${chunkPrefix}`,
            true,
            critique || 'Reviewer approved output without deviation reasons.',
            null,
            {
                attempt,
                maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                tierName,
                type: 'review_gate',
                actionTaken: 'Advancing to next pipeline step'
            }
        );
        clearFeedbackForTier(ctx, tierName);
        await runPostAcceptLore(ctx, genOutput, activeActNum, activeSceneNum, tierName);
        return { accepted: true };
    }

    const reviewFlagOnly = getFeatureOptions().reviewFlagOnly;
    ctx.logPipelineValidation(
        `${tierName} Review Gate (Attempt ${attempt}/3)${chunkPrefix}`,
        false,
        reasons.length > 0 ? reasons : [critique || 'Reviewer rejected output.'],
        null,
        {
            attempt,
            maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
            tierName,
            type: 'review_gate',
            actionTaken: reviewFlagOnly
                ? 'Flag only: output accepted as written'
                : 'Checking RSI context and surgical editor repair options',
            errors: reasons,
            errorDetails: critique
        }
    );

    // Review set to Flag: the reviewer's notes are in the log; nothing is repaired or redone.
    if (reviewFlagOnly) {
        ctx.showToast(`${tierName} review flagged ${reasons.length || 1} issue(s). Accepted as written.`, 'warning');
        clearFeedbackForTier(ctx, tierName);
        await runPostAcceptLore(ctx, genOutput, activeActNum, activeSceneNum, tierName);
        return { accepted: true };
    }

    return { accepted: false, reasons, critique, reviewResult, reviewOutput };
}
