/**
 * @module views/settings/SettingsLocalServiceBox
 * A service that runs on this computer: its address, whether it answers, and how to start it.
 */

import React, { useId } from 'react';
import { RefreshCw } from '@/components';

export interface SettingsLocalServiceBoxProps {
    label: string;
    url: string;
    setUrl: (url: string) => void;
    /** The address used when the field is left alone. */
    defaultUrl: string;
    status?: React.ReactNode;
    onRefresh?: () => void | Promise<void>;
    /** What has to be running for this to work. */
    children?: React.ReactNode;
}

export function SettingsLocalServiceBox({
    label,
    url,
    setUrl,
    defaultUrl,
    status,
    onRefresh,
    children
}: SettingsLocalServiceBoxProps) {
    const id = useId();
    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-xs">
                <label htmlFor={id} className="font-bold text-ink-700">
                    {label}
                </label>
                {onRefresh && (
                    <button
                        type="button"
                        onClick={() => void onRefresh()}
                        className="min-h-11 md:min-h-0 text-gold-ink hover:text-ink-900 font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                        <RefreshCw size={12} aria-hidden="true" /> Check again
                    </button>
                )}
            </div>
            <input
                id={id}
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full min-h-11 md:min-h-[2.25rem] bg-surface border border-edge-strong rounded-lg px-3 text-xs max-md:text-base text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                placeholder={defaultUrl}
            />
            {status && (
                <p className="text-xs text-ink-700" role="status">
                    {status}
                </p>
            )}
            {children && <p className="text-xs text-ink-500">{children}</p>}
        </div>
    );
}
