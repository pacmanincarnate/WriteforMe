import { vi } from 'vitest';
import {
    type CallAiFn,
    type DirectivePlan,
    type PipelineRuntimeContext,
    type PipelineStory
} from '@/pipeline';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';

interface DirectiveTestHarness {
    ctx: PipelineRuntimeContext;
    getStorySnapshot: () => PipelineStory;
    getDirectivePlanSnapshot: () => DirectivePlan | null;
    getUndoSnapshot: () => PipelineStory | null;
    getLogs: () => Array<{ id: number; text: string; status: string }>;
    toasts: Array<{ message: string; variant?: string }>;
    getConfirmCalled: () => boolean;
    getAutopilotFlag: () => boolean;
}

function makeDirectiveTestContext(
    initialStory: PipelineStory,
    callAiImpl: CallAiFn,
    options: {
        directiveInput?: string;
        enableReview?: boolean;
        editorialHarnessAutopilot?: boolean;
    } = {}
): DirectiveTestHarness {
    let storyState: PipelineStory = { ...initialStory };
    let directivePlan: DirectivePlan | null = null;
    let directivePlanHistory: DirectivePlan[] = [];
    let directiveUndoSnapshot: PipelineStory | null = null;
    let isPlanningDirective = false;
    let isExecutingDirective = false;
    let directiveExecutionLogs: Array<{ id: number; text: string; status: string }> = [];
    let ragStatus = 'idle';
    let isRebuildingRag = false;
    let ragRev = 0;
    let feedbackLedger: Record<string, string[]> = {};
    let continuousAutopilot = false;
    const continuousAutopilotRef = { current: true };
    const prefetchCacheRef = {
        current: new Map<string, Promise<PipelineStory | null>>()
    };
    let confirmCalled = false;
    const toasts: Array<{ message: string; variant?: string }> = [];

    const ctx: PipelineRuntimeContext = {
        getStory: () => storyState,
        setStory: (updaterOrValue) => {
            storyState =
                typeof updaterOrValue === 'function'
                    ? updaterOrValue(storyState)
                    : updaterOrValue;
            return storyState;
        },
        getActiveStoryId: () => String(storyState.id || 'story_directive_test'),
        updateStoryById: async (_id, updaterOrPatch) => {
            storyState =
                typeof updaterOrPatch === 'function'
                    ? updaterOrPatch(storyState)
                    : { ...storyState, ...updaterOrPatch };
            return storyState;
        },
        getModelSettings: () => ({ apiProvider: 'gemini' }),
        getEffectiveModelConfig: () => ({
            provider: 'gemini',
            model: 'gemini-2.0-flash',
            isFallback: false
        }),
        getApiProvider: () => 'gemini',
        getEnableReview: () => options.enableReview ?? true,
        getEnableNarrativeLenses: () => true,
        getEnableStylePolish: () => false,
        getEnableAudioDramaDirectionPass: () => false,
        getSlopConfig: () => ({ ...DEFAULT_SLOP_CONFIG, enableSlopAudit: false }),
        getBannedPhrases: () => [],
        getFailedReviewCritiques: () => [],
        getApiCredentials: () => ({ apiKey: '' }),
        getFeedbackLedger: () => feedbackLedger,
        setFeedbackLedger: (updater) => {
            feedbackLedger =
                typeof updater === 'function' ? updater(feedbackLedger) : updater;
        },
        setFailedReviewCritiques: vi.fn(),
        setInterventionState: vi.fn(),
        setLoading: vi.fn(),
        setLoadingStep: vi.fn(),
        setCurrentPipelineStep: vi.fn(),
        setActivePipelineWork: vi.fn(),
        setGeneratingSceneKey: vi.fn(),
        setWorldPrimer: vi.fn(),
        setRagStatus: (s) => {
            ragStatus = s;
        },
        getRagStatus: () => ragStatus,
        setIsRebuildingRag: (b) => {
            isRebuildingRag = b;
        },
        getIsRebuildingRag: () => isRebuildingRag,
        setView: vi.fn(),
        setSelectedSequence: vi.fn(),
        setSelectedScene: vi.fn(),
        showToast: (message, variant) => {
            toasts.push({ message, variant });
        },
        logPipelineValidation: vi.fn(),
        logPipelineError: vi.fn(),
        getVectorStore: () => null,
        getGraphManager: () => null,
        getEmbeddingService: () => null,
        getRagIndexRevision: () => ragRev,
        bumpRagIndexRevision: () => {
            ragRev += 1;
            return ragRev;
        },
        getLoreImportVersion: () => 1,
        retrieveContext: vi.fn(async () => []),
        callAI: callAiImpl,
        getDirectiveInput: () => options.directiveInput ?? 'Tighten tension in Scene 1.1.',
        getDirectivePlan: () => directivePlan,
        setDirectivePlan: (updater) => {
            directivePlan =
                typeof updater === 'function' ? updater(directivePlan) : updater;
        },
        setDirectivePlanHistory: (updater) => {
            directivePlanHistory =
                typeof updater === 'function' ? updater(directivePlanHistory) : updater;
        },
        getIsPlanningDirective: () => isPlanningDirective,
        setIsPlanningDirective: (p) => {
            isPlanningDirective = p;
        },
        setDirectivePlanPhase: vi.fn(),
        getIsExecutingDirective: () => isExecutingDirective,
        setIsExecutingDirective: (e) => {
            isExecutingDirective = e;
        },
        setDirectiveProgress: vi.fn(),
        setDirectiveExecutionLogs: (updater) => {
            directiveExecutionLogs =
                typeof updater === 'function' ? updater(directiveExecutionLogs) : updater;
        },
        setDirectiveUndoSnapshot: (snap) => {
            directiveUndoSnapshot = snap;
        },
        setDirectiveRefinement: vi.fn(),
        setExpandedDirectiveActions: vi.fn(),
        getProtectWrittenProse: () => false,
        getCascadeSceneChanges: () => false,
        getVerifyDirectiveEdits: () => true,
        getEditorialScopeSceneId: () => 'ALL',
        getEditorialUseDeepLLM: () => false,
        getEnableEditorialHarnessAutopilot: () => options.editorialHarnessAutopilot ?? false,
        setIsRunningEditorialHarness: vi.fn(),
        setEditorialHarnessPhase: vi.fn(),
        setEditorialHarnessProgress: vi.fn(),
        getContinuousAutopilot: () => continuousAutopilot,
        setContinuousAutopilot: (r) => {
            continuousAutopilot = r;
        },
        getContinuousAutopilotRef: () => continuousAutopilotRef,
        toggleContinuousAutopilot: () => {
            continuousAutopilot = !continuousAutopilot;
            continuousAutopilotRef.current = continuousAutopilot;
        },
        getPrefetchCacheRef: () => prefetchCacheRef,
        requestConfirm: async (cfg) => {
            confirmCalled = true;
            await cfg.onConfirm?.();
        },
        getSetupDraft: () => ({ inputConcept: String(storyState.concept || '') }),
        getAllNarrativeModes: () => ({}),
        logPipelineDelay: vi.fn(),
        isAutopilotProtectedView: () => false
    };

    return {
        ctx,
        getStorySnapshot: () => storyState,
        getDirectivePlanSnapshot: () => directivePlan,
        getUndoSnapshot: () => directiveUndoSnapshot,
        getLogs: () => directiveExecutionLogs,
        toasts,
        getConfirmCalled: () => confirmCalled,
        getAutopilotFlag: () => continuousAutopilot
    };
}

export { makeDirectiveTestContext };
