/**
 * @module pipeline/escalationStructuralSurgicalLoop
 * Structural surgical inner loop: up to two surgical editor passes over rejected
 * structural output (acts, sequences, scenes) with re-review after each patch.
 */

import {
    extractReviewStatus,
    parseIssuesFromReview,
    validateStructuralOutput,
    type ReviewIssueItem,
    type ValidationContext
} from '@/domain/validation';
import { isModelStop } from '@/services/llm';
import { PROMPTS } from '@/prompts';
import { extractErrorMessage, type PipelineRuntimeContext } from './context';
import { clearFeedbackForTier } from './escalationAcceptance';
import { tryLog } from './escalationLog';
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
        const log = tryLog({ ctx, tierName, attempt, chunkPrefix, pass: innerPass });
        ctx.setLoadingStep('Fixing what the check found');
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
            if (patchedOutput && patchedOutput !== currentDraft) {
                let innerParsed: TParsed;
                try {
                    innerParsed = effectiveParser(patchedOutput);
                    if (!innerParsed) throw new Error('Parser returned null.');
                    outLastParsedData = innerParsed;
                } catch (parseError) {
                    console.error(
                        `Surgical edit produced unparseable output for ${tierName}:`,
                        parseError
                    );
                    log.broke('Repair Result', 'The repaired version was not in the form the app reads.', patchedOutput);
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

                ctx.setLoadingStep('Checking it again');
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
                    console.log(
                        `[Pipeline - ${tierName}${chunkPrefix}] PASS after surgical edit on inner pass ${innerPass}`
                    );
                    log.passed('Repair Result', 'Repaired, and it passed the review.');
                    clearFeedbackForTier(ctx, tierName);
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

                log.failed(
                    'Repair Result',
                    innerIssues.map((i) => i.description || String(i)),
                    innerPass < 2 ? 'It went back once more.' : log.nextTry,
                    innerCritique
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
                log.failed('Repair Result', ['No repair fitted the text.']);
                console.groupEnd();
                break;
            }
        } catch (surgicalError) {
            if (isModelStop(surgicalError)) throw surgicalError;
            const msg = extractErrorMessage(surgicalError);
            console.error(
                `Surgical editor failed for ${tierName} in inner pass ${innerPass}:`,
                surgicalError
            );
            log.broke('Repair Result', msg);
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
