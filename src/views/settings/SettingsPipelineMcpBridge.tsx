/**
 * @module views/settings/SettingsPipelineMcpBridge
 * Antigravity MCP bridge toggle and connection status.
 */

import type { SettingsPipelineTabProps } from './settingsTypes';

type SettingsPipelineMcpBridgeProps = Pick<
    SettingsPipelineTabProps,
    | 'enableMcpBridge'
    | 'setEnableMcpBridge'
    | 'isMcpConnected'
    | 'setMcpRetryTrigger'
>;

export function SettingsPipelineMcpBridge({
    enableMcpBridge,
    setEnableMcpBridge,
    isMcpConnected,
    setMcpRetryTrigger,
}: SettingsPipelineMcpBridgeProps) {
    return (
            <div className="flex items-center justify-between p-4 bg-inset border border-edge-strong rounded-xl">
                <div className="space-y-0.5 pr-4">
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-ink-900 uppercase tracking-wider font-mono">
                            Antigravity MCP Bridge
                        </span>
                        {isMcpConnected ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.625rem] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                Connected (:3002)
                            </span>
                        ) : enableMcpBridge ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.625rem] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                                Disconnected
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.625rem] font-medium bg-mist-200 text-ink-500 border border-edge">
                                Disabled
                            </span>
                        )}
                    </div>
                    <p className="text-xs text-ink-500">
                        Connects to local MCP relay on port 3002 for live Antigravity pair programming. Disabled by
                        default to prevent connection errors when the server isn&apos;t running.
                    </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    {enableMcpBridge && !isMcpConnected && (
                        <button
                            type="button"
                            onClick={() => setMcpRetryTrigger((prev) => prev + 1)}
                            className="px-2.5 py-1 text-[0.6875rem] font-bold rounded-lg border border-edge hover:bg-mist-200 transition-colors text-ink-700 cursor-pointer"
                            title="Retry connecting to MCP server on port 3002"
                        >
                            Retry
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setEnableMcpBridge(!enableMcpBridge)}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            enableMcpBridge ? 'bg-btn' : 'bg-mist-300'
                        }`}
                        aria-label="Toggle Antigravity MCP Bridge"
                    >
                        <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-surface transition-transform shadow-sm ${
                                enableMcpBridge ? 'translate-x-6' : 'translate-x-1'
                            }`}
                        />
                    </button>
                </div>
            </div>
    );
}
