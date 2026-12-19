/**
 * @module views/editorial/EditorialTabWaves
 * Phases 3-5 tab: 3-wave edit plan with per-transaction execution, revert, and the 4-gate literary CI/CD board.
 */

import { RefreshCw } from '@/components';
import type { EditorialStory, EditorialViewProps } from './editorialTypes';

type EditorialTabWavesProps = Pick<
    EditorialViewProps,
    | 'isRunningEditorialHarness'
    | 'executeSingleHarnessTransaction'
    | 'revertHarnessTransaction'
> & {
    editPlan: NonNullable<EditorialStory['editorial_harness']>['editPlan'] | null;
};

export function EditorialTabWaves({
    isRunningEditorialHarness,
    executeSingleHarnessTransaction,
    revertHarnessTransaction,
    editPlan,
}: EditorialTabWavesProps) {
    return (
                <div className="space-y-6">
                    {!editPlan || !Array.isArray(editPlan.waves) ? (
                        <div className="bg-surface p-10 rounded-2xl border border-edge text-center text-xs text-ink-400 italic">
                            No &lt;CompiledEditPlan&gt; compiled yet. Run the Editorial Harness
                            above to generate the 3-Wave surgical plan.
                        </div>
                    ) : (
                        editPlan.waves.map((wave) => (
                            <div
                                key={wave.waveId}
                                className="bg-surface rounded-2xl border border-edge shadow-sm overflow-hidden"
                            >
                                <div className="p-5 bg-inset border-b border-edge flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-gold-tint border border-gold-edge text-gold-ink">
                                                {wave.waveId}
                                            </span>
                                            <h3 className="text-sm font-bold font-mono uppercase text-ink-900">
                                                {wave.name}
                                            </h3>
                                        </div>
                                        <p className="text-xs text-ink-500 mt-1">
                                            Specialist Agent: {wave.specialistAgent}
                                        </p>
                                    </div>
                                    <span className="text-xs font-mono font-bold text-ink-600">
                                        {wave.transactions?.length || 0} Transaction(s)
                                    </span>
                                </div>

                                {(wave.transactions || []).length === 0 ? (
                                    <div className="p-6 text-center text-xs text-ink-400 italic">
                                        No verified defects required intervention in {wave.name}.
                                    </div>
                                ) : (
                                    <div className="divide-y divide-edge">
                                        {(wave.transactions || []).map((tx) => {
                                            const attemptsUsed = tx.attempts_used ?? 0;
                                            return (
                                                <div
                                                    key={tx.transactionId}
                                                    className="p-5 space-y-4"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-mist-100 border border-edge-strong text-ink-800">
                                                                {tx.transactionId}
                                                            </span>
                                                            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-gold-tint border border-gold-edge text-gold-ink">
                                                                {tx.sceneId} ({tx.startAnchor}–
                                                                {tx.endAnchor})
                                                            </span>
                                                            <span className="text-xs font-mono text-ink-600 font-semibold">
                                                                Priority: {tx.priorityScore}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <span
                                                                className={`text-xs font-mono font-bold px-3 py-0.5 rounded-full border ${
                                                                    tx.status === 'COMMITTED'
                                                                        ? attemptsUsed > 1
                                                                            ? 'bg-teal-50 border-teal-300 text-teal-800'
                                                                            : 'bg-sage-tint border-sage-edge text-sage-800'
                                                                        : tx.status === 'ROLLED_BACK'
                                                                          ? 'bg-blush-tint border-blush-edge text-blush-800'
                                                                          : 'bg-mist-100 border-edge-strong text-ink-700'
                                                                }`}
                                                            >
                                                                {tx.status === 'COMMITTED'
                                                                    ? attemptsUsed > 1
                                                                        ? `COMMITTED (R${attemptsUsed}/3 Loop)`
                                                                        : 'COMMITTED (R1/3)'
                                                                    : tx.status === 'ROLLED_BACK'
                                                                      ? `ROLLED BACK (${tx.attempts_used || 3}/3 rounds)`
                                                                      : tx.status === 'SKIPPED_STALE' ||
                                                                          tx.status === 'SKIPPED_CONFLICT'
                                                                        ? 'SKIPPED (text changed)'
                                                                        : tx.status}
                                                            </span>
                                                            <button
                                                                onClick={() =>
                                                                    executeSingleHarnessTransaction(
                                                                        tx.transactionId
                                                                    )
                                                                }
                                                                disabled={isRunningEditorialHarness}
                                                                className="px-3 py-1 rounded-lg bg-btn hover:bg-btn-hover text-btn-ink text-xs font-bold cursor-pointer disabled:opacity-50"
                                                            >
                                                                {tx.status === 'COMMITTED'
                                                                    ? 'Re-Run Patch'
                                                                    : 'Apply Transaction'}
                                                            </button>
                                                            {tx.beforeProse &&
                                                                tx.status === 'COMMITTED' && (
                                                                    <button
                                                                        onClick={() =>
                                                                            revertHarnessTransaction(
                                                                                tx.transactionId
                                                                            )
                                                                        }
                                                                        disabled={
                                                                            isRunningEditorialHarness
                                                                        }
                                                                        className="px-3 py-1 rounded-lg bg-surface hover:bg-lift border border-edge-strong text-ink-700 text-xs font-bold cursor-pointer"
                                                                    >
                                                                        Revert
                                                                    </button>
                                                                )}
                                                        </div>
                                                    </div>

                                                    {tx.skipReason && tx.status !== 'COMMITTED' && (
                                                        <p className="text-xs text-ink-600">
                                                            {tx.skipReason}
                                                        </p>
                                                    )}

                                                    <div className="text-xs text-ink-700 bg-inset p-3 rounded-xl border border-edge-soft font-serif">
                                                        <strong className="font-mono uppercase text-ink-500">
                                                            Surgical Directive:{' '}
                                                        </strong>
                                                        {tx.combinedDirective}
                                                    </div>

                                                    {/* 4-Gate Literary CI/CD Results */}
                                                    {Array.isArray(tx.gateResults) &&
                                                        tx.gateResults.length > 0 && (
                                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                                                {tx.gateResults.map((g) => (
                                                                    <div
                                                                        key={g.gate}
                                                                        className={`p-3 rounded-xl border text-xs ${g.passed ? 'bg-sage-tint/30 border-sage-edge' : 'bg-blush-tint/30 border-blush-edge'}`}
                                                                    >
                                                                        <div className="flex items-center justify-between font-mono font-bold mb-1">
                                                                            <span className="text-ink-900 truncate">
                                                                                {g.gate}
                                                                            </span>
                                                                            <span
                                                                                className={
                                                                                    g.passed
                                                                                        ? 'text-sage-800'
                                                                                        : 'text-blush-800'
                                                                                }
                                                                            >
                                                                                {g.passed
                                                                                    ? 'PASS'
                                                                                    : 'FAIL'}
                                                                            </span>
                                                                        </div>
                                                                        <p className="text-[0.6875rem] text-ink-600 leading-snug">
                                                                            {g.details}
                                                                        </p>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}

                                                    {/* Prior Attempt Feedback Loop History */}
                                                    {Array.isArray(tx.attemptHistory) &&
                                                        tx.attemptHistory.length > 0 && (
                                                            <details className="text-xs bg-inset rounded-xl border border-edge-strong p-3 group">
                                                                <summary className="font-mono font-bold text-ink-700 cursor-pointer flex items-center justify-between">
                                                                    <span className="flex items-center gap-1.5 text-gold-ink">
                                                                        <RefreshCw size={12} />
                                                                        Feedback Loop Diagnostics (
                                                                        {tx.attemptHistory.length}{' '}
                                                                        prior round
                                                                        {tx.attemptHistory.length >
                                                                        1
                                                                            ? 's'
                                                                            : ''}
                                                                        )
                                                                    </span>
                                                                    <span className="text-[0.625rem] text-ink-400 group-open:rotate-180 transition-transform">
                                                                        ▼
                                                                    </span>
                                                                </summary>
                                                                <div className="mt-3 space-y-2.5 pt-2 border-t border-edge-soft">
                                                                    {tx.attemptHistory.map((h) => (
                                                                        <div
                                                                            key={h.attempt}
                                                                            className="p-2.5 rounded-lg bg-surface border border-edge text-[0.6875rem] space-y-1"
                                                                        >
                                                                            <div className="flex items-center justify-between font-mono font-bold">
                                                                                <span className="text-blush-700">
                                                                                    Round{' '}
                                                                                    {h.attempt} / 3:{' '}
                                                                                    {h.failedGates?.join(
                                                                                        ', '
                                                                                    ) || 'Rejected'}
                                                                                </span>
                                                                            </div>
                                                                            {h.feedback
                                                                                ?.diagnostic && (
                                                                                <p className="text-ink-600 font-sans">
                                                                                    <strong className="font-mono text-ink-800">
                                                                                        Diagnostic:
                                                                                    </strong>{' '}
                                                                                    {
                                                                                        h.feedback
                                                                                            .diagnostic
                                                                                    }
                                                                                </p>
                                                                            )}
                                                                            {h.feedback
                                                                                ?.correction && (
                                                                                <p className="text-gold-ink font-sans">
                                                                                    <strong className="font-mono text-ink-800">
                                                                                        Correction
                                                                                        Fed to
                                                                                        Agent:
                                                                                    </strong>{' '}
                                                                                    {
                                                                                        h.feedback
                                                                                            .correction
                                                                                    }
                                                                                </p>
                                                                            )}
                                                                            {h.proposedSpan && (
                                                                                <div className="p-1.5 rounded bg-mist-50 border border-edge-soft font-serif text-ink-500 italic truncate max-h-12 overflow-hidden">
                                                                                    &quot;
                                                                                    {h.proposedSpan}
                                                                                    &quot;
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </details>
                                                        )}

                                                    {/* Before / After Span Comparison */}
                                                    {tx.beforeSpan &&
                                                        tx.afterSpan &&
                                                        tx.beforeSpan !== tx.afterSpan && (
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-xl bg-inset border border-edge-strong text-xs">
                                                                <div>
                                                                    <span className="text-[0.625rem] font-mono uppercase text-blush-700 font-bold block mb-1">
                                                                        Before ({tx.startAnchor}–
                                                                        {tx.endAnchor})
                                                                    </span>
                                                                    <p className="font-serif text-ink-700 line-through opacity-80 whitespace-pre-wrap">
                                                                        {tx.beforeSpan}
                                                                    </p>
                                                                </div>
                                                                <div>
                                                                    <span className="text-[0.625rem] font-mono uppercase text-sage-800 font-bold block mb-1">
                                                                        After (Voice-Locked Surgical
                                                                        Patch)
                                                                    </span>
                                                                    <p className="font-serif text-ink-900 font-medium whitespace-pre-wrap">
                                                                        {tx.afterSpan}
                                                                    </p>
                                                                </div>
                                                            </div>
                                                        )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </div>
    );
}
