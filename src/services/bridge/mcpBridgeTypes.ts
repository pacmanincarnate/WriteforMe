/**
 * @module services/bridge/mcpBridgeTypes
 * Antigravity MCP Bridge contract: action/provider registries and the shared state,
 * actions, and dispatch types used by the dispatcher, window API, and socket client.
 */

import { APP_VERSION, DEFAULT_SERVICE_URLS } from '@/config';
export const BRIDGE_VERSION = APP_VERSION;
export const DEFAULT_MCP_BRIDGE_URL = DEFAULT_SERVICE_URLS.mcpBridge;
export const MCP_BRIDGE_MAX_RETRIES = 3;

export const BRIDGE_PROVIDERS = [
    'gemini',
    'openrouter',
    'nanogpt',
    'anthropic',
    'koboldcpp',
    'basalt',
    'codex',
    'claude'
] as const;
export type BridgeProvider = (typeof BRIDGE_PROVIDERS)[number];

/** Sub-actions accepted by `triggerPipelineStep`. Keep in sync with the enum in `mcp-server/index.mjs`. */
export const BRIDGE_PIPELINE_STEPS = [
    'step',
    'autopilot_toggle',
    'story_arc',
    'acts_sequences',
    'sequences',
    'scenes',
    'prose'
] as const;
export type BridgePipelineStep = (typeof BRIDGE_PIPELINE_STEPS)[number];

export const BRIDGE_ACTIONS = [
    'getStatus',
    'getModelConfig',
    'setModelConfig',
    'startNewStory',
    'getActiveStory',
    'listStories',
    'switchStory',
    'getPipelineStatus',
    'triggerPipelineStep',
    'getChapter',
    'injectFeedback',
    'getLogs'
] as const;
export type BridgeAction = (typeof BRIDGE_ACTIONS)[number];

type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface BridgeScene {
    scene_number?: number | string;
    number?: number | string;
    title?: unknown;
    summary?: unknown;
    conflict?: unknown;
    setting?: unknown;
    characterIds?: unknown[];
    prose?: string;
    [key: string]: unknown;
}

export interface BridgeSequence {
    sequence_number?: number | string;
    number?: number | string;
    title?: unknown;
    parent_act?: unknown;
    act?: unknown;
    dramatic_question?: unknown;
    scenes?: BridgeScene[];
    [key: string]: unknown;
}

export interface BridgeStory {
    title?: string;
    concept?: string;
    writingMode?: string;
    acts?: unknown[];
    characters?: Array<{
        name?: unknown;
        role?: unknown;
        archetype?: unknown;
        summary?: unknown;
        bio?: unknown;
        [key: string]: unknown;
    }>;
    sequences?: BridgeSequence[];
    prose?: Record<string, string>;
    beats?: Record<string, unknown>;
    [key: string]: unknown;
}

/** Read-only snapshot of the app state the bridge reports on. */
export interface BridgeState {
    story: BridgeStory | null | undefined;
    activeStoryId: string | null | undefined;
    apiProvider: string;
    devProvider: string;
    devModel: string;
    reviewProvider: string;
    reviewModel: string;
    proseProvider: string;
    proseModel: string;
    geminiModel: string;
    openRouterModel: string;
    nanoGptModel: string;
    anthropicModel: string;
    koboldModel: string;
    basaltModel: string;
    codexModel: string;
    claudeModel: string;
    apiKey: string;
    openRouterKey: string;
    nanoGptKey: string;
    anthropicKey: string;
    koboldUrl: string;
    basaltUrl: string;
    codexUrl: string;
    claudeUrl: string;
    loading: boolean;
    loadingStep: string;
    continuousAutopilot: boolean;
    view: string;
    inputTitle: string;
    inputConcept: string;
    inputWritingMode: string;
    promptLog: unknown[];
    feedbackLedger: Record<string, unknown> | null | undefined;
}

export interface BridgeStoryStoreRecord {
    id: string;
    title?: string;
    concept?: string;
    wordCount?: number;
    lastModified?: unknown;
    data?: BridgeStory & { lastModified?: unknown };
    [key: string]: unknown;
}

export interface BridgeStoryStore {
    listStories: () => Promise<BridgeStoryStoreRecord[]>;
    loadStory: (id: string) => Promise<(BridgeStory & Record<string, unknown>) | null>;
}

type Setter<T = string> = (value: T) => void;

/** Everything the bridge is allowed to do to the app. */
export interface BridgeActions {
    setApiProvider: Setter;
    setDevProvider: Setter;
    setDevModel: Setter;
    setReviewProvider: Setter;
    setReviewModel: Setter;
    setProseProvider: Setter;
    setProseModel: Setter;
    setGeminiModel: Setter;
    setOpenRouterModel: Setter;
    setNanoGptModel: Setter;
    setAnthropicModel: Setter;
    setKoboldModel: Setter;
    setBasaltModel: Setter;
    setCodexModel: Setter;
    setClaudeModel: Setter;
    setApiKey: Setter;
    setOpenRouterKey: Setter;
    setNanoGptKey: Setter;
    setAnthropicKey: Setter;
    setKoboldUrl: Setter;
    setBasaltUrl: Setter;
    setCodexUrl: Setter;
    setClaudeUrl: Setter;
    setInputTitle: Setter;
    setInputConcept: Setter;
    setInputAuthorNote: Setter;
    setInputWritingMode: Setter;
    setActiveStoryId: Setter;
    setStory: (story: Record<string, unknown>) => void;
    setView: Setter;
    clearImportedLore: () => void;
    showToast: (message: string, variant?: ToastVariant) => void;
    getDefaultModelForProvider: (provider: string) => string;
    initStory: (isAutopilot: boolean, options: { fromSetup: boolean }) => Promise<unknown>;
    runContinuousAutopilotStep: () => Promise<unknown>;
    toggleContinuousAutopilot: () => void;
    generateStoryArc: (story: BridgeStory | null | undefined, isAutopilot: boolean) => Promise<unknown>;
    generateActsAndSequences: (story: BridgeStory | null | undefined, isAutopilot: boolean) => Promise<unknown>;
    generateSequences: (story: BridgeStory | null | undefined, isAutopilot: boolean) => Promise<unknown>;
    generateScenes: (
        sequenceIndex: number,
        story: BridgeStory | null | undefined,
        isAutopilot: boolean
    ) => Promise<unknown>;
    writeSceneProse: (sequenceIndex: number, sceneIndex: number) => Promise<unknown>;
}

export interface BridgeDeps {
    /** Must return the latest state on every call. */
    getState: () => BridgeState;
    /** Must return the latest callbacks on every call (they close over render state). */
    getActions: () => BridgeActions;
    /** Story library. When it resolves to nothing, library actions fail with a clear error. */
    getStoryStore: () => BridgeStoryStore | null | undefined;
    /** Delay between filling the Setup form and starting generation, so the app can re-render. */
    setupSettleMs?: number;
    now?: () => number;
}

export type BridgeParams = Record<string, unknown>;
export type BridgeDispatch = (action: string, params?: BridgeParams | null) => Promise<unknown>;
