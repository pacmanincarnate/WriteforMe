import { vi } from 'vitest';
import {
    createBridgeDispatcher,
    type BridgeActions,
    type BridgeState,
    type BridgeStoryStore
} from '@/services/bridge';

const STORY = {
    title: 'The Salt Clock',
    concept: 'A lighthouse keeper sells time.',
    writingMode: 'novel',
    acts: [{ number: 1 }],
    cast: [{ name: 'Mara', role: 'protagonist', archetype: 'keeper', bio: 'Keeps the light.' }],
    sequences: [
        {
            sequence_number: 1,
            title: 'Low Tide',
            parent_act: 1,
            dramatic_question: 'Will she sell?',
            scenes: [
                { scene_number: 1, title: 'Arrival', summary: 'A stranger lands.', prose: 'one two three' },
                { scene_number: 2, title: 'Bargain', summary: 'Terms are set.', characterIds: ['C1'] }
            ]
        }
    ],
    prose: { '1-2': 'four five' },
    beats: { '1-2': ['beat'] }
};

function makeState(overrides: Partial<BridgeState> = {}): BridgeState {
    return {
        story: STORY,
        activeStoryId: 'story_1',
        apiProvider: 'gemini',
        devProvider: '',
        devModel: '',
        reviewProvider: '',
        reviewModel: '',
        proseProvider: '',
        proseModel: '',
        geminiModel: 'gemini-x',
        openRouterModel: 'or-x',
        nanoGptModel: 'nano-x',
        anthropicModel: 'claude-opus-5-5',
        koboldModel: 'kobold-x',
        basaltModel: 'basalt-x',
        codexModel: 'codex-x',
        claudeModel: 'claude-x',
        apiKey: 'key',
        openRouterKey: '',
        nanoGptKey: '',
        anthropicKey: '',
        koboldUrl: 'http://kobold',
        basaltUrl: 'http://basalt',
        codexUrl: 'http://codex',
        claudeUrl: 'http://claude',
        loading: false,
        loadingStep: '',
        continuousAutopilot: false,
        view: 'dashboard',
        inputTitle: '',
        inputConcept: '',
        inputWritingMode: 'novel',
        promptLog: [{ n: 1 }, { n: 2 }, { n: 3 }],
        feedbackLedger: { '1-2': ['tighten'] },
        ...overrides
    };
}

function makeActions(overrides: Partial<BridgeActions> = {}): BridgeActions {
    const names = [
        'setApiProvider', 'setDevProvider', 'setDevModel', 'setReviewProvider', 'setReviewModel',
        'setProseProvider', 'setProseModel', 'setGeminiModel', 'setOpenRouterModel', 'setNanoGptModel',
        'setAnthropicModel', 'setAnthropicKey', 'setKoboldModel', 'setBasaltModel', 'setCodexModel', 'setClaudeModel', 'setApiKey', 'setOpenRouterKey', 'setNanoGptKey',
        'setKoboldUrl', 'setBasaltUrl', 'setCodexUrl', 'setClaudeUrl', 'setInputTitle', 'setInputConcept', 'setInputAuthorNote',
        'setInputWritingMode', 'setActiveStoryId', 'setStory', 'setView', 'clearImportedLore',
        'showToast', 'toggleContinuousAutopilot'
    ] as const;
    const base: Record<string, unknown> = {};
    names.forEach((name) => (base[name] = vi.fn()));
    base.getDefaultModelForProvider = vi.fn((p: string) => `default-${p}`);
    base.initStory = vi.fn(async () => undefined);
    base.runContinuousAutopilotStep = vi.fn(async () => true);
    base.generateStoryArc = vi.fn(async () => undefined);
    base.generateActsAndSequences = vi.fn(async () => undefined);
    base.generateSequences = vi.fn(async () => undefined);
    base.generateScenes = vi.fn(async () => undefined);
    base.writeSceneProse = vi.fn(async () => undefined);
    return { ...(base as unknown as BridgeActions), ...overrides };
}

function makeStore(): BridgeStoryStore {
    return {
        listStories: vi.fn(async () => [
            { id: 'story_1', title: 'The Salt Clock', concept: 'x'.repeat(300), wordCount: 5 },
            { id: 'story_2', data: { title: 'From Data', concept: 'c', sequences: STORY.sequences } }
        ]),
        loadStory: vi.fn(async (id: string) => (id === 'story_2' ? { title: 'Second', sequences: [] } : null))
    };
}

function setup(stateOverrides: Partial<BridgeState> = {}, actionOverrides: Partial<BridgeActions> = {}) {
    const state = makeState(stateOverrides);
    const actions = makeActions(actionOverrides);
    const store = makeStore();
    const dispatch = createBridgeDispatcher({
        getState: () => state,
        getActions: () => actions,
        getStoryStore: () => store,
        setupSettleMs: 0,
        now: () => 1234
    });
    return { state, actions, store, dispatch };
}

export { STORY, makeState, makeActions, makeStore, setup };
