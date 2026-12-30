/**
 * @module pipeline/escalationLog
 * What the Author's Log says about one try of a step: which check it was, what it found and what
 * was done about it. Every check on a try reports here, so they all read alike. A try says nothing
 * else: the header names what is running, and a notice in between would only be in the way.
 */

import { RETRY_LIMITS } from '@/config';
import type { PipelineRuntimeContext } from './context';

const MAX_TRIES = RETRY_LIMITS.escalationMaxAttempts;

export interface TryOf {
    ctx: PipelineRuntimeContext;
    tierName: string;
    attempt: number;
    chunkPrefix?: string;
    /** Which round of repairs on this try, 1 or 2. */
    pass?: number;
}

export interface TryLog {
    passed: (check: string, what: string) => void;
    failed: (check: string, findings: string[], next?: string, critique?: string) => void;
    /** The step itself broke down, rather than a check saying no. */
    broke: (check: string, reason: string, rawOutput?: string) => void;
    /** What follows once this try is given up. */
    nextTry: string;
}

export function tryLog({ ctx, tierName, attempt, chunkPrefix = '', pass }: TryOf): TryLog {
    const nameOf = (check: string): string =>
        `${tierName} ${check} (${pass ? `Pass ${pass}/2, ` : ''}Attempt ${attempt}/${MAX_TRIES})${chunkPrefix}`;
    const meta = { attempt, maxAttempts: MAX_TRIES, tierName };
    const nextTry = attempt < MAX_TRIES ? 'It was written again with these notes.' : 'That was the last try.';
    return {
        nextTry,
        passed: (check, what) => ctx.logPipelineValidation(nameOf(check), true, what, null, meta),
        failed: (check, findings, next = nextTry, critique) =>
            ctx.logPipelineValidation(nameOf(check), false, findings, null, {
                ...meta,
                actionTaken: next,
                errors: findings,
                errorDetails: critique
            }),
        broke: (check, reason, rawOutput) =>
            ctx.logPipelineError(nameOf(check), reason, null, {
                ...meta,
                actionTaken: nextTry,
                rawOutputSnippet: rawOutput ? rawOutput.slice(0, 500) : null
            })
    };
}
