/**
 * @module hooks/useLoreBrowser
 * Lore tab list state: search text, current page, the filtered and paged entries, and the
 * drag-over flags of the two lore drop zones. A new search returns to page 1. Extracted from the
 * legacy shell in Phase 7.
 */

import { useEffect, useMemo, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { countLorePages, filterLoreEntries, sliceLorePage, type BrowsableLoreEntry } from '@/domain/lore';
import { canonFacts } from '@/domain/memory';

export const LORE_PAGE_SIZE = 25;

const cardLine = (entry: object): string => canonFacts(entry).join(' ');

type Setter<T> = Dispatch<SetStateAction<T>>;

export interface UseLoreBrowserResult<T extends BrowsableLoreEntry> {
    loreSearch: string;
    setLoreSearch: Setter<string>;
    lorePage: number;
    setLorePage: Setter<number>;
    filteredLore: T[];
    paginatedLore: T[];
    totalLorePages: number;
    isDraggingSetupLore: boolean;
    setIsDraggingSetupLore: Setter<boolean>;
    isDraggingLoreTab: boolean;
    setIsDraggingLoreTab: Setter<boolean>;
}

export function useLoreBrowser<T extends BrowsableLoreEntry & { statement?: string; category?: string; authority?: string }>(lore: T[] | null | undefined): UseLoreBrowserResult<T> {
    const [isDraggingSetupLore, setIsDraggingSetupLore] = useState(false);
    const [isDraggingLoreTab, setIsDraggingLoreTab] = useState(false);
    const [loreSearch, setLoreSearch] = useState('');
    const [lorePage, setLorePage] = useState(1);

    const normalizedLore = useMemo(
        () =>
            (lore || []).map((entry) =>
                entry && typeof entry === 'object' && entry.detail === undefined && typeof entry.statement === 'string'
                    ? { ...entry, detail: entry.statement }
                    : entry
            ),
        [lore]
    );
    const filteredLore = useMemo(() => filterLoreEntries(normalizedLore, loreSearch, cardLine), [normalizedLore, loreSearch]);
    const totalLorePages = countLorePages(filteredLore.length, LORE_PAGE_SIZE);
    const safePage = Math.min(Math.max(1, lorePage), Math.max(1, totalLorePages));
    const paginatedLore = useMemo(() => sliceLorePage(filteredLore, safePage, LORE_PAGE_SIZE), [filteredLore, safePage]);

    useEffect(() => {
        setLorePage(1);
    }, [loreSearch]);

    useEffect(() => {
        if (lorePage > Math.max(1, totalLorePages)) {
            setLorePage(Math.max(1, totalLorePages));
        }
    }, [lorePage, totalLorePages]);

    return {
        loreSearch,
        setLoreSearch,
        lorePage: safePage,
        setLorePage,
        filteredLore,
        paginatedLore,
        totalLorePages,
        isDraggingSetupLore,
        setIsDraggingSetupLore,
        isDraggingLoreTab,
        setIsDraggingLoreTab
    };
}
