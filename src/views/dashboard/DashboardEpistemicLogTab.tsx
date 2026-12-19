/**
 * @module views/dashboard/DashboardEpistemicLogTab
 * Provenance & Sleep Log tab: cascade/derivation entries and sleep-cycle consolidation
 * log rendered from the epistemic graph.
 */

import { AlertTriangle, Brain } from '@/components';
import { ensureEpistemicGraph } from '@/domain/continuity';
import type { DashboardEpistemicPanelProps } from './dashboardTypes';

type DashboardEpistemicLogTabProps = Pick<DashboardEpistemicPanelProps, 'story'>;

export function DashboardEpistemicLogTab({ story }: DashboardEpistemicLogTabProps) {
    return (
                (() => {
                    const currentGraph = ensureEpistemicGraph(
                        story as unknown as Parameters<typeof ensureEpistemicGraph>[0]
                    );
                    const rawCascade = (
                        Array.isArray(currentGraph.cascade_log) ? currentGraph.cascade_log : []
                    ) as Array<Record<string, unknown>>;
                    const provLogs = rawCascade.filter(
                        (l) => l && typeof l === 'object' && l.type !== 'SLEEP_CYCLE_CONSOLIDATION'
                    );
                    const rawSleepLog = Array.isArray(currentGraph.sleep_cycle_log)
                        ? (currentGraph.sleep_cycle_log as Array<Record<string, unknown>>).filter(
                              (l) => l && typeof l === 'object'
                          )
                        : [];
                    const sleepLogs = [
                        ...rawSleepLog,
                        ...rawCascade.filter(
                            (l) =>
                                l && typeof l === 'object' && l.type === 'SLEEP_CYCLE_CONSOLIDATION'
                        )
                    ];

                    return (
                        <div className="space-y-4">
                            {/* Provenance Cascades Section */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-[0.625rem] font-mono uppercase tracking-wider text-gold-ink font-bold flex items-center gap-1">
                                        <AlertTriangle size={11} className="text-amber-600" />{' '}
                                        Provenance Invalidation Cascades ({provLogs.length})
                                    </span>
                                    <span className="text-[0.625rem] font-mono text-ink-400">
                                        Triggered upon liar exposure
                                    </span>
                                </div>
                                {provLogs.length === 0 ? (
                                    <p className="text-xs text-ink-400 italic bg-inset/50 p-3 rounded-lg border border-edge">
                                        No provenance cascades recorded yet. When an agent is
                                        unmasked as deceptive, their downstream claims will appear
                                        here with calibrated confidence downgrades.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {provLogs.map((log, idx) => {
                                            const liarId = String(
                                                log.liar_agent_id ||
                                                    log.exposed_liar_id ||
                                                    'Unknown'
                                            );
                                            const sceneCoord = String(
                                                log.scene_coord || log.scene || '—'
                                            );
                                            const holderId = String(log.holder_id || 'Unknown');
                                            const downgradedCount = Number(
                                                log.downgraded_edges_count ??
                                                    log.affected_count ??
                                                    0
                                            );
                                            return (
                                                <div
                                                    key={idx}
                                                    className="p-3 bg-inset rounded-lg border border-edge text-xs space-y-1"
                                                >
                                                    <div className="flex items-center justify-between text-[0.625rem] font-mono">
                                                        <span className="font-bold text-rose-700">
                                                            Liar Unmasked: {liarId}
                                                        </span>
                                                        <span className="text-ink-400">
                                                            At Scene {sceneCoord}
                                                        </span>
                                                    </div>
                                                    <p className="text-ink-800 font-sans">
                                                        Agent <strong>{holderId}</strong>{' '}
                                                        invalidated/downgraded{' '}
                                                        <strong>{downgradedCount}</strong> belief
                                                        edge(s) sourced from {liarId}.
                                                    </p>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Sleep Cycle Consolidation Section */}
                            <div className="space-y-2 pt-2 border-t border-edge">
                                <div className="flex items-center justify-between">
                                    <span className="text-[0.625rem] font-mono uppercase tracking-wider text-gold-ink font-bold flex items-center gap-1">
                                        <Brain size={11} className="text-gold-ink" /> Neuro-Symbolic
                                        Sleep Cycle Deductions ({sleepLogs.length})
                                    </span>
                                    <span className="text-[0.625rem] font-mono text-ink-400">
                                        Consolidated on 2-hop belief intersections
                                    </span>
                                </div>
                                {sleepLogs.length === 0 ? (
                                    <p className="text-xs text-ink-400 italic bg-inset/50 p-3 rounded-lg border border-edge">
                                        No sleep cycle consolidations recorded yet. When characters
                                        synthesize intersecting propositions between scenes,
                                        deductions and cognitive dissonance rationalizations are
                                        logged here.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {sleepLogs.map((log, idx) => {
                                            const charId = String(
                                                log.char_id || log.character || 'Unknown'
                                            );
                                            const sceneCoord = String(
                                                log.scene_coord || log.scene || '—'
                                            );
                                            const claimText = String(
                                                log.claim_text || log.claim || ''
                                            );
                                            const stanceLabel = String(
                                                log.stance || log.operation || 'DEDUCTION'
                                            );
                                            const deductionType = String(
                                                log.deduction_type || log.operation || 'INFERRED'
                                            );
                                            const rawConf =
                                                typeof log.confidence === 'number'
                                                    ? log.confidence
                                                    : 0.8;
                                            return (
                                                <div
                                                    key={idx}
                                                    className="p-3 bg-inset rounded-lg border border-edge text-xs space-y-1"
                                                >
                                                    <div className="flex items-center justify-between text-[0.625rem] font-mono">
                                                        <span className="font-bold text-gold-ink">
                                                            Character: {charId}
                                                        </span>
                                                        <span className="text-ink-400">
                                                            At Scene {sceneCoord}
                                                        </span>
                                                    </div>
                                                    <p className="text-ink-900 font-serif italic">
                                                        &quot;{claimText}&quot;
                                                    </p>
                                                    <div className="flex items-center gap-2 text-[0.625rem] font-mono text-ink-500">
                                                        <span>
                                                            Stance: <strong>{stanceLabel}</strong>
                                                        </span>
                                                        <span>·</span>
                                                        <span>
                                                            Confidence:{' '}
                                                            <strong>
                                                                {Math.round(rawConf * 100)}%
                                                            </strong>
                                                        </span>
                                                        <span>·</span>
                                                        <span>Type: {deductionType}</span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })()
    );
}
