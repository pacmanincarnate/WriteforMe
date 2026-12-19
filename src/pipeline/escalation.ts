/**
 * @module pipeline/escalation
 * Multi-tier agent execution orchestrator: 3-attempt escalation loop coordinating
 * completeness fixes, structural validation, reviewer LLM gate, RSI auto-context,
 * surgical inner loops, and exhausted-attempts intervention handling.
 */

import { RETRY_LIMITS } from '@/config';
import {
    parseIssuesFromReview,
    type StructuralRepairCallAIFn,
    type ValidationContext
} from '@/domain/validation';
import { throwIfModelStopped } from '@/services/llm';
import { asArray, asRecord, type PipelineRuntimeContext } from './context';
import { clearFeedbackForTier, runPostAcceptLore } from './escalationAcceptance';
import { extractNewCharacterBriefs, spawnNewCharacters } from './escalationCharacterSpawn';
import { handleEscalationExhausted } from './escalationIntervention';
import { runReviewerAttempt } from './escalationReviewGate';
import { buildAttemptUserPrompt, generateAndParseAttempt } from './escalationRevisionPrompts';
import { tryRsiAutoContext } from './escalationRsi';
import { runStructuralSurgicalLoop } from './escalationStructuralSurgicalLoop';
import { runWritingSurgicalLoop } from './escalationSurgicalLoop';
import {
    type EscalationCharacterBrief,
    type EscalationHistoryEntry,
    type EscalationParams,
    type EscalationResult
} from './escalationTypes';
import {
    applyPreReviewCompletenessFixes,
    runContractGate,
    runStructuralGate
} from './escalationValidationGate';
import { ensureNameBanks } from './nameBank';

export type { EscalationCharacterBrief, EscalationParams, EscalationResult };

/**
 * Executes an AI pipeline agent with structural validation, surgical auto-repair,
 * up to 3 escalation attempts, and optional interactive InterventionModal fallback.
 */
export async function runAgentWithEscalation<TParsed = Record<string, unknown>>(
    ctx: PipelineRuntimeContext,
    params: EscalationParams<TParsed>
): Promise<EscalationResult<TParsed>> {
    // Reviews and repairs fail open, so a run stopped part-way must not hand back a draft as done.
    throwIfModelStopped();
    const result = await runEscalation<TParsed>(ctx, params);
    throwIfModelStopped();
    return result;
}

async function runEscalation<TParsed = Record<string, unknown>>(
    ctx: PipelineRuntimeContext,
    params: EscalationParams<TParsed>
): Promise<EscalationResult<TParsed>> {
    const {
        tierName,
        generatorPromptFn,
        systemPrompt,
        reviewerSystemPrompt = null,
        reviewerPromptFn = null,
        surgicalContextFn = null,
        parserFn = (raw: string) => ({ raw, genOutput: raw }) as unknown as TParsed,
        modelSize = 'dev',
        spawningContext = '',
        parentTierFailFn = null,
        activeActNum = 1,
        activeChapNum = 0,
        activeSceneNum = 1,
        isAutopilot = false,
        context = null,
        chunkContext = '',
        initialGenOutput = '',
        gateFn = null
    } = params;

    let attempt = 1;
    let rsiAttemptsCount = 0;
    let isRsiRedo = false;
    const currentModelSize = tierName === 'Writing Agent' ? 'prose' : modelSize;
    let deviationReasons: string[] = [];
    let lastCritique = '';
    let lastGenOutput = '';
    let lastParsedData: TParsed | null = null;
    const spawnedBriefs: EscalationCharacterBrief[] = [];
    const escalationHistory: EscalationHistoryEntry[] = [];

    await ensureNameBanks(ctx);
    const spawnBriefs = (briefs: EscalationCharacterBrief[]) =>
        spawnNewCharacters(
            { ctx, spawningContext, activeChapNum, activeSceneNum, spawnedBriefs },
            briefs
        );

    const chunkPrefix = chunkContext ? ` [${chunkContext}]` : '';
    const repairCallAI: StructuralRepairCallAIFn = (userPrompt, sysPrompt, useJson, label, role) =>
        ctx.callAI(userPrompt, sysPrompt, useJson, label, role);

    while (attempt <= 3) {
        const rsiSuffix = isRsiRedo ? ' (RSI Re-attempt)' : '';
        console.group(`[Pipeline - ${tierName}${chunkPrefix}] Attempt ${attempt}${rsiSuffix} Started`);
        console.log('Model Size Target:', currentModelSize);

        if (deviationReasons.length > 0) {
            deviationReasons = [...new Set(deviationReasons)]
                .filter((r) => r && r.length >= 10 && r.length <= 500)
                .slice(0, 5);
            console.log('Previous Deviation Reasons (Sanitized):', deviationReasons);
        }
        if (lastCritique) console.log('Previous Critique:', lastCritique);

        ctx.setLoadingStep(`Running ${tierName}${chunkPrefix}${rsiSuffix} (Attempt ${attempt}/3)...`);
        if (attempt === 3) ctx.showToast(`Final attempt for ${tierName}...`, 'info');

        const currentStory = ctx.getStory();
        const userPrompt = buildAttemptUserPrompt({
            tierName,
            attempt,
            baseUserPrompt: generatorPromptFn(),
            lastGenOutput,
            deviationReasons,
            lastCritique,
            escalationHistory,
            context,
            currentStory,
            parentFeedback: ctx.getFeedbackLedger()[tierName]
        });

        const effectiveParser =
            typeof parserFn === 'function'
                ? parserFn
                : (raw: string) => ({ raw, genOutput: raw }) as unknown as TParsed;
        const genParse = await generateAndParseAttempt({
            ctx,
            tierName,
            attempt,
            chunkPrefix,
            rsiSuffix,
            isRsiRedo,
            initialGenOutput,
            userPrompt,
            systemPrompt,
            currentModelSize,
            effectiveParser,
            context,
            currentStory,
            escalationHistory
        });
        lastGenOutput = genParse.lastGenOutput;
        if (!genParse.ok) {
            attempt++;
            deviationReasons = genParse.deviationReasons;
            console.groupEnd();
            continue;
        }
        let { genOutput, parsedData } = genParse;
        lastParsedData = genParse.lastParsedData;

        const validationContext = (context || currentStory) as ValidationContext;
        const completeness = applyPreReviewCompletenessFixes({
            tierName,
            genOutput,
            validationContext,
            effectiveParser
        });
        if (completeness.repaired) {
            genOutput = completeness.genOutput;
            lastGenOutput = genOutput;
            if (completeness.parsedData) {
                parsedData = completeness.parsedData;
                lastParsedData = completeness.parsedData;
            }
        }

        const gateRes = await runStructuralGate({
            ctx,
            tierName,
            attempt,
            chunkPrefix,
            parsedData,
            genOutput,
            validationContext,
            repairCallAI,
            effectiveParser,
            reviewerPromptFn,
            reviewerSystemPrompt,
            escalationHistory
        });
        genOutput = gateRes.genOutput;
        parsedData = gateRes.parsedData;
        if (gateRes.lastParsedData) lastParsedData = gateRes.lastParsedData;
        if (gateRes.failed) {
            const gateReasons = gateRes.deviationReasons || ['Structural validation failed.'];
            if (
                ((tierName === 'Act Agent' || tierName === 'Act Planner') &&
                    asArray(asRecord(parsedData).acts).length >= 1) ||
                (tierName === 'Sequence Agent' &&
                    asArray(asRecord(parsedData).sequences).length >= 1) ||
                (tierName === 'Scene Agent' &&
                    asArray(asRecord(parsedData).scenes).length >= 1)
            ) {
                if (reviewerPromptFn && reviewerSystemPrompt && ctx.getEnableReview()) {
                    const loopRes = await runStructuralSurgicalLoop({
                        ctx,
                        tierName,
                        attempt,
                        chunkPrefix,
                        genOutput,
                        parsedIssues: gateReasons.map((err) => ({
                            severity: 'MAJOR',
                            category: 'STRUCTURE',
                            location: '',
                            description: err,
                            fix_suggestion: err,
                            fixSuggestion: err
                        })),
                        reasons: gateReasons,
                        critique:
                            tierName === 'Sequence Agent'
                                ? 'Structural validation gate flagged sequence-level defects.'
                                : tierName === 'Scene Agent'
                                  ? 'Structural validation gate flagged scene-level defects.'
                                  : 'Structural validation gate flagged act-level defects.',
                        reviewerPromptFn,
                        reviewerSystemPrompt,
                        surgicalContextFn,
                        validationContext,
                        effectiveParser,
                        lastGenOutput,
                        lastParsedData,
                        activeActNum,
                        activeSceneNum,
                        spawnBriefs
                    });
                    if (loopRes.accepted) {
                        console.groupEnd();
                        return {
                            genOutput: loopRes.genOutput,
                            parsedData: loopRes.parsedData,
                            spawnedBriefs
                        };
                    }
                    lastGenOutput = loopRes.lastGenOutput;
                    if (loopRes.lastParsedData) lastParsedData = loopRes.lastParsedData;
                    deviationReasons =
                        loopRes.innerIssues.length > 0
                            ? loopRes.innerIssues.map((i) => i.description || String(i))
                            : gateReasons;
                } else {
                    deviationReasons = gateReasons;
                }
            } else {
                deviationReasons = gateReasons;
            }
            attempt++;
            console.groupEnd();
            await new Promise((r) => setTimeout(r, 2000));
            continue;
        }

        const contractErrors = await runContractGate({
            ctx,
            tierName,
            attempt,
            chunkPrefix,
            genOutput,
            parsedData,
            gateFn,
            escalationHistory
        });
        if (contractErrors) {
            attempt++;
            deviationReasons = contractErrors;
            console.groupEnd();
            continue;
        }

        await spawnBriefs(extractNewCharacterBriefs(parsedData, genOutput));

        if (!reviewerPromptFn || !reviewerSystemPrompt) {
            console.log(
                `[Pipeline - ${tierName}${chunkPrefix}] No reviewer configured - accepting output on attempt ${attempt}`
            );
            clearFeedbackForTier(ctx, tierName);
            console.groupEnd();
            return { genOutput, parsedData, spawnedBriefs };
        }

        if (!ctx.getEnableReview()) {
            console.log(
                `[Pipeline - ${tierName}${chunkPrefix}] Review bypassed via settings - accepting output directly on attempt ${attempt}`
            );
            ctx.logPipelineValidation(
                `${tierName} Review Gate (Attempt ${attempt}/3)${chunkPrefix}`,
                true,
                'Review bypassed via user settings. Generator output accepted directly.',
                null,
                {
                    attempt,
                    maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                    tierName,
                    type: 'review_gate',
                    actionTaken: 'Review bypassed; advancing to next pipeline step'
                }
            );
            clearFeedbackForTier(ctx, tierName);
            await runPostAcceptLore(ctx, genOutput, activeActNum, activeSceneNum, tierName);
            console.groupEnd();
            return { genOutput, parsedData, spawnedBriefs };
        }

        const enableNarrativeLenses = ctx.getEnableNarrativeLenses();
        const reviewRes = await runReviewerAttempt({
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
        });
        if (reviewRes.accepted) {
            console.groupEnd();
            return { genOutput, parsedData, spawnedBriefs };
        }

        let { reasons, critique } = reviewRes;
        const { reviewResult, reviewOutput } = reviewRes;

        const rsiRes = await tryRsiAutoContext({
            ctx,
            tierName,
            attempt,
            chunkPrefix,
            reasons,
            currentStory,
            rsiAttemptsCount
        });
        rsiAttemptsCount = rsiRes.attemptCount;
        if (rsiRes.executed) {
            if (rsiRes.escalate) {
                attempt++;
                isRsiRedo = false;
                deviationReasons =
                    reasons.length > 0
                        ? reasons
                        : ['Repeated validation failure after multiple RSI patches.'];
                lastCritique = critique;
            } else {
                isRsiRedo = true;
                attempt = Math.max(1, attempt - 1);
            }
            console.groupEnd();
            continue;
        }
        isRsiRedo = false;

        const parsedIssues =
            reviewResult.issues && reviewResult.issues.length > 0
                ? reviewResult.issues
                : parseIssuesFromReview(reviewOutput);
        console.log('Parsed issues for editing:', parsedIssues);

        if (tierName === 'Writing Agent') {
            const loopRes = await runWritingSurgicalLoop({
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
                surgicalContextFn,
                effectiveParser,
                lastGenOutput,
                lastParsedData,
                activeActNum,
                activeSceneNum,
                spawnBriefs
            });
            if (loopRes.accepted) {
                console.groupEnd();
                return { genOutput: loopRes.genOutput, parsedData: loopRes.parsedData, spawnedBriefs };
            }
            lastGenOutput = loopRes.lastGenOutput;
            if (loopRes.lastParsedData) lastParsedData = loopRes.lastParsedData;
            if (loopRes.innerIssues.length > 0) {
                reasons = loopRes.innerIssues.map((i) => i.description || String(i));
                critique = loopRes.innerCritique;
            }
        } else if (tierName !== 'Story Arc Agent') {
            const allowCriticalForStructural =
                tierName === 'Act Agent' ||
                tierName === 'Act Planner' ||
                tierName === 'Sequence Agent' ||
                tierName === 'Scene Agent';
            if (allowCriticalForStructural || !parsedIssues.some((i) => i.severity === 'CRITICAL')) {
                const loopRes = await runStructuralSurgicalLoop({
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
                    surgicalContextFn,
                    validationContext,
                    effectiveParser,
                    lastGenOutput,
                    lastParsedData,
                    activeActNum,
                    activeSceneNum,
                    spawnBriefs
                });
                if (loopRes.accepted) {
                    console.groupEnd();
                    return { genOutput: loopRes.genOutput, parsedData: loopRes.parsedData, spawnedBriefs };
                }
                lastGenOutput = loopRes.lastGenOutput;
                if (loopRes.lastParsedData) lastParsedData = loopRes.lastParsedData;
                if (loopRes.innerIssues.length > 0) {
                    reasons = loopRes.innerIssues.map((i) => i.description || String(i));
                    critique = loopRes.innerCritique;
                }
            } else {
                console.log('Critical issue exists, bypassing surgical inner loop.');
            }
        }

        console.warn(`${tierName} review failed:`, reasons);
        if (tierName === 'Writing Agent' && reasons && reasons.length > 0) {
            ctx.setFailedReviewCritiques((prev) => {
                const updated = [...prev];
                reasons.forEach((r) => {
                    if (r && !updated.includes(r)) updated.push(r);
                });
                return updated;
            });
        }
        escalationHistory.push({
            attempt,
            reasons: reasons.length > 0 ? [...reasons] : ['General validation failure.'],
            critique: critique || ''
        });
        attempt++;
        deviationReasons = reasons.length > 0 ? reasons : ['General validation failure.'];
        lastCritique = critique;
        console.groupEnd();
    }

    return handleEscalationExhausted({
        ctx,
        tierName,
        chunkPrefix,
        deviationReasons,
        lastCritique,
        lastGenOutput,
        lastParsedData,
        spawnedBriefs,
        parserFn,
        isAutopilot,
        retry: () =>
            runAgentWithEscalation<TParsed>(ctx, {
                tierName,
                generatorPromptFn,
                systemPrompt,
                reviewerSystemPrompt,
                reviewerPromptFn,
                surgicalContextFn,
                parserFn,
                modelSize,
                spawningContext,
                parentTierFailFn,
                activeActNum,
                activeSceneNum,
                isAutopilot
            })
    });
}
