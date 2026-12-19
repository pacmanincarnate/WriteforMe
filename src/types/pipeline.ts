export type PipelineStepId = string;

export interface PipelineStep {
    id: PipelineStepId;
    label: string;
    shortLabel?: string;
    tier?: string;
    description?: string;
    [key: string]: unknown;
}

export interface PipelineStepSpec {
    [stepId: string]: {
        label?: string;
        tier?: string;
        phase?: string;
        [key: string]: unknown;
    };
}

export interface ReviewIssue {
    severity: string;
    category: string;
    description: string;
    location?: string;
    fix_suggestion?: string;
    fixSuggestion?: string;
}

export interface ReviewStatus {
    status: 'PASS' | 'FAIL' | string;
    reasons: string[];
    critique: string;
    briefs: Array<Record<string, unknown>>;
    issues: ReviewIssue[];
    isValid: boolean;
}

export interface SurgicalEditReport {
    text: string;
    edits: Array<Record<string, unknown>>;
    applied: Array<Record<string, unknown>>;
    rejected?: Array<Record<string, unknown>>;
    failed: Array<Record<string, unknown>>;
    summary?: string;
}

export type RollbackStage = 'tts' | 'prose' | 'scenes' | 'sequences' | 'acts';

export interface PromptLogErrorRecord {
    attempt: number;
    error: string;
    timestamp: string;
    final?: boolean;
}

export interface PromptLogEntry extends Record<string, unknown> {
    id: number;
    timestamp: string;
    isoTimestamp: string;
    function: string;
    stepId: number | null;
    stepTier: string | null;
    stepTitle: string | null;
    prompt: string;
    systemPrompt: string;
    finalSystemPrompt: string;
    parameters: Record<string, unknown>;
    modelUsed: string;
    modelRole: string;
    modelSize: string;
    provider: string;
    status: 'pending' | 'success' | 'error';
    isError?: boolean;
    attempts: number;
    maxRetries: number;
    pipelineAttempt: number | null;
    pipelineMaxAttempts: number;
    errors: PromptLogErrorRecord[];
    durationSec: string | null;
    durationMs: number | null;
    tokensUsed: number | null;
    promptTokens: number | null;
    cachedTokens: number | null;
    cacheWriteTokens: number | null;
    /** What the call cost in dollars; null for local, free or unpriced models. */
    costUsd: number | null;
    /** True when the provider reported the charge, false when it is tokens times a list price. */
    costExact: boolean;
    routedProvider: string | null;
    responseTokens: number | null;
    thinkingTokens: number | null;
    reasoningTokensUsed: number | null;
    reasoningText: string;
    response: string;
    responseSnippet: string;
    validationSummary: string;
    error?: string;
    lastError?: string;
    errorDetails?: string;
    actionTaken?: string;
}
