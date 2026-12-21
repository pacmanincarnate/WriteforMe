/**
 * @module views/settings/SettingsModelsRoleRouting
 * Step 3: review/prose role routing and embedding service configuration.
 */

import { AlertTriangle, ChevronDown, RotateCcw, UniversalModelSearch } from '@/components';
import { useLocalEmbeddingAvailable } from '@/hooks';
import { isCliBridgeProvider } from '@/types';
import type { SettingsCliBridge, SettingsModelsTabProps } from './settingsTypes';
import { BUILT_IN_EMBEDDING_TAB, EMBEDDING_PROVIDER_TABS, OVERRIDE_PROVIDER_TABS, readKoboldGlobalModel } from './settingsModelHelpers';
import { ProviderSelect } from './ProviderSelect';
import { SettingsLocalEmbedding } from './SettingsLocalEmbedding';

type SettingsModelsRoleRoutingProps = Pick<
    SettingsModelsTabProps,
    | 'koboldUrl'
    | 'koboldModel'
    | 'koboldStatus'
    | 'koboldError'
    | 'koboldLoadedModel'
    | 'savedModels'
    | 'saveModel'
    | 'deleteModel'
    | 'showAdvancedModelRouting'
    | 'setShowAdvancedModelRouting'
    | 'reviewProvider'
    | 'setReviewProvider'
    | 'reviewModel'
    | 'setReviewModel'
    | 'reviewModelSearchQuery'
    | 'setReviewModelSearchQuery'
    | 'isSearchingReviewModels'
    | 'reviewSearchResults'
    | 'isReviewModelDropdownOpen'
    | 'setIsReviewModelDropdownOpen'
    | 'proseProvider'
    | 'setProseProvider'
    | 'proseModel'
    | 'setProseModel'
    | 'proseModelSearchQuery'
    | 'setProseModelSearchQuery'
    | 'isSearchingProseModels'
    | 'proseSearchResults'
    | 'isProseModelDropdownOpen'
    | 'setIsProseModelDropdownOpen'
    | 'handleCatalogRefresh'
    | 'embeddingProvider'
    | 'setEmbeddingProvider'
    | 'getEffectiveModelConfig'
> & {
    effRevProv: string;
    effPrsProv: string;
    revBridge: SettingsCliBridge;
    prsBridge: SettingsCliBridge;
    hasMissingEmbeddingKey?: boolean;
};

export function SettingsModelsRoleRouting({
    koboldUrl,
    koboldModel,
    koboldStatus,
    koboldError,
    koboldLoadedModel,
    savedModels,
    saveModel,
    deleteModel,
    showAdvancedModelRouting,
    setShowAdvancedModelRouting,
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
    getEffectiveModelConfig,
    effRevProv,
    effPrsProv,
    revBridge,
    prsBridge,
    hasMissingEmbeddingKey = false,
}: SettingsModelsRoleRoutingProps) {
    const builtInEmbedding = useLocalEmbeddingAvailable();
    const revConfig = getEffectiveModelConfig('review');

    const isRevInherited = !reviewModel && !reviewProvider;

    const prsConfig = getEffectiveModelConfig('prose');

    const isPrsInherited = !proseModel && !proseProvider;

    return (
            <div className="pt-5 border-t border-edge-strong">
                <button
                    type="button"
                    onClick={() => setShowAdvancedModelRouting((prev) => !prev)}
                    className="w-full p-4 rounded-xl border border-edge-strong bg-inset hover:bg-wash transition-colors flex items-center justify-between text-left cursor-pointer group"
                >
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">
                                Advanced: Multi-Model Pipeline Routing
                            </span>
                            {hasMissingEmbeddingKey && (
                                <span className="text-[0.6875rem] font-mono font-bold px-2 py-0.5 rounded-md border bg-gold-tint border-gold-edge text-gold-ink inline-flex items-center gap-1">
                                    <AlertTriangle size={11} /> Embeddings inactive
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-ink-500 mt-1">
                            Assign specialized models for Review, Prose, and RAG Embeddings. By default, all stages
                            inherit from the Primary Model.
                        </p>
                    </div>
                    <ChevronDown
                        size={18}
                        className={`text-ink-400 group-hover:text-ink-900 transition-transform duration-200 shrink-0 ml-3 ${
                            showAdvancedModelRouting ? 'rotate-180' : ''
                        }`}
                    />
                </button>

                {showAdvancedModelRouting && (
                    <div className="mt-4 space-y-4 animate-fade-in">
                        {/* Card 2: Review Model */}
                        <div className="p-4 rounded-xl border border-edge-strong bg-surface space-y-3 shadow-2xs">
                            <div className="flex items-start justify-between gap-2">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">
                                            Review Model
                                        </span>
                                    </div>
                                    <p className="text-[0.6875rem] text-ink-500 mt-0.5">
                                        Evaluates structure &amp; beats, runs surgical editors (banned words), and
                                        archives scene memory.
                                    </p>
                                </div>
                                {!isRevInherited && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setReviewModel('');
                                            setReviewProvider('');
                                        }}
                                        className="text-[0.6875rem] font-mono text-ink-500 hover:text-ink-900 flex items-center gap-1 underline flex-shrink-0 cursor-pointer"
                                        title="Reset to inherit Primary model"
                                    >
                                        <RotateCcw size={11} /> Reset to Primary Default
                                    </button>
                                )}
                            </div>

                            <div>
                                <ProviderSelect
                                    name="Review model service"
                                    value={reviewProvider}
                                    options={OVERRIDE_PROVIDER_TABS}
                                    onChange={(id) => {
                                                setReviewProvider(id);
                                                if (id === 'koboldcpp') {
                                                    const km =
                                                        koboldLoadedModel ||
                                                        readKoboldGlobalModel() ||
                                                        koboldModel ||
                                                        'koboldcpp';
                                                    setReviewModel(km);
                                                }
                                                if (
                                                    (id === 'claude' ||
                                                        id === 'anthropic' ||
                                                        id === 'basalt') &&
                                                    reviewProvider !== id
                                                ) {
                                                    setReviewModel('');
                                                }
                                            }}
                                />
                            </div>


                            {!isRevInherited &&
                                (!isCliBridgeProvider(effRevProv) ? (
                                <UniversalModelSearch
                                    label="Review Model Selection"
                                    apiProvider={effRevProv}
                                    activeModel={reviewModel}
                                    onSelectModel={(id) => setReviewModel(id)}
                                    savedModels={savedModels}
                                    onSaveModel={(id) => saveModel(id)}
                                    onDeleteModel={(id) => deleteModel(id)}
                                    searchQuery={reviewModelSearchQuery}
                                    setSearchQuery={setReviewModelSearchQuery}
                                    isSearching={isSearchingReviewModels}
                                    searchResults={reviewSearchResults}
                                    isDropdownOpen={isReviewModelDropdownOpen}
                                    setIsDropdownOpen={setIsReviewModelDropdownOpen}
                                    koboldStatus={koboldStatus}
                                    koboldError={koboldError}
                                    koboldLoadedModel={koboldLoadedModel}
                                    onRefreshCatalog={() => handleCatalogRefresh(effRevProv)}
                                />
                            ) : (
                                <div className="space-y-2">
                                    <label
                                        htmlFor={`${effRevProv}-review-model`}
                                        className="block text-xs font-bold uppercase tracking-wider text-ink-600 font-mono"
                                    >
                                        Review Model ({revBridge.name})
                                    </label>
                                    <select
                                        id={`${effRevProv}-review-model`}
                                        value={reviewModel || ''}
                                        onChange={(e) => setReviewModel(e.target.value)}
                                        className="w-full bg-surface border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                    >
                                        <option value="">Inherit Primary Default ({revConfig.model})</option>
                                        {reviewModel && !revBridge.models.some((m) => m.id === reviewModel) && (
                                            <option value={reviewModel}>{reviewModel}</option>
                                        )}
                                        {revBridge.models.map((m) => (
                                            <option key={m.id} value={m.id}>
                                                {String(m.display_name || m.id)}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            ))}
                        </div>

                        {/* Card 3: Prose Model */}
                        <div className="p-4 rounded-xl border border-edge-strong bg-surface space-y-3 shadow-2xs">
                            <div className="flex items-start justify-between gap-2">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">
                                            Prose Model
                                        </span>
                                    </div>
                                    <p className="text-[0.6875rem] text-ink-500 mt-0.5">
                                        Generates novel manuscript prose scene by scene directly from choreographed
                                        beats.
                                    </p>
                                </div>
                                {!isPrsInherited && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setProseModel('');
                                            setProseProvider('');
                                        }}
                                        className="text-[0.6875rem] font-mono text-ink-500 hover:text-ink-900 flex items-center gap-1 underline flex-shrink-0 cursor-pointer"
                                        title="Reset to inherit Primary model"
                                    >
                                        <RotateCcw size={11} /> Reset to Primary Default
                                    </button>
                                )}
                            </div>

                            <div>
                                <ProviderSelect
                                    name="Prose model service"
                                    value={proseProvider}
                                    options={OVERRIDE_PROVIDER_TABS}
                                    onChange={(id) => {
                                                setProseProvider(id);
                                                if (id === 'koboldcpp') {
                                                    const km =
                                                        koboldLoadedModel ||
                                                        readKoboldGlobalModel() ||
                                                        koboldModel ||
                                                        'koboldcpp';
                                                    setProseModel(km);
                                                }
                                                if (
                                                    (id === 'claude' ||
                                                        id === 'anthropic' ||
                                                        id === 'basalt') &&
                                                    proseProvider !== id
                                                ) {
                                                    setProseModel('');
                                                }
                                            }}
                                />
                            </div>


                            {!isPrsInherited &&
                                (!isCliBridgeProvider(effPrsProv) ? (
                                <UniversalModelSearch
                                    label="Prose Model Selection"
                                    apiProvider={effPrsProv}
                                    activeModel={proseModel}
                                    onSelectModel={(id) => setProseModel(id)}
                                    savedModels={savedModels}
                                    onSaveModel={(id) => saveModel(id)}
                                    onDeleteModel={(id) => deleteModel(id)}
                                    searchQuery={proseModelSearchQuery}
                                    setSearchQuery={setProseModelSearchQuery}
                                    isSearching={isSearchingProseModels}
                                    searchResults={proseSearchResults}
                                    isDropdownOpen={isProseModelDropdownOpen}
                                    setIsDropdownOpen={setIsProseModelDropdownOpen}
                                    koboldStatus={koboldStatus}
                                    koboldError={koboldError}
                                    koboldLoadedModel={koboldLoadedModel}
                                    onRefreshCatalog={() => handleCatalogRefresh(effPrsProv)}
                                />
                            ) : (
                                <div className="space-y-2">
                                    <label
                                        htmlFor={`${effPrsProv}-prose-model`}
                                        className="block text-xs font-bold uppercase tracking-wider text-ink-600 font-mono"
                                    >
                                        Prose Model ({prsBridge.name})
                                    </label>
                                    <select
                                        id={`${effPrsProv}-prose-model`}
                                        value={proseModel || ''}
                                        onChange={(e) => setProseModel(e.target.value)}
                                        className="w-full bg-surface border border-edge-strong rounded-xl px-3.5 py-2 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                    >
                                        <option value="">Inherit Primary Default ({prsConfig.model})</option>
                                        {proseModel && !prsBridge.models.some((m) => m.id === proseModel) && (
                                            <option value={proseModel}>{proseModel}</option>
                                        )}
                                        {prsBridge.models.map((m) => (
                                            <option key={m.id} value={m.id}>
                                                {String(m.display_name || m.id)}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            ))}
                        </div>

                        {/* Card 4: Embedding Provider Toggle */}
                        <div className="p-4 rounded-xl border border-edge-strong bg-surface space-y-3 shadow-2xs">
                            <label className="block text-xs font-bold text-ink-700 uppercase tracking-wider font-mono">
                                Embedding Provider (RAG)
                            </label>
                            <ProviderSelect
                                name="Embedding service"
                                value={embeddingProvider}
                                options={[...(builtInEmbedding ? [BUILT_IN_EMBEDDING_TAB] : []), ...EMBEDDING_PROVIDER_TABS]}
                                onChange={setEmbeddingProvider}
                            />
                            {hasMissingEmbeddingKey && (
                                <div
                                    role="alert"
                                    className="rounded-xl border border-gold-edge bg-gold-tint p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gold-ink"
                                >
                                    <div className="flex items-start gap-2 min-w-0 flex-1">
                                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                                        <p className="leading-snug">
                                            No API key is set for <span className="font-mono font-bold">{embeddingProvider}</span> embeddings. Dense dedup and hybrid canon search are inactive until you add a key or switch providers.
                                        </p>
                                    </div>
                                    {builtInEmbedding && (
                                        <button
                                            type="button"
                                            onClick={() => setEmbeddingProvider(BUILT_IN_EMBEDDING_TAB.id)}
                                            className="text-xs font-bold px-3 py-1.5 rounded-lg bg-surface hover:bg-lift border border-gold-edge text-gold-ink cursor-pointer shrink-0 transition-colors"
                                        >
                                            Switch to Built-in
                                        </button>
                                    )}
                                </div>
                            )}
                            {embeddingProvider === BUILT_IN_EMBEDDING_TAB.id && builtInEmbedding ? (
                                <SettingsLocalEmbedding koboldUrl={koboldUrl} />
                            ) : (
                                <>
                                    <p className="text-xs text-ink-500 mt-2">
                                        After switching providers, use &quot;Rebuild RAG index&quot; in World Lore.
                                    </p>
                                    <p className="text-xs text-ink-500 mt-1">
                                        The lore index is rebuilt only when the story&apos;s lore or the embedding provider
                                        changes.
                                    </p>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>
    );
}
