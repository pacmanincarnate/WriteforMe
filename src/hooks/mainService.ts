/**
 * @module hooks/mainService
 * The one place that knows which setting holds which service's key, and what changes when the main
 * service does. Settings and New Story both use it.
 */

import { getDefaultModelForProvider, type KeyedService } from '@/services/llm';
import { useSettingsStore } from '@/stores';

interface MainServicePick {
    devProvider: string;
    setDevProvider: (service: string) => void;
    setApiProvider: (service: string) => void;
    setDevModel: (model: string) => void;
    setKoboldModel: (model: string) => void;
}

export interface ServiceKeySource {
    apiKey: string;
    setApiKey: (key: string) => void;
    openRouterKey: string;
    setOpenRouterKey: (key: string) => void;
    nanoGptKey: string;
    setNanoGptKey: (key: string) => void;
    anthropicKey: string;
    setAnthropicKey: (key: string) => void;
}

export type MainServiceSource = MainServicePick & ServiceKeySource;

export interface ServiceKey {
    value: string;
    set: (key: string) => void;
}

export function serviceKeys(source: ServiceKeySource): Record<KeyedService, ServiceKey> {
    return {
        gemini: { value: source.apiKey, set: source.setApiKey },
        openrouter: { value: source.openRouterKey, set: source.setOpenRouterKey },
        nanogpt: { value: source.nanoGptKey, set: source.setNanoGptKey },
        anthropic: { value: source.anthropicKey, set: source.setAnthropicKey }
    };
}

/** Another service's model id means nothing to the new one, so its own last model comes with it. */
export function pickMainService(source: MainServicePick, service: string): void {
    if (service === source.devProvider) return;
    const model = getDefaultModelForProvider(service, useSettingsStore.getState().getModelSettingsSnapshot());
    source.setDevProvider(service);
    source.setApiProvider(service);
    source.setDevModel(model);
    if (service === 'koboldcpp') source.setKoboldModel(model);
}
