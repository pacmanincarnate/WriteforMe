/**
 * @module pipeline/aiDispatchTypes
 * Shared contracts for the AI dispatch orchestrator: request, settings, and
 * callback shapes plus the prompt-log entry cap.
 */

import { LOG_AND_PROMPT_LIMITS } from '@/config';
import type { LlmChatMessage, ProviderModelSettings, ThinkingBudgetSettings } from '@/services/llm';
import type { PromptLogEntry } from '@/types';

export const PROMPT_LOG_CAP = LOG_AND_PROMPT_LIMITS.promptLogCap;

export interface AiDispatchSettings {
    modelSettings: ProviderModelSettings;
    thinkingSettings: ThinkingBudgetSettings;
    apiKey?: string;
    openRouterKey?: string;
    nanoGptKey?: string;
    anthropicKey?: string;
    koboldUrl?: string;
    basaltUrl?: string;
    codexUrl?: string;
    claudeUrl?: string;
    openRouterMaxTokens?: number;
    apiTimeout?: number;
    activeStory?: { id?: string; writing_mode?: string } | null;
}

export interface AiDispatchCallbacks {
    setCurrentPipelineStep?: (stepId: number) => void;
    setPromptLog?: (updater: (prev: PromptLogEntry[]) => PromptLogEntry[]) => void;
    showToast?: (
        message: string,
        variant?: 'success' | 'error' | 'info' | 'warning',
        options?: { goTo?: string }
    ) => void;
    logPipelineDelay?: (stageName: string, durationMs: number, reason: string) => void;
    sleepFn?: (ms: number) => Promise<void>;
}

export interface AiDispatchRequest {
    prompt: string;
    systemPrompt?: string;
    isJson?: boolean;
    logName?: string;
    modelRoleOrSize?: string;
    /** Optional explicit sampling temperature override (used for deterministic extraction). */
    temperature?: number;
    /** Optional multi-turn conversation messages so local servers reuse KV prefixes across turns. */
    messages?: LlmChatMessage[];
}
