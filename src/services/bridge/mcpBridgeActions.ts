/**
 * @module services/bridge/mcpBridgeActions
 * The MCP Bridge action dispatcher behind `window.EllipsisProseBridge`. React-free: all app
 * state is reached through injected callbacks re-read after every `await`, so long-lived
 * consumers never act on a stale closure.
 */

import { STORAGE_KEYS, TIMEOUTS_MS } from '@/config';
import { countStoryWords, splitOlderCalls } from '@/domain/story';
import { migrateStoryToSequences } from '@/domain/lifecycle';
import { migrateLegacyStoryToUnifiedMemory, type LegacyMigratableStory } from '@/domain/memory';
import { safeLocalStorageSet } from '@/utils';
import { BRIDGE_PROVIDERS } from './mcpBridgeTypes';
import type {
    BridgeDispatch,
    BridgeDeps,
    BridgeParams,
    BridgeScene,
    BridgeSequence,
    BridgeStory
} from './mcpBridgeTypes';
const wordCountOf = (prose: string): number => (prose ? prose.trim().split(/\s+/).length : 0);

const sceneKey = (seq: BridgeSequence, scene: BridgeScene): string =>
    `${seq.sequence_number || seq.number}-${scene.scene_number || scene.number}`;

const sceneProse = (story: BridgeStory, seq: BridgeSequence, scene: BridgeScene): string =>
    scene.prose || (story.prose && story.prose[sceneKey(seq, scene)]) || '';

/**
 * Builds the bridge action dispatcher. Behaviour (result shapes, error messages, toasts and
 * localStorage writes) is the public contract used by `mcp-server/` and the golden suite.
 */
export function createBridgeDispatcher(deps: BridgeDeps): BridgeDispatch {
    const now = deps.now || (() => Date.now());
    const setupSettleMs = deps.setupSettleMs ?? TIMEOUTS_MS.mcpSetupSettle;

    return async function handleBridgeAction(action, rawParams) {
        const params: BridgeParams = rawParams || {};
        const s = deps.getState();
        const a = deps.getActions();

        switch (action) {
            case 'getStatus': {
                return {
                    connected: true,
                    activeStoryId: s.activeStoryId || null,
                    storyTitle: s.story?.title || s.inputTitle || 'Untitled Story',
                    view: s.view,
                    apiProvider: s.apiProvider,
                    devModel: s.devModel || s.geminiModel,
                    loading: s.loading,
                    loadingStep: s.loadingStep,
                    continuousAutopilot: s.continuousAutopilot,
                    totalWords: countStoryWords(s.story),
                    sequencesCount: (s.story?.sequences || []).length,
                    chaptersCount: (s.story?.sequences || []).reduce(
                        (acc, sq) => acc + (sq.scenes || []).length,
                        0
                    ),
                    timestamp: now()
                };
            }

            case 'getModelConfig': {
                return {
                    apiProvider: s.apiProvider,
                    devProvider: s.devProvider || s.apiProvider,
                    devModel: s.devModel || a.getDefaultModelForProvider(s.devProvider || s.apiProvider),
                    reviewProvider: s.reviewProvider || '',
                    reviewModel: s.reviewModel || '',
                    proseProvider: s.proseProvider || '',
                    proseModel: s.proseModel || '',
                    geminiModel: s.geminiModel,
                    openRouterModel: s.openRouterModel,
                    nanoGptModel: s.nanoGptModel,
                    anthropicModel: s.anthropicModel,
                    koboldModel: s.koboldModel,
                    basaltModel: s.basaltModel,
                    codexModel: s.codexModel,
                    claudeModel: s.claudeModel,
                    hasGeminiKey: Boolean(s.apiKey),
                    hasOpenRouterKey: Boolean(s.openRouterKey),
                    hasNanoGptKey: Boolean(s.nanoGptKey),
                    hasAnthropicKey: Boolean(s.anthropicKey),
                    koboldUrl: s.koboldUrl,
                    basaltUrl: s.basaltUrl,
                    codexUrl: s.codexUrl,
                    claudeUrl: s.claudeUrl
                };
            }

            case 'setModelConfig': {
                const provider = params.provider as string | undefined;
                const model = params.model as string | undefined;
                const role = (params.role as string | undefined) ?? 'all';
                const newApiKey = params.apiKey as string | undefined;
                const baseUrl = params.baseUrl as string | undefined;
                if (!provider) throw new Error("Missing 'provider' in setModelConfig.");

                if (!(BRIDGE_PROVIDERS as readonly string[]).includes(provider)) {
                    throw new Error(
                        `Invalid provider '${provider}'. Must be one of: ${BRIDGE_PROVIDERS.join(', ')}`
                    );
                }

                // Apply provider & role logic
                if (role === 'all' || role === 'dev') {
                    a.setApiProvider(provider);
                    safeLocalStorageSet(STORAGE_KEYS.apiProvider, provider);
                    a.setDevProvider(provider);
                    safeLocalStorageSet(STORAGE_KEYS.devProvider, provider);
                    if (model) {
                        a.setDevModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.devModel, model);
                    }
                }
                if (role === 'review') {
                    a.setReviewProvider(provider);
                    safeLocalStorageSet(STORAGE_KEYS.reviewProvider, provider);
                    if (model) {
                        a.setReviewModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.reviewModel, model);
                    }
                }
                if (role === 'prose') {
                    a.setProseProvider(provider);
                    safeLocalStorageSet(STORAGE_KEYS.proseProvider, provider);
                    if (model) {
                        a.setProseModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.proseModel, model);
                    }
                }

                // Provider-specific model defaults
                if (model) {
                    if (provider === 'gemini') {
                        a.setGeminiModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.geminiModel, model);
                    }
                    if (provider === 'openrouter') {
                        a.setOpenRouterModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.openRouterModel, model);
                    }
                    if (provider === 'nanogpt') {
                        a.setNanoGptModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.nanoGptModel, model);
                    }
                    if (provider === 'anthropic') {
                        a.setAnthropicModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.anthropicModel, model);
                    }
                    if (provider === 'koboldcpp') {
                        a.setKoboldModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.koboldModel, model);
                    }
                    if (provider === 'basalt') {
                        a.setBasaltModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.basaltModel, model);
                    }
                    if (provider === 'codex') {
                        a.setCodexModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.codexModel, model);
                    }
                    if (provider === 'claude') {
                        a.setClaudeModel(model);
                        safeLocalStorageSet(STORAGE_KEYS.claudeModel, model);
                    }
                }

                // API keys
                if (newApiKey) {
                    if (provider === 'gemini') {
                        a.setApiKey(newApiKey);
                        safeLocalStorageSet(STORAGE_KEYS.geminiApiKey, newApiKey);
                    }
                    if (provider === 'openrouter') {
                        a.setOpenRouterKey(newApiKey);
                        safeLocalStorageSet(STORAGE_KEYS.openRouterKey, newApiKey);
                    }
                    if (provider === 'nanogpt') {
                        a.setNanoGptKey(newApiKey);
                        safeLocalStorageSet(STORAGE_KEYS.nanoGptKey, newApiKey);
                    }
                    if (provider === 'anthropic') {
                        a.setAnthropicKey(newApiKey);
                        safeLocalStorageSet(STORAGE_KEYS.anthropicKey, newApiKey);
                    }
                }

                // Base URLs
                if (baseUrl) {
                    if (provider === 'koboldcpp') {
                        a.setKoboldUrl(baseUrl);
                        safeLocalStorageSet(STORAGE_KEYS.koboldUrl, baseUrl);
                    }
                    if (provider === 'basalt') {
                        a.setBasaltUrl(baseUrl);
                        safeLocalStorageSet(STORAGE_KEYS.basaltUrl, baseUrl);
                    }
                    if (provider === 'codex') {
                        a.setCodexUrl(baseUrl);
                        safeLocalStorageSet(STORAGE_KEYS.codexUrl, baseUrl);
                    }
                    if (provider === 'claude') {
                        a.setClaudeUrl(baseUrl);
                        safeLocalStorageSet(STORAGE_KEYS.claudeUrl, baseUrl);
                    }
                }

                a.showToast(
                    `Antigravity set the model${model ? ` to ${model}` : ''}`,
                    'success'
                );

                return {
                    success: true,
                    provider,
                    model: model || a.getDefaultModelForProvider(provider),
                    role,
                    message: `Successfully set ${provider} as ${role} provider.`
                };
            }

            case 'startNewStory': {
                const title = (params.title as string | undefined) ?? '';
                const concept = params.concept as string | undefined;
                const writingMode = (params.writingMode as string | undefined) ?? 'novel';
                const autoStart = (params.autoStart as boolean | undefined) ?? true;
                const isAutopilot = (params.isAutopilot as boolean | undefined) ?? false;
                if (!concept || !concept.trim()) {
                    throw new Error("Missing 'concept' parameter for startNewStory.");
                }

                const cleanConcept = concept.trim();
                const cleanTitle = (title && title.trim()) || 'Untitled Novel';

                a.setInputTitle(cleanTitle);
                a.setInputConcept(cleanConcept);
                a.setInputAuthorNote('');
                a.setInputWritingMode(writingMode);
                a.clearImportedLore();
                a.setView('setup');

                if (autoStart) {
                    await new Promise((r) => setTimeout(r, setupSettleMs));
                    // Launch story initialization pipeline. `initStory` reads the Setup form through
                    // render state, so it MUST be the callback from the render that followed the
                    // setters above, not the one captured before the wait.
                    deps
                        .getActions()
                        .initStory(Boolean(isAutopilot), { fromSetup: true })
                        .catch((err: unknown) => {
                            console.error('[Antigravity Bridge] initStory error:', err);
                        });
                    return {
                        success: true,
                        status: 'started',
                        title: cleanTitle,
                        writingMode,
                        autoStart: true,
                        isAutopilot: Boolean(isAutopilot),
                        message: `Initialized and started generation for "${cleanTitle}".`
                    };
                }

                return {
                    success: true,
                    status: 'ready',
                    title: cleanTitle,
                    writingMode,
                    autoStart: false,
                    message: `Prepared story canvas for "${cleanTitle}". Ready for pipeline execution.`
                };
            }

            case 'getActiveStory': {
                const includeFullProse = (params.includeFullProse as boolean | undefined) ?? false;
                const currStory = s.story;
                if (!currStory) {
                    return { story: null, message: 'No active story loaded.' };
                }

                return {
                    id: s.activeStoryId,
                    title: currStory.title || s.inputTitle || 'Untitled Story',
                    concept: currStory.concept || s.inputConcept || '',
                    writingMode: currStory.writingMode || 'novel',
                    acts: currStory.acts || [],
                    characters: (Array.isArray(currStory.cast)
                        ? (currStory.cast as Array<Record<string, unknown>>)
                        : []
                    ).map((c) => ({
                        name: c.name,
                        role: c.role,
                        archetype: c.archetype,
                        summary: c.summary || c.bio || ''
                    })),
                    sequences: (currStory.sequences || []).map((seq) => ({
                        number: seq.sequence_number || seq.number,
                        title: seq.title,
                        act: seq.parent_act || seq.act,
                        dramatic_question: seq.dramatic_question,
                        scenes: (seq.scenes || []).map((sc) => {
                            const prose = sceneProse(currStory, seq, sc);
                            return {
                                number: sc.scene_number || sc.number,
                                title: sc.title,
                                summary: sc.summary,
                                wordCount: wordCountOf(prose),
                                hasProse: Boolean(prose),
                                prose: includeFullProse ? prose : undefined
                            };
                        })
                    })),
                    totalWords: countStoryWords(currStory)
                };
            }

            case 'listStories': {
                const store = deps.getStoryStore();
                if (!store) {
                    throw new Error('StoryStore persistence is unavailable.');
                }
                const rawStories = await store.listStories();
                const list = (rawStories || []).map((item) => ({
                    id: item.id,
                    title: item.title || item.data?.title || 'Untitled',
                    concept: (item.concept || item.data?.concept || '').slice(0, 200),
                    wordCount: item.wordCount || (item.data ? countStoryWords(item.data) : 0),
                    lastModified: item.lastModified || item.data?.lastModified || null
                }));
                return { count: list.length, stories: list };
            }

            case 'switchStory': {
                const storyId = params.storyId as string | undefined;
                if (!storyId) throw new Error("Missing 'storyId' to switch.");
                const store = deps.getStoryStore();
                if (!store) throw new Error('StoryStore persistence is unavailable.');

                const targetData = await store.loadStory(storyId);
                if (!targetData) {
                    throw new Error(`Story with ID '${storyId}' not found in library.`);
                }

                const migrated = migrateStoryToSequences(targetData) as Record<string, unknown>;
                migrateLegacyStoryToUnifiedMemory(migrated as LegacyMigratableStory);
                const after = deps.getActions();
                after.setActiveStoryId(storyId);
                after.setStory({
                    relationships: {},
                    graph_edges: [],
                    ...migrated,
                    secret_vault: Array.isArray(migrated?.secret_vault) ? migrated.secret_vault : [],
                    id: storyId
                });
                after.setView('dashboard');
                after.showToast(`Antigravity opened “${targetData.title || storyId}”`, 'success');

                return {
                    success: true,
                    storyId,
                    title: targetData.title || 'Untitled',
                    message: `Successfully loaded story "${targetData.title || storyId}".`
                };
            }

            case 'getPipelineStatus': {
                return {
                    loading: s.loading,
                    loadingStep: s.loadingStep,
                    continuousAutopilot: s.continuousAutopilot,
                    activeStoryId: s.activeStoryId,
                    storyTitle: s.story?.title || 'Untitled'
                };
            }

            case 'triggerPipelineStep': {
                const subAction = params.action as string | undefined;
                const sequenceIndex = (params.sequenceIndex as number | undefined) ?? 0;
                const sceneIndex = (params.sceneIndex as number | undefined) ?? 0;
                if (subAction === 'step') {
                    const hasMore = await a.runContinuousAutopilotStep();
                    return { success: true, action: 'step', hasMore };
                } else if (subAction === 'autopilot_toggle') {
                    a.toggleContinuousAutopilot();
                    return { success: true, continuousAutopilot: !s.continuousAutopilot };
                } else if (subAction === 'story_arc') {
                    await a.generateStoryArc(s.story, false);
                    return { success: true, action: 'story_arc' };
                } else if (subAction === 'acts_sequences') {
                    await a.generateActsAndSequences(s.story, false);
                    return { success: true, action: 'acts_sequences' };
                } else if (subAction === 'sequences') {
                    await a.generateSequences(s.story, false);
                    return { success: true, action: 'sequences' };
                } else if (subAction === 'scenes') {
                    await a.generateScenes(sequenceIndex, s.story, false);
                    return { success: true, action: 'scenes', sequenceIndex };
                } else if (subAction === 'prose') {
                    await a.writeSceneProse(sequenceIndex, sceneIndex);
                    return { success: true, action: 'prose', sequenceIndex, sceneIndex };
                }
                throw new Error(`Unknown pipeline step action: '${subAction}'`);
            }

            case 'getChapter': {
                const sequenceIndex = (params.sequenceIndex as number | undefined) ?? 0;
                const sceneIndex = (params.sceneIndex as number | undefined) ?? 0;
                const story = s.story;
                const seq = story?.sequences?.[sequenceIndex];
                if (!story || !seq) throw new Error(`Sequence ${sequenceIndex} not found in active story.`);
                const scene = seq.scenes?.[sceneIndex];
                if (!scene) throw new Error(`Scene ${sceneIndex} in sequence ${sequenceIndex} not found.`);

                const sKey = sceneKey(seq, scene);
                const prose = sceneProse(story, seq, scene);
                const beats = story.beats?.[sKey] || [];
                const feedback = s.feedbackLedger?.[sKey] || null;

                return {
                    sequenceNumber: seq.sequence_number || seq.number,
                    sequenceTitle: seq.title,
                    sceneNumber: scene.scene_number || scene.number,
                    sceneTitle: scene.title,
                    summary: scene.summary,
                    conflict: scene.conflict,
                    setting: scene.setting,
                    characterIds: scene.characterIds || [],
                    wordCount: wordCountOf(prose),
                    beats,
                    feedback,
                    prose
                };
            }

            case 'injectFeedback': {
                const feedback = params.feedback as string | undefined;
                if (!feedback) throw new Error("Missing 'feedback' text.");
                a.showToast(`From Antigravity: “${feedback.length > 60 ? `${feedback.slice(0, 60)}…` : feedback}”`, 'info');
                return { success: true, message: 'Feedback acknowledged by EllipsisProse.' };
            }

            case 'getLogs': {
                const limit = (params.limit as number | undefined) ?? 20;
                // Newest first; the last entry can be the sum of older calls, which is not one of them.
                const logs = splitOlderCalls(s.promptLog || []).listed.slice(0, limit);
                return { count: logs.length, logs };
            }

            default:
                throw new Error(`Unrecognized bridge action: '${action}'`);
        }
    };
}
