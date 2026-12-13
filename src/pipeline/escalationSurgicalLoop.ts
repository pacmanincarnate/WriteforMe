/**
 * @module pipeline/escalationSurgicalLoop
 * Writing Agent surgical inner loop: up to two surgical editor passes with re-review
 * after each patch, resolving the rejected draft without full regeneration.
 */

import { RETRY_LIMITS } from '@/config';
import { isAudioDramaScriptText } from '@/domain/audio';
import { extractReviewStatus, parseIssuesFromReview, type ReviewIssueItem } from '@/domain/validation';
import { CACHE_POINT } from '@/domain/prompt/cacheLayout';
import { PROMPTS, stripNarrativeLensSchemaLine } from '@/prompts';
import { asRecord, asString, extractErrorMessage, type PipelineRuntimeContext, type PipelineStory } from './context';
import { clearFeedbackForTier, runPostAcceptLore } from './escalationAcceptance';
import { applySurgicalEditsWithRetry } from './surgicalPatch';
import type { EscalationCharacterBrief, SurgicalLoopOutcome } from './escalationTypes';

export async function runWritingSurgicalLoop<TParsed>(args: {
    ctx: PipelineRuntimeContext;
    tierName: string;
    attempt: number;
    chunkPrefix: string;
    genOutput: string;
    parsedIssues: ReviewIssueItem[];
    critique: string;
    context: Record<string, unknown> | null;
    currentStory: PipelineStory;
    enableNarrativeLenses: boolean;
    reviewerPromptFn: (genOutput: string) => string;
    reviewerSystemPrompt: string;
    surgicalContextFn?: (() => string) | null;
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
        critique,
        context,
        currentStory,
        enableNarrativeLenses,
        reviewerPromptFn,
        reviewerSystemPrompt,
        surgicalContextFn = null,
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

    console.groupCollapsed(`[Surgical Inner Loop - ${tierName}${chunkPrefix}] Attempt ${attempt}`);

    while (innerPass <= 2) {
        console.groupCollapsed(`Pass ${innerPass}/2`);
        ctx.setLoadingStep(
            `Surgical Editor: Patching ${tierName}${chunkPrefix} (Inner Pass ${innerPass}/2, Attempt ${attempt}/3)...`
        );
        ctx.showToast(`Surgical Editor running (Pass ${innerPass}/2)...`, 'info');

        const issuesText = innerIssues
            .map(
                (iss, idx) => `Issue #${idx + 1} [${iss.severity} - ${iss.category}]:
- Description: ${iss.description}
${iss.location ? `- Location in text: "${iss.location}"` : ''}
${iss.fixSuggestion ? `- Suggestion: ${iss.fixSuggestion}` : ''}`
            )
            .join('\n\n');

        const isAudioDramaSurgical =
            asString(context?.writing_mode) === 'audio_drama' ||
            asString(currentStory.writing_mode) === 'audio_drama' ||
            isAudioDramaScriptText(currentDraft);
        const surgicalPrompt = isAudioDramaSurgical
            ? PROMPTS.audioDramaSurgicalEditorProse
            : PROMPTS.surgicalEditorProse;
        const rawSurgicalContext =
            typeof surgicalContextFn === 'function' ? surgicalContextFn().trim() : '';
        // Preserve CACHE_POINT prefixes raw so Writing Agent / Reviewer / Surgical Editor share cache.
        const contextPrefix = !rawSurgicalContext
            ? ''
            : rawSurgicalContext.includes(CACHE_POINT)
              ? `${rawSurgicalContext}\n\n`
              : `<story_context>\n${rawSurgicalContext}\n</story_context>\n\n`;

        const surgicalUserPrompt = `${contextPrefix}<original_text>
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
            let patchedOutput = surgicalReport.text;
            ctx.showToast(
                surgicalReport.summary,
                surgicalReport.failed.length
                    ? 'warning'
                    : surgicalReport.applied.length
                      ? 'success'
                      : 'info'
            );

            if (patchedOutput !== currentDraft) {
                let innerParsed: TParsed;
                try {
                    innerParsed = effectiveParser(patchedOutput);
                    if (!innerParsed) throw new Error('Parser returned null.');
                    const innerParsedRec = asRecord(innerParsed);
                    if (isAudioDramaSurgical && innerParsedRec.prose) {
                        patchedOutput = currentDraft.includes('<prose_text>')
                            ? `<prose_text>\n${asString(innerParsedRec.prose)}\n</prose_text>`
                            : asString(innerParsedRec.prose);
                    }
                    outLastParsedData = innerParsed;
                } catch (parseError) {
                    const msg = extractErrorMessage(parseError);
                    console.error('Surgical edit produced unparseable output:', parseError);
                    ctx.logPipelineError(
                        `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                        `Surgical edit produced unparseable output: ${msg}`,
                        parseError instanceof Error ? parseError.stack || msg : msg,
                        {
                            attempt,
                            maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                            tierName,
                            actionTaken: 'Aborting surgical loop and escalating attempt'
                        }
                    );
                    console.groupEnd();
                    break;
                }

                ctx.setLoadingStep(
                    `Reviewing patched ${tierName}${chunkPrefix} output (Inner Pass ${innerPass}/2, Attempt ${attempt}/3)...`
                );
                const innerReviewUserPrompt = reviewerPromptFn(patchedOutput);
                let innerReviewerSysPrompt = reviewerSystemPrompt;
                if (
                    tierName === 'Writing Agent' &&
                    attempt === 3 &&
                    asString(currentStory.writing_mode) !== 'audio_drama'
                ) {
                    innerReviewerSysPrompt = enableNarrativeLenses
                        ? PROMPTS.writingReviewRelaxed
                        : stripNarrativeLensSchemaLine(PROMPTS.writingReviewRelaxed);
                }
                const innerReviewOutput = await ctx.callAI(
                    innerReviewUserPrompt,
                    innerReviewerSysPrompt,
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
                        `[Pipeline - ${tierName}${chunkPrefix}] PASS after surgical edits on inner pass ${innerPass}`
                    );
                    ctx.logPipelineValidation(
                        `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                        true,
                        'Surgical edits successfully resolved all issues and passed re-review.',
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

                console.log('Remaining issues after pass:', innerIssues);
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
                                ? 'Attempting inner surgical pass 2/2'
                                : attempt < 3
                                  ? `Surgical passes exhausted. Retrying generation (Attempt ${attempt + 1}/3)`
                                  : 'Surgical passes exhausted. Escalating to intervention/fallback',
                        errors: innerIssues.map((i) => i.description || String(i)),
                        errorDetails: innerCritique
                    }
                );
            } else {
                ctx.showToast(
                    `Surgical Editor: No matches found in inner pass ${innerPass}.`,
                    'warning'
                );
                ctx.logPipelineValidation(
                    `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                    false,
                    'No patch matches could be applied to prose draft.',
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
            console.error(`Surgical editor failed in inner pass ${innerPass}:`, surgicalError);
            ctx.logPipelineError(
                `Surgical Editor (${tierName}) (Pass ${innerPass}/2, Attempt ${attempt}/3)`,
                `Surgical editor execution error: ${msg}`,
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
