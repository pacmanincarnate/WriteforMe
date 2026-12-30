import { DEFAULT_SERVICE_URLS } from '@/config/endpoints';

export type ProviderId =
    | 'gemini'
    | 'openrouter'
    | 'nanogpt'
    | 'anthropic'
    | 'koboldcpp'
    | 'basalt'
    | 'codex'
    | 'claude';

/** What each provider is called on screen. */
export const PROVIDER_NAMES: Record<ProviderId, string> = {
    gemini: 'Gemini',
    openrouter: 'OpenRouter',
    nanogpt: 'nano-GPT',
    anthropic: 'Anthropic',
    koboldcpp: 'KoboldCPP',
    basalt: 'Basalt (Local OpenAI)',
    codex: 'Codex Bridge',
    claude: 'Claude Code'
};

/**
 * Providers served by a local CLI bridge (codex-bridge.js, claude-bridge.js). Both speak the same
 * OpenAI-compatible contract and run on the user's own CLI login, so they share one code path.
 */
export const CLI_BRIDGE_DEFAULT_URLS = {
    codex: DEFAULT_SERVICE_URLS.codexBridge,
    claude: DEFAULT_SERVICE_URLS.claudeBridge
} as const;
export type CliBridgeProviderId = keyof typeof CLI_BRIDGE_DEFAULT_URLS;

export function isCliBridgeProvider(provider: unknown): provider is CliBridgeProviderId {
    return provider === 'codex' || provider === 'claude';
}

/** A provider that runs on this computer (KoboldCPP, Basalt, or a CLI bridge) rather than a cloud API. */
export function isLocalProvider(provider: unknown): boolean {
    return provider === 'koboldcpp' || provider === 'basalt' || isCliBridgeProvider(provider);
}
export type ModelRole = 'all' | 'dev' | 'review' | 'prose';

export interface ModelDescriptor {
    id: string;
    name: string;
    description?: string;
    contextLength?: number;
    capabilities?: {
        vision?: boolean;
        json?: boolean;
        reasoning?: boolean;
        [key: string]: unknown;
    };
}
