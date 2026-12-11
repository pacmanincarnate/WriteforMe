/**
 * @module views/editorial/EditorialOrchestrationBar
 * One-click orchestration bar: run/revert controls, scope + deep-LLM toggles, and convergence fallback telemetry.
 */

import { GitMerge, Loader2, Microscope, RotateCcw, Scale } from '@/components';
import { VIEW_LABELS } from '@/config';
import type {
    EditorialSceneEntry,
    EditorialSceneTelemetry,
    EditorialStory,
    EditorialViewProps
} from './editorialTypes';

type EditorialOrchestrationBarProps = Pick<
    EditorialViewProps,
    | 'editorialHarnessPhase'
    | 'editorialHarnessProgress'
    | 'editorialScopeSceneId'
    | 'editorialUseDeepLLM'
    | 'enableEditorialHarnessAutopilot'
    | 'isRunningEditorialHarness'
    | 'revertAllHarnessTransactions'
    | 'runAutonomousEditorialHarness'
    | 'setEditorialScopeSceneId'
    | 'setEditorialUseDeepLLM'
    | 'setEnableEditorialHarnessAutopilot'
> & {
    draftedList: EditorialSceneEntry[];
    harness: NonNullable<EditorialStory['editorial_harness']>;
    voiceDna: NonNullable<EditorialStory['editorial_harness']>['voiceDna'] | null;
    verifiedTickets: unknown[];
    editPlan: NonNullable<EditorialStory['editorial_harness']>['editPlan'] | null;
    totalTransactionsCount: number;
    fullTelemetry: { sceneTelemetryMap?: Record<string, EditorialSceneTelemetry>; [key: string]: unknown } | null;
};

export function EditorialOrchestrationBar({
    editorialHarnessPhase,
    editorialHarnessProgress,
    editorialScopeSceneId,
    editorialUseDeepLLM,
    enableEditorialHarnessAutopilot,
    isRunningEditorialHarness,
    revertAllHarnessTransactions,
    runAutonomousEditorialHarness,
    setEditorialScopeSceneId,
    setEditorialUseDeepLLM,
    setEnableEditorialHarnessAutopilot,
    draftedList,
    harness,
    voiceDna,
    verifiedTickets,
    editPlan,
    totalTransactionsCount,
    fullTelemetry,
}: EditorialOrchestrationBarProps) {
    const telemetryValues = fullTelemetry ? Object.values(fullTelemetry.sceneTelemetryMap || {}) : [];
    const fallbackRhythmCV =
        telemetryValues.length > 0
            ? Number(
                  (
                      telemetryValues.reduce((s, t) => s + (t.sentenceLengthCV || 0), 0) /
                      telemetryValues.length
                  ).toFixed(2)
              )
            : '—';
    const fallbackPsychicDist =
        telemetryValues.length > 0
            ? Number(
                  (
                      telemetryValues.reduce((s, t) => s + (t.meanPsychicDistance || 3), 0) /
                      telemetryValues.length
                  ).toFixed(2)
              )
            : '—';

    return (
            <div className="bg-surface p-6 sm:p-7 rounded-2xl border border-edge shadow-sm space-y-5">
                <div className="flex flex-col xl:flex-row justify-between xl:items-center gap-4">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2">
                            {harness.lastRunAt && (
                                <span className="text-xs font-mono text-ink-400">
                                    Last run: {new Date(harness.lastRunAt).toLocaleTimeString()}
                                </span>
                            )}
                        </div>
                        <h2 className="text-2xl sm:text-3xl font-bold font-serif text-ink-900 flex items-center gap-2.5 tracking-tight">
                            <Scale className="text-gold-ink" size={24} /> {VIEW_LABELS.editorial}
                        </h2>
                    </div>

                    {/* Primary 1-Click Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <button
                            onClick={() =>
                                runAutonomousEditorialHarness({
                                    mode: 'full_pipeline',
                                    scopeSceneId: editorialScopeSceneId,
                                    useLLM: editorialUseDeepLLM
                                })
                            }
                            disabled={isRunningEditorialHarness || draftedList.length === 0}
                            className="px-5 py-2.5 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink font-bold text-xs shadow-sm flex items-center gap-2 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                            title="Run all 5 phases end-to-end: Diagnose, Convene Tribunal, Compile 3-Wave Plan, Apply Surgical Patches, and Verify via 4-Gate CI/CD"
                        >
                            {isRunningEditorialHarness ? (
                                <>
                                    <Loader2 size={14} className="animate-spin text-amber-300" />
                                    <span>Running Harness…</span>
                                </>
                            ) : (
                                <>
                                    <Scale size={14} className="text-amber-300" />
                                    <span>Run Full Review &amp; 3-Wave Revision</span>
                                </>
                            )}
                        </button>

                        <button
                            onClick={() =>
                                runAutonomousEditorialHarness({
                                    mode: 'review_only',
                                    scopeSceneId: editorialScopeSceneId,
                                    useLLM: editorialUseDeepLLM
                                })
                            }
                            disabled={isRunningEditorialHarness || draftedList.length === 0}
                            className="px-4 py-2.5 rounded-xl bg-gold-tint hover:bg-gold/20 border border-gold-edge text-gold-ink font-bold text-xs shadow-2xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                            title="Run Phases 1–3 only (Voice DNA, Telemetry, Layer 0 Blind Reader, Tribunal, & 3-Wave Plan) without modifying prose"
                        >
                            <Microscope size={14} />
                            <span>Diagnostic Review Only (Phases 1–3)</span>
                        </button>

                        {editPlan && totalTransactionsCount > 0 && (
                            <button
                                onClick={() =>
                                    runAutonomousEditorialHarness({
                                        mode: 'execute_plan',
                                        scopeSceneId: editorialScopeSceneId,
                                        useLLM: editorialUseDeepLLM
                                    })
                                }
                                disabled={isRunningEditorialHarness}
                                className="px-4 py-2.5 rounded-xl bg-sage-tint hover:bg-sage-tint/80 border border-sage-edge text-sage-800 font-bold text-xs shadow-2xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                                title="Execute pending transactions in the compiled 3-Wave Edit Plan through the 4-Gate CI/CD Suite"
                            >
                                <GitMerge size={14} />
                                <span>Execute 3-Wave Plan (Phases 4–5)</span>
                            </button>
                        )}

                        {Boolean(harness.preRunProseSnapshot) && (
                            <button
                                onClick={revertAllHarnessTransactions}
                                disabled={isRunningEditorialHarness}
                                className="px-3.5 py-2.5 rounded-xl bg-surface hover:bg-lift border border-edge-strong text-ink-700 font-bold text-xs shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                                title="Restore all scenes to their pre-harness prose snapshot"
                            >
                                <RotateCcw size={13} />
                                <span>Revert All</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Scope & Mode Controls Strip */}
                <div className="pt-4 border-t border-edge-soft flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-3 min-w-0 max-w-full">
                        <div className="flex items-center gap-2 min-w-0 max-w-full">
                            <label
                                htmlFor="editorial-scope-select"
                                className="shrink-0 text-xs font-bold uppercase font-mono text-ink-500"
                            >
                                Target Scope:
                            </label>
                            <select
                                id="editorial-scope-select"
                                value={editorialScopeSceneId}
                                onChange={(e) => setEditorialScopeSceneId(e.target.value)}
                                disabled={isRunningEditorialHarness}
                                className="min-w-0 max-w-full sm:max-w-sm text-ellipsis bg-inset border border-edge-strong rounded-xl px-3 py-1.5 text-xs font-mono text-ink-800 outline-none focus:border-gold cursor-pointer"
                            >
                                <option value="ALL">
                                    Full Manuscript ({draftedList.length} Drafted Scene
                                    {draftedList.length === 1 ? '' : 's'})
                                </option>
                                {draftedList.map((sc) => (
                                    <option key={sc.sceneId} value={sc.sceneId}>
                                        {sc.sceneId} — Seq {sc.seqIdx + 1}.{sc.sceneIdx + 1}:{' '}
                                        {sc.title} ({sc.normalized.wordCount}w)
                                    </option>
                                ))}
                            </select>
                        </div>

                        <label className="flex items-center gap-2 text-xs text-ink-700 font-medium cursor-pointer bg-inset px-3 py-1.5 rounded-xl border border-edge-strong">
                            <input
                                type="checkbox"
                                checked={editorialUseDeepLLM}
                                onChange={(e) => setEditorialUseDeepLLM(e.target.checked)}
                                disabled={isRunningEditorialHarness}
                                className="rounded border-stone-300 text-[#8C6B32] focus:ring-[#8C6B32]"
                            />
                            <span>
                                Deep Multi-Agent LLM Calls (When unchecked, uses fast deterministic
                                NLP &amp; surgical engine)
                            </span>
                        </label>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-mono text-ink-500">
                        <span>Autopilot Hook:</span>
                        <button
                            type="button"
                            onClick={() =>
                                setEnableEditorialHarnessAutopilot(
                                    !enableEditorialHarnessAutopilot
                                )
                            }
                            className={`px-2.5 py-1 rounded-full font-bold border transition-colors cursor-pointer ${
                                enableEditorialHarnessAutopilot
                                    ? 'bg-sage-tint border-sage-edge text-sage-800'
                                    : 'bg-mist-100 border-edge-strong text-ink-500'
                            }`}
                        >
                            {enableEditorialHarnessAutopilot
                                ? 'Enabled in Autopilot'
                                : 'Disabled in Autopilot'}
                        </button>
                    </div>
                </div>

                {/* Live Execution Progress Bar */}
                {(isRunningEditorialHarness || editorialHarnessPhase) && (
                    <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-2">
                        <div className="flex items-center justify-between text-xs font-mono">
                            <span className="font-bold text-gold-ink flex items-center gap-2">
                                {isRunningEditorialHarness && (
                                    <Loader2 size={13} className="animate-spin text-gold-ink" />
                                )}
                                {editorialHarnessPhase || 'Ready'}
                            </span>
                            <span className="font-bold text-ink-700">
                                {editorialHarnessProgress}%
                            </span>
                        </div>
                        <div className="w-full bg-mist-200 h-2 rounded-full overflow-hidden">
                            <div
                                className="bg-gold h-full transition-all duration-300"
                                style={{ width: `${editorialHarnessProgress}%` }}
                            />
                        </div>
                    </div>
                )}

                {/* Key Convergence Telemetry Metrics Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                        <span className="text-[0.6875rem] font-bold text-ink-500 uppercase font-mono block">
                            Drafted Scenes
                        </span>
                        <span className="text-lg font-bold font-serif text-ink-900">
                            {draftedList.length}
                        </span>
                    </div>
                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                        <span className="text-[0.6875rem] font-bold text-ink-500 uppercase font-mono block">
                            Rhythm CV Baseline
                        </span>
                        <span className="text-lg font-bold font-serif text-ink-900">
                            {voiceDna?.syntacticCadence?.coeffOfVariation ?? fallbackRhythmCV}
                        </span>
                    </div>
                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                        <span className="text-[0.6875rem] font-bold text-ink-500 uppercase font-mono block">
                            Psychic Distance
                        </span>
                        <span className="text-lg font-bold font-serif text-ink-900">
                            {voiceDna?.perceptualProfile?.baselinePsychicDistance ??
                                fallbackPsychicDist}
                        </span>
                    </div>
                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                        <span className="text-[0.6875rem] font-bold text-ink-500 uppercase font-mono block">
                            Layer 0 Divergence
                        </span>
                        <span className="text-lg font-bold font-serif text-ink-900">
                            {harness.summary?.meanDivergence !== undefined
                                ? `${harness.summary.meanDivergence} / 1.0`
                                : '—'}
                        </span>
                    </div>
                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                        <span className="text-[0.6875rem] font-bold text-ink-500 uppercase font-mono block">
                            Tribunal Tickets
                        </span>
                        <span className="text-lg font-bold font-serif text-gold-ink">
                            {verifiedTickets.length}{' '}
                            <span className="text-xs font-mono text-ink-400 font-normal">
                                ({harness.summary?.dismissedTicketsCount || 0} vetoed)
                            </span>
                        </span>
                    </div>
                    <div className="bg-inset p-3 rounded-xl border border-edge-soft">
                        <span className="text-[0.6875rem] font-bold text-ink-500 uppercase font-mono block">
                            4-Gate CI/CD Commits
                        </span>
                        <span className="text-lg font-bold font-serif text-sage-800">
                            {harness.summary?.committedTransactions || 0} / {totalTransactionsCount}
                        </span>
                    </div>
                </div>
            </div>
    );
}
