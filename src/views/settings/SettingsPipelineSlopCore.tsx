/**
 * @module views/settings/SettingsPipelineSlopCore
 * AI slop & naming audit manager: import/export, reset, core controls, and search.
 */

import { ChoiceBar, Download, Search, Upload, X } from '@/components';
import { VIEW_LABELS } from '@/config';
import { CHECK_MODE_CHOICES, nameAuditMode, nameAuditSwitches, type CheckMode } from '@/domain/checks/checkMode';
import { DEFAULT_SLOP_CONFIG, buildEffectiveSlopData } from '@/domain/slop';
import type { SettingsPipelineTabProps } from './settingsTypes';

const STOCK_NAMES_TITLE = 'Stock Names & Places';
const STOCK_NAMES_HELP: Record<Exclude<CheckMode, 'off'>, string> = {
    flag: `Stock and overused names are noted in the ${VIEW_LABELS.logs} and kept.`,
    fix: 'Stock and overused names are replaced before writing.'
};

type SettingsPipelineSlopCoreProps = Pick<
    SettingsPipelineTabProps,
    | 'slopConfig'
    | 'setSlopConfig'
    | 'slopSearchQuery'
    | 'setSlopSearchQuery'
    | 'handleImportSlopJson'
    | 'handleExportSlopJson'
    | 'handleResetSlopConfig'
    | 'requestConfirm'
> & {
    bannedPhrases: string[];
    setEmDashMode: (mode: 'off' | 'density' | 'strict') => void;
};

export function SettingsPipelineSlopCore({
    slopConfig,
    setSlopConfig,
    slopSearchQuery,
    setSlopSearchQuery,
    handleImportSlopJson,
    handleExportSlopJson,
    handleResetSlopConfig,
    requestConfirm,
    bannedPhrases,
    setEmDashMode,
}: SettingsPipelineSlopCoreProps) {
    const effSlop = buildEffectiveSlopData(slopConfig, bannedPhrases);
    const importedPackName =
        typeof slopConfig?.importedPackMeta?.name === 'string' ? slopConfig.importedPackMeta.name : null;

    const stockNamesMode = nameAuditMode(slopConfig);

    return (
        <>
                <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                        <label className="block text-xs font-bold text-ink-700 uppercase tracking-wider font-mono">
                            AI Slop &amp; Naming Audit
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                            <label className="cursor-pointer px-2.5 py-1.5 rounded-lg text-[0.6875rem] font-bold bg-surface hover:bg-lift border border-edge-strong text-ink-800 flex items-center gap-1.5 transition-all">
                                <Upload size={12} />
                                <span>Import JSON</span>
                                <input
                                    type="file"
                                    accept=".json,application/json"
                                    className="hidden"
                                    data-testid="slop-import-input"
                                    onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) handleImportSlopJson(f);
                                        e.target.value = '';
                                    }}
                                />
                            </label>
                            <button
                                type="button"
                                onClick={handleExportSlopJson}
                                className="px-2.5 py-1.5 rounded-lg text-[0.6875rem] font-bold bg-surface hover:bg-lift border border-edge-strong text-ink-800 flex items-center gap-1.5 transition-all cursor-pointer"
                            >
                                <Download size={12} />
                                <span>Export JSON</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    requestConfirm({
                                        title: 'Restore Default AI Slop Configuration?',
                                        message:
                                            'This restores the built-in categories, sets Em-Dash policy to Density, Custom User Phrases to Flag, and clears any imported custom JSON pack.',
                                        confirmLabel: 'Restore Defaults',
                                        danger: false,
                                        onConfirm: handleResetSlopConfig
                                    });
                                }}
                                className="px-2.5 py-1.5 rounded-lg text-[0.6875rem] font-bold text-gold-ink hover:text-[#6B4F20] border border-edge hover:border-gold/40 bg-inset transition-colors cursor-pointer"
                            >
                                Restore Defaults
                            </button>
                        </div>
                    </div>
                    <p className="text-xs text-ink-500">
                        {effSlop.categories.length} categories and {effSlop.patterns.length} patterns
                        {importedPackName ? `, from the pack ${importedPackName}` : ''}. Auto-Fix hits are
                        always cleaned up; Flag hits only when clustered (2+ in a paragraph or 3+ per scene) or in
                        the final 2 sentences of a scene.
                    </p>
                </div>

                {/* Core Pipeline & Em-Dash Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-wash border border-edge cursor-pointer">
                        <input
                            type="checkbox"
                            checked={slopConfig?.enableSlopAudit !== false}
                            onChange={(e) =>
                                setSlopConfig((prev) => ({
                                    ...(prev || DEFAULT_SLOP_CONFIG),
                                    enableSlopAudit: e.target.checked
                                }))
                            }
                            className="mt-0.5 accent-[#9A7432]"
                        />
                        <div>
                            <div className="text-xs font-bold text-ink-900">Enable AI Slop Audit</div>
                            <div className="text-[0.6875rem] text-ink-500 mt-0.5">
                                Scan drafts, inject audit into Polish, &amp; gate Surgical Editor.
                            </div>
                        </div>
                    </label>

                    <div className="p-3 rounded-xl bg-wash border border-edge space-y-2">
                        <div className="text-xs font-bold text-ink-900">{STOCK_NAMES_TITLE}</div>
                        <ChoiceBar
                            fill
                            size="sm"
                            name={STOCK_NAMES_TITLE}
                            value={stockNamesMode}
                            options={CHECK_MODE_CHOICES}
                            onChange={(mode) =>
                                setSlopConfig((prev) => ({ ...(prev || DEFAULT_SLOP_CONFIG), ...nameAuditSwitches(mode) }))
                            }
                        />
                        {stockNamesMode !== 'off' && (
                            <div className="text-[0.6875rem] text-ink-500">{STOCK_NAMES_HELP[stockNamesMode]}</div>
                        )}
                    </div>

                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-wash border border-edge cursor-pointer">
                        <input
                            type="checkbox"
                            checked={slopConfig?.enableNameBank !== false}
                            onChange={(e) =>
                                setSlopConfig((prev) => ({
                                    ...(prev || DEFAULT_SLOP_CONFIG),
                                    enableNameBank: e.target.checked
                                }))
                            }
                            className="mt-0.5 accent-[#9A7432]"
                        />
                        <div>
                            <div className="text-xs font-bold text-ink-900">Real-Name Bank</div>
                            <div className="text-[0.6875rem] text-ink-500 mt-0.5">
                                Offer real names for the story&apos;s time and place, and flag made-up ones.
                            </div>
                        </div>
                    </label>

                    <div className="p-3 rounded-xl bg-wash border border-edge space-y-2">
                        <div className="text-xs font-bold text-ink-900">Em-dashes</div>
                        <div
                            className="flex flex-wrap gap-1 bg-surface p-1 rounded-lg border border-edge"
                            role="radiogroup"
                            aria-label="Em-dashes"
                        >
                            {([
                                { id: 'off', label: 'Any number' },
                                { id: 'density', label: 'Limit' },
                                { id: 'strict', label: 'None' }
                            ] as const).map((opt) => {
                                const active = (slopConfig?.emDashMode || 'density') === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={active}
                                        onClick={() => setEmDashMode(opt.id)}
                                        className={`flex-1 whitespace-nowrap px-2 py-1 rounded text-[0.6875rem] font-bold transition-all cursor-pointer ${
                                            active ? 'bg-btn text-btn-ink shadow-2xs' : 'text-ink-600 hover:text-ink-900'
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>
                        {(slopConfig?.emDashMode || 'density') === 'density' && (
                            <label className="flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-ink-500">
                                <span>Up to</span>
                                <input
                                    type="number"
                                    min={1}
                                    max={25}
                                    value={slopConfig?.emDashMaxPer1k ?? 3}
                                    onChange={(e) => {
                                        const n = Math.max(1, Math.min(25, parseInt(e.target.value, 10) || 3));
                                        setSlopConfig((prev) => ({
                                            ...(prev || DEFAULT_SLOP_CONFIG),
                                            emDashMaxPer1k: n
                                        }));
                                    }}
                                    className="w-14 bg-surface border border-edge-strong rounded px-1.5 py-0.5 text-center text-xs font-mono text-ink-900"
                                />
                                <span>per 1,000 words</span>
                            </label>
                        )}
                    </div>
                </div>

                {/* Search Filter */}
                <div className="relative">
                    <Search size={14} className="absolute left-3.5 top-2.5 text-ink-400 pointer-events-none" />
                    <input
                        type="text"
                        value={slopSearchQuery}
                        onChange={(e) => setSlopSearchQuery(e.target.value)}
                        placeholder="Filter slop categories or search for a phrase/name..."
                        className="w-full bg-inset border border-edge-strong rounded-xl pl-9 pr-8 py-2 text-xs text-ink-800 focus:border-gold outline-none transition-colors"
                    />
                    {slopSearchQuery && (
                        <button
                            type="button"
                            onClick={() => setSlopSearchQuery('')}
                            className="absolute right-2.5 top-2 text-ink-400 hover:text-ink-800 cursor-pointer"
                            title="Clear search"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>
        </>
    );
}
