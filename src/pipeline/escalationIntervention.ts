/**
 * @module pipeline/escalationIntervention
 * What happens when no try passed the checks. Autopilot keeps the last version that can be read.
 * Otherwise the author is asked: keep it, write it again, or give it up.
 */

import { RETRY_LIMITS, tierWork } from '@/config';
import { findingsText, withThreadNames, type NamedThread } from '@/domain/story';
import { ModelStopError } from '@/services/llm';
import { extractTag } from '@/utils';
import { asArray, asString, type PipelineRuntimeContext } from './context';
import type { EscalationCharacterBrief, EscalationResult } from './escalationTypes';

/** The threads of the story, to name them where the draft and the findings have their codes. */
const threadsOf = (ctx: PipelineRuntimeContext): NamedThread[] =>
    asArray<Record<string, unknown>>(ctx.getStory()?.threads)
        .map((thread) => ({ id: asString(thread.id), name: asString(thread.name) }))
        .filter(({ id, name }) => id && name);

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
    console.error(`${tierName}: no version passed. Last reasons:`, deviationReasons);
    const work = tierWork(tierName);
    const kept: EscalationResult<TParsed> | null = lastParsedData && {
        genOutput: lastGenOutput,
        parsedData: lastParsedData,
        spawnedBriefs
    };
    const isScene = tierName === 'Writing Agent';
    const threads = threadsOf(ctx);
    const reasonsToRead = deviationReasons.map((reason) => withThreadNames(reason, threads));
    /** The last text of a scene that nobody has said yes to: the scene then says what is wrong with it. */
    const keptScene = (): EscalationResult<TParsed> => ({
        genOutput: lastGenOutput,
        parsedData: {
            prose: extractTag(lastGenOutput, 'prose_text') || lastGenOutput
        } as unknown as TParsed,
        failed: true,
        critique: findingsText(reasonsToRead),
        spawnedBriefs
    });

    ctx.logPipelineValidation(`${tierName} Out of Tries${chunkPrefix}`, false, deviationReasons, null, {
        tierName,
        attempt: RETRY_LIMITS.escalationMaxAttempts,
        maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
        errors: deviationReasons,
        errorDetails: lastCritique,
        actionTaken: !isAutopilot
            ? 'You were asked what to do with the last version.'
            : kept || isScene
              ? 'Autopilot kept the last version.'
              : 'No version could be read, so nothing was kept.'
    });

    if (isAutopilot) {
        if (!kept && !isScene) {
            throw new Error(`No version of ${work} could be read. The Author's Log has the answers.`);
        }
        ctx.showToast(`Kept the last version of ${work}, which did not pass the checks`, 'warning', {
            goTo: 'logs'
        });
        return isScene ? keptScene() : kept!;
    }

    const parse = parserFn ?? ((raw: string) => ({ raw, genOutput: raw }) as unknown as TParsed);
    let lastVersion: TParsed | null = null;
    try {
        lastVersion = parse(lastGenOutput);
        if (isScene && !(lastVersion as { prose?: string }).prose?.trim()) lastVersion = null;
    } catch {
        // The dialog says so, and does not offer to keep it.
    }
    ctx.setLoadingStep('Waiting for your answer');
    return new Promise<EscalationResult<TParsed>>((resolve, reject) => {
        ctx.setInterventionState({
            isOpen: true,
            tierName,
            deviationReasons: reasonsToRead,
            rawOutput: isScene ? lastGenOutput : withThreadNames(lastGenOutput, threads),
            canKeep: Boolean(lastVersion),
            onResolve: (action) => {
                ctx.setInterventionState((prev) => ({ ...prev, isOpen: false }));
                if (action === 'accept' && lastVersion) {
                    resolve({ genOutput: lastGenOutput, parsedData: lastVersion, spawnedBriefs });
                } else if (action === 'retry') {
                    ctx.setLoadingStep('Trying again');
                    retry().then(resolve, reject);
                } else {
                    // The author ended the step, as a press on Stop does.
                    reject(new ModelStopError(`You discarded ${work}.`));
                }
            }
        });
    });
}
