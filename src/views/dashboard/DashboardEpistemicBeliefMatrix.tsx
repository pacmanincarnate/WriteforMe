/**
 * @module views/dashboard/DashboardEpistemicBeliefMatrix
 * Character belief matrix nested in each proposition card: active holders, confidence
 * bars, source attribution, and belief edit/invalidate actions.
 */

import {
    Edit3,
    Eye,
    User,
    XCircle,
    ClippedText
} from '@/components';
import { resolveEntityDisplayName } from '@/domain/continuity';
import type { ContinuityStoryState } from '@/domain/continuity';
import type { DashboardEpistemicBeliefEdge, DashboardEpistemicPanelProps } from './dashboardTypes';

type DashboardEpistemicBeliefMatrixProps = Pick<
    DashboardEpistemicPanelProps,
    | 'story'
    | 'epistemicScrubberCoord'
    | 'setEditingBeliefModal'
    | 'handleInvalidateBelief'
> & {
    activeBeliefs: DashboardEpistemicBeliefEdge[];
};

export function DashboardEpistemicBeliefMatrix({
    story,
    epistemicScrubberCoord,
    setEditingBeliefModal,
    handleInvalidateBelief,
    activeBeliefs
}: DashboardEpistemicBeliefMatrixProps) {
    return (
        <>
                                                {/* Character Belief Matrix */}
                                                <div className="space-y-1.5 pt-1">
                                                    <div className="text-[0.625rem] font-mono uppercase text-ink-400 tracking-wider font-semibold">
                                                        Active Character Beliefs (
                                                        {activeBeliefs.length}):
                                                    </div>
                                                    {activeBeliefs.length === 0 ? (
                                                        <p className="text-[0.6875rem] font-mono text-ink-400 italic">
                                                            No characters or reader currently hold
                                                            an active belief on this proposition at
                                                            Scene {epistemicScrubberCoord}.
                                                        </p>
                                                    ) : (
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                            {activeBeliefs.map((b, bIdx) => {
                                                                const isReader =
                                                                    b.holder_id === 'meta_reader';
                                                                const holderName = isReader
                                                                    ? 'Reader'
                                                                    : resolveEntityDisplayName(
                                                                          b.holder_id,
                                                                          story as unknown as ContinuityStoryState
                                                                      );
                                                                const confPct = Math.round(
                                                                    (b.confidence ?? 0.8) * 100
                                                                );

                                                                return (
                                                                    <div
                                                                        key={`${b.holder_id}-${b.acquired_at_scene || ''}-${bIdx}`}
                                                                        className="p-2.5 bg-surface rounded-lg border border-edge text-xs space-y-1.5"
                                                                    >
                                                                        <div className="flex items-start justify-between gap-2">
                                                                            <span className="min-w-0 font-semibold text-ink-900 text-xs leading-5 font-sans flex items-start gap-1.5">
                                                                                {isReader ? (
                                                                                    <Eye
                                                                                        size={11}
                                                                                        className="text-purple-600 shrink-0 mt-1"
                                                                                    />
                                                                                ) : (
                                                                                    <User
                                                                                        size={11}
                                                                                        className="text-gold-ink shrink-0 mt-1"
                                                                                    />
                                                                                )}
                                                                                <ClippedText
                                                                                    text={holderName}
                                                                                    lines={2}
                                                                                />
                                                                            </span>
                                                                            <div className="flex items-center gap-1 shrink-0">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        setEditingBeliefModal(
                                                                                            {
                                                                                                isOpen: true,
                                                                                                isNew: false,
                                                                                                ...b
                                                                                            }
                                                                                        )
                                                                                    }
                                                                                    className="p-1 text-ink-400 hover:text-ink-800 transition-colors"
                                                                                    title="Edit belief"
                                                                                    aria-label="Edit belief"
                                                                                >
                                                                                    <Edit3
                                                                                        size={12}
                                                                                    />
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        handleInvalidateBelief(
                                                                                            b,
                                                                                            epistemicScrubberCoord
                                                                                        )
                                                                                    }
                                                                                    className="p-1 text-ink-400 hover:text-rose-600 transition-colors"
                                                                                    title="Invalidate belief at current scene"
                                                                                    aria-label="Invalidate belief at current scene"
                                                                                >
                                                                                    <XCircle
                                                                                        size={12}
                                                                                    />
                                                                                </button>
                                                                            </div>
                                                                        </div>

                                                                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[0.625rem] font-mono">
                                                                            <span
                                                                                className={`px-1.5 py-0.5 rounded font-bold ${
                                                                                    b.stance ===
                                                                                    'BELIEVES_TRUE'
                                                                                        ? 'bg-emerald-500/10 text-emerald-700'
                                                                                        : b.stance ===
                                                                                            'SUSPECTS_TRUE'
                                                                                          ? 'bg-sky-500/10 text-sky-700'
                                                                                          : b.stance ===
                                                                                              'DOUBTS'
                                                                                            ? 'bg-amber-500/10 text-amber-700'
                                                                                            : 'bg-rose-500/10 text-rose-700'
                                                                                }`}
                                                                            >
                                                                                {b.stance}
                                                                            </span>
                                                                            <span className="text-ink-500">
                                                                                Confidence:{' '}
                                                                                <strong>
                                                                                    {confPct}%
                                                                                </strong>
                                                                            </span>
                                                                        </div>

                                                                        <div className="w-full bg-mist-200 rounded-full h-1 overflow-hidden">
                                                                            <div
                                                                                className={`h-full rounded-full transition-all ${
                                                                                    confPct > 70
                                                                                        ? 'bg-emerald-500'
                                                                                        : confPct >
                                                                                            40
                                                                                          ? 'bg-sky-500'
                                                                                          : 'bg-amber-500'
                                                                                }`}
                                                                                style={{
                                                                                    width: `${confPct}%`
                                                                                }}
                                                                            />
                                                                        </div>

                                                                        <div className="text-[0.625rem] font-mono text-ink-400 flex items-center justify-between">
                                                                            <span>
                                                                                Source:{' '}
                                                                                {b.source_type ||
                                                                                    'INFERRED'}
                                                                                {b.source_agent_id
                                                                                    ? ` (via ${resolveEntityDisplayName(b.source_agent_id, story as unknown as ContinuityStoryState)})`
                                                                                    : ''}
                                                                            </span>
                                                                            <span>
                                                                                Since{' '}
                                                                                {b.acquired_at_scene ||
                                                                                    '0.0'}
                                                                            </span>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
        </>
    );
}
