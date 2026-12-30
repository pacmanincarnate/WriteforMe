/**
 * @module components/common/UniversalModelSearch
 * The model of a service, a search in the service's list, and the models the author saved. For
 * KoboldCPP, which runs one model, that model and whether it answers.
 */

import { useEffect, useRef, useState } from 'react';
import { Bookmark, RefreshCw, Search, X } from '@/components/icons';
import { getKoboldLoadedModelName, isCloudModelName, savedModelEntry, savedModelsOf } from '@/services/llm';

export interface SearchableModelEntry {
    id?: string;
    name?: string;
    description?: string;
    contextLength?: number;
    capabilities?: {
        vision?: boolean;
        reasoning?: boolean;
    };
}

export interface UniversalModelSearchProps {
    apiProvider: string;
    activeModel?: string;
    onSelectModel: (modelId: string) => void;
    savedModels?: string[];
    onSaveModel?: (modelId: string) => void;
    onDeleteModel?: (modelId: string) => void;
    searchQuery: string;
    setSearchQuery: (query: string) => void;
    isSearching?: boolean;
    searchResults?: SearchableModelEntry[];
    isDropdownOpen: boolean;
    setIsDropdownOpen: (open: boolean) => void;
    /** Whose model it is, for screen readers. On screen it says "Model". */
    label?: string;
    /** Under the name of a step, where "Model" is a field and not a setting. */
    isNested?: boolean;
    koboldStatus?: 'idle' | 'checking' | 'connected' | 'offline' | string;
    koboldError?: string | null;
    koboldLoadedModel?: string;
    onRefreshCatalog?: (() => void | Promise<void>) | null;
}

const REFRESH =
    'min-h-11 md:min-h-0 text-xs text-gold-ink hover:text-ink-900 font-semibold flex items-center gap-1 transition-colors cursor-pointer';

export function UniversalModelSearch({
    apiProvider,
    activeModel,
    onSelectModel,
    savedModels = [],
    onSaveModel,
    onDeleteModel,
    searchQuery,
    setSearchQuery,
    isSearching = false,
    searchResults = [],
    isDropdownOpen,
    setIsDropdownOpen,
    label = 'Model',
    isNested = false,
    koboldStatus = 'idle',
    koboldError = null,
    koboldLoadedModel = 'koboldcpp',
    onRefreshCatalog = null
}: UniversalModelSearchProps) {
    const nameClass = isNested ? 'text-xs font-bold text-ink-700' : 'text-sm font-semibold text-ink-900';
    const dropdownRef = useRef<HTMLDivElement | null>(null);
    const [isRefreshing, setIsRefreshing] = useState(false);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [setIsDropdownOpen]);

    useEffect(() => {
        if (apiProvider === 'koboldcpp' && onSelectModel) {
            const candidate =
                koboldLoadedModel && koboldLoadedModel !== 'koboldcpp'
                    ? koboldLoadedModel
                    : getKoboldLoadedModelName() || 'koboldcpp';
            if (
                !activeModel ||
                isCloudModelName(activeModel) ||
                (activeModel === 'koboldcpp' && candidate !== 'koboldcpp')
            ) {
                onSelectModel(candidate);
            }
        }
    }, [apiProvider, koboldLoadedModel, activeModel, onSelectModel]);

    if (apiProvider === 'koboldcpp') {
        const isChecking = koboldStatus === 'checking';
        const model =
            koboldLoadedModel ||
            getKoboldLoadedModelName() ||
            (activeModel && !isCloudModelName(activeModel) ? activeModel : 'koboldcpp');
        return (
            <div className="space-y-2">
                <div className="max-md:-my-2 flex items-center justify-between gap-3">
                    <span className={nameClass}>Model</span>
                    {onRefreshCatalog && (
                        <button
                            type="button"
                            onClick={() => void onRefreshCatalog()}
                            disabled={isChecking}
                            className={REFRESH}
                        >
                            <RefreshCw
                                size={12}
                                aria-hidden="true"
                                className={isChecking ? 'animate-spin' : ''}
                            />
                            Check again
                        </button>
                    )}
                </div>
                <p role="status" className="text-xs text-ink-700 break-words">
                    {koboldStatus === 'connected' ? (
                        <span className="font-mono font-semibold text-ink-900">{model}</span>
                    ) : isChecking ? (
                        'Checking…'
                    ) : (
                        <span className="text-blush-700">{koboldError || 'KoboldCPP does not answer'}</span>
                    )}
                </p>
            </div>
        );
    }

    const saved = savedModelsOf(apiProvider, savedModels);
    const savedEntry = (model: string): string | undefined => saved.find((s) => s.model === model)?.entry;
    const refresh = async (): Promise<void> => {
        setIsRefreshing(true);
        await onRefreshCatalog?.();
        setIsRefreshing(false);
    };
    const pick = (model: string): void => {
        onSelectModel(model);
        setSearchQuery('');
        setIsDropdownOpen(false);
    };
    const typed = searchQuery.trim();
    const found = searchResults
        .slice(0, 50)
        .map((result) => ({ id: result.id || result.name || '', result }));
    const isListed = found.some(({ id }) => id === typed);
    // What Enter takes: the model with this very id, or the first one in the list.
    const firstMatch = typed ? (isListed ? typed : found[0]?.id) : undefined;

    const saveButton = (model: string) => {
        const entry = savedEntry(model);
        if (!onSaveModel || !onDeleteModel) return null;
        return (
            <button
                type="button"
                aria-pressed={Boolean(entry)}
                aria-label={`Save ${model}`}
                title={entry ? 'Take off your saved models' : 'Save this model'}
                onClick={() =>
                    entry ? onDeleteModel(entry) : onSaveModel(savedModelEntry(apiProvider, model))
                }
                className={`shrink-0 min-h-11 min-w-11 md:min-h-8 md:min-w-8 flex items-center justify-center rounded-lg hover:bg-wash cursor-pointer ${
                    entry ? 'text-gold-ink' : 'text-ink-500'
                }`}
            >
                <Bookmark size={14} aria-hidden="true" fill={entry ? 'currentColor' : 'none'} />
            </button>
        );
    };

    return (
        <div
            className="space-y-2"
            ref={dropdownRef}
            onKeyDown={(e) => {
                if (e.key === 'Escape') setIsDropdownOpen(false);
            }}
            onBlur={(e) => {
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setIsDropdownOpen(false);
            }}
        >
            <div className="max-md:-my-2 flex items-center justify-between gap-3">
                <span className={nameClass}>Model</span>
                {onRefreshCatalog && (
                    <button
                        type="button"
                        onClick={() => void refresh()}
                        disabled={isRefreshing}
                        className={REFRESH}
                    >
                        <RefreshCw
                            size={12}
                            aria-hidden="true"
                            className={isSearching || isRefreshing ? 'animate-spin' : ''}
                        />
                        Update list
                    </button>
                )}
            </div>

            <div className="flex items-center gap-1">
                <span className="min-w-0 truncate font-mono text-xs font-semibold text-ink-900">
                    {activeModel || <span className="font-sans font-normal text-blush-700">None chosen</span>}
                </span>
                {activeModel && saveButton(activeModel)}
            </div>

            <div className="relative">
                <Search
                    size={14}
                    aria-hidden="true"
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 pointer-events-none"
                />
                <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setIsDropdownOpen(true);
                    }}
                    onFocus={() => setIsDropdownOpen(true)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && typed) pick(firstMatch ?? typed);
                    }}
                    aria-label={`${label}: search`}
                    aria-expanded={isDropdownOpen}
                    placeholder="Search, or type a model id"
                    className="w-full min-h-11 md:min-h-[2.25rem] bg-surface border border-edge-strong rounded-lg pl-8 pr-3 text-xs max-md:text-base text-ink-900 focus:border-gold focus:ring-1 focus:ring-gold-edge outline-none"
                />

                {isDropdownOpen && (
                    <ul className="absolute z-50 left-0 right-0 mt-1.5 py-1 bg-surface border border-edge-strong rounded-xl shadow-xl max-h-64 overflow-y-auto custom-scrollbar divide-y divide-edge-soft">
                        {found.map(({ id, result }) => {
                            const isActive = activeModel === id;
                            return (
                                <li
                                    key={id}
                                    className={`flex items-center gap-1 pr-1 ${isActive ? 'bg-gold-tint' : id === firstMatch ? 'bg-lift' : 'hover:bg-lift'}`}
                                >
                                    <button
                                        type="button"
                                        aria-current={isActive || undefined}
                                        onClick={() => pick(id)}
                                        className="flex-1 min-w-0 px-3 py-2.5 text-left text-xs text-ink-900 cursor-pointer"
                                    >
                                        <span className="block font-mono font-medium truncate">{id}</span>
                                        {result.name && result.name !== id && (
                                            <span className="block text-ink-600 truncate">{result.name}</span>
                                        )}
                                    </button>
                                    {saveButton(id)}
                                </li>
                            );
                        })}
                        {typed && !isListed && (
                            <li>
                                <button
                                    type="button"
                                    onClick={() => pick(typed)}
                                    className="w-full px-3 py-2.5 text-left text-xs text-ink-900 hover:bg-lift cursor-pointer break-words"
                                >
                                    Use “<span className="font-mono">{typed}</span>”
                                </button>
                            </li>
                        )}
                        {searchResults.length === 0 && (isSearching || !typed) && (
                            <li className="px-3 py-2.5 text-xs text-ink-600">
                                {isSearching ? 'Asking the service…' : 'The list is empty'}
                            </li>
                        )}
                    </ul>
                )}
            </div>

            {saved.length > 0 && onDeleteModel && (
                <ul aria-label="Saved models" className="flex flex-wrap gap-1.5">
                    {saved.map(({ entry, model }) => (
                        <li
                            key={entry}
                            className={`max-w-full flex items-center rounded-full border text-xs ${
                                activeModel === model
                                    ? 'bg-gold-tint border-gold-edge text-gold-ink font-semibold'
                                    : 'bg-inset border-edge text-ink-800'
                            }`}
                        >
                            <button
                                type="button"
                                onClick={() => pick(model)}
                                className="min-h-11 md:min-h-0 min-w-0 pl-3 py-1 truncate font-mono cursor-pointer"
                            >
                                {model}
                            </button>
                            <button
                                type="button"
                                onClick={() => onDeleteModel(entry)}
                                className="h-11 w-11 md:h-7 md:w-7 shrink-0 flex items-center justify-center text-ink-500 hover:text-blush-700 cursor-pointer"
                                aria-label={`Remove ${model} from saved models`}
                            >
                                <X size={12} aria-hidden="true" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
