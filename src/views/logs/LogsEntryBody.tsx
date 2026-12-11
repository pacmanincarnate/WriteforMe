/**
 * @module views/logs/LogsEntryBody
 * Verbose log entry body: error banners, request parameters, response, and telemetry.
 */

import { AlertOctagon, AlertTriangle, ArrowRight, ArrowUpRight, Brain, CheckCircle2, ChevronDown, Maximize2, MessageSquare } from '@/components/icons';
import { type VerboseLogParameters } from '@/domain/story';
import { LogCacheTokens, LogCost } from './LogCallFigures';
import type { LogsViewEntry, LogsViewProps } from './logsTypes';

type LogsEntryBodyProps = Pick<
    LogsViewProps,
    | 'openLogDetailModal'
> & {
    entry: LogsViewEntry;
    isSuccess: boolean;
    isDelay: boolean;
    isValidation: boolean;
    isError: boolean;
    p: VerboseLogParameters;
};

export function LogsEntryBody({
    entry,
    isSuccess,
    isDelay,
    isValidation,
    isError,
    p,
    openLogDetailModal,
}: LogsEntryBodyProps) {
    return (
                                <div className="p-4 sm:p-5 space-y-3 text-xs font-mono leading-relaxed">
                                    {isError && (
                                        <div className="bg-rose-50/90 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-800 rounded-xl p-3.5 sm:p-4 text-xs font-sans space-y-2.5 text-rose-950 dark:text-rose-100 shadow-2xs">
                                            <div className="flex items-center gap-1.5 font-bold font-mono text-rose-800 dark:text-rose-300 uppercase tracking-wider text-[0.6875rem]">
                                                <AlertOctagon
                                                    size={14}
                                                    className="text-rose-600 shrink-0"
                                                />
                                                <span>Failure / Error Detected</span>
                                            </div>
                                            <div className="font-mono text-xs whitespace-pre-wrap leading-relaxed bg-white/85 dark:bg-black/40 p-3 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-900 dark:text-rose-200">
                                                {entry.validationSummary || entry.error || entry.prompt}
                                            </div>
                                            {entry.actionTaken && (
                                                <div className="flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/70 p-2.5 rounded-lg font-sans font-medium">
                                                    <ArrowRight
                                                        size={14}
                                                        className="text-amber-600 shrink-0 mt-0.5"
                                                    />
                                                    <div>
                                                        <span className="font-bold text-amber-900 dark:text-amber-100 uppercase tracking-wider text-[0.625rem] font-mono mr-1">
                                                            [Next Pipeline Action]
                                                        </span>
                                                        {entry.actionTaken}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {isValidation && isSuccess && (
                                        <div className="bg-sage-tint/60 border border-sage-edge rounded-xl p-3.5 text-xs font-sans text-sage-950 space-y-1.5 shadow-2xs">
                                            <div className="flex items-center gap-1.5 font-bold font-mono text-sage-800 uppercase tracking-wider text-[0.6875rem]">
                                                <CheckCircle2
                                                    size={13}
                                                    className="text-sage-600 shrink-0"
                                                />
                                                <span>Validation Gate Passed</span>
                                            </div>
                                            <div className="font-sans text-sage-900 text-xs">
                                                {entry.validationSummary || entry.prompt}
                                            </div>
                                            {entry.actionTaken && (
                                                <div className="text-[0.6875rem] font-mono text-sage-700 pt-0.5 flex items-center gap-1">
                                                    <ArrowRight
                                                        size={11}
                                                        className="text-sage-600 shrink-0"
                                                    />
                                                    <span>
                                                        <strong>Next Action:</strong> {entry.actionTaken}
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {!isError && !isValidation && entry.validationSummary && (
                                        <div
                                            className={`p-3 rounded-xl border text-xs font-sans ${
                                                isDelay
                                                    ? 'bg-azure-tint border-azure-edge text-azure-900'
                                                    : 'bg-inset border-edge-strong text-ink-800'
                                            }`}
                                        >
                                            <span className="font-bold uppercase tracking-wider text-[0.625rem] opacity-75 mr-2 font-mono">
                                                [Step Status]
                                            </span>
                                            {entry.validationSummary}
                                        </div>
                                    )}

                                    {entry.errors && entry.errors.length > 0 && (
                                        <div className="bg-amber-50/80 border border-amber-300 rounded-xl p-3 text-xs font-sans text-amber-950 space-y-1">
                                            <div className="font-bold flex items-center gap-1 text-[0.6875rem] text-amber-900 font-mono">
                                                <AlertTriangle size={13} className="text-amber-700" />
                                                <span>
                                                    Retry History ({entry.errors.length} retry backoff
                                                    event{entry.errors.length > 1 ? 's' : ''}):
                                                </span>
                                            </div>
                                            {entry.errors.map((errItem, eIdx) => {
                                                const normalizedErr =
                                                    typeof errItem === 'string'
                                                        ? { error: errItem }
                                                        : errItem;
                                                return (
                                                    <div
                                                        key={eIdx}
                                                        className="font-mono text-[0.6875rem] pl-4 text-amber-800"
                                                    >
                                                        • Attempt #{normalizedErr.attempt || eIdx + 1}{' '}
                                                        [{normalizedErr.timestamp || 'retry'}]:{' '}
                                                        {normalizedErr.error}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {entry.modelUsed && (
                                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-600 bg-inset p-3 rounded-xl border border-edge-strong font-sans">
                                            <div>
                                                Model:{' '}
                                                <span className="text-ink-900 font-bold font-mono">
                                                    {entry.modelUsed}
                                                </span>
                                            </div>
                                            {entry.modelRole && (
                                                <div>
                                                    Role:{' '}
                                                    <span className="text-gold-ink font-bold uppercase font-mono">
                                                        {entry.modelRole}
                                                    </span>
                                                </div>
                                            )}
                                            {entry.modelSize && (
                                                <div>
                                                    Size Target:{' '}
                                                    <span className="text-gold-ink font-bold uppercase font-mono">
                                                        {entry.modelSize}
                                                    </span>
                                                </div>
                                            )}
                                            {entry.provider && (
                                                <div>
                                                    Provider:{' '}
                                                    <span className="text-ink-800 uppercase font-bold">
                                                        {entry.provider}
                                                    </span>
                                                </div>
                                            )}
                                            {entry.stepTier && (
                                                <div>
                                                    Tier:{' '}
                                                    <span className="text-gold-ink font-bold font-mono">
                                                        {entry.stepTier}
                                                    </span>
                                                </div>
                                            )}
                                            {entry.stepId && (
                                                <div>
                                                    Step:{' '}
                                                    <span className="text-ink-900 font-bold font-mono">
                                                        #{entry.stepId}
                                                        {entry.stepTitle ? ` (${entry.stepTitle})` : ''}
                                                    </span>
                                                </div>
                                            )}
                                            {Boolean(p.maxTokens) && (
                                                <div>
                                                    Max Output:{' '}
                                                    <span className="font-mono font-bold text-ink-800">
                                                        {p.maxTokens?.toLocaleString()} tok
                                                    </span>
                                                </div>
                                            )}
                                            {p.temperature !== undefined && (
                                                <div>
                                                    Temp:{' '}
                                                    <span className="font-mono font-bold text-ink-800">
                                                        {p.temperature}
                                                    </span>
                                                </div>
                                            )}
                                            {p.timeoutSeconds !== undefined &&
                                                p.timeoutSeconds > 0 && (
                                                    <div>
                                                        Timeout:{' '}
                                                        <span className="font-mono font-bold text-ink-800">
                                                            {p.timeoutSeconds}s
                                                        </span>
                                                    </div>
                                                )}
                                            {p.thinking && p.thinking.enabled && (
                                                <div className="text-plum-900 font-medium">
                                                    Thinking:{' '}
                                                    <span className="font-mono font-bold text-plum-800">
                                                        {p.thinking.budget} tok ({p.thinking.effort})
                                                    </span>
                                                </div>
                                            )}
                                            {entry.promptTokens !== null &&
                                                entry.promptTokens !== undefined && (
                                                    <div className="flex items-center gap-1 text-sage-900 font-bold">
                                                        <ArrowUpRight
                                                            size={12}
                                                            className="text-sage-700"
                                                        />
                                                        Sent Tokens:{' '}
                                                        <span className="font-mono text-sage-800">
                                                            {entry.promptTokens.toLocaleString()}
                                                        </span>
                                                    </div>
                                                )}
                                            <LogCacheTokens entry={entry} />
                                            {entry.thinkingTokens !== null &&
                                            entry.thinkingTokens !== undefined ? (
                                                <div className="flex items-center gap-1 text-plum-900 font-bold">
                                                    <Brain size={12} className="text-plum-600" />
                                                    Thinking Tokens:{' '}
                                                    <span className="font-mono text-plum-800">
                                                        {entry.thinkingTokens.toLocaleString()}
                                                    </span>
                                                </div>
                                            ) : entry.reasoningTokensUsed !== null &&
                                              entry.reasoningTokensUsed !== undefined ? (
                                                <div className="flex items-center gap-1 text-plum-900 font-bold">
                                                    <Brain size={12} className="text-plum-600" />
                                                    Thinking Tokens:{' '}
                                                    <span className="font-mono text-plum-800">
                                                        {entry.reasoningTokensUsed.toLocaleString()}
                                                    </span>
                                                </div>
                                            ) : null}
                                            {entry.responseTokens !== null &&
                                                entry.responseTokens !== undefined && (
                                                    <div className="flex items-center gap-1 text-blue-900 font-bold">
                                                        <MessageSquare
                                                            size={12}
                                                            className="text-blue-600"
                                                        />
                                                        Response Tokens:{' '}
                                                        <span className="font-mono text-blue-800">
                                                            {entry.responseTokens.toLocaleString()}
                                                        </span>
                                                    </div>
                                                )}
                                            {((entry.promptTokens !== null &&
                                                entry.promptTokens !== undefined) ||
                                                (entry.tokensUsed !== null &&
                                                    entry.tokensUsed !== undefined)) && (
                                                <div className="flex items-center gap-1 text-ink-700 font-bold sm:ml-auto">
                                                    <span className="text-ink-500 font-normal">
                                                        Total:
                                                    </span>{' '}
                                                    <span className="font-mono text-ink-900 font-bold">
                                                        {(
                                                            entry.tokensUsed ??
                                                            (entry.promptTokens || 0) +
                                                                (entry.thinkingTokens ||
                                                                    entry.reasoningTokensUsed ||
                                                                    0) +
                                                                (entry.responseTokens || 0)
                                                        ).toLocaleString()}{' '}
                                                        tok
                                                    </span>
                                                    <LogCost entry={entry} />
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {(entry.response || entry.responseSnippet) && (
                                        <div>
                                            <div className="text-[0.625rem] text-ink-400 font-bold uppercase mb-1 flex items-center justify-between font-mono">
                                                <div className="flex items-center gap-1">
                                                    <CheckCircle2
                                                        size={11}
                                                        className="text-sage-600"
                                                    />{' '}
                                                    Response Output Preview
                                                </div>
                                                <button
                                                    onClick={() =>
                                                        openLogDetailModal('response', entry)
                                                    }
                                                    className="text-[0.6875rem] text-blue-700 hover:text-blue-900 flex items-center gap-1 font-sans font-bold hover:underline cursor-pointer"
                                                >
                                                    Pop-up Response Window <Maximize2 size={11} />
                                                </button>
                                            </div>
                                            <div className="text-ink-800 text-xs bg-inset p-3 rounded-xl border border-edge-strong whitespace-pre-wrap break-words max-h-36 overflow-y-auto custom-scrollbar">
                                                {entry.responseSnippet || entry.response}
                                            </div>
                                        </div>
                                    )}

                                    {entry.reasoningText && (
                                        <div>
                                            <div className="text-[0.625rem] text-ink-400 font-bold uppercase mb-1 flex items-center justify-between font-mono">
                                                <div className="flex items-center gap-1">
                                                    <Brain size={11} className="text-gold-ink" />{' '}
                                                    Model Reasoning / Thoughts
                                                </div>
                                                <button
                                                    onClick={() =>
                                                        openLogDetailModal('thinking', entry)
                                                    }
                                                    className="text-[0.6875rem] text-plum-700 hover:text-plum-900 flex items-center gap-1 font-sans font-bold hover:underline cursor-pointer"
                                                >
                                                    Pop-up Thinking Window <Maximize2 size={11} />
                                                </button>
                                            </div>
                                            <details className="group bg-inset p-3 rounded-xl border border-edge-strong">
                                                <summary className="text-xs text-ink-600 cursor-pointer select-none outline-none group-open:mb-2 hover:text-ink-900 transition-colors flex items-center gap-1 justify-between font-sans">
                                                    <span>
                                                        Click to expand inline thoughts (
                                                        {entry.reasoningText.split(/\s+/).length}{' '}
                                                        words)
                                                    </span>
                                                    <ChevronDown
                                                        size={14}
                                                        className="transform transition-transform group-open:rotate-180 text-ink-400"
                                                    />
                                                </summary>
                                                <div className="text-ink-700 text-xs whitespace-pre-wrap max-h-60 overflow-y-auto custom-scrollbar border-t border-edge-strong pt-2 leading-relaxed font-mono">
                                                    {entry.reasoningText}
                                                </div>
                                            </details>
                                        </div>
                                    )}

                                    {!isDelay && (entry.prompt || entry.systemPrompt) && (
                                        <div className="space-y-2 pt-1 border-t border-edge-strong">
                                            <div className="flex items-center justify-between">
                                                <div className="text-[0.625rem] text-ink-400 font-bold uppercase font-mono flex items-center gap-1">
                                                    <ArrowUpRight
                                                        size={11}
                                                        className="text-sage-600"
                                                    />{' '}
                                                    Sent Context &amp; Prompts
                                                    {entry.promptTokens !== null &&
                                                        entry.promptTokens !== undefined && (
                                                            <span className="text-sage-800 font-bold ml-1">
                                                                ({entry.promptTokens.toLocaleString()}{' '}
                                                                tok)
                                                            </span>
                                                        )}
                                                </div>
                                                <button
                                                    onClick={() =>
                                                        openLogDetailModal('prompt', entry)
                                                    }
                                                    className="text-[0.6875rem] text-sage-700 hover:text-sage-900 flex items-center gap-1 font-sans font-bold hover:underline cursor-pointer"
                                                >
                                                    Pop-up Prompt Window <Maximize2 size={11} />
                                                </button>
                                            </div>
                                            {entry.finalSystemPrompt &&
                                                entry.finalSystemPrompt !== entry.systemPrompt && (
                                                    <div>
                                                        <div className="text-[0.625rem] text-ink-400 font-bold uppercase mb-1 font-mono">
                                                            Effective System Prompt (With Injected
                                                            Directives)
                                                        </div>
                                                        <div className="text-ink-700 whitespace-pre-wrap max-h-28 overflow-y-auto bg-inset p-3 rounded-xl border border-edge-strong custom-scrollbar text-xs leading-relaxed">
                                                            {entry.finalSystemPrompt}
                                                        </div>
                                                    </div>
                                                )}
                                            {entry.systemPrompt &&
                                                (!entry.finalSystemPrompt ||
                                                    entry.finalSystemPrompt ===
                                                        entry.systemPrompt) && (
                                                    <div>
                                                        <div className="text-[0.625rem] text-ink-400 font-bold uppercase mb-1 font-mono">
                                                            System Prompt
                                                        </div>
                                                        <div className="text-ink-700 whitespace-pre-wrap max-h-28 overflow-y-auto bg-inset p-3 rounded-xl border border-edge-strong custom-scrollbar text-xs leading-relaxed">
                                                            {entry.systemPrompt}
                                                        </div>
                                                    </div>
                                                )}
                                            {entry.prompt && (
                                                <div>
                                                    <div className="text-[0.625rem] text-ink-400 font-bold uppercase mb-1 font-mono">
                                                        User Prompt
                                                    </div>
                                                    <div className="text-ink-800 whitespace-pre-wrap max-h-40 overflow-y-auto bg-inset p-3 rounded-xl border border-edge-strong text-xs custom-scrollbar leading-relaxed">
                                                        {entry.prompt}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
    );
}
