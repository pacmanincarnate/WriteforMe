/**
 * @module hooks/readerEnvironmentEffects
 * Reader-view environment effects: Screen Wake Lock API and dynamic
 * <meta name="theme-color"> status-bar blending.
 */

import { useEffect } from 'react';
import type { ReaderSettings } from '@/config';

export interface UseReaderEnvironmentEffectsParams {
    view: string;
    theme: string;
    readerSettings: ReaderSettings;
}

/** Keeps the screen awake and blends the status bar while the Reader is visible. */
export function useReaderEnvironmentEffects({
    view,
    theme,
    readerSettings
}: UseReaderEnvironmentEffectsParams) {
    // Screen Wake Lock API for Reader Mode
    useEffect(() => {
        if (view !== 'reader') return;
        if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;

        let wakeLockSentinel: WakeLockSentinel | null = null;
        let isMounted = true;

        const requestWakeLock = async (): Promise<void> => {
            try {
                if (document.visibilityState === 'visible' && !wakeLockSentinel && isMounted) {
                    wakeLockSentinel = await navigator.wakeLock.request('screen');
                    wakeLockSentinel.addEventListener('release', () => {
                        wakeLockSentinel = null;
                    });
                }
            } catch {
                wakeLockSentinel = null;
            }
        };

        void requestWakeLock();

        const handleVisibilityChange = (): void => {
            if (document.visibilityState === 'visible' && view === 'reader') {
                void requestWakeLock();
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            isMounted = false;
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            if (wakeLockSentinel) {
                wakeLockSentinel.release().catch(() => {});
                wakeLockSentinel = null;
            }
        };
    }, [view]);

    // Dynamic <meta name="theme-color"> Status Bar Blending for Reader Mode
    useEffect(() => {
        let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
        if (!meta) {
            meta = document.createElement('meta');
            meta.name = 'theme-color';
            document.head.appendChild(meta);
        }

        if (view === 'reader') {
            const rt = readerSettings?.readerTheme;
            let color = '#FAF8F5';
            if (rt === 'sepia') color = '#F5EEDB';
            else if (rt === 'dark') color = '#1C1917';
            else if (rt === 'oled') color = '#000000';
            meta.setAttribute('content', color);
        } else {
            const defaultAppColor = theme === 'dark' ? '#141416' : '#F7F5F0';
            meta.setAttribute('content', defaultAppColor);
        }

        return () => {
            if (meta && view === 'reader') {
                meta.setAttribute('content', theme === 'dark' ? '#141416' : '#F7F5F0');
            }
        };
    }, [view, readerSettings?.readerTheme, theme]);
}
