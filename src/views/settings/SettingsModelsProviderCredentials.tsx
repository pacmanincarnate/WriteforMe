/**
 * @module views/settings/SettingsModelsProviderCredentials
 * Step 1: provider switcher and the prominent active-provider credential box.
 */

import { RefreshCw } from '@/components';
import { CLOUD_API_URLS, DEFAULT_SERVICE_URLS, DEFAULT_TOKEN_LIMITS } from '@/config';
import { CLI_BRIDGE_DEFAULT_URLS } from '@/types';
import type { SettingsModelsTabProps } from './settingsTypes';
import { PROVIDER_TABS, readKoboldGlobalModel } from './settingsModelHelpers';
import { ProviderSelect } from './ProviderSelect';

type SettingsModelsProviderCredentialsProps = Pick<
    SettingsModelsTabProps,
    | 'devProvider'
    | 'setDevProvider'
    | 'setApiProvider'
    | 'setDevModel'
    | 'apiKey'
    | 'setApiKey'
    | 'openRouterKey'
    | 'setOpenRouterKey'
    | 'openRouterMaxTokens'
    | 'setOpenRouterMaxTokens'
    | 'nanoGptKey'
    | 'setNanoGptKey'
    | 'anthropicKey'
    | 'setAnthropicKey'
    | 'anthropicModel'
    | 'koboldUrl'
    | 'setKoboldUrl'
    | 'koboldModel'
    | 'setKoboldModel'
    | 'koboldLoadedModel'
    | 'codexUrl'
    | 'setCodexUrl'
    | 'codexStatus'
    | 'codexEmbeddingStatus'
    | 'refreshCodexModels'
    | 'claudeUrl'
    | 'setClaudeUrl'
    | 'claudeModel'
    | 'claudeStatus'
    | 'refreshClaudeModels'
    | 'basaltUrl'
    | 'setBasaltUrl'
    | 'basaltModel'
    | 'basaltStatus'
    | 'refreshBasaltModels'
>;

export function SettingsModelsProviderCredentials({
    devProvider,
    setDevProvider,
    setApiProvider,
    setDevModel,
    apiKey,
    setApiKey,
    openRouterKey,
    setOpenRouterKey,
    openRouterMaxTokens,
    setOpenRouterMaxTokens,
    nanoGptKey,
    setNanoGptKey,
    anthropicKey,
    setAnthropicKey,
    anthropicModel,
    koboldUrl,
    setKoboldUrl,
    koboldModel,
    setKoboldModel,
    koboldLoadedModel,
    codexUrl,
    setCodexUrl,
    codexStatus,
    codexEmbeddingStatus,
    refreshCodexModels,
    claudeUrl,
    setClaudeUrl,
    claudeModel,
    claudeStatus,
    refreshClaudeModels,
    basaltUrl,
    setBasaltUrl,
    basaltModel,
    basaltStatus,
    refreshBasaltModels,
}: SettingsModelsProviderCredentialsProps) {
    return (
        <>
                <div>
                    <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-ink-900 font-serif tracking-tight">
                            1. Choose AI Provider &amp; Credentials
                        </h3>
                    </div>
                    <p className="text-xs text-ink-500 mt-1">
                        Select your primary AI service and enter your API key or local endpoint. Credentials remain
                        stored locally in your browser.
                    </p>
                </div>

                {/* Provider Switcher */}
                <div>
                    <ProviderSelect
                        name="Model service"
                        value={devProvider}
                        options={PROVIDER_TABS}
                        onChange={(id) => {
                                    setDevProvider(id);
                                    setApiProvider(id);
                                    if (id === 'koboldcpp') {
                                        const km =
                                            koboldLoadedModel ||
                                            readKoboldGlobalModel() ||
                                            koboldModel ||
                                            'koboldcpp';
                                        setDevModel(km);
                                        setKoboldModel(km);
                                    }
                                    // Another provider's model id means nothing to the Claude CLI.
                                    if (id === 'claude' && devProvider !== 'claude') setDevModel(claudeModel);
                                    // Nor to the Anthropic API, which only serves Claude models.
                                    if (id === 'anthropic' && devProvider !== 'anthropic') {
                                        setDevModel(anthropicModel);
                                    }
                                    if (id === 'basalt' && devProvider !== 'basalt') {
                                        setDevModel(basaltModel);
                                    }
                                }}
                    />
                </div>

                {/* Prominent Active Provider Credential Box */}
                <div className="p-4 bg-inset border border-edge-strong rounded-xl space-y-3 shadow-2xs">
                    {devProvider === 'gemini' && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono">
                                    Google Gemini API Key
                                </span>
                            </div>
                            <input
                                type="password"
                                value={apiKey}
                                onChange={(e) => setApiKey(e.target.value)}
                                className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                placeholder="AIzaSy..."
                            />
                            <p className="text-[0.6875rem] text-ink-500">
                                Get your key from{' '}
                                <a
                                    href={CLOUD_API_URLS.geminiApiKeysPage}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-gold-ink hover:underline font-medium"
                                >
                                    Google AI Studio
                                </a>
                                . Free tier available.
                            </p>
                        </div>
                    )}

                    {devProvider === 'openrouter' && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono">
                                    OpenRouter API Key
                                </span>
                            </div>
                            <input
                                type="password"
                                value={openRouterKey}
                                onChange={(e) => setOpenRouterKey(e.target.value)}
                                className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                placeholder="sk-or-..."
                            />
                            <p className="text-[0.6875rem] text-ink-500">
                                Get your key from{' '}
                                <a
                                    href={CLOUD_API_URLS.openRouterKeysPage}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-gold-ink hover:underline font-medium"
                                >
                                    OpenRouter.ai
                                </a>
                                .
                            </p>
                            <div className="pt-2 border-t border-edge-strong space-y-1">
                                <div className="flex items-center justify-between">
                                    <label
                                        htmlFor="openrouter-max-tokens"
                                        className="block text-xs font-bold text-ink-500 uppercase font-mono"
                                    >
                                        Max Output Tokens
                                    </label>
                                    <span className="text-xs font-mono font-bold text-gold-ink">
                                        {(
                                            openRouterMaxTokens ||
                                            DEFAULT_TOKEN_LIMITS.openRouterMaxTokens
                                        ).toLocaleString()}{' '}
                                        tok
                                    </span>
                                </div>
                                <select
                                    id="openrouter-max-tokens"
                                    value={
                                        openRouterMaxTokens ||
                                        DEFAULT_TOKEN_LIMITS.openRouterMaxTokens
                                    }
                                    onChange={(e) => setOpenRouterMaxTokens(parseInt(e.target.value, 10))}
                                    className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 outline-none focus:border-gold transition-colors font-mono"
                                >
                                    <option value={32768}>32,768 (32k)</option>
                                    <option value={65536}>65,536 (64k - Default &amp; Recommended)</option>
                                    <option value={98304}>98,304 (96k - Extended)</option>
                                    <option value={131072}>131,072 (128k - Maximum Headroom)</option>
                                </select>
                                <p className="text-[0.6875rem] text-ink-500">
                                    Guarantees ample output token ceiling so reasoning models (Claude 3.7, DeepSeek
                                    R1, Gemini 3.8, o1/o3-mini) do not exhaust their token budget during thinking.
                                </p>
                            </div>
                        </div>
                    )}

                    {devProvider === 'nanogpt' && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono">
                                    nano-GPT API Key
                                </span>
                            </div>
                            <input
                                type="password"
                                value={nanoGptKey}
                                onChange={(e) => setNanoGptKey(e.target.value)}
                                className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                placeholder="sk-nano-..."
                            />
                            <p className="text-[0.6875rem] text-ink-500">
                                Get your key from{' '}
                                <a
                                    href={CLOUD_API_URLS.nanoGptHomePage}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-gold-ink hover:underline font-medium"
                                >
                                    nano-gpt.com
                                </a>
                                .
                            </p>
                        </div>
                    )}

                    {devProvider === 'anthropic' && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono">
                                    Anthropic API Key
                                </span>
                            </div>
                            <input
                                type="password"
                                value={anthropicKey}
                                onChange={(e) => setAnthropicKey(e.target.value)}
                                className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                placeholder="sk-ant-..."
                            />
                            <p className="text-[0.6875rem] text-ink-500">
                                Get your key from the{' '}
                                <a
                                    href={CLOUD_API_URLS.anthropicKeysPage}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-gold-ink hover:underline font-medium"
                                >
                                    Anthropic Console
                                </a>
                                . Calls go straight from this browser to Anthropic and are billed to that key.
                            </p>
                        </div>
                    )}

                    {devProvider === 'koboldcpp' && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono">
                                    KoboldCPP Endpoint (Local)
                                </span>
                            </div>
                            <input
                                type="text"
                                value={koboldUrl}
                                onChange={(e) => setKoboldUrl(e.target.value)}
                                className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                placeholder={DEFAULT_SERVICE_URLS.koboldcpp}
                            />
                            <p className="text-[0.6875rem] text-ink-500">
                                Default URL:{' '}
                                <code className="text-ink-700 font-semibold font-mono">
                                    {DEFAULT_SERVICE_URLS.koboldcpp}
                                </code>
                                .
                                KoboldCPP must be running locally.
                            </p>
                        </div>
                    )}

                    {devProvider === 'basalt' && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono">
                                    Basalt / Local OpenAI Endpoint
                                </span>
                            </div>
                            <input
                                type="text"
                                value={basaltUrl}
                                onChange={(e) => setBasaltUrl(e.target.value)}
                                className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                placeholder={DEFAULT_SERVICE_URLS.basalt}
                            />
                            <div className="flex items-center justify-between gap-3 pt-1">
                                <p className="text-[0.6875rem] text-ink-500 font-mono" role="status">
                                    {basaltStatus.online
                                        ? `Online (model: ${basaltStatus.model})`
                                        : basaltStatus.error || 'Checking endpoint...'}
                                </p>
                                <button
                                    type="button"
                                    onClick={refreshBasaltModels}
                                    className="text-xs text-gold-ink hover:text-ink-900 font-medium flex items-center gap-1 transition-colors"
                                >
                                    <RefreshCw size={11} /> Refresh
                                </button>
                            </div>
                            <p className="text-[0.6875rem] text-ink-500">
                                Default URL:{' '}
                                <code className="text-ink-700 font-semibold font-mono">
                                    {DEFAULT_SERVICE_URLS.basalt}
                                </code>
                                . Works with Basalt or any local OpenAI-compatible server (Ollama, LM Studio, llama.cpp).
                            </p>
                        </div>
                    )}

                    {devProvider === 'codex' && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono">
                                    Codex CLI Bridge Endpoint (Local)
                                </span>
                            </div>
                            <input
                                type="text"
                                value={codexUrl}
                                onChange={(e) => setCodexUrl(e.target.value)}
                                className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                placeholder={CLI_BRIDGE_DEFAULT_URLS.codex}
                            />
                            <div className="flex items-center justify-between gap-3 pt-1">
                                <p className="text-[0.6875rem] text-ink-500 font-mono" role="status">
                                    {codexStatus.online
                                        ? `Online (model: ${codexStatus.model})`
                                        : codexStatus.error || 'Checking bridge...'}
                                </p>
                                <button
                                    type="button"
                                    onClick={refreshCodexModels}
                                    className="text-xs text-gold-ink hover:text-ink-900 font-medium flex items-center gap-1 transition-colors"
                                >
                                    <RefreshCw size={11} /> Refresh
                                </button>
                            </div>
                            <p className="text-[0.6875rem] text-ink-500" role="status">
                                {codexEmbeddingStatus?.available === true
                                    ? `Local embeddings: ready (${(
                                          codexEmbeddingStatus.model || 'Xenova/bge-small-en-v1.5'
                                      )
                                          .split('/')
                                          .pop()})`
                                    : codexEmbeddingStatus?.available === false
                                      ? 'Local embeddings: package not installed — run npm install'
                                      : 'Local embeddings: unknown'}
                            </p>
                            <p className="text-[0.6875rem] text-ink-400">
                                Run <code className="text-ink-700 font-semibold font-mono">npm run codex-bridge</code>{' '}
                                in the project folder first. Uses your local Codex CLI login.
                            </p>
                        </div>
                    )}

                    {devProvider === 'claude' && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono">
                                    Claude Code Bridge Endpoint (Local)
                                </span>
                            </div>
                            <input
                                type="text"
                                value={claudeUrl}
                                onChange={(e) => setClaudeUrl(e.target.value)}
                                className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none transition-colors font-mono"
                                placeholder={CLI_BRIDGE_DEFAULT_URLS.claude}
                            />
                            <div className="flex items-center justify-between gap-3 pt-1">
                                <p className="text-[0.6875rem] text-ink-500 font-mono" role="status">
                                    {claudeStatus.online
                                        ? 'Online (signed in)'
                                        : claudeStatus.error || 'Checking bridge...'}
                                </p>
                                <button
                                    type="button"
                                    onClick={refreshClaudeModels}
                                    className="text-xs text-gold-ink hover:text-ink-900 font-medium flex items-center gap-1 transition-colors"
                                >
                                    <RefreshCw size={11} /> Refresh
                                </button>
                            </div>
                            <p className="text-[0.6875rem] text-ink-400">
                                Run <code className="text-ink-700 font-semibold font-mono">npm run claude-bridge</code>{' '}
                                in the project folder first. Uses your local Claude Code login (
                                <code className="text-ink-700 font-semibold font-mono">claude -p</code>), so usage
                                counts against your Claude plan.
                            </p>
                        </div>
                    )}
                </div>
        </>
    );
}
