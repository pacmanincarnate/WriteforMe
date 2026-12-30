import { useSettingsStore } from '@/stores';
import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DEFAULT_AUDIO_DRAMA_SETTINGS, type AudioDramaSettings } from '@/config';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import { SettingsView, type SettingsStory } from '@/views';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function renderIntoRoot(element: React.ReactElement): void {
    act(() => {
        root.render(element);
    });
}

function findButton(text: string): HTMLButtonElement {
    const btn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(text)
    );
    if (!btn) {
        throw new Error(`Button containing "${text}" not found`);
    }
    return btn;
}

describe('Phase 5G: SettingsView across all 5 tabs', () => {
    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
        vi.restoreAllMocks();
    });

    it('switches its tabs and drives an action of each', () => {
        const setApiKey = vi.fn();
        const setImageProvider = vi.fn();
        const setEnableReview = vi.fn();
        const setEnableMcpBridge = vi.fn();
        const handleAddSlopCategoryItem = vi.fn();
        const updateAudioDramaSetting = vi.fn();
        const testAuditionCharacterVoice = vi.fn();
        const handleSetVoiceSeed = vi.fn();
        const handleExport = vi.fn();
        const handleDeleteStory = vi.fn();

        const sampleStory: SettingsStory = {
            id: 'story_settings_1',
            title: 'The Salt Observatory',
            cast: [
                {
                    id: 'char_1',
                    name: 'Nora Vale',
                    role: 'Protagonist',
                    vocal_cadence: 'Measured, crisp sea-air alto'
                }
            ]
        };

        const SettingsHarness: React.FC = () => {
            const [tab, setTab] = useState<string>('models');
            const [slopConfig, setSlopConfig] = useState(DEFAULT_SLOP_CONFIG);
            const [story, setStory] = useState<SettingsStory>(sampleStory);
            const comfyRefreshId = useRef<number>(0);

            return (
                <SettingsView
                    view="settings"
                    settingsTab={tab}
                    setSettingsTab={setTab}
                    devProvider="gemini"
                    setDevProvider={vi.fn()}
                    setApiProvider={vi.fn()}
                    devModel="gemini-2.5-pro"
                    setDevModel={vi.fn()}
                    apiKey="AIzaTest"
                    setApiKey={setApiKey}
                    geminiModel="gemini-2.5-pro"
                    setGeminiModel={vi.fn()}
                    openRouterKey=""
                    setOpenRouterKey={vi.fn()}
                    openRouterModel="openai/gpt-4o"
                    setOpenRouterModel={vi.fn()}
                    openRouterMaxTokens={65536}
                    setOpenRouterMaxTokens={vi.fn()}
                    nanoGptKey=""
                    setNanoGptKey={vi.fn()}
                    nanoGptModel=""
                    anthropicKey=""
                    setAnthropicKey={vi.fn()}
                    anthropicModel="claude-opus-5-5"
                    setAnthropicModel={vi.fn()}
                    setNanoGptModel={vi.fn()}
                    koboldUrl="http://localhost:5001"
                    setKoboldUrl={vi.fn()}
                    koboldModel=""
                    setKoboldModel={vi.fn()}
                    koboldStatus="idle"
                    koboldError={null}
                    koboldLoadedModel=""
                    codexUrl="http://localhost:5010"
                    setCodexUrl={vi.fn()}
                    codexModel=""
                    setCodexModel={vi.fn()}
                    codexModelsList={[]}
                    codexStatus={{ online: false }}
                    codexEmbeddingStatus={null}
                    refreshCodexModels={vi.fn()}
                    claudeUrl="http://localhost:5011"
                    setClaudeUrl={vi.fn()}
                    claudeModel="sonnet"
                    setClaudeModel={vi.fn()}
                    claudeModelsList={[]}
                    claudeStatus={{ online: false }}
                    refreshClaudeModels={vi.fn()}
                    basaltUrl="http://localhost:8080"
                    setBasaltUrl={vi.fn()}
                    basaltModel="basalt"
                    setBasaltModel={vi.fn()}
                    basaltModelsList={[]}
                    basaltStatus={{ online: false }}
                    refreshBasaltModels={vi.fn()}
                    savedModels={[]}
                    saveModel={vi.fn()}
                    deleteModel={vi.fn()}
                    modelSearchQuery=""
                    setModelSearchQuery={vi.fn()}
                    isSearchingModels={false}
                    searchResults={[]}
                    isModelDropdownOpen={false}
                    setIsModelDropdownOpen={vi.fn()}
                    getEffectiveModelConfig={() => ({ provider: 'gemini', model: 'gemini-2.5-pro' })}
                    reviewProvider=""
                    setReviewProvider={vi.fn()}
                    reviewModel=""
                    setReviewModel={vi.fn()}
                    reviewModelSearchQuery=""
                    setReviewModelSearchQuery={vi.fn()}
                    isSearchingReviewModels={false}
                    reviewSearchResults={[]}
                    isReviewModelDropdownOpen={false}
                    setIsReviewModelDropdownOpen={vi.fn()}
                    proseProvider=""
                    setProseProvider={vi.fn()}
                    proseModel=""
                    setProseModel={vi.fn()}
                    proseModelSearchQuery=""
                    setProseModelSearchQuery={vi.fn()}
                    isSearchingProseModels={false}
                    proseSearchResults={[]}
                    isProseModelDropdownOpen={false}
                    setIsProseModelDropdownOpen={vi.fn()}
                    handleCatalogRefresh={vi.fn()}
                    embeddingProvider="gemini"
                    setEmbeddingProvider={vi.fn()}
                    apiTimeout={120}
                    setApiTimeout={vi.fn()}
                    imageProvider="gemini"
                    setImageProvider={setImageProvider}
                    imageModel="gemini-3.1-flash-image"
                    setImageModel={vi.fn()}
                    imageApiKey=""
                    setImageApiKey={vi.fn()}
                    geminiImageModelsList={[]}
                    fetchGeminiImageModels={vi.fn()}
                    openRouterImageModelsList={[]}
                    fetchOpenRouterImageModels={vi.fn()}
                    isFetchingImageModels={false}
                    comfyUrl="http://127.0.0.1:8188"
                    setComfyUrl={vi.fn()}
                    comfyRefreshId={comfyRefreshId}
                    comfyStatus={{ online: false, version: '', device: '', error: '' }}
                    comfyOptions={{ unet: [], clip: [], vae: [], lora: [], sampler: [], scheduler: [] }}
                    refreshComfyInfo={vi.fn()}
                    comfyUnet=""
                    setComfyUnet={vi.fn()}
                    comfyClip=""
                    setComfyClip={vi.fn()}
                    comfyVae=""
                    setComfyVae={vi.fn()}
                    comfyLora=""
                    setComfyLora={vi.fn()}
                    comfySampler=""
                    setComfySampler={vi.fn()}
                    comfyScheduler=""
                    setComfyScheduler={vi.fn()}
                    comfyLoraStrength={1}
                    setComfyLoraStrength={vi.fn()}
                    comfySteps={20}
                    setComfySteps={vi.fn()}
                    comfyCfg={1}
                    setComfyCfg={vi.fn()}
                    comfyTimeoutSec={120}
                    setComfyTimeoutSec={vi.fn()}
                    enableMcpBridge={false}
                    setEnableMcpBridge={setEnableMcpBridge}
                    isMcpConnected={false}
                    setMcpRetryTrigger={vi.fn()}
                    enableReview={true}
                    setEnableReview={setEnableReview}
                    enableStylePolish={true}
                    setEnableStylePolish={vi.fn()}
                    enableAudioDramaDirectionPass={true}
                    setEnableAudioDramaDirectionPass={vi.fn()}
                    enableEditorialHarnessAutopilot={false}
                    setEnableEditorialHarnessAutopilot={vi.fn()}
                    thinkingBudgetStoryArc={4096}
                    setThinkingBudgetStoryArc={vi.fn()}
                    thinkingBudgetAct={4096}
                    setThinkingBudgetAct={vi.fn()}
                    enableThinkingAct
                    setEnableThinkingAct={vi.fn()}
                    thinkingBudgetScene={4096}
                    setThinkingBudgetScene={vi.fn()}
                    enableThinkingScene
                    setEnableThinkingScene={vi.fn()}
                    thinkingBudgetWriting={4096}
                    setThinkingBudgetWriting={vi.fn()}
                    enableThinkingWriting
                    setEnableThinkingWriting={vi.fn()}
                    enableNarrativeLenses={true}
                    setEnableNarrativeLenses={vi.fn()}
                    customModes={{}}
                    editingModeId={null}
                    newModeId=""
                    setNewModeId={vi.fn()}
                    newModeContext=""
                    setNewModeContext={vi.fn()}
                    newModeIcon="tag"
                    newModePrompt=""
                    setNewModePrompt={vi.fn()}
                    setIsIconPickerOpen={vi.fn()}
                    handleStartEditCustomMode={vi.fn()}
                    handleDeleteCustomMode={vi.fn()}
                    handleSaveCustomMode={vi.fn()}
                    handleCancelEditCustomMode={vi.fn()}
                    slopConfig={slopConfig}
                    setSlopConfig={setSlopConfig}
                    bannedPhrases={['crimson orb']}
                    handleSetSlopCategorySeverity={vi.fn()}
                    handleAddSlopCategoryItem={handleAddSlopCategoryItem}
                    handleRemoveSlopCategoryItem={vi.fn()}
                    handleImportSlopJson={vi.fn()}
                    handleExportSlopJson={vi.fn()}
                    handleResetSlopConfig={vi.fn()}
                    requestConfirm={vi.fn()}
                    story={story}
                    setStory={setStory}
                    audioDramaSettings={{ ...DEFAULT_AUDIO_DRAMA_SETTINGS, backend: 'hybrid', pipelineTier: 4 } as AudioDramaSettings}
                    updateAudioDramaSetting={updateAudioDramaSetting}
                    auditioningTarget={null}
                    stopAllAudioPlayback={vi.fn()}
                    testAuditionCharacterVoice={testAuditionCharacterVoice}
                    handleResetAllVoiceAndAudioCaches={vi.fn()}
                    handleEditNarratorSeed={vi.fn()}
                    handleEditNarratorVoiceProfile={vi.fn()}
                    handleEditNarratorReferenceText={vi.fn()}
                    handleResetNarratorReferenceText={vi.fn()}
                    handleEditCharacterSeed={vi.fn()}
                    handleSetVoiceSeed={handleSetVoiceSeed}
                    handleEditCharacterVoiceProfile={vi.fn()}
                    handleEditCharacterReferenceText={vi.fn()}
                    handleResetCharacterReferenceText={vi.fn()}
                    customImageStyles={[]}
                    setCustomImageStyles={vi.fn()}
                    imageStyleDraft={null}
                    setImageStyleDraft={vi.fn()}
                    availableSceneAudioMap={{}}
                    loading={false}
                    handleExport={handleExport}
                    handleResetStoryStage={vi.fn()}
                    handleDeleteStory={handleDeleteStory}
                    showToast={vi.fn()}
                />
            );
        };

        renderIntoRoot(<SettingsHarness />);

        // Tab 1: Models
        expect(container.textContent).toContain('Settings');
        expect(container.textContent).toContain('AI service');
        expect(container.textContent).toContain('Search the story by meaning');

        // Tab 2: Writing
        act(() => {
            findButton('Writing').click();
        });
        expect(container.textContent).toContain('Slop audit');
        const reviewChoices = Array.from(
            container.querySelectorAll<HTMLInputElement>('[role="radiogroup"][aria-label="Reviewer"] input')
        );
        expect(reviewChoices.map((choice) => [choice.value, choice.checked])).toEqual([['off', false], ['flag', false], ['fix', true]]);
        act(() => {
            reviewChoices[0].click();
        });
        expect(setEnableReview).toHaveBeenCalledWith(false);

        const mcpToggle = container.querySelector('button[aria-label="Toggle Antigravity MCP bridge"]') as HTMLButtonElement;
        act(() => {
            mcpToggle.click();
        });
        expect(setEnableMcpBridge).toHaveBeenCalledWith(true);

        const ownWord = container.querySelector<HTMLInputElement>('input[aria-label="Add to Your own words"]')!;
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(ownWord, 'gossamer');
            ownWord.dispatchEvent(new Event('input', { bubbles: true }));
        });
        act(() => {
            ownWord.form?.requestSubmit();
        });
        expect(handleAddSlopCategoryItem).toHaveBeenCalledWith('custom_user', 'gossamer');

        // Tab 3: Audio
        act(() => {
            findButton('Audio').click();
        });
        expect(container.textContent).toContain('Drama-3 line by line');
        act(() => {
            container.querySelector<HTMLButtonElement>('[aria-label="Play the voice of Nora Vale"]')!.click();
        });
        expect(testAuditionCharacterVoice).toHaveBeenCalledWith(expect.objectContaining({ name: 'Nora Vale' }));
        act(() => {
            [...container.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')]
                .find((row) => row.textContent?.trim() === 'Nora Vale')!
                .click();
        });
        act(() => {
            findButton('Try another voice').click();
        });
        expect(handleSetVoiceSeed).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'Nora Vale' }),
            expect.any(Number)
        );

        // Tab 5: Appearance
        act(() => {
            findButton('Appearance').click();
        });
        const scheme = (label: string) =>
            [...container.querySelectorAll('[role="radiogroup"] label')]
                .find((el) => el.textContent?.trim() === label)
                ?.querySelector('input') as HTMLInputElement;
        act(() => {
            scheme('Moss').click();
        });
        expect(useSettingsStore.getState().colorScheme).toBe('moss');
        expect(useSettingsStore.getState().theme).toBe('dark');
        expect(document.documentElement.getAttribute('data-scheme')).toBe('moss');
        act(() => {
            scheme('Folio Bianca').click();
        });
        expect(useSettingsStore.getState().theme).toBe('light');
        expect(document.documentElement.style.getPropertyValue('--bg-surface')).toBe('');

        // Tab 6: Data
        act(() => {
            findButton('Data').click();
        });
        act(() => {
            findButton('Export').click();
        });
        expect(handleExport).toHaveBeenCalledTimes(1);
        act(() => {
            findButton('Delete all stories').click();
        });
        expect(handleDeleteStory).toHaveBeenCalledTimes(1);
    });
});
