/**
 * @module views/settings/SettingsModelsOtherApiKeys
 * Step 1 disclosure: expandable per-provider API key fields.
 */

import { ChevronDown } from '@/components';
import { DEFAULT_SERVICE_URLS } from '@/config';
import { CLI_BRIDGE_DEFAULT_URLS } from '@/types';
import type { SettingsModelsTabProps } from './settingsTypes';

type SettingsModelsOtherApiKeysProps = Pick<
    SettingsModelsTabProps,
    | 'devProvider'
    | 'apiKey'
    | 'setApiKey'
    | 'openRouterKey'
    | 'setOpenRouterKey'
    | 'nanoGptKey'
    | 'setNanoGptKey'
    | 'anthropicKey'
    | 'setAnthropicKey'
    | 'koboldUrl'
    | 'setKoboldUrl'
    | 'basaltUrl'
    | 'setBasaltUrl'
    | 'codexUrl'
    | 'setCodexUrl'
    | 'claudeUrl'
    | 'setClaudeUrl'
    | 'showOtherApiKeys'
    | 'setShowOtherApiKeys'
>;

export function SettingsModelsOtherApiKeys({
    devProvider,
    apiKey,
    setApiKey,
    openRouterKey,
    setOpenRouterKey,
    nanoGptKey,
    setNanoGptKey,
    anthropicKey,
    setAnthropicKey,
    koboldUrl,
    setKoboldUrl,
    basaltUrl,
    setBasaltUrl,
    codexUrl,
    setCodexUrl,
    claudeUrl,
    setClaudeUrl,
    showOtherApiKeys,
    setShowOtherApiKeys,
}: SettingsModelsOtherApiKeysProps) {
    return (
                <div>
                    <button
                        type="button"
                        onClick={() => setShowOtherApiKeys((prev) => !prev)}
                        className="text-xs text-ink-600 hover:text-ink-900 flex items-center gap-1.5 font-medium py-1 cursor-pointer transition-colors"
                    >
                        <ChevronDown
                            size={14}
                            className={`transition-transform duration-200 ${showOtherApiKeys ? 'rotate-180' : ''}`}
                        />
                        <span>
                            {showOtherApiKeys
                                ? 'Hide Other Provider Credentials'
                                : 'Configure Other Providers & Backup Keys'}
                        </span>
                    </button>

                    {showOtherApiKeys && (
                        <div className="mt-3 space-y-3 pt-3 border-t border-edge-strong animate-fade-in">
                            {devProvider !== 'gemini' && (
                                <div className="p-3 bg-inset border border-edge-strong rounded-xl space-y-1.5">
                                    <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono block">
                                        Google Gemini API Key
                                    </span>
                                    <input
                                        type="password"
                                        value={apiKey}
                                        onChange={(e) => setApiKey(e.target.value)}
                                        className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold outline-none font-mono"
                                        placeholder="AIzaSy..."
                                    />
                                </div>
                            )}
                            {devProvider !== 'openrouter' && (
                                <div className="p-3 bg-inset border border-edge-strong rounded-xl space-y-1.5">
                                    <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono block">
                                        OpenRouter API Key
                                    </span>
                                    <input
                                        type="password"
                                        value={openRouterKey}
                                        onChange={(e) => setOpenRouterKey(e.target.value)}
                                        className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold outline-none font-mono"
                                        placeholder="sk-or-..."
                                    />
                                </div>
                            )}
                            {devProvider !== 'nanogpt' && (
                                <div className="p-3 bg-inset border border-edge-strong rounded-xl space-y-1.5">
                                    <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono block">
                                        nano-GPT API Key
                                    </span>
                                    <input
                                        type="password"
                                        value={nanoGptKey}
                                        onChange={(e) => setNanoGptKey(e.target.value)}
                                        className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold outline-none font-mono"
                                        placeholder="sk-nano-..."
                                    />
                                </div>
                            )}
                            {devProvider !== 'anthropic' && (
                                <div className="p-3 bg-inset border border-edge-strong rounded-xl space-y-1.5">
                                    <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono block">
                                        Anthropic API Key
                                    </span>
                                    <input
                                        type="password"
                                        value={anthropicKey}
                                        onChange={(e) => setAnthropicKey(e.target.value)}
                                        className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold outline-none font-mono"
                                        placeholder="sk-ant-..."
                                    />
                                </div>
                            )}
                            {devProvider !== 'koboldcpp' && (
                                <div className="p-3 bg-inset border border-edge-strong rounded-xl space-y-1.5">
                                    <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono block">
                                        KoboldCPP URL
                                    </span>
                                    <input
                                        type="text"
                                        value={koboldUrl}
                                        onChange={(e) => setKoboldUrl(e.target.value)}
                                        className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold outline-none font-mono"
                                        placeholder={DEFAULT_SERVICE_URLS.koboldcpp}
                                    />
                                </div>
                            )}
                            {devProvider !== 'basalt' && (
                                <div className="p-3 bg-inset border border-edge-strong rounded-xl space-y-1.5">
                                    <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono block">
                                        Basalt / Local OpenAI URL
                                    </span>
                                    <input
                                        type="text"
                                        value={basaltUrl}
                                        onChange={(e) => setBasaltUrl(e.target.value)}
                                        className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold outline-none font-mono"
                                        placeholder={DEFAULT_SERVICE_URLS.basalt}
                                    />
                                </div>
                            )}
                            {devProvider !== 'codex' && (
                                <div className="p-3 bg-inset border border-edge-strong rounded-xl space-y-1.5">
                                    <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono block">
                                        Codex Bridge URL
                                    </span>
                                    <input
                                        type="text"
                                        value={codexUrl}
                                        onChange={(e) => setCodexUrl(e.target.value)}
                                        className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold outline-none font-mono"
                                        placeholder={CLI_BRIDGE_DEFAULT_URLS.codex}
                                    />
                                </div>
                            )}
                            {devProvider !== 'claude' && (
                                <div className="p-3 bg-inset border border-edge-strong rounded-xl space-y-1.5">
                                    <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono block">
                                        Claude Code Bridge URL
                                    </span>
                                    <input
                                        type="text"
                                        value={claudeUrl}
                                        onChange={(e) => setClaudeUrl(e.target.value)}
                                        className="w-full bg-surface border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold outline-none font-mono"
                                        placeholder={CLI_BRIDGE_DEFAULT_URLS.claude}
                                    />
                                </div>
                            )}
                        </div>
                    )}
                </div>
    );
}
