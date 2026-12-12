/**
 * @module hooks/useModelSearch
 * Debounced live catalog search (`useModelSearch`) shared by the Development, Review,
 * and Prose model pickers, plus its result/dependency contracts.
 */

import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { UI_DELAYS_MS } from '@/config';
import {
    fetchOpenRouterModels,
    filterModelsClientSide,
    searchNanoGPTModels,
    type CodexModelInfo,
    type OpenRouterCatalogModel,
    type ParsedModelMetadata
} from '@/services/llm';
import { isLocalProvider, type ModelDescriptor } from '@/types';
import { useDebounce } from './useDebounce';

export type SearchModelResult =
    | OpenRouterCatalogModel
    | ParsedModelMetadata
    | ModelDescriptor
    | CodexModelInfo
    | string;

export type NanoGptCatalogEntry = ParsedModelMetadata | ModelDescriptor | string;

export interface UseModelSearchDependencies {
    devProvider: string;
    apiKey: string;
    openRouterKey: string;
    nanoGptKey: string;
    geminiModelsList: string[];
    openRouterModelsList: OpenRouterCatalogModel[];
    nanoGptModelsList: NanoGptCatalogEntry[];
    anthropicModelsList: ModelDescriptor[];
    basaltModelsList: CodexModelInfo[];
    fetchGeminiModels: () => Promise<void>;
}

export interface UseModelSearchResult {
    query: string;
    setQuery: Dispatch<SetStateAction<string>>;
    isSearching: boolean;
    results: SearchModelResult[];
    setResults: Dispatch<SetStateAction<SearchModelResult[]>>;
    isDropdownOpen: boolean;
    setIsDropdownOpen: Dispatch<SetStateAction<boolean>>;
}

/** Debounced live catalog search hook shared by Development, Review, and Prose model pickers. */
export function useModelSearch(
    label: string,
    targetProvider: string,
    {
        devProvider,
        apiKey,
        openRouterKey,
        nanoGptKey,
        geminiModelsList,
        openRouterModelsList,
        nanoGptModelsList,
        anthropicModelsList,
        basaltModelsList,
        fetchGeminiModels
    }: UseModelSearchDependencies
): UseModelSearchResult {
    const [query, setQuery] = useState('');
    const debouncedQuery = useDebounce(query, UI_DELAYS_MS.searchDebounce);
    const [isSearching, setIsSearching] = useState(false);
    const [results, setResults] = useState<SearchModelResult[]>([]);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const fetchGeminiModelsRef = useRef(fetchGeminiModels);
    fetchGeminiModelsRef.current = fetchGeminiModels;

    useEffect(() => {
        let active = true;

        const runSearch = async (): Promise<void> => {
            const providerToUse = targetProvider || devProvider || 'gemini';
            if (isLocalProvider(providerToUse) && providerToUse !== 'basalt') {
                setResults([]);
                setIsSearching(false);
                return;
            }

            setIsSearching(true);
            const q = debouncedQuery.trim();

            try {
                if (providerToUse === 'gemini') {
                    let catalog = geminiModelsList;
                    if (catalog.length === 0 && apiKey) {
                        await fetchGeminiModelsRef.current();
                        catalog = geminiModelsList;
                    }
                    const formattedCatalog: Array<{ id: string; name: string }> = catalog.map((m) =>
                        typeof m === 'string' ? { id: m, name: m } : m
                    );
                    if (active) setResults(filterModelsClientSide(formattedCatalog, q));
                } else if (providerToUse === 'openrouter') {
                    let catalog = openRouterModelsList;
                    if (catalog.length === 0) {
                        catalog = await fetchOpenRouterModels(openRouterKey).catch(() => []);
                    }
                    if (active) setResults(filterModelsClientSide(catalog, q));
                } else if (providerToUse === 'nanogpt') {
                    const { results: found } = await searchNanoGPTModels(
                        q,
                        nanoGptKey,
                        nanoGptModelsList
                    );
                    if (active) setResults(found);
                } else if (providerToUse === 'anthropic') {
                    if (active) setResults(filterModelsClientSide(anthropicModelsList, q));
                } else if (providerToUse === 'basalt') {
                    if (active) setResults(filterModelsClientSide(basaltModelsList, q));
                }
            } catch (e) {
                console.error(`${label} model search error:`, e);
                if (active) setResults([]);
            } finally {
                if (active) setIsSearching(false);
            }
        };

        void runSearch();
        return () => {
            active = false;
        };
    }, [
        debouncedQuery,
        targetProvider,
        devProvider,
        apiKey,
        openRouterKey,
        nanoGptKey,
        geminiModelsList,
        openRouterModelsList,
        nanoGptModelsList,
        anthropicModelsList,
        basaltModelsList,
        label
    ]);

    return {
        query,
        setQuery,
        isSearching,
        results,
        setResults,
        isDropdownOpen,
        setIsDropdownOpen
    };
}
