/**
 * @module pipeline/escalationIntervention
 * Exhausted-attempts handling: autopilot fallbacks (last valid draft, prose fallback,
 * or abort) and the human-in-the-loop InterventionModal retry/edit/accept flow.
 */

import { RETRY_LIMITS } from '@/config';
import { extractTag } from '@/utils';
import { extractErrorMessage, type PipelineRuntimeContext } from './context';
import type { EscalationCharacterBrief, EscalationResult } from './escalationTypes';

export async function handleEscalationExhausted<TParsed>(args: {
    ctx: PipelineRuntimeContext;
    tierName: string;
    chunkPrefix: string;
    deviationReasons: string[];
    lastCritique: string;
    lastGenOutput: string;
    lastParsedData: TParsed | null;
    spawnedBriefs: EscalationCharacterBrief[];
    parserFn: ((raw: string) => TParsed) | undefined;
    isAutopilot: boolean;
    retry: () => Promise<EscalationResult<TParsed>>;
}): Promise<EscalationResult<TParsed>> {
    const {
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
        retry
    } = args;
    // All 3 attempts failed.
    console.error(`Escalation failed at ${tierName}. Last deviation reasons:`, deviationReasons);
    const finalAction = isAutopilot
        ? lastParsedData
            ? 'Autopilot: proceeding with last valid draft'
            : tierName === 'Writing Agent'
              ? 'Autopilot: falling back to raw prose draft'
              : 'Autopilot: aborting pipeline with preserved story state'
        : 'Opening Intervention Modal for user decision (Retry, Edit, or Accept)';
    ctx.logPipelineError(
        `${tierName} Escalation Failure (All 3 Attempts Exhausted)${chunkPrefix}`,
        'Agent failed after 3 escalation attempts.',
        `Cumulative deviation reasons:\n${deviationReasons.map((r) => `- ${r}`).join('\n')}\n\nLast Critique:\n${lastCritique || '(None)'}`,
        {
            attempt: 3,
            maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
            tierName,
            actionTaken: finalAction,
            errors: deviationReasons
        }
    );

    if (isAutopilot) {
        if (lastParsedData) {
            ctx.showToast(
                `Autopilot: Proceeding with last valid ${tierName} despite validation warnings.`,
                'warning'
            );
            return { genOutput: lastGenOutput, parsedData: lastParsedData, spawnedBriefs };
        }
        if (tierName === 'Writing Agent') {
            ctx.showToast(
                'Writing Agent failed. Fallback: using last version of prose.',
                'warning'
            );
            const fallbackProse = extractTag(lastGenOutput, 'prose_text') || lastGenOutput;
            return {
                genOutput: lastGenOutput,
                parsedData: { prose: fallbackProse } as unknown as TParsed,
                failed: true,
                critique: lastCritique,
                spawnedBriefs
            };
        }
        ctx.showToast(`Generation failed at ${tierName}. Story state preserved.`, 'error');
        throw new Error(`Generation failed at ${tierName} after max retry attempts.`);
    }

    ctx.showToast(`Verification failed at ${tierName}. Awaiting intervention...`, 'warning');
    return new Promise<EscalationResult<TParsed>>((resolve, reject) => {
        ctx.setInterventionState({
            isOpen: true,
            tierName,
            deviationReasons,
            rawOutput: lastGenOutput || deviationReasons.join('\n'),
            onResolve: async (action, editedText) => {
                ctx.setInterventionState((prev) => ({ ...prev, isOpen: false }));
                if (action === 'accept') {
                    const textToParse = editedText || lastGenOutput;
                    try {
                        const effectiveParser =
                            typeof parserFn === 'function'
                                ? parserFn
                                : (raw: string) => ({ raw, genOutput: raw }) as unknown as TParsed;
                        const resolvedData = effectiveParser(textToParse);
                        ctx.showToast(`Proceeding with selected draft for ${tierName}.`, 'success');
                        resolve({ genOutput: textToParse, parsedData: resolvedData, spawnedBriefs });
                    } catch (err) {
                        ctx.showToast(
                            `Parser failed on edited text: ${extractErrorMessage(err)}`,
                            'error'
                        );
                        reject(err);
                    }
                } else if (action === 'retry') {
                    ctx.showToast(`Restarting generation for ${tierName}...`, 'info');
                    try {
                        resolve(await retry());
                    } catch (err) {
                        reject(err);
                    }
                } else {
                    if (tierName === 'Writing Agent') {
                        ctx.showToast(
                            'Writing Agent failed. Fallback: using last version of prose.',
                            'warning'
                        );
                        const fallbackProse =
                            extractTag(lastGenOutput, 'prose_text') || lastGenOutput;
                        resolve({
                            genOutput: lastGenOutput,
                            parsedData: { prose: fallbackProse } as unknown as TParsed,
                            failed: true,
                            critique: lastCritique,
                            spawnedBriefs
                        });
                        return;
                    }
                    ctx.showToast(
                        `Generation cancelled at ${tierName}. Story state preserved.`,
                        'warning'
                    );
                    reject(new Error(`Generation cancelled at ${tierName}.`));
                }
            }
        });
    });
}
