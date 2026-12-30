/**
 * @module views/settings/SettingsAutopilotLimits
 * What Autopilot does by itself: where it pauses, how many tokens or dollars one run may use,
 * whether it ends with a polish, and what the account has left. Reads and writes the feature
 * options and settings stores directly.
 */

import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { RefreshCw, SettingGroup, SettingMenu, SettingRow, Switch } from '@/components';
import { formatUsd } from '@/domain/story';
import {
    AUTOPILOT_PAUSE_CHOICES,
    cleanSpendCap,
    cleanTokenCapK,
    isAutopilotPauseAt
} from '@/domain/autopilot/limits';
import {
    fetchProviderBalance,
    formatBalanceItem,
    getUsageMeter,
    subscribeUsageMeter,
    type ProviderBalance,
    type UsageMeter
} from '@/services/llm';
import { useFeatureOptionsStore, useSettingsStore } from '@/stores';
import { PROVIDER_NAMES, type ProviderId } from '@/types';
import type { SettingsPipelineTabProps } from './settingsTypes';

const PAUSE = 'Pause';
const STOP_AT = 'Stop a run at';
const POLISH = 'Polish the finished story';

const calls = (n: number): string => `${n.toLocaleString()} ${n === 1 ? 'call' : 'calls'}`;

/** "This run so far: 1,200 tokens in 3 calls, about $0.04 + 1 call without a price" */
function describeMeter(meter: UsageMeter): string {
    const money = [
        meter.usd > 0 && `about ${formatUsd(meter.usd)}`,
        meter.unpricedCalls > 0 && `${calls(meter.unpricedCalls)} without a price`
    ].filter(Boolean);
    const used = `${meter.tokens.toLocaleString()} tokens in ${calls(meter.calls)}`;
    return `${meter.isOpen ? 'This run so far' : 'Last run'}: ${[used, money.join(' + ')].filter(Boolean).join(', ')}`;
}

type SettingsAutopilotLimitsProps = Pick<
    SettingsPipelineTabProps,
    'enableEditorialHarnessAutopilot' | 'setEnableEditorialHarnessAutopilot'
>;

export const SettingsAutopilotLimits: React.FC<SettingsAutopilotLimitsProps> = ({
    enableEditorialHarnessAutopilot,
    setEnableEditorialHarnessAutopilot
}) => {
    const options = useFeatureOptionsStore((s) => s.options);
    const setOption = useFeatureOptionsStore((s) => s.setOption);
    const openRouterKey = useSettingsStore((s) => s.openRouterKey);
    const nanoGptKey = useSettingsStore((s) => s.nanoGptKey);
    const meter = useSyncExternalStore(subscribeUsageMeter, getUsageMeter, getUsageMeter);

    const [balances, setBalances] = useState<ProviderBalance[]>([]);
    const [reading, setReading] = useState(false);
    const hasBilledKey = Boolean(openRouterKey?.trim() || nanoGptKey?.trim());

    const readBalances = useCallback(
        async (fresh: boolean): Promise<void> => {
            setReading(true);
            try {
                const found = await Promise.all([
                    fetchProviderBalance('openrouter', openRouterKey || '', { fresh }),
                    fetchProviderBalance('nanogpt', nanoGptKey || '', { fresh })
                ]);
                setBalances(found.filter((b): b is ProviderBalance => Boolean(b)));
            } finally {
                setReading(false);
            }
        },
        [openRouterKey, nanoGptKey]
    );

    useEffect(() => {
        if (hasBilledKey) void readBalances(false);
        else setBalances([]);
    }, [hasBilledKey, readBalances]);

    const field =
        'min-h-11 md:min-h-[2.25rem] rounded-lg border border-edge-strong bg-surface text-xs text-ink-900 outline-none focus:ring-1 focus:ring-gold-edge';

    return (
        <SettingGroup title="Autopilot" testId="autopilot-limits">
            <SettingRow title={PAUSE}>
                <SettingMenu
                    name={PAUSE}
                    value={options.autopilotPauseAt}
                    onChange={(place) => {
                        if (isAutopilotPauseAt(place)) setOption('autopilotPauseAt', place);
                    }}
                >
                    {AUTOPILOT_PAUSE_CHOICES.map((choice) => (
                        <option key={choice.value} value={choice.value}>
                            {choice.label}
                        </option>
                    ))}
                </SettingMenu>
            </SettingRow>
            <SettingRow title={STOP_AT} help="Looked at between two steps, so a run can go a little over.">
                <div
                    role="group"
                    aria-label={STOP_AT}
                    className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink-700"
                >
                    <label className="flex items-center gap-2">
                        <input
                            type="number"
                            min={0}
                            step={50}
                            value={options.autopilotTokenCap || ''}
                            placeholder="No limit"
                            onChange={(e) => setOption('autopilotTokenCap', cleanTokenCapK(e.target.value))}
                            className={`${field} w-24 px-2.5`}
                        />
                        thousand tokens
                    </label>
                    <label className="flex items-center gap-2">
                        <input
                            type="number"
                            min={0}
                            step={0.5}
                            value={options.autopilotSpendCap || ''}
                            placeholder="No limit"
                            onChange={(e) => setOption('autopilotSpendCap', cleanSpendCap(e.target.value))}
                            className={`${field} w-24 px-2.5`}
                        />
                        US dollars
                    </label>
                </div>
            </SettingRow>
            <SettingRow title={POLISH} help="Edits the text. Costs money when Polish uses the AI model.">
                <Switch
                    checked={enableEditorialHarnessAutopilot}
                    onChange={setEnableEditorialHarnessAutopilot}
                    name={POLISH}
                />
            </SettingRow>
            {(meter.calls > 0 || hasBilledKey) && (
                <div className="py-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-ink-700">
                    <div className="space-y-1">
                        {meter.calls > 0 && <p className="tabular-nums">{describeMeter(meter)}</p>}
                        {balances.map((balance) => (
                            <p key={balance.provider} className="tabular-nums">
                                {PROVIDER_NAMES[balance.provider as ProviderId] || balance.provider}:{' '}
                                {balance.items
                                    .map((item) => `${item.label} ${formatBalanceItem(item)}`)
                                    .join(' · ')}
                            </p>
                        ))}
                        {hasBilledKey && !reading && balances.length === 0 && (
                            <p className="text-ink-500">The balance of the account could not be read</p>
                        )}
                    </div>
                    {hasBilledKey && (
                        <button
                            type="button"
                            onClick={() => void readBalances(true)}
                            disabled={reading}
                            className={`${field} px-3 font-bold hover:bg-wash flex items-center gap-1.5 cursor-pointer disabled:opacity-50`}
                        >
                            <RefreshCw
                                size={12}
                                aria-hidden="true"
                                className={reading ? 'animate-spin' : ''}
                            />
                            Refresh balance
                        </button>
                    )}
                </div>
            )}
        </SettingGroup>
    );
};
