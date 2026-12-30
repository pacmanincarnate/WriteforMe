/**
 * @module views/settings/SettingsPipelineMcpBridge
 * The bridge to Antigravity, for people who work on the app itself.
 */

import { SettingGroup, SettingRow, Switch } from '@/components';
import type { SettingsPipelineTabProps } from './settingsTypes';

const BRIDGE = 'Antigravity MCP bridge';

type SettingsPipelineMcpBridgeProps = Pick<
    SettingsPipelineTabProps,
    'enableMcpBridge' | 'setEnableMcpBridge' | 'isMcpConnected' | 'setMcpRetryTrigger'
>;

export function SettingsPipelineMcpBridge({
    enableMcpBridge,
    setEnableMcpBridge,
    isMcpConnected,
    setMcpRetryTrigger
}: SettingsPipelineMcpBridgeProps) {
    return (
        <SettingGroup>
            <SettingRow
                title={BRIDGE}
                help="For developers. Connects to a relay on port 3002 of this computer."
            >
                {enableMcpBridge && (
                    <span role="status" className="text-xs text-ink-700">
                        {isMcpConnected ? 'Connected' : 'Not connected'}
                    </span>
                )}
                {enableMcpBridge && !isMcpConnected && (
                    <button
                        type="button"
                        onClick={() => setMcpRetryTrigger((prev) => prev + 1)}
                        className="min-h-11 md:min-h-[2.25rem] px-3 text-xs font-bold rounded-lg border border-edge-strong hover:bg-wash transition-colors text-ink-700 cursor-pointer"
                    >
                        Try again
                    </button>
                )}
                <Switch checked={enableMcpBridge} onChange={setEnableMcpBridge} name={BRIDGE} />
            </SettingRow>
        </SettingGroup>
    );
}
