/**
 * @module pipeline/escalationStructuralSurgicalLoop
 * Structural surgical inner loop: up to two surgical editor passes over rejected
 * structural output (acts, sequences, scenes) with re-review after each patch.
 */

import { RETRY_LIMITS } from '@/config';
import {
    extractReviewStatus,
    parseIssuesFromReview,
    validateStructuralOutput,
    type ReviewIssueItem,
    type ValidationContext
} from '@/domain/validation';
import { PROMPTS } from '@/prompts';
import { extractErrorMessage, type PipelineRuntimeContext } from './context';
import { clearFeedbackForTier, runPostAcceptLore } from './escalationAcceptance';
import { applySurgicalEditsWithRetry } from './surgicalPatch';
import type { EscalationCharacterBrief, SurgicalLoopOutcome } from './escalationTypes';

export async function runStructuralSurgicalLoop<TParsed>(args: {
    ctx: PipelineRuntimeContext;
    tierName: string;
    attempt: number;
    chunkPrefix: string;
    genOutput: string;
    parsedIssues: ReviewIssueItem[];
    reasons: string[];
    critique: string;
    reviewerPromptFn: (genOutput: string) => string;
    reviewerSystemPrompt: string;
    surgicalContextFn?: (() => string) | null;
    validationContext?: ValidationContext;
    effectiveParser: (raw: string) => TParsed;
    lastGenOutput: string;
    lastParsedData: TParsed | null;
    activeActNum: number;
    activeSceneNum: number;
    spawnBriefs: (briefs: EscalationCharacterBrief[]) => Promise<void>;
}): Promise<SurgicalLoopOutcome<TParsed>> {
    const {
        ctx,
        tierName,
        attempt,
        chunkPrefix,
        genOutput,
        parsedIssues,
        reasons,
        critique,
        reviewerPromptFn,
        reviewerSystemPrompt,
        surgicalContextFn = null,
        validationContext,
        effectiveParser,
        lastGenOutput,
        lastParsedData,
        activeActNum,
        activeSceneNum,
        spawnBriefs
    } = args;
    let outLastGenOutput = lastGenOutput;
    let outLastParsedData = lastParsedData;
    let innerPass = 1;
    let currentDraft = genOutput;
    let innerIssues = parsedIssues;
    let innerCritique = critique;

    console.groupCollapsed(
        `[Surgical Inner Loop - ${tierName}${chunkPrefix}] Attempt ${attempt}`
    );

    while (innerPass <= 2) {
        console.groupCollapsed(`Pass ${innerPass}/2`);
        ctx.setLoadingStep(
            `Surgical Editor: Patching ${tierName}${chunkPrefix} (Inner Pass ${innerPass}/2, Attempt ${attempt}/3)...`
        );
        let issuesText = innerIssues
            .map(
                (iss, idx) => `Issue #${idx + 1} [${iss.severity} - ${iss.category}]:
- Description: ${iss.description}
${iss.location ? `- Location in structure: "${iss.location}"` : ''}
${iss.fixSuggestion || iss.fix_suggestion ? `- Suggestion: ${iss.fixSuggestion || iss.fix_suggestion}` : ''}`
            )
            .join('\n\n');

        if (!issuesText || issuesText.trim().length === 0) {
            issuesText = reasons.map((r) => `- ${r}`).join('\n');
        }

        const surgicalPrompt = PROMPTS.surgicalEditorStructural;
        const storyContextXml =
            typeof surgicalContextFn === 'function' ? surgicalContextFn() : '';
        const surgicalUserPrompt = `${
            storyContextXml ? `${storyContextXml}\n\n` : ''
        }<original_text>
${currentDraft}
</original_text>

<reviewer_feedback>
${issuesText}
</reviewer_feedback>
${innerCritique ? `\n<critique_analysis>\n${innerCritique}\n</critique_analysis>\n` : ''}
`;
        try {
            const surgicalOutput = await ctx.callAI(
                surgicalUserPrompt,
                surgicalPrompt,
                false,
                `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                'review'
            );
            const surgicalReport = await applySurgicalEditsWithRetry(ctx, {
                originalText: currentDraft,
                blocksText: surgicalOutput,
                systemPrompt: surgicalPrompt,
                logName: `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                modelSize: 'review'
            });
            const patchedOutput = surgicalReport.text;
            ctx.showToast(
                surgicalReport.summary,
                surgicalReport.failed.length
                    ? 'warning'
                    : surgicalReport.applied.length
                      ? 'success'
                      : 'info'
            );
            if (patchedOutput && patchedOutput !== currentDraft) {
                let innerParsed: TParsed;
                try {
                    innerParsed = effectiveParser(patchedOutput);
                    if (!innerParsed) throw new Error('Parser returned null.');
                    outLastParsedData = innerParsed;
                } catch (parseError) {
                    const msg = extractErrorMessage(parseError);
                    console.error(
                        `Surgical edit produced unparseable output for ${tierName}:`,
                        parseError
                    );
                    ctx.logPipelineError(
                        `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                        `Surgical edit produced unparseable output: ${msg}`,
                        parseError instanceof Error ? parseError.stack || msg : msg,
                        {
                            attempt,
                            maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                            tierName,
                            actionTaken:
                                'Aborting structural surgical loop and escalating attempt'
                        }
                    );
                    console.groupEnd();
                    break;
                }

                if (validationContext) {
                    const postPatchCheck = validateStructuralOutput(
                        tierName,
                        innerParsed,
                        validationContext
                    );
                    if (!postPatchCheck.valid) {
                        innerIssues = postPatchCheck.errors.map((err) => ({
                            severity: 'MAJOR',
                            category: 'STRUCTURE',
                            location: '',
                            description: err,
                            fix_suggestion: err,
                            fixSuggestion: err
                        }));
                        innerCritique = 'Post-surgical structural validation found remaining issues.';
                        currentDraft = patchedOutput;
                        outLastGenOutput = patchedOutput;
                        console.groupEnd();
                        innerPass++;
                        continue;
                    }
                }

                ctx.setLoadingStep(
                    `Reviewing patched ${tierName}${chunkPrefix} output (Inner Pass ${innerPass}/2, Attempt ${attempt}/3)...`
                );
                const innerReviewPrompt = reviewerPromptFn(patchedOutput);
                const innerReviewOutput = await ctx.callAI(
                    innerReviewPrompt,
                    reviewerSystemPrompt,
                    false,
                    `${tierName} Reviewer (Post-Surgical Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                    'review'
                );
                const reviewResultVal = extractReviewStatus(innerReviewOutput);
                const reviewStatusVal = reviewResultVal.status;
                const critiqueVal = reviewResultVal.critique;
                await spawnBriefs(reviewResultVal.briefs || []);

                if (reviewStatusVal.trim().toUpperCase() === 'PASS') {
                    ctx.showToast(`${tierName} passed review after surgical edits!`);
                    console.log(
                        `[Pipeline - ${tierName}${chunkPrefix}] PASS after surgical edit on inner pass ${innerPass}`
                    );
                    ctx.logPipelineValidation(
                        `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                        true,
                        'Structural surgical edits successfully resolved issues and passed review.',
                        null,
                        {
                            attempt,
                            maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                            tierName,
                            type: 'surgical_repair',
                            actionTaken: 'Advancing to next pipeline step'
                        }
                    );
                    clearFeedbackForTier(ctx, tierName);
                    await runPostAcceptLore(
                        ctx,
                        patchedOutput,
                        activeActNum,
                        activeSceneNum,
                        tierName
                    );
                    console.groupEnd();
                    console.groupEnd();
                    return { accepted: true, genOutput: patchedOutput, parsedData: innerParsed };
                }

                innerIssues =
                    reviewResultVal.issues && reviewResultVal.issues.length > 0
                        ? reviewResultVal.issues
                        : parseIssuesFromReview(innerReviewOutput);
                innerCritique = critiqueVal;
                currentDraft = patchedOutput;
                outLastGenOutput = patchedOutput;

                ctx.logPipelineValidation(
                    `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                    false,
                    innerIssues.map((i) => i.description || String(i)),
                    null,
                    {
                        attempt,
                        maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                        tierName,
                        type: 'surgical_repair',
                        actionTaken:
                            innerPass < 2
                                ? 'Attempting inner structural pass 2/2'
                                : attempt < 3
                                  ? `Surgical passes exhausted. Retrying generation (Attempt ${attempt + 1}/3)`
                                  : 'Surgical passes exhausted. Escalating to intervention/fallback',
                        errors: innerIssues.map((i) => i.description || String(i)),
                        errorDetails: innerCritique
                    }
                );

                if (
                    tierName !== 'Act Agent' &&
                    tierName !== 'Act Planner' &&
                    tierName !== 'Sequence Agent' &&
                    tierName !== 'Scene Agent' &&
                    innerIssues.some((i) => i.severity === 'CRITICAL')
                ) {
                    console.log('Critical issue encountered, aborting inner loop.');
                    console.groupEnd();
                    break;
                }
            } else {
                ctx.showToast(
                    `Surgical Editor: No patches matched for ${tierName} in pass ${innerPass}.`,
                    'warning'
                );
                ctx.logPipelineValidation(
                    `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                    false,
                    'No structural patch matches could be applied.',
                    null,
                    {
                        attempt,
                        maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                        tierName,
                        type: 'surgical_repair',
                        actionTaken: 'Aborting surgical passes for this attempt.'
                    }
                );
                console.groupEnd();
                break;
            }
        } catch (surgicalError) {
            const msg = extractErrorMessage(surgicalError);
            console.error(
                `Surgical editor failed for ${tierName} in inner pass ${innerPass}:`,
                surgicalError
            );
            ctx.logPipelineError(
                `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                `Structural surgical editor error: ${msg}`,
                surgicalError instanceof Error ? surgicalError.stack || msg : msg,
                {
                    attempt,
                    maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                    tierName,
                    actionTaken: 'Aborting surgical loop for this attempt'
                }
            );
            console.groupEnd();
            break;
        }
        console.groupEnd();
        innerPass++;
    }
    console.groupEnd();

    return {
        accepted: false,
        innerIssues,
        innerCritique,
        lastGenOutput: outLastGenOutput,
        lastParsedData: outLastParsedData
    };
}
