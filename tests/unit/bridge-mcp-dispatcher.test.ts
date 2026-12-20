import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BRIDGE_PIPELINE_STEPS, createBridgeDispatcher } from '@/services/bridge';
import { makeActions, makeState, setup } from './helpers/bridgeTestFixtures';

beforeEach(() => {
    localStorage.clear();
});

describe('bridge dispatcher: read actions', () => {
    it('getStatus summarises the active story', async () => {
        const { dispatch } = setup();
        expect(await dispatch('getStatus')).toEqual({
            connected: true,
            activeStoryId: 'story_1',
            storyTitle: 'The Salt Clock',
            view: 'dashboard',
            apiProvider: 'gemini',
            devModel: 'gemini-x',
            loading: false,
            loadingStep: '',
            continuousAutopilot: false,
            totalWords: 5,
            sequencesCount: 1,
            chaptersCount: 2,
            timestamp: 1234
        });
    });

    it('getModelConfig reports key presence, never the keys', async () => {
        const { dispatch } = setup();
        const cfg = (await dispatch('getModelConfig')) as Record<string, unknown>;
        expect(cfg.devProvider).toBe('gemini');
        expect(cfg.devModel).toBe('default-gemini');
        expect(cfg.hasGeminiKey).toBe(true);
        expect(cfg.hasOpenRouterKey).toBe(false);
        expect(JSON.stringify(cfg)).not.toContain('"key"');
        expect(cfg).not.toHaveProperty('apiKey');
    });

    it('getActiveStory omits prose unless asked and reads both prose locations', async () => {
        const { dispatch } = setup();
        const lean = (await dispatch('getActiveStory')) as {
            sequences: Array<{ scenes: Array<{ wordCount: number; hasProse: boolean; prose?: string }> }>;
            characters: Array<{ summary: string }>;
            totalWords: number;
        };
        expect(lean.sequences[0].scenes.map((s) => s.wordCount)).toEqual([3, 2]);
        expect(lean.sequences[0].scenes.every((s) => s.prose === undefined)).toBe(true);
        expect(lean.characters[0].summary).toBe('Keeps the light.');
        const full = (await dispatch('getActiveStory', { includeFullProse: true })) as typeof lean;
        expect(full.sequences[0].scenes.map((s) => s.prose)).toEqual(['one two three', 'four five']);
    });

    it('getActiveStory reports a missing story', async () => {
        const { dispatch } = setup({ story: null });
        expect(await dispatch('getActiveStory')).toEqual({ story: null, message: 'No active story loaded.' });
    });

    it('getChapter returns prose, beats and feedback, and validates indexes', async () => {
        const { dispatch } = setup();
        const chapter = (await dispatch('getChapter', { sequenceIndex: 0, sceneIndex: 1 })) as Record<string, unknown>;
        expect(chapter).toMatchObject({
            sequenceNumber: 1,
            sceneNumber: 2,
            sceneTitle: 'Bargain',
            wordCount: 2,
            prose: 'four five',
            beats: ['beat'],
            feedback: ['tighten'],
            characterIds: ['C1']
        });
        await expect(dispatch('getChapter', { sequenceIndex: 4 })).rejects.toThrow(
            'Sequence 4 not found in active story.'
        );
        await expect(dispatch('getChapter', { sequenceIndex: 0, sceneIndex: 9 })).rejects.toThrow(
            'Scene 9 in sequence 0 not found.'
        );
    });

    it('getLogs returns the newest entries', async () => {
        const { dispatch } = setup();
        expect(await dispatch('getLogs', { limit: 2 })).toEqual({ count: 2, logs: [{ n: 2 }, { n: 3 }] });
        expect(((await dispatch('getLogs')) as { count: number }).count).toBe(3);
    });

    it('getPipelineStatus mirrors loading state', async () => {
        const { dispatch } = setup({ loading: true, loadingStep: 'Writing', continuousAutopilot: true });
        expect(await dispatch('getPipelineStatus')).toEqual({
            loading: true,
            loadingStep: 'Writing',
            continuousAutopilot: true,
            activeStoryId: 'story_1',
            storyTitle: 'The Salt Clock'
        });
    });
});

describe('bridge dispatcher: validation and errors', () => {
    it('rejects unknown actions', async () => {
        const { dispatch } = setup();
        await expect(dispatch('nope')).rejects.toThrow("Unrecognized bridge action: 'nope'");
    });

    it('tolerates null params (WebSocket messages may omit them)', async () => {
        const { dispatch } = setup();
        await expect(dispatch('getLogs', null)).resolves.toMatchObject({ count: 3 });
    });

    it('validates setModelConfig', async () => {
        const { dispatch, actions } = setup();
        await expect(dispatch('setModelConfig', {})).rejects.toThrow("Missing 'provider' in setModelConfig.");
        await expect(dispatch('setModelConfig', { provider: 'acme' })).rejects.toThrow(
            "Invalid provider 'acme'. Must be one of: gemini, openrouter, nanogpt, anthropic, koboldcpp, basalt, codex, claude"
        );
        expect(actions.setApiProvider).not.toHaveBeenCalled();
    });

    it('validates startNewStory, switchStory, injectFeedback and pipeline steps', async () => {
        const { dispatch } = setup();
        await expect(dispatch('startNewStory', { concept: '   ' })).rejects.toThrow(
            "Missing 'concept' parameter for startNewStory."
        );
        await expect(dispatch('switchStory', {})).rejects.toThrow("Missing 'storyId' to switch.");
        await expect(dispatch('switchStory', { storyId: 'ghost' })).rejects.toThrow(
            "Story with ID 'ghost' not found in library."
        );
        await expect(dispatch('injectFeedback', {})).rejects.toThrow("Missing 'feedback' text.");
        await expect(dispatch('triggerPipelineStep', { action: 'beats' })).rejects.toThrow(
            "Unknown pipeline step action: 'beats'"
        );
    });

    it('fails library actions clearly when the story store is unavailable', async () => {
        const dispatch = createBridgeDispatcher({
            getState: () => makeState(),
            getActions: () => makeActions(),
            getStoryStore: () => null
        });
        await expect(dispatch('listStories')).rejects.toThrow('StoryStore persistence is unavailable.');
        await expect(dispatch('switchStory', { storyId: 'x' })).rejects.toThrow(
            'StoryStore persistence is unavailable.'
        );
    });
});

describe('bridge dispatcher: write actions', () => {
    it('setModelConfig role=all sets the dev tier, provider model, key and persists them', async () => {
        const { dispatch, actions } = setup();
        const result = await dispatch('setModelConfig', { provider: 'openrouter', model: 'm1', apiKey: 'sk' });
        expect(result).toEqual({
            success: true,
            provider: 'openrouter',
            model: 'm1',
            role: 'all',
            message: 'Successfully set openrouter as all provider.'
        });
        expect(actions.setApiProvider).toHaveBeenCalledWith('openrouter');
        expect(actions.setDevProvider).toHaveBeenCalledWith('openrouter');
        expect(actions.setDevModel).toHaveBeenCalledWith('m1');
        expect(actions.setOpenRouterModel).toHaveBeenCalledWith('m1');
        expect(actions.setOpenRouterKey).toHaveBeenCalledWith('sk');
        expect(actions.setReviewProvider).not.toHaveBeenCalled();
        expect(localStorage.getItem('ellipsisprose_api_provider')).toContain('openrouter');
        expect(localStorage.getItem('ellipsisprose_openrouter_key')).toContain('sk');
        expect(actions.showToast).toHaveBeenCalledWith(
            'API configuration updated: OPENROUTER (m1) for ALL',
            'success'
        );
    });

    it('setModelConfig role=review/prose leaves the primary provider alone', async () => {
        const { dispatch, actions } = setup();
        await dispatch('setModelConfig', { provider: 'koboldcpp', role: 'review', baseUrl: 'http://k' });
        await dispatch('setModelConfig', { provider: 'codex', role: 'prose', model: 'c1' });
        expect(actions.setApiProvider).not.toHaveBeenCalled();
        expect(actions.setReviewProvider).toHaveBeenCalledWith('koboldcpp');
        expect(actions.setReviewModel).not.toHaveBeenCalled();
        expect(actions.setKoboldUrl).toHaveBeenCalledWith('http://k');
        expect(actions.setProseProvider).toHaveBeenCalledWith('codex');
        expect(actions.setProseModel).toHaveBeenCalledWith('c1');
        expect(actions.setCodexModel).toHaveBeenCalledWith('c1');
    });

    it('setModelConfig selects the Claude Code bridge with its own model and URL', async () => {
        const { dispatch, actions } = setup();
        await dispatch('setModelConfig', { provider: 'claude', model: 'opus', baseUrl: 'http://c:5011' });
        expect(actions.setApiProvider).toHaveBeenCalledWith('claude');
        expect(actions.setClaudeModel).toHaveBeenCalledWith('opus');
        expect(actions.setClaudeUrl).toHaveBeenCalledWith('http://c:5011');
        expect(actions.setCodexModel).not.toHaveBeenCalled();
        expect(actions.setCodexUrl).not.toHaveBeenCalled();
        expect(localStorage.getItem('ellipsisprose_claude_model')).toBe('opus');
        expect(localStorage.getItem('ellipsisprose_claude_url')).toBe('http://c:5011');
    });

    it('setModelConfig falls back to the provider default model in its reply', async () => {
        const { dispatch } = setup();
        expect(await dispatch('setModelConfig', { provider: 'nanogpt' })).toMatchObject({ model: 'default-nanogpt' });
    });

    it('startNewStory without autoStart only prepares the Setup form', async () => {
        const { dispatch, actions } = setup();
        const result = await dispatch('startNewStory', { concept: '  A heist.  ', autoStart: false });
        expect(result).toMatchObject({ success: true, status: 'ready', title: 'Untitled Novel', autoStart: false });
        expect(actions.setInputConcept).toHaveBeenCalledWith('A heist.');
        expect(actions.setInputTitle).toHaveBeenCalledWith('Untitled Novel');
        expect(actions.setInputAuthorNote).toHaveBeenCalledWith('');
        expect(actions.clearImportedLore).toHaveBeenCalled();
        expect(actions.setView).toHaveBeenCalledWith('setup');
        expect(actions.initStory).not.toHaveBeenCalled();
    });

    it('startNewStory with autoStart starts generation with the callback from AFTER the form update', async () => {
        // Regression: the app's initStory reads the Setup form from render state. Calling the
        // initStory captured before the setters ran started generation with an empty concept,
        // which silently did nothing.
        const state = makeState();
        const staleInit = vi.fn(async () => undefined);
        const freshInit = vi.fn(async () => undefined);
        let current = makeActions({ initStory: staleInit });
        const dispatch = createBridgeDispatcher({
            getState: () => state,
            getActions: () => current,
            getStoryStore: () => null,
            setupSettleMs: 5
        });
        const pending = dispatch('startNewStory', { title: 'T', concept: 'C', isAutopilot: true });
        current = makeActions({ initStory: freshInit }); // the re-render that follows the setters
        expect(await pending).toMatchObject({ status: 'started', title: 'T', isAutopilot: true });
        expect(staleInit).not.toHaveBeenCalled();
        expect(freshInit).toHaveBeenCalledWith(true, { fromSetup: true });
    });

    it('startNewStory does not reject when generation fails later', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { dispatch } = setup({}, { initStory: vi.fn(async () => Promise.reject(new Error('boom'))) });
        await expect(dispatch('startNewStory', { concept: 'C' })).resolves.toMatchObject({ status: 'started' });
        await Promise.resolve();
        expect(errorSpy).toHaveBeenCalled();
        errorSpy.mockRestore();
    });

    it('listStories trims concepts and falls back to embedded data', async () => {
        const { dispatch } = setup();
        const result = (await dispatch('listStories')) as {
            count: number;
            stories: Array<{ id: string; title: string; concept: string; wordCount: number }>;
        };
        expect(result.count).toBe(2);
        expect(result.stories[0].concept).toHaveLength(200);
        expect(result.stories[1]).toMatchObject({ id: 'story_2', title: 'From Data', wordCount: 3 });
    });

    it('switchStory loads, normalises and activates the story', async () => {
        const { dispatch, actions } = setup();
        const result = await dispatch('switchStory', { storyId: 'story_2' });
        expect(result).toMatchObject({ success: true, storyId: 'story_2', title: 'Second' });
        expect(actions.setActiveStoryId).toHaveBeenCalledWith('story_2');
        const next = vi.mocked(actions.setStory).mock.calls[0][0];
        expect(next).toMatchObject({
            id: 'story_2',
            title: 'Second',
            relationships: {},
            graph_edges: [],
            secret_vault: []
        });
        expect((next as { continuity_ledger?: unknown }).continuity_ledger).toBeUndefined();
        expect((next as { memory?: { version: number } }).memory?.version).toBe(1);
        expect(actions.setView).toHaveBeenCalledWith('dashboard');
    });

    it('triggerPipelineStep routes every supported step', async () => {
        const { dispatch, actions, state } = setup();
        expect(await dispatch('triggerPipelineStep', { action: 'step' })).toEqual({
            success: true,
            action: 'step',
            hasMore: true
        });
        expect(await dispatch('triggerPipelineStep', { action: 'autopilot_toggle' })).toEqual({
            success: true,
            continuousAutopilot: true
        });
        expect(actions.toggleContinuousAutopilot).toHaveBeenCalledTimes(1);
        await dispatch('triggerPipelineStep', { action: 'story_arc' });
        await dispatch('triggerPipelineStep', { action: 'acts_sequences' });
        await dispatch('triggerPipelineStep', { action: 'sequences' });
        await dispatch('triggerPipelineStep', { action: 'scenes', sequenceIndex: 2 });
        await dispatch('triggerPipelineStep', { action: 'prose', sequenceIndex: 1, sceneIndex: 3 });
        expect(actions.generateStoryArc).toHaveBeenCalledWith(state.story, false);
        expect(actions.generateActsAndSequences).toHaveBeenCalledWith(state.story, false);
        expect(actions.generateSequences).toHaveBeenCalledWith(state.story, false);
        expect(actions.generateScenes).toHaveBeenCalledWith(2, state.story, false);
        expect(actions.writeSceneProse).toHaveBeenCalledWith(1, 3);
    });

    it('accepts every advertised pipeline step', async () => {
        const { dispatch } = setup();
        for (const step of BRIDGE_PIPELINE_STEPS) {
            await expect(dispatch('triggerPipelineStep', { action: step })).resolves.toMatchObject({ success: true });
        }
    });

    it('injectFeedback acknowledges with a toast', async () => {
        const { dispatch, actions } = setup();
        expect(await dispatch('injectFeedback', { feedback: 'More dread.' })).toEqual({
            success: true,
            message: 'Feedback acknowledged by EllipsisProse.'
        });
        expect(actions.showToast).toHaveBeenCalledWith('Directive received from Antigravity: "More dread...."', 'info');
    });
});
