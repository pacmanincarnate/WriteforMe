/**
 * @module pipeline/escalationValidationGate
 * Pre-review structural validation gate: tier completeness auto-fixes, flat value shift
 * surgical repair, and the blocking structural gate that bypasses the reviewer LLM.
 */

import { RETRY_LIMITS } from '@/config';
import {
    normalizeActHeadingFormatting,
    normalizeSceneOutputFormatting,
    normalizeSequenceOutputFormatting,
    ensureStoryArcOutputCompleteness,
    findFlatValueShiftScenes,
    surgicallyRepairValueShifts,
    validateStructuralOutput,
    type CompletenessContext,
    type DefectiveValueShiftEntry,
    type StructuralRepairCallAIFn,
    type ValidationContext
} from '@/domain/validation';
import { asArray, asRecord, type PipelineRuntimeContext } from './context';
import type { EscalationHistoryEntry } from './escalationTypes';

export function applyPreReviewCompletenessFixes<TParsed>(args: {
    tierName: string;
    genOutput: string;
    validationContext: ValidationContext;
    effectiveParser: (raw: string) => TParsed;
}): { genOutput: string; repaired: boolean; parsedData: TParsed | null } {
    const { tierName, genOutput, validationContext, effectiveParser } = args;
    let outGenOutput = genOutput;
    let repaired = false;
    let outParsedData: TParsed | null = null;

    if (tierName === 'Act Agent' || tierName === 'Act Planner') {
        const actFix = normalizeActHeadingFormatting(genOutput);
        if (actFix.repaired) {
            console.log(
                '[Act Agent] Normalized markdown heading format in generator output:',
                actFix.repairs
            );
            outGenOutput = actFix.rawOutput;
            repaired = true;
            try {
                const reparsed = effectiveParser(outGenOutput);
                if (reparsed) {
                    outParsedData = reparsed;
                }
            } catch (e) {
                console.warn('[Act Agent] Failed to re-parse normalized output:', e);
            }
        }
    }

    if (tierName === 'Story Arc Agent') {
        const arcFix = ensureStoryArcOutputCompleteness(
            genOutput,
            validationContext as CompletenessContext
        );
        if (arcFix.repaired) {
            console.log(
                '[Story Arc Agent] Auto-completed missing fields/threads/arcs in generator output:',
                arcFix.repairs
            );
            outGenOutput = arcFix.rawOutput;
            repaired = true;
            try {
                const reparsed = effectiveParser(outGenOutput);
                if (reparsed) {
                    outParsedData = reparsed;
                }
            } catch (e) {
                console.warn('[Story Arc Agent] Failed to re-parse completed output:', e);
            }
        }
    }

    if (tierName === 'Sequence Agent') {
        const seqFix = normalizeSequenceOutputFormatting(genOutput);
        if (seqFix.repaired) {
            console.log(
                '[Sequence Agent] Normalized XML wrapper tags in generator output:',
                seqFix.repairs
            );
            outGenOutput = seqFix.rawOutput;
            repaired = true;
            try {
                const reparsed = effectiveParser(outGenOutput);
                if (reparsed) {
                    outParsedData = reparsed;
                }
            } catch (e) {
                console.warn('[Sequence Agent] Failed to re-parse normalized output:', e);
            }
        }
    }

    if (tierName === 'Scene Agent') {
        const sceneFix = normalizeSceneOutputFormatting(genOutput);
        if (sceneFix.repaired) {
            console.log(
                '[Scene Agent] Normalized XML wrapper tags in generator output:',
                sceneFix.repairs
            );
            outGenOutput = sceneFix.rawOutput;
            repaired = true;
            try {
                const reparsed = effectiveParser(outGenOutput);
                if (reparsed) {
                    outParsedData = reparsed;
                }
            } catch (e) {
                console.warn('[Scene Agent] Failed to re-parse normalized output:', e);
            }
        }
    }

    return { genOutput: outGenOutput, repaired, parsedData: outParsedData };
}

export async function runStructuralGate<TParsed>(args: {
    ctx: PipelineRuntimeContext;
    tierName: string;
    attempt: number;
    chunkPrefix: string;
    parsedData: TParsed;
    genOutput: string;
    validationContext: ValidationContext;
    repairCallAI: StructuralRepairCallAIFn;
    effectiveParser: (raw: string) => TParsed;
    reviewerPromptFn: ((genOutput: string) => string) | null;
    reviewerSystemPrompt: string | null;
    escalationHistory: EscalationHistoryEntry[];
}): Promise<{
    failed: boolean;
    deviationReasons?: string[];
    genOutput: string;
    parsedData: TParsed;
    lastParsedData: TParsed | null;
}> {
    const {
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
    } = args;
    let outGenOutput = genOutput;
    let outParsedData = parsedData;
    let outLastParsedData: TParsed | null = null;

    const structuralValidation = validateStructuralOutput(
        tierName,
        parsedData,
        validationContext
    );
    if (!structuralValidation.valid) {
        console.warn(
            `[${tierName}] Structural validation failed (bypassing Reviewer LLM):`,
            structuralValidation.errors
        );

        if (
            tierName === 'Scene Agent' &&
            structuralValidation.errors.some((e) => e.includes('has flat value shift'))
        ) {
            const parsedRec = asRecord(parsedData);
            const scenes = asArray<Record<string, unknown>>(
                parsedRec.scenes || (Array.isArray(parsedData) ? parsedData : [])
            );
            const defectiveScenes = findFlatValueShiftScenes(
                scenes
            ) as DefectiveValueShiftEntry[];
            if (defectiveScenes.length > 0) {
                ctx.showToast(
                    `Surgically repairing ${defectiveScenes.length} flat value shifts...`,
                    'info'
                );
                ctx.logPipelineValidation(
                    `${tierName} Structural Validation Gate (Attempt ${attempt}/3)${chunkPrefix}`,
                    false,
                    structuralValidation.errors,
                    null,
                    {
                        attempt,
                        maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                        tierName,
                        type: 'pre_review_gate',
                        actionTaken: `Intercepted ${defectiveScenes.length} flat value shifts for surgical repair`
                    }
                );
                const repairResult = await surgicallyRepairValueShifts(
                    defectiveScenes,
                    scenes,
                    validationContext as Record<string, unknown>,
                    genOutput,
                    repairCallAI
                );
                if (repairResult.success) {
                    ctx.showToast('Surgical repair successful!', 'success');
                    if (repairResult.genOutput) {
                        outGenOutput = repairResult.genOutput;
                        try {
                            const reparsed = effectiveParser(repairResult.genOutput);
                            if (reparsed) {
                                outParsedData = reparsed;
                                outLastParsedData = reparsed;
                            }
                        } catch (e) {
                            console.warn('[Scene Agent] Failed to re-parse repaired output:', e);
                        }
                    }
                    const revalidation = validateStructuralOutput(
                        tierName,
                        outParsedData,
                        validationContext
                    );
                    if (revalidation.valid) {
                        console.log(
                            `[${tierName}] Structural validation passed after surgical repair.`
                        );
                        structuralValidation.valid = true;
                        structuralValidation.errors = [];
                        ctx.logPipelineValidation(
                            `${tierName} Surgical Value Shift Repair (Attempt ${attempt}/3)${chunkPrefix}`,
                            true,
                            `Successfully repaired ${defectiveScenes.length} flat value shifts.`,
                            null,
                            {
                                attempt,
                                maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                                tierName,
                                type: 'surgical_repair',
                                actionTaken: 'Proceeding to Reviewer LLM'
                            }
                        );
                    }
                } else {
                    ctx.logPipelineError(
                        `${tierName} Surgical Value Shift Repair (Attempt ${attempt}/3)${chunkPrefix}`,
                        'Surgical value shift repair failed',
                        'Repair could not resolve flat value shifts.',
                        {
                            attempt,
                            maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                            tierName,
                            actionTaken:
                                attempt < 3
                                    ? `Retrying generation (Attempt ${attempt + 1}/3)`
                                    : 'Escalation failure'
                        }
                    );
                }
            }
        }

        if (!structuralValidation.valid) {
            ctx.showToast(`Validation Gate: ${structuralValidation.errors[0]}`, 'warning');
            const nextAction =
                attempt < 3
                    ? `Bypassing Reviewer LLM. Retrying generation (Attempt ${attempt + 1}/3) with structural error feedback`
                    : 'Maximum attempts reached. Escalating to intervention/fallback';
            ctx.logPipelineValidation(
                `${tierName} Structural Validation Gate (Attempt ${attempt}/3)${chunkPrefix}`,
                false,
                structuralValidation.errors,
                null,
                {
                    attempt,
                    maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                    tierName,
                    type: 'structural_gate',
                    actionTaken: nextAction,
                    errors: structuralValidation.errors
                }
            );
            escalationHistory.push({
                attempt,
                reasons: [...structuralValidation.errors],
                critique: 'Automated structural validation gate failed.'
            });
            return {
                failed: true,
                deviationReasons: structuralValidation.errors,
                genOutput: outGenOutput,
                parsedData: outParsedData,
                lastParsedData: outLastParsedData
            };
        }
    } else {
        ctx.logPipelineValidation(
            `${tierName} Structural Validation Gate (Attempt ${attempt}/3)${chunkPrefix}`,
            true,
            `Structural checks passed successfully (${Array.isArray(parsedData) ? `${parsedData.length} items` : 'valid structure'}).`,
            null,
            {
                attempt,
                maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                tierName,
                type: 'structural_gate',
                actionTaken:
                    !reviewerPromptFn || !reviewerSystemPrompt
                        ? 'Accepting output (no reviewer required)'
                        : 'Proceeding to Reviewer LLM'
            }
        );
    }

    return {
        failed: false,
        genOutput: outGenOutput,
        parsedData: outParsedData,
        lastParsedData: outLastParsedData
    };
}

export async function runContractGate<TParsed>(args: {
    ctx: PipelineRuntimeContext;
    tierName: string;
    attempt: number;
    chunkPrefix: string;
    genOutput: string;
    parsedData: TParsed;
    gateFn: ((genOutput: string, parsedData: TParsed) => Promise<string[]> | string[]) | null;
    escalationHistory: EscalationHistoryEntry[];
}): Promise<string[] | null> {
    const { ctx, tierName, attempt, chunkPrefix, genOutput, parsedData, gateFn, escalationHistory } = args;
    if (gateFn && attempt < RETRY_LIMITS.escalationMaxAttempts) {
        let gateErrors: string[] = [];
        try {
            gateErrors = (await gateFn(genOutput, parsedData)) || [];
        } catch (gateErr) {
            console.warn(`[${tierName}] Extra gate failed to run, skipping:`, gateErr);
        }
        if (gateErrors.length > 0) {
            ctx.showToast(`${tierName}: ${gateErrors[0]}`, 'warning');
            ctx.logPipelineValidation(
                `${tierName} Contract Gate (Attempt ${attempt}/3)${chunkPrefix}`,
                false,
                gateErrors,
                null,
                {
                    attempt,
                    maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                    tierName,
                    type: 'structural_gate',
                    actionTaken: `Retrying generation (Attempt ${attempt + 1}/3) with the contract violations named`,
                    errors: gateErrors
                }
            );
            escalationHistory.push({
                attempt,
                reasons: [...gateErrors],
                critique: 'Series ending contract gate failed.'
            });
            return gateErrors;
        }
    }

    return null;
}
