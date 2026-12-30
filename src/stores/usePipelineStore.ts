/**
 * @module stores/usePipelineStore
 * Zustand store for autonomous novel generation state, step progress, verbose pipeline logs,
 * Directive Planner state, and Tier 6.0 Editorial Harness execution progress.
 */

import { create } from 'zustand';
import { mapLogNameToStepId } from '@/config';
import { capLog } from '@/domain/story/logCap';

export const STORE_PROMPT_LOG_CAP = 250;

export interface PipelineLogEntry extends Record<string, unknown> {
    id: number | string;
    timestamp: string;
    isoTimestamp?: string;
    function: string;
    stepId?: number | null;
    status?: string;
    validationSummary?: string;
    prompt?: string;
    systemPrompt?: string;
}

export interface PipelineLogMeta {
    tierName?: string;
    summary?: string;
    systemPrompt?: string;
    formattedPrompt?: string;
    modelUsed?: string;
    provider?: string;
    attempt?: number;
    maxAttempts?: number;
    actionTaken?: string | null;
    errors?: unknown[];
    errorDetails?: string | null;
    type?: string;
    durationSec?: string | number | null;
    rawOutputSnippet?: string | null;
    [key: string]: unknown;
}

export interface PipelineStoreState {
    loading: boolean;
    loadingStep: string;
    currentPipelineStep: number | null;
    activePipelineWork: Record<string, unknown> | null;
    promptLog: PipelineLogEntry[];
    /** Story ID that the current in-memory `promptLog` belongs to (guards against cross-story saves). */
    promptLogStoryId: string | null;
    logFilter: string;
    continuousAutopilot: boolean;
    isPlanningDirective: boolean;
    isExecutingDirective: boolean;
    directivePlan: Record<string, unknown> | null;
    directivePlanHistory: Array<Record<string, unknown>>;
    directiveExecutionLogs: Array<Record<string, unknown>>;
    directiveProgress: number;
    isRunningEditorialHarness: boolean;
}

export interface PipelineStoreActions {
    setLoading: (nextOrUpdater: boolean | ((prev: boolean) => boolean)) => void;
    setLoadingStep: (nextOrUpdater: string | ((prev: string) => string)) => void;
    setCurrentPipelineStep: (
        nextOrUpdater: (number | null) | ((prev: number | null) => number | null)
    ) => void;
    setActivePipelineWork: (work: Record<string, unknown> | null) => void;
    setPromptLog: (
        nextOrUpdater: PipelineLogEntry[] | ((prev: PipelineLogEntry[]) => PipelineLogEntry[])
    ) => void;
    hydratePromptLog: (storyId: string | null, logs: PipelineLogEntry[]) => void;
    appendPromptLog: (entry: PipelineLogEntry) => void;
    setLogFilter: (filter: string) => void;
    setContinuousAutopilot: (nextOrUpdater: boolean | ((prev: boolean) => boolean)) => void;
    setIsPlanningDirective: (planning: boolean) => void;
    setIsExecutingDirective: (executing: boolean) => void;
    setDirectivePlan: (
        nextOrUpdater:
            | (Record<string, unknown> | null)
            | ((prev: Record<string, unknown> | null) => Record<string, unknown> | null)
    ) => void;
    setDirectivePlanHistory: (
        nextOrUpdater:
            | Array<Record<string, unknown>>
            | ((prev: Array<Record<string, unknown>>) => Array<Record<string, unknown>>)
    ) => void;
    setDirectiveExecutionLogs: (
        nextOrUpdater:
            | Array<Record<string, unknown>>
            | ((prev: Array<Record<string, unknown>>) => Array<Record<string, unknown>>)
    ) => void;
    setDirectiveProgress: (progress: number) => void;
    setIsRunningEditorialHarness: (running: boolean) => void;
    logPipelineDelay: (stageName: string, durationMs: number, reason?: string) => void;
    logPipelineValidation: (
        stageName: string,
        isPassed: boolean,
        details: string | string[],
        durationSec?: string | number | null,
        meta?: PipelineLogMeta
    ) => void;
    logPipelineError: (
        stageName: string,
        errorMsg: string,
        errorDetails?: string | null,
        meta?: PipelineLogMeta
    ) => void;
    logAudioDramaPipelineStageStart: (
        stageKey: string,
        stageTitle: string,
        details?: unknown,
        meta?: PipelineLogMeta
    ) => void;
    logAudioDramaPipelineStageComplete: (
        stageKey: string,
        stageTitle: string,
        details?: unknown,
        meta?: PipelineLogMeta
    ) => void;
    logAudioDramaPipelineStageError: (
        stageKey: string,
        stageTitle: string,
        error: unknown,
        details?: unknown,
        meta?: PipelineLogMeta
    ) => void;
}

export type PipelineStore = PipelineStoreState & PipelineStoreActions;

function parseAttemptNumbers(
    stageName: string | undefined,
    meta: PipelineLogMeta
): { pipelineAttempt: number | null; pipelineMaxAttempts: number } {
    const attemptMatch = stageName ? stageName.match(/Attempt\s+(\d+)/i) : null;
    const maxMatch = stageName ? stageName.match(/Attempt\s+\d+\/(\d+)/i) : null;
    return {
        pipelineAttempt:
            meta.attempt ?? (attemptMatch ? parseInt(attemptMatch[1], 10) : null),
        pipelineMaxAttempts:
            meta.maxAttempts ?? (maxMatch ? parseInt(maxMatch[1], 10) : 3)
    };
}

export const usePipelineStore = create<PipelineStore>((set, get) => ({
    loading: false,
    loadingStep: '',
    currentPipelineStep: null,
    activePipelineWork: null,
    promptLog: [],
    promptLogStoryId: null,
    logFilter: 'all',
    continuousAutopilot: false,
    isPlanningDirective: false,
    isExecutingDirective: false,
    directivePlan: null,
    directivePlanHistory: [],
    directiveExecutionLogs: [],
    directiveProgress: 0,
    isRunningEditorialHarness: false,

    setLoading: (nextOrUpdater) =>
        set((state) => {
            const loading = typeof nextOrUpdater === 'function' ? nextOrUpdater(state.loading) : nextOrUpdater;
            // A step that has ended is not the one that runs when the next work starts.
            return loading ? { loading } : { loading, currentPipelineStep: null };
        }),

    setLoadingStep: (nextOrUpdater) =>
        set((state) => ({
            loadingStep:
                typeof nextOrUpdater === 'function'
                    ? nextOrUpdater(state.loadingStep)
                    : nextOrUpdater
        })),

    setCurrentPipelineStep: (nextOrUpdater) =>
        set((state) => ({
            currentPipelineStep:
                typeof nextOrUpdater === 'function'
                    ? nextOrUpdater(state.currentPipelineStep)
                    : nextOrUpdater
        })),

    setActivePipelineWork: (work) => set({ activePipelineWork: work }),

    setPromptLog: (nextOrUpdater) =>
        set((state) => ({
            promptLog:
                typeof nextOrUpdater === 'function'
                    ? nextOrUpdater(state.promptLog)
                    : nextOrUpdater
        })),

    hydratePromptLog: (storyId, logs) =>
        set({
            promptLogStoryId: storyId,
            promptLog: Array.isArray(logs) ? capLog(logs, STORE_PROMPT_LOG_CAP) : []
        }),

    appendPromptLog: (entry) =>
        set((state) => ({
            promptLog: capLog([entry, ...state.promptLog], STORE_PROMPT_LOG_CAP)
        })),

    setLogFilter: (filter) => set({ logFilter: filter }),

    setContinuousAutopilot: (nextOrUpdater) =>
        set((state) => ({
            continuousAutopilot:
                typeof nextOrUpdater === 'function'
                    ? nextOrUpdater(state.continuousAutopilot)
                    : nextOrUpdater
        })),

    setIsPlanningDirective: (planning) => set({ isPlanningDirective: planning }),
    setIsExecutingDirective: (executing) => set({ isExecutingDirective: executing }),

    setDirectivePlan: (nextOrUpdater) =>
        set((state) => ({
            directivePlan:
                typeof nextOrUpdater === 'function'
                    ? nextOrUpdater(state.directivePlan)
                    : nextOrUpdater
        })),

    setDirectivePlanHistory: (nextOrUpdater) =>
        set((state) => ({
            directivePlanHistory:
                typeof nextOrUpdater === 'function'
                    ? nextOrUpdater(state.directivePlanHistory)
                    : nextOrUpdater
        })),

    setDirectiveExecutionLogs: (nextOrUpdater) =>
        set((state) => ({
            directiveExecutionLogs:
                typeof nextOrUpdater === 'function'
                    ? nextOrUpdater(state.directiveExecutionLogs)
                    : nextOrUpdater
        })),

    setDirectiveProgress: (progress) => set({ directiveProgress: progress }),
    setIsRunningEditorialHarness: (running) => set({ isRunningEditorialHarness: running }),

    logPipelineDelay: (stageName, durationMs, reason = 'Cooldown delay') => {
        const logId = Date.now() + Math.random();
        const durationSec = (durationMs / 1000).toFixed(2);
        const stepId = mapLogNameToStepId(stageName);
        if (stepId) {
            get().setCurrentPipelineStep(stepId);
        }
        get().appendPromptLog({
            id: logId,
            timestamp: new Date().toLocaleTimeString(),
            isoTimestamp: new Date().toISOString(),
            function: stageName || 'Pause',
            stepId,
            isDelay: true,
            status: 'delay',
            durationSec,
            durationMs: Math.round(durationMs),
            validationSummary: reason
        });
    },

    logPipelineValidation: (stageName, isPassed, details, durationSec = null, meta = {}) => {
        const logId = Date.now() + Math.random();
        const detailText = Array.isArray(details) ? details.join('\n') : String(details || '');
        const stepId = mapLogNameToStepId(stageName || meta.tierName);
        if (stepId) {
            get().setCurrentPipelineStep(stepId);
        }
        const attempts = parseAttemptNumbers(stageName, meta);
        get().appendPromptLog({
            id: logId,
            timestamp: new Date().toLocaleTimeString(),
            isoTimestamp: new Date().toISOString(),
            function: stageName,
            stepId,
            isValidation: true,
            status: isPassed ? 'success' : 'validation_failed',
            durationSec,
            validationSummary: meta.summary || detailText.split('\n')[0],
            prompt: detailText,
            pipelineAttempt: attempts.pipelineAttempt,
            pipelineMaxAttempts: attempts.pipelineMaxAttempts,
            actionTaken: meta.actionTaken || null,
            errors: meta.errors || (isPassed ? [] : Array.isArray(details) ? details : [detailText]),
            errorDetails: meta.errorDetails || (!isPassed ? detailText : null),
            tierName: meta.tierName || null,
            validationType: meta.type || 'validation_gate'
        });
    },

    logPipelineError: (stageName, errorMsg, errorDetails = null, meta = {}) => {
        const logId = Date.now() + Math.random();
        const stepId = mapLogNameToStepId(stageName || meta.tierName);
        if (stepId) {
            get().setCurrentPipelineStep(stepId);
        }
        const attempts = parseAttemptNumbers(stageName, meta);
        get().appendPromptLog({
            id: logId,
            timestamp: new Date().toLocaleTimeString(),
            isoTimestamp: new Date().toISOString(),
            function: stageName,
            stepId,
            isError: true,
            status: 'error',
            durationSec: meta.durationSec || null,
            validationSummary: meta.summary || errorMsg,
            prompt: errorDetails ? `${errorMsg}\n\n${errorDetails}` : errorMsg,
            error: errorMsg,
            errorDetails,
            pipelineAttempt: attempts.pipelineAttempt,
            pipelineMaxAttempts: attempts.pipelineMaxAttempts,
            actionTaken: meta.actionTaken || null,
            errors: meta.errors || [errorMsg],
            tierName: meta.tierName || null,
            rawOutputSnippet: meta.rawOutputSnippet || null
        });
    },

    logAudioDramaPipelineStageStart: (stageKey, stageTitle, details = null, meta = {}) => {
        const logId = Date.now() + Math.random();
        const detailText =
            typeof details === 'object' && details !== null
                ? JSON.stringify(details, null, 2)
                : String(details || '');
        const formattedPrompt =
            typeof meta.formattedPrompt === 'string' && meta.formattedPrompt.trim()
                ? meta.formattedPrompt
                : detailText;
        get().setCurrentPipelineStep(22);
        get().appendPromptLog({
            id: logId,
            timestamp: new Date().toLocaleTimeString(),
            isoTimestamp: new Date().toISOString(),
            function: stageTitle,
            stepId: 22,
            stageKey,
            isAudio: true,
            category: 'audio',
            status: 'running',
            isValidation: false,
            validationSummary: stageTitle,
            prompt: formattedPrompt,
            tierName: 'Tier 7.0: Audio Drama',
            ...(meta.modelUsed ? { modelUsed: meta.modelUsed } : {}),
            ...(meta.provider ? { provider: meta.provider } : {}),
            parameters: (details as Record<string, unknown>) || {},
            meta: meta || {}
        });
    },

    logAudioDramaPipelineStageComplete: (stageKey, stageTitle, details = null, meta = {}) => {
        const logId = Date.now() + Math.random();
        const detailText =
            typeof details === 'object' && details !== null
                ? JSON.stringify(details, null, 2)
                : String(details || '');
        const detailRec =
            typeof details === 'object' && details !== null
                ? (details as Record<string, unknown>)
                : null;
        const durationSec =
            meta.durationSec ||
            detailRec?.durationSec ||
            detailRec?.totalDurationSec ||
            detailRec?.totalExportSec ||
            null;
        get().appendPromptLog({
            id: logId,
            timestamp: new Date().toLocaleTimeString(),
            isoTimestamp: new Date().toISOString(),
            function: stageTitle,
            stepId: 22,
            stageKey,
            isAudio: true,
            category: 'audio',
            status: 'success',
            durationSec,
            isValidation: false,
            validationSummary: stageTitle,
            prompt: detailText,
            tierName: 'Tier 7.0: Audio Drama',
            parameters: (details as Record<string, unknown>) || {},
            meta: meta || {}
        });
    },

    logAudioDramaPipelineStageError: (stageKey, stageTitle, error, details = null, meta = {}) => {
        const logId = Date.now() + Math.random();
        const errorMsg =
            error instanceof Error ? error.message : String(error || 'Unknown TTS Error');
        const detailText =
            typeof details === 'object' && details !== null
                ? JSON.stringify(details, null, 2)
                : String(details || '');
        get().setCurrentPipelineStep(22);
        get().appendPromptLog({
            id: logId,
            timestamp: new Date().toLocaleTimeString(),
            isoTimestamp: new Date().toISOString(),
            function: stageTitle,
            stepId: 22,
            stageKey,
            isAudio: true,
            category: 'audio',
            isError: true,
            status: 'error',
            durationSec: meta.durationSec || null,
            validationSummary: errorMsg,
            prompt: detailText,
            error: errorMsg,
            errorDetails: detailText,
            tierName: 'Tier 7.0: Audio Drama',
            parameters: (details as Record<string, unknown>) || {},
            meta: meta || {}
        });
    }
}));
