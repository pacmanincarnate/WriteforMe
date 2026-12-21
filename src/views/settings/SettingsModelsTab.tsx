/**
 * @module views/settings/SettingsModelsTab
 * Model Options tab (`settingsTab === 'models'`): Primary AI Provider credentials,
 * Master Model search, 3-role multi-model routing, API timeout, and Image Generation settings.
 */

import React from 'react';
import { API_TIMEOUT_BOUNDS, DEFAULT_API_TIMEOUT_SEC } from '@/config';
import { hasMissingCloudEmbeddingKey } from '@/domain/memory';
import type { SettingsModelsTabProps } from './settingsTypes';
import { SettingsModelsImageGen } from './SettingsModelsImageGen';
import { SettingsModelsOtherApiKeys } from './SettingsModelsOtherApiKeys';
import { SettingsModelsPrimaryModel } from './SettingsModelsPrimaryModel';
import { SettingsModelsProviderCredentials } from './SettingsModelsProviderCredentials';
import { SettingsModelsRoleRouting } from './SettingsModelsRoleRouting';
import { SettingsReasoning } from './SettingsReasoning';

export const SettingsModelsTab: React.FC<SettingsModelsTabProps> = ({
    devProvider,
    setDevProvider,
    setApiProvider,
    devModel,
    setDevModel,
    apiKey,
    setApiKey,
    geminiModel,
    setGeminiModel,
    openRouterKey,
    setOpenRouterKey,
    openRouterModel,
    setOpenRouterModel,
    openRouterMaxTokens,
    setOpenRouterMaxTokens,
    nanoGptKey,
    setNanoGptKey,
    nanoGptModel,
    setNanoGptModel,
    anthropicKey,
    setAnthropicKey,
    anthropicModel,
    setAnthropicModel,
    koboldUrl,
    setKoboldUrl,
    koboldModel,
    setKoboldModel,
    koboldStatus,
    koboldError,
    koboldLoadedModel,
    codexUrl,
    setCodexUrl,
    codexModel,
    setCodexModel,
    codexModelsList,
    codexStatus,
    codexEmbeddingStatus,
    refreshCodexModels,
    claudeUrl,
    setClaudeUrl,
    claudeModel,
    setClaudeModel,
    claudeModelsList,
    claudeStatus,
    refreshClaudeModels,
    basaltUrl,
    setBasaltUrl,
    basaltModel,
    setBasaltModel,
    basaltStatus,
    refreshBasaltModels,
    showOtherApiKeys,
    setShowOtherApiKeys,
    savedModels,
    saveModel,
    deleteModel,
    modelSearchQuery,
    setModelSearchQuery,
    isSearchingModels,
    searchResults,
    isModelDropdownOpen,
    setIsModelDropdownOpen,
    showAdvancedModelRouting,
    setShowAdvancedModelRouting,
    getEffectiveModelConfig,
    reviewProvider,
    setReviewProvider,
    reviewModel,
    setReviewModel,
    reviewModelSearchQuery,
    setReviewModelSearchQuery,
    isSearchingReviewModels,
    reviewSearchResults,
    isReviewModelDropdownOpen,
    setIsReviewModelDropdownOpen,
    proseProvider,
    setProseProvider,
    proseModel,
    setProseModel,
    proseModelSearchQuery,
    setProseModelSearchQuery,
    isSearchingProseModels,
    proseSearchResults,
    isProseModelDropdownOpen,
    setIsProseModelDropdownOpen,
    handleCatalogRefresh,
    embeddingProvider,
    setEmbeddingProvider,
    apiTimeout,
    setApiTimeout,
    imageProvider,
    setImageProvider,
    imageModel,
    setImageModel,
    imageApiKey,
    setImageApiKey,
    geminiImageModelsList,
    fetchGeminiImageModels,
    openRouterImageModelsList,
    fetchOpenRouterImageModels,
    isFetchingImageModels,
    comfyUrl,
    setComfyUrl,
    comfyRefreshId,
    comfyStatus,
    comfyOptions,
    refreshComfyInfo,
    comfyUnet,
    setComfyUnet,
    comfyClip,
    setComfyClip,
    comfyVae,
    setComfyVae,
    comfyLora,
    setComfyLora,
    comfySampler,
    setComfySampler,
    comfyScheduler,
    setComfyScheduler,
    comfyLoraStrength,
    setComfyLoraStrength,
    comfySteps,
    setComfySteps,
    comfyCfg,
    setComfyCfg,
    comfyTimeoutSec,
    setComfyTimeoutSec,
    setSettingsTab,
    ...reasoning
}) => {
    const effRevProv = reviewProvider || devProvider || 'gemini';
    const effPrsProv = proseProvider || devProvider || 'gemini';

    /** The Codex and Claude Code bridges share one model picker; this is what differs between them. */
    const cliBridgeFor = (provider: string) =>
        provider === 'claude'
            ? {
                  name: 'Claude Code Bridge',
                  cli: 'Claude Code',
                  model: claudeModel,
                  setModel: setClaudeModel,
                  models: claudeModelsList,
                  status: claudeStatus
              }
            : {
                  name: 'Codex Bridge',
                  cli: 'Codex CLI',
                  model: codexModel,
                  setModel: setCodexModel,
                  models: codexModelsList,
                  status: codexStatus
              };
    const devBridge = cliBridgeFor(devProvider);
    const revBridge = cliBridgeFor(effRevProv);
    const prsBridge = cliBridgeFor(effPrsProv);
    const hasMissingEmbeddingKey = hasMissingCloudEmbeddingKey(embeddingProvider, {
        apiKey,
        openRouterKey,
        nanoGptKey
    });

    return (
        <div className="bg-surface p-6 md:p-8 rounded-2xl border border-edge space-y-6 shadow-sm animate-fade-in">
            {/* Step 1: Choose AI Provider & Active Credentials */}
            <div className="space-y-4">
                <SettingsModelsProviderCredentials
                    devProvider={devProvider}
                    setDevProvider={setDevProvider}
                    setApiProvider={setApiProvider}
                    setDevModel={setDevModel}
                    apiKey={apiKey}
                    setApiKey={setApiKey}
                    openRouterKey={openRouterKey}
                    setOpenRouterKey={setOpenRouterKey}
                    openRouterMaxTokens={openRouterMaxTokens}
                    setOpenRouterMaxTokens={setOpenRouterMaxTokens}
                    nanoGptKey={nanoGptKey}
                    setNanoGptKey={setNanoGptKey}
                    anthropicKey={anthropicKey}
                    setAnthropicKey={setAnthropicKey}
                    anthropicModel={anthropicModel}
                    koboldUrl={koboldUrl}
                    setKoboldUrl={setKoboldUrl}
                    koboldModel={koboldModel}
                    setKoboldModel={setKoboldModel}
                    koboldLoadedModel={koboldLoadedModel}
                    codexUrl={codexUrl}
                    setCodexUrl={setCodexUrl}
                    codexStatus={codexStatus}
                    codexEmbeddingStatus={codexEmbeddingStatus}
                    refreshCodexModels={refreshCodexModels}
                    claudeUrl={claudeUrl}
                    setClaudeUrl={setClaudeUrl}
                    claudeModel={claudeModel}
                    claudeStatus={claudeStatus}
                    refreshClaudeModels={refreshClaudeModels}
                    basaltUrl={basaltUrl}
                    setBasaltUrl={setBasaltUrl}
                    basaltModel={basaltModel}
                    basaltStatus={basaltStatus}
                    refreshBasaltModels={refreshBasaltModels}
                />

                {/* Expandable Other Provider Keys Disclosure */}
                <SettingsModelsOtherApiKeys
                    devProvider={devProvider}
                    apiKey={apiKey}
                    setApiKey={setApiKey}
                    openRouterKey={openRouterKey}
                    setOpenRouterKey={setOpenRouterKey}
                    nanoGptKey={nanoGptKey}
                    setNanoGptKey={setNanoGptKey}
                    anthropicKey={anthropicKey}
                    setAnthropicKey={setAnthropicKey}
                    koboldUrl={koboldUrl}
                    setKoboldUrl={setKoboldUrl}
                    basaltUrl={basaltUrl}
                    setBasaltUrl={setBasaltUrl}
                    codexUrl={codexUrl}
                    setCodexUrl={setCodexUrl}
                    claudeUrl={claudeUrl}
                    setClaudeUrl={setClaudeUrl}
                    showOtherApiKeys={showOtherApiKeys}
                    setShowOtherApiKeys={setShowOtherApiKeys}
                />
            </div>

            {/* Step 2: Primary AI Model Selection */}
            <SettingsModelsPrimaryModel
                devProvider={devProvider}
                devModel={devModel}
                setDevModel={setDevModel}
                geminiModel={geminiModel}
                setGeminiModel={setGeminiModel}
                openRouterModel={openRouterModel}
                setOpenRouterModel={setOpenRouterModel}
                nanoGptModel={nanoGptModel}
                setNanoGptModel={setNanoGptModel}
                anthropicModel={anthropicModel}
                setAnthropicModel={setAnthropicModel}
                koboldModel={koboldModel}
                setKoboldModel={setKoboldModel}
                basaltModel={basaltModel}
                setBasaltModel={setBasaltModel}
                koboldStatus={koboldStatus}
                koboldError={koboldError}
                koboldLoadedModel={koboldLoadedModel}
                savedModels={savedModels}
                saveModel={saveModel}
                deleteModel={deleteModel}
                modelSearchQuery={modelSearchQuery}
                setModelSearchQuery={setModelSearchQuery}
                isSearchingModels={isSearchingModels}
                searchResults={searchResults}
                isModelDropdownOpen={isModelDropdownOpen}
                setIsModelDropdownOpen={setIsModelDropdownOpen}
                handleCatalogRefresh={handleCatalogRefresh}
                devBridge={devBridge}
            />

            <SettingsReasoning {...reasoning} />

            {/* Step 3: Multi-Model Pipeline Routing (Expandable Disclosure) */}
            <SettingsModelsRoleRouting
                koboldUrl={koboldUrl}
                koboldModel={koboldModel}
                koboldStatus={koboldStatus}
                koboldError={koboldError}
                koboldLoadedModel={koboldLoadedModel}
                savedModels={savedModels}
                saveModel={saveModel}
                deleteModel={deleteModel}
                showAdvancedModelRouting={showAdvancedModelRouting}
                setShowAdvancedModelRouting={setShowAdvancedModelRouting}
                reviewProvider={reviewProvider}
                setReviewProvider={setReviewProvider}
                reviewModel={reviewModel}
                setReviewModel={setReviewModel}
                reviewModelSearchQuery={reviewModelSearchQuery}
                setReviewModelSearchQuery={setReviewModelSearchQuery}
                isSearchingReviewModels={isSearchingReviewModels}
                reviewSearchResults={reviewSearchResults}
                isReviewModelDropdownOpen={isReviewModelDropdownOpen}
                setIsReviewModelDropdownOpen={setIsReviewModelDropdownOpen}
                proseProvider={proseProvider}
                setProseProvider={setProseProvider}
                proseModel={proseModel}
                setProseModel={setProseModel}
                proseModelSearchQuery={proseModelSearchQuery}
                setProseModelSearchQuery={setProseModelSearchQuery}
                isSearchingProseModels={isSearchingProseModels}
                proseSearchResults={proseSearchResults}
                isProseModelDropdownOpen={isProseModelDropdownOpen}
                setIsProseModelDropdownOpen={setIsProseModelDropdownOpen}
                handleCatalogRefresh={handleCatalogRefresh}
                embeddingProvider={embeddingProvider}
                setEmbeddingProvider={setEmbeddingProvider}
                hasMissingEmbeddingKey={hasMissingEmbeddingKey}
                getEffectiveModelConfig={getEffectiveModelConfig}
                effRevProv={effRevProv}
                effPrsProv={effPrsProv}
                revBridge={revBridge}
                prsBridge={prsBridge}
            />

            {/* API Request Timeout Setting */}
            <div className="pt-5 border-t border-edge-strong space-y-2">
                <label className="block text-xs font-bold text-ink-700 uppercase tracking-wider font-mono">
                    API Request Timeout
                </label>
                <p className="text-xs text-ink-500 mb-2">
                    The maximum time to wait for a model response (or idle gap between streamed tokens/thinking) before cleanly terminating a stalled request.
                </p>
                <div className="flex items-center gap-3">
                    <div className="flex-1">
                        <input
                            type="number"
                            value={apiTimeout}
                            onChange={(e) =>
                                setApiTimeout(
                                    Math.max(
                                        API_TIMEOUT_BOUNDS.min,
                                        Math.min(
                                            API_TIMEOUT_BOUNDS.max,
                                            parseInt(e.target.value, 10) || DEFAULT_API_TIMEOUT_SEC
                                        )
                                    )
                                )
                            }
                            className="w-full bg-inset border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                            placeholder={String(DEFAULT_API_TIMEOUT_SEC)}
                            min={API_TIMEOUT_BOUNDS.min}
                            max={API_TIMEOUT_BOUNDS.max}
                        />
                    </div>
                    <span className="text-xs text-ink-500 font-semibold font-mono">
                        Seconds (Default: {DEFAULT_API_TIMEOUT_SEC})
                    </span>
                </div>
            </div>

            {/* Image Generation Settings */}
            <SettingsModelsImageGen
                imageProvider={imageProvider}
                setImageProvider={setImageProvider}
                imageModel={imageModel}
                setImageModel={setImageModel}
                imageApiKey={imageApiKey}
                setImageApiKey={setImageApiKey}
                geminiImageModelsList={geminiImageModelsList}
                fetchGeminiImageModels={fetchGeminiImageModels}
                openRouterImageModelsList={openRouterImageModelsList}
                fetchOpenRouterImageModels={fetchOpenRouterImageModels}
                isFetchingImageModels={isFetchingImageModels}
                comfyUrl={comfyUrl}
                setComfyUrl={setComfyUrl}
                comfyRefreshId={comfyRefreshId}
                comfyStatus={comfyStatus}
                comfyOptions={comfyOptions}
                refreshComfyInfo={refreshComfyInfo}
                setSettingsTab={setSettingsTab}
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
            />
        </div>
    );
};
