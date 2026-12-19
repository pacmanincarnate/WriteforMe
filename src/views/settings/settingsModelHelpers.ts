/**
 * @module views/settings/settingsModelHelpers
 * Shared Models-tab provider catalogs and the Kobold global-model reader.
 */

import { getKoboldLoadedModelName } from '@/services/llm';

export function readKoboldGlobalModel(): string | undefined {
    return getKoboldLoadedModelName() || undefined;
}

export const PROVIDER_TABS = [
    { id: 'gemini', label: 'Gemini' },
    { id: 'openrouter', label: 'OpenRouter' },
    { id: 'nanogpt', label: 'nano-GPT' },
    { id: 'anthropic', label: 'Anthropic' },
    { id: 'koboldcpp', label: 'KoboldCPP' },
    { id: 'basalt', label: 'Basalt (Local OpenAI)' },
    { id: 'codex', label: 'Codex Bridge' },
    { id: 'claude', label: 'Claude Code' }
] as const;

/** Anthropic and Claude Code have no embedding endpoint, so they are not offered for RAG. */
export const EMBEDDING_PROVIDER_TABS = PROVIDER_TABS.filter(
    (p) => p.id !== 'claude' && p.id !== 'anthropic'
);

/** The desktop app's own llama.cpp model; offered only where the app can run it. */
export const BUILT_IN_EMBEDDING_TAB = { id: 'llamacpp', label: 'Built-in' } as const;

/** A step's own service list: the primary model's first, then every service. */
export const OVERRIDE_PROVIDER_TABS = [{ id: '', label: 'Same as primary' }, ...PROVIDER_TABS] as const;
