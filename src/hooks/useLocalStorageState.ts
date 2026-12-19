/**
 * @module hooks/useLocalStorageState
 * React state backed by `localStorage`, restoring on mount and persisting via `safeLocalStorageSet`
 * whenever the value changes.
 */

import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { safeLocalStorageSet } from '@/utils/json';

export interface UseLocalStorageStateOptions<T> {
    /** Custom initializer given the raw `localStorage.getItem(key)` value. */
    parse?: (raw: string | null) => T;
}

/**
 * Restores initial state from `localStorage` under `key` (or `defaultValue` when missing)
 * and persists updates with `safeLocalStorageSet`.
 */
export function useLocalStorageState<T>(
    key: string,
    defaultValue: T | (() => T),
    options?: UseLocalStorageStateOptions<T>
): [T, Dispatch<SetStateAction<T>>] {
    const [value, setValue] = useState<T>(() => {
        const resolveFallback = (): T =>
            typeof defaultValue === 'function' ? (defaultValue as () => T)() : defaultValue;

        let raw: string | null;
        try {
            raw = localStorage.getItem(key);
        } catch {
            return resolveFallback();
        }

        if (options?.parse) {
            return options.parse(raw);
        }
        if (raw === null) {
            return resolveFallback();
        }

        const fallback = resolveFallback();
        if (typeof fallback === 'boolean') {
            return (raw === 'true') as unknown as T;
        }
        if (typeof fallback === 'number') {
            const parsed = Number(raw);
            return (Number.isNaN(parsed) ? fallback : parsed) as unknown as T;
        }
        if (typeof fallback === 'object' && fallback !== null) {
            try {
                return JSON.parse(raw) as T;
            } catch {
                return fallback;
            }
        }
        return (raw || fallback) as unknown as T;
    });

    useEffect(() => {
        safeLocalStorageSet(key, value);
    }, [key, value]);

    return [value, setValue];
}
