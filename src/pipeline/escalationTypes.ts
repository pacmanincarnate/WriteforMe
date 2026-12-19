/**
 * @module pipeline/escalationTypes
 * Shared types for the escalation pipeline modules.
 */

import type { ReviewIssueItem } from '@/domain/validation';

export interface EscalationCharacterBrief {
    id?: string;
    name?: string;
    role?: string;
    core_flaw?: string;
    core_desire?: string;
    vocal_cadence?: string;
}

export interface EscalationParams<TParsed = Record<string, unknown>> {
    tierName: string;
    generatorPromptFn: () => string;
    systemPrompt: string;
    reviewerSystemPrompt?: string | null;
    reviewerPromptFn?: ((genOutput: string) => string) | null;
    surgicalContextFn?: (() => string) | null;
    parserFn?: (raw: string) => TParsed;
    validateFn?: (data: TParsed) => { valid: boolean; errors?: string[] };
    /**
     * Optional extra gate, run after structural validation passes. Returned strings are fed
     * back as revision reasons and the tier is regenerated, like a structural failure.
     * The final attempt is never blocked, so a stubborn gate cannot stall the pipeline.
     */
    gateFn?: ((genOutput: string, parsedData: TParsed) => Promise<string[]> | string[]) | null;
    modelSize?: string;
    spawningContext?: string;
    parentTierFailFn?: ((reasons: string[]) => void) | null;
    activeActNum?: number;
    activeChapNum?: number;
    activeSceneNum?: number;
    isAutopilot?: boolean;
    context?: Record<string, unknown> | null;
    chunkContext?: string;
    initialGenOutput?: string;
}

export interface EscalationResult<TParsed = Record<string, unknown>> {
    genOutput: string;
    parsedData: TParsed;
    spawnedBriefs: EscalationCharacterBrief[];
    failed?: boolean;
    critique?: string;
}

export interface EscalationHistoryEntry {
    attempt: number;
    reasons: string[];
    critique: string;
}

/** Outcome of a surgical inner loop: either the tier accepted a patched draft, or the passes were exhausted. */
export type SurgicalLoopOutcome<TParsed> =
    | { accepted: true; genOutput: string; parsedData: TParsed }
    | {
          accepted: false;
          innerIssues: ReviewIssueItem[];
          innerCritique: string;
          lastGenOutput: string;
          lastParsedData: TParsed | null;
      };
