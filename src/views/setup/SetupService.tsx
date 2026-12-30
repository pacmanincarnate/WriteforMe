/**
 * @module views/setup/SetupService
 * The first step of a first story: the AI service that writes it and its key, asked for on New Story
 * itself. Shown while the main service has no working key, and from then on until the page is left.
 */

import { useState } from 'react';
import { PROVIDER_TABS, ProviderSelect, ServiceKeyField } from '@/components';
import { pickMainService, serviceKeys, useKeyState, type MainServiceSource } from '@/hooks';
import { isKeyedService, knownKeyState } from '@/services/llm';
import { useUiStore } from '@/stores';

/** Whether the main service would refuse a call for want of a working key. */
export function mainServiceNeedsKey(source: MainServiceSource): boolean {
    const service = source.devProvider;
    if (!isKeyedService(service)) return false;
    const key = serviceKeys(source)[service].value;
    return !key.trim() || knownKeyState(service, key) === 'rejected';
}

export interface SetupServiceProps {
    source: MainServiceSource;
    /** True once the author tried to start without a key. */
    isAsked: boolean;
    keyInputRef: React.Ref<HTMLInputElement>;
}

export function SetupService({ source, isAsked, keyInputRef }: SetupServiceProps) {
    const service = source.devProvider;
    const key = isKeyedService(service) ? serviceKeys(source)[service] : null;
    // Asks about a stored key too, so one that stopped working shows here and not mid-story.
    useKeyState(isKeyedService(service) ? service : 'gemini', key?.value ?? '');
    const needsKey = mainServiceNeedsKey(source);
    const [isShown, setIsShown] = useState(needsKey);
    if (needsKey && !isShown) setIsShown(true);
    if (!isShown) return null;

    return (
        <section
            aria-label="AI service"
            data-testid="setup-service"
            className="mb-6 p-4 space-y-3 bg-surface border border-gold-edge rounded-xl shadow-2xs"
        >
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-ink-900">AI service</h2>
                <ProviderSelect
                    name="AI service"
                    value={service}
                    options={PROVIDER_TABS}
                    onChange={(id) => pickMainService(source, id)}
                />
            </div>
            {isKeyedService(service) && key ? (
                <ServiceKeyField
                    key={service}
                    service={service}
                    value={key.value}
                    onChange={key.set}
                    whenEmpty={isAsked ? 'A story needs a key first' : ''}
                    saysWhereKept
                    inputRef={keyInputRef}
                />
            ) : (
                <button
                    type="button"
                    onClick={() => useUiStore.getState().openModelSettings()}
                    className="min-h-11 md:min-h-0 text-xs font-semibold text-gold-ink hover:underline cursor-pointer"
                >
                    Set up in Settings
                </button>
            )}
        </section>
    );
}
