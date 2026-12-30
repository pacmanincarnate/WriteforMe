/**
 * @module views/areas/SettingsAreaView
 * Phase 7b: the settings view branch (218 props), lifted verbatim out of
 * src/App.tsx. Pure props forwarding from the domain composer results plus
 * the MCP bridge state; no stores are read and no globals are published here.
 */

import { handOff } from '@/compat/shellBoundary';
import type { UseAudioDomainResult, UseGenerationStatusResult, UseMcpBridgeResult, UseOrchestrationDomainResult, UsePipelineDomainResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { SettingsView } from '../settings/SettingsView';

export interface SettingsAreaViewProps {
    storyDomain: UseStoryDomainResult;
    pipelineDomain: UsePipelineDomainResult;
    shellDomain: UseShellDomainResult;
    audioDomain: UseAudioDomainResult;
    orchestrationDomain: UseOrchestrationDomainResult;
    generation: UseGenerationStatusResult;
    mcpBridge: UseMcpBridgeResult;
}

export function SettingsAreaView(props: SettingsAreaViewProps) {
    const {
        comfyCfg, comfyClip, comfyLora, comfyLoraStrength, comfyOptions, comfyRefreshId, comfySampler,
        comfyScheduler, comfyStatus, comfySteps, comfyTimeoutSec, comfyUnet, comfyUrl, comfyVae,
        customImageStyles, customModes, editingModeId, geminiImageModelsList, handleCancelEditCustomMode,
        handleDeleteCustomMode, handleSaveCustomMode, handleStartEditCustomMode, imageApiKey, imageModel,
        imageProvider, isFetchingImageModels, newModeContext, newModeIcon, newModeId, newModePrompt,
        imageStyleDraft, openRouterImageModelsList, setComfyCfg, setComfyClip, setComfyLora,
        setComfyLoraStrength, setComfySampler, setComfyScheduler, setComfySteps, setComfyTimeoutSec,
        setComfyUnet, setComfyUrl, setComfyVae, setCustomImageStyles, setImageApiKey, setImageModel,
        setImageProvider, setIsIconPickerOpen, setNewModeContext, setNewModeId, setNewModePrompt,
        setImageStyleDraft, setStory, story
    } = props.storyDomain;
    const {
        anthropicKey, anthropicModel, apiKey, apiTimeout, basaltModel, basaltModelsList, basaltStatus,
        basaltUrl, claudeModel, claudeModelsList, claudeStatus,
        claudeUrl, codexEmbeddingStatus, codexModel, codexModelsList, codexStatus, codexUrl, deleteModel,
        devModel, devProvider, embeddingProvider, enableAudioDramaDirectionPass,
        enableEditorialHarnessAutopilot, enableReview, enableStylePolish, fetchGeminiImageModels,
        fetchOpenRouterImageModels, geminiModel, getEffectiveModelConfig, handleCatalogRefresh,
        isModelDropdownOpen, isProseModelDropdownOpen, isReviewModelDropdownOpen, isSearchingModels,
        isSearchingProseModels, isSearchingReviewModels, koboldError, koboldLoadedModel, koboldModel,
        koboldStatus, koboldUrl, modelSearchQuery, nanoGptKey, nanoGptModel, openRouterKey,
        openRouterMaxTokens, openRouterModel, proseModel, proseModelSearchQuery, proseProvider,
        proseSearchResults, refreshBasaltModels, refreshClaudeModels, refreshCodexModels, refreshComfyInfo, reviewModel,
        reviewModelSearchQuery, reviewProvider, reviewSearchResults, saveModel, savedModels, searchResults,
        setAnthropicKey, setAnthropicModel, setApiKey, setApiProvider, setApiTimeout, setBasaltModel,
        setBasaltUrl, setClaudeModel,
        setClaudeUrl, setCodexModel, setCodexUrl, setDevModel, setDevProvider, setEmbeddingProvider,
        setEnableAudioDramaDirectionPass, setEnableEditorialHarnessAutopilot, setEnableReview,
        setEnableStylePolish, enableThinkingAct, enableThinkingScene, enableThinkingWriting, setEnableThinkingAct, setEnableThinkingScene, setEnableThinkingWriting,
        setGeminiModel, setIsModelDropdownOpen, setIsProseModelDropdownOpen, setIsReviewModelDropdownOpen,
        setKoboldModel, setKoboldUrl, setModelSearchQuery, setNanoGptKey, setNanoGptModel, setOpenRouterKey,
        setOpenRouterMaxTokens, setOpenRouterModel, setProseModel, setProseModelSearchQuery,
        setProseProvider, setReviewModel, setReviewModelSearchQuery, setReviewProvider, setThinkingBudgetAct,
        setThinkingBudgetScene, setThinkingBudgetStoryArc, setThinkingBudgetWriting, thinkingBudgetAct,
        thinkingBudgetScene, thinkingBudgetStoryArc, thinkingBudgetWriting
    } = props.pipelineDomain;
    const {
        bannedPhrases, enableNarrativeLenses,
        handleAddSlopCategoryItem, handleExportSlopJson, handleImportSlopJson,
        handleRemoveSlopCategoryItem, handleResetSlopConfig, handleSetSlopCategorySeverity,
        requestConfirm, setEnableNarrativeLenses,
        setSettingsTab, setSlopConfig,
        settingsTab, showToast, slopConfig,
        view
    } = props.shellDomain;
    const {
        audioDramaSettings, auditioningTarget, availableSceneAudioMap, handleEditCharacterReferenceText, handleEditCharacterSeed,
        handleEditCharacterVoiceProfile, handleEditNarratorReferenceText, handleEditNarratorSeed,
        handleEditNarratorVoiceProfile, handleSetVoiceSeed,
        handleResetAllVoiceAndAudioCaches, handleResetCharacterReferenceText,
        handleResetNarratorReferenceText, stopAllAudioPlayback, testAuditionCharacterVoice,
        updateAudioDramaSetting
    } = props.audioDomain;
    const { handleDeleteStory, handleExport, handleResetStoryStage } = props.orchestrationDomain;
    const { loading } = props.generation;
    const { enableMcpBridge, isMcpConnected, setEnableMcpBridge, setMcpRetryTrigger } = props.mcpBridge;

    return (
        <SettingsView
            view={view}
            settingsTab={settingsTab}
            setSettingsTab={setSettingsTab}
            devProvider={devProvider}
            setDevProvider={setDevProvider}
            setApiProvider={setApiProvider}
            devModel={devModel}
            setDevModel={setDevModel}
            apiKey={apiKey}
            setApiKey={setApiKey}
            geminiModel={geminiModel}
            setGeminiModel={setGeminiModel}
            openRouterKey={openRouterKey}
            setOpenRouterKey={setOpenRouterKey}
            openRouterModel={openRouterModel}
            setOpenRouterModel={setOpenRouterModel}
            openRouterMaxTokens={openRouterMaxTokens}
            setOpenRouterMaxTokens={setOpenRouterMaxTokens}
            nanoGptKey={nanoGptKey}
            setNanoGptKey={setNanoGptKey}
            nanoGptModel={nanoGptModel}
            setNanoGptModel={setNanoGptModel}
            anthropicKey={anthropicKey}
            setAnthropicKey={setAnthropicKey}
            anthropicModel={anthropicModel}
            setAnthropicModel={setAnthropicModel}
            koboldUrl={koboldUrl}
            setKoboldUrl={setKoboldUrl}
            koboldModel={koboldModel}
            setKoboldModel={setKoboldModel}
            koboldStatus={koboldStatus}
            koboldError={koboldError}
            koboldLoadedModel={koboldLoadedModel}
            codexUrl={codexUrl}
            setCodexUrl={setCodexUrl}
            codexModel={codexModel}
            setCodexModel={setCodexModel}
            codexModelsList={codexModelsList}
            codexStatus={codexStatus}
            codexEmbeddingStatus={codexEmbeddingStatus}
            refreshCodexModels={refreshCodexModels}
            claudeUrl={claudeUrl}
            setClaudeUrl={setClaudeUrl}
            claudeModel={claudeModel}
            setClaudeModel={setClaudeModel}
            claudeModelsList={claudeModelsList}
            claudeStatus={claudeStatus}
            refreshClaudeModels={refreshClaudeModels}
            basaltUrl={basaltUrl}
            setBasaltUrl={setBasaltUrl}
            basaltModel={basaltModel}
            setBasaltModel={setBasaltModel}
            basaltModelsList={basaltModelsList}
            basaltStatus={basaltStatus}
            refreshBasaltModels={refreshBasaltModels}
            savedModels={savedModels}
            saveModel={saveModel}
            deleteModel={deleteModel}
            modelSearchQuery={modelSearchQuery}
            setModelSearchQuery={setModelSearchQuery}
            isSearchingModels={isSearchingModels}
            searchResults={handOff(searchResults)}
            isModelDropdownOpen={isModelDropdownOpen}
            setIsModelDropdownOpen={setIsModelDropdownOpen}
            getEffectiveModelConfig={getEffectiveModelConfig}
            reviewProvider={reviewProvider}
            setReviewProvider={setReviewProvider}
            reviewModel={reviewModel}
            setReviewModel={setReviewModel}
            reviewModelSearchQuery={reviewModelSearchQuery}
            setReviewModelSearchQuery={setReviewModelSearchQuery}
            isSearchingReviewModels={isSearchingReviewModels}
            reviewSearchResults={handOff(reviewSearchResults)}
            isReviewModelDropdownOpen={isReviewModelDropdownOpen}
            setIsReviewModelDropdownOpen={setIsReviewModelDropdownOpen}
            proseProvider={proseProvider}
            setProseProvider={setProseProvider}
            proseModel={proseModel}
            setProseModel={setProseModel}
            proseModelSearchQuery={proseModelSearchQuery}
            setProseModelSearchQuery={setProseModelSearchQuery}
            isSearchingProseModels={isSearchingProseModels}
            proseSearchResults={handOff(proseSearchResults)}
            isProseModelDropdownOpen={isProseModelDropdownOpen}
            setIsProseModelDropdownOpen={setIsProseModelDropdownOpen}
            handleCatalogRefresh={handleCatalogRefresh}
            embeddingProvider={embeddingProvider}
            setEmbeddingProvider={setEmbeddingProvider}
            apiTimeout={apiTimeout}
            setApiTimeout={setApiTimeout}
            imageProvider={imageProvider}
            setImageProvider={setImageProvider}
            imageModel={imageModel}
            setImageModel={setImageModel}
            imageApiKey={imageApiKey}
            setImageApiKey={setImageApiKey}
            geminiImageModelsList={geminiImageModelsList}
            fetchGeminiImageModels={handOff(fetchGeminiImageModels)}
            openRouterImageModelsList={openRouterImageModelsList}
            fetchOpenRouterImageModels={fetchOpenRouterImageModels}
            isFetchingImageModels={isFetchingImageModels}
            comfyUrl={comfyUrl}
            setComfyUrl={setComfyUrl}
            comfyRefreshId={comfyRefreshId}
            comfyStatus={comfyStatus}
            comfyOptions={comfyOptions}
            refreshComfyInfo={refreshComfyInfo}
            comfyUnet={comfyUnet}
            setComfyUnet={setComfyUnet}
            comfyClip={comfyClip}
            setComfyClip={setComfyClip}
            comfyVae={comfyVae}
            setComfyVae={setComfyVae}
            comfyLora={comfyLora}
            setComfyLora={setComfyLora}
            comfySampler={comfySampler}
            setComfySampler={setComfySampler}
            comfyScheduler={comfyScheduler}
            setComfyScheduler={setComfyScheduler}
            comfyLoraStrength={comfyLoraStrength}
            setComfyLoraStrength={setComfyLoraStrength}
            comfySteps={comfySteps}
            setComfySteps={setComfySteps}
            comfyCfg={comfyCfg}
            setComfyCfg={setComfyCfg}
            comfyTimeoutSec={comfyTimeoutSec}
            setComfyTimeoutSec={setComfyTimeoutSec}
            enableMcpBridge={enableMcpBridge}
            setEnableMcpBridge={setEnableMcpBridge}
            isMcpConnected={isMcpConnected}
            setMcpRetryTrigger={setMcpRetryTrigger}
            enableReview={enableReview}
            setEnableReview={setEnableReview}
            enableStylePolish={enableStylePolish}
            setEnableStylePolish={setEnableStylePolish}
            enableAudioDramaDirectionPass={enableAudioDramaDirectionPass}
            setEnableAudioDramaDirectionPass={setEnableAudioDramaDirectionPass}
            enableEditorialHarnessAutopilot={enableEditorialHarnessAutopilot}
            setEnableEditorialHarnessAutopilot={setEnableEditorialHarnessAutopilot}
            thinkingBudgetStoryArc={thinkingBudgetStoryArc}
            setThinkingBudgetStoryArc={setThinkingBudgetStoryArc}
            thinkingBudgetAct={thinkingBudgetAct}
            setThinkingBudgetAct={setThinkingBudgetAct}
            enableThinkingAct={enableThinkingAct}
            setEnableThinkingAct={setEnableThinkingAct}
            thinkingBudgetScene={thinkingBudgetScene}
            setThinkingBudgetScene={setThinkingBudgetScene}
            enableThinkingScene={enableThinkingScene}
            setEnableThinkingScene={setEnableThinkingScene}
            thinkingBudgetWriting={thinkingBudgetWriting}
            setThinkingBudgetWriting={setThinkingBudgetWriting}
            enableThinkingWriting={enableThinkingWriting}
            setEnableThinkingWriting={setEnableThinkingWriting}
            enableNarrativeLenses={enableNarrativeLenses}
            setEnableNarrativeLenses={setEnableNarrativeLenses}
            customModes={handOff(customModes)}
            editingModeId={editingModeId}
            newModeId={newModeId}
            setNewModeId={setNewModeId}
            newModeContext={newModeContext}
            setNewModeContext={setNewModeContext}
            newModeIcon={newModeIcon}
            newModePrompt={newModePrompt}
            setNewModePrompt={setNewModePrompt}
            setIsIconPickerOpen={setIsIconPickerOpen}
            handleStartEditCustomMode={handOff(handleStartEditCustomMode)}
            handleDeleteCustomMode={handleDeleteCustomMode}
            handleSaveCustomMode={handleSaveCustomMode}
            handleCancelEditCustomMode={handleCancelEditCustomMode}
            slopConfig={slopConfig}
            setSlopConfig={setSlopConfig}
            bannedPhrases={bannedPhrases}
            handleSetSlopCategorySeverity={handleSetSlopCategorySeverity}
            handleAddSlopCategoryItem={handleAddSlopCategoryItem}
            handleRemoveSlopCategoryItem={handleRemoveSlopCategoryItem}
            handleImportSlopJson={handleImportSlopJson}
            handleExportSlopJson={handleExportSlopJson}
            handleResetSlopConfig={handleResetSlopConfig}
            requestConfirm={requestConfirm}
            story={story}
            setStory={setStory}
            audioDramaSettings={audioDramaSettings}
            updateAudioDramaSetting={updateAudioDramaSetting}
            auditioningTarget={auditioningTarget}
            stopAllAudioPlayback={stopAllAudioPlayback}
            testAuditionCharacterVoice={testAuditionCharacterVoice}
            handleResetAllVoiceAndAudioCaches={handleResetAllVoiceAndAudioCaches}
            handleEditNarratorSeed={handleEditNarratorSeed}
            handleEditNarratorVoiceProfile={handleEditNarratorVoiceProfile}
            handleEditNarratorReferenceText={handleEditNarratorReferenceText}
            handleResetNarratorReferenceText={handleResetNarratorReferenceText}
            handleEditCharacterSeed={handleEditCharacterSeed}
            handleSetVoiceSeed={handleSetVoiceSeed}
            handleEditCharacterVoiceProfile={handleEditCharacterVoiceProfile}
            handleEditCharacterReferenceText={handleEditCharacterReferenceText}
            handleResetCharacterReferenceText={handleResetCharacterReferenceText}
            customImageStyles={customImageStyles}
            setCustomImageStyles={setCustomImageStyles}
            imageStyleDraft={imageStyleDraft}
            setImageStyleDraft={setImageStyleDraft}
            availableSceneAudioMap={availableSceneAudioMap}
            loading={loading}
            handleExport={handleExport}
            handleResetStoryStage={handOff(handleResetStoryStage)}
            handleDeleteStory={handleDeleteStory}
            showToast={showToast}
        />
    );
}
