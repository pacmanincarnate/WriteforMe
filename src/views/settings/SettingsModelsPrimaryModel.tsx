/**
 * @module views/settings/SettingsModelsPrimaryModel
 * Step 2: primary AI model selection with per-provider search and catalog refresh.
 */

import { UniversalModelSearch } from '@/components';
import { isCliBridgeProvider } from '@/types';
import type { SettingsCliBridge, SettingsModelsTabProps } from './settingsTypes';

type SettingsModelsPrimaryModelProps = Pick<
    SettingsModelsTabProps,
    | 'devProvider'
    | 'devModel'
    | 'setDevModel'
    | 'geminiModel'
    | 'setGeminiModel'
    | 'openRouterModel'
    | 'setOpenRouterModel'
    | 'nanoGptModel'
    | 'setNanoGptModel'
    | 'anthropicModel'
    | 'setAnthropicModel'
    | 'koboldModel'
    | 'setKoboldModel'
    | 'basaltModel'
    | 'setBasaltModel'
    | 'koboldStatus'
    | 'koboldError'
    | 'koboldLoadedModel'
    | 'savedModels'
    | 'saveModel'
    | 'deleteModel'
    | 'modelSearchQuery'
    | 'setModelSearchQuery'
    | 'isSearchingModels'
    | 'searchResults'
    | 'isModelDropdownOpen'
    | 'setIsModelDropdownOpen'
    | 'handleCatalogRefresh'
> & {
    devBridge: SettingsCliBridge;
};

export function SettingsModelsPrimaryModel({
    devProvider,
    devModel,
    setDevModel,
    geminiModel,
    setGeminiModel,
    openRouterModel,
    setOpenRouterModel,
    nanoGptModel,
    setNanoGptModel,
    anthropicModel,
    setAnthropicModel,
    koboldModel,
    setKoboldModel,
    basaltModel,
    setBasaltModel,
    koboldStatus,
    koboldError,
    koboldLoadedModel,
    savedModels,
    saveModel,
    deleteModel,
    modelSearchQuery,
    setModelSearchQuery,
    isSearchingModels,
    searchResults,
    isModelDropdownOpen,
    setIsModelDropdownOpen,
    handleCatalogRefresh,
    devBridge,
}: SettingsModelsPrimaryModelProps) {
    return (
            <div className="pt-5 border-t border-edge-strong space-y-4">
                <div>
                    <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-ink-900 font-serif tracking-tight">
                            2. Primary AI Model
                        </h3>
                    </div>
                    <p className="text-xs text-ink-500 mt-1">
                        Powers story concept, character creation, act architecture, sequence outlines, scene blueprints,
                        and manuscript prose.
                    </p>
                </div>

                {/* Primary Model Card */}
                <div className="p-4 rounded-xl border border-edge-strong bg-surface space-y-3 shadow-2xs">
                    {!isCliBridgeProvider(devProvider) ? (
                        <UniversalModelSearch
                            label="Primary Model Selection"
                            apiProvider={devProvider}
                            activeModel={
                                devModel ||
                                (devProvider === 'gemini'
                                    ? geminiModel
                                    : devProvider === 'openrouter'
                                      ? openRouterModel
                                      : devProvider === 'nanogpt'
                                        ? nanoGptModel
                                        : devProvider === 'anthropic'
                                          ? anthropicModel
                                        : devProvider === 'koboldcpp'
                                          ? koboldModel
                                          : devProvider === 'basalt'
                                            ? basaltModel
                                            : '')
                            }
                            onSelectModel={(id) => {
                                setDevModel(id);
                                if (devProvider === 'gemini') setGeminiModel(id);
                                else if (devProvider === 'openrouter') setOpenRouterModel(id);
                                else if (devProvider === 'nanogpt') setNanoGptModel(id);
                                else if (devProvider === 'anthropic') setAnthropicModel(id);
                                else if (devProvider === 'koboldcpp') setKoboldModel(id);
                                else if (devProvider === 'basalt') setBasaltModel(id);
                            }}
                            savedModels={savedModels}
                            onSaveModel={(id) => saveModel(id)}
                            onDeleteModel={(id) => deleteModel(id)}
                            searchQuery={modelSearchQuery}
                            setSearchQuery={setModelSearchQuery}
                            isSearching={isSearchingModels}
                            searchResults={searchResults}
                            isDropdownOpen={isModelDropdownOpen}
                            setIsDropdownOpen={setIsModelDropdownOpen}
                            koboldStatus={koboldStatus}
                            koboldError={koboldError}
                            koboldLoadedModel={koboldLoadedModel}
                            onRefreshCatalog={() => handleCatalogRefresh(devProvider)}
                        />
                    ) : (
                        <div className="space-y-2">
                            <label
                                htmlFor={`${devProvider}-dev-model`}
                                className="block text-xs font-bold uppercase tracking-wider text-ink-600 font-mono"
                            >
                                Primary Model ({devBridge.name})
                            </label>
                            <select
                                id={`${devProvider}-dev-model`}
                                value={devModel || devBridge.model || ''}
                                onChange={(e) => {
                                    setDevModel(e.target.value);
                                    devBridge.setModel(e.target.value);
                                }}
                                className="w-full bg-surface border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                            >
                                <option value="">Bridge default ({devBridge.status.model || 'Default'})</option>
                                {devModel && !devBridge.models.some((m) => m.id === devModel) && (
                                    <option value={devModel}>{devModel}</option>
                                )}
                                {devBridge.models.map((m) => (
                                    <option key={m.id} value={m.id}>
                                        {String(m.display_name || m.id)}
                                    </option>
                                ))}
                            </select>
                            <p className="text-[0.6875rem] text-ink-400">Uses your local {devBridge.cli} bridge session.</p>
                        </div>
                    )}
                </div>
            </div>
    );
}
