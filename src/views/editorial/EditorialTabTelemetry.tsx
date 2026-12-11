/**
 * @module views/editorial/EditorialTabTelemetry
 * Phase 2A-2B tab: Ebbinghaus memory decay, NSG convergence graph, and the Layer 0 Blind Reader.
 */

import { GitBranch } from '@/components';
import { computeEbbinghausMemoryDecay, compileNarrativeStateGraph } from '@/domain/editorial';
import type {
    EditorialSceneEntry,
    EditorialSceneTelemetry,
    EditorialStory,
    EditorialViewProps
} from './editorialTypes';

type EditorialTabTelemetryProps = Pick<
    EditorialViewProps,
    | 'story'
    | 'setEditorialScopeSceneId'
    | 'editorialUseDeepLLM'
    | 'isRunningEditorialHarness'
    | 'runAutonomousEditorialHarness'
> & {
    draftedList: EditorialSceneEntry[];
    fullTelemetry: { sceneTelemetryMap?: Record<string, EditorialSceneTelemetry>; [key: string]: unknown } | null;
    harness: NonNullable<EditorialStory['editorial_harness']>;
};

export function EditorialTabTelemetry({
    story,
    setEditorialScopeSceneId,
    editorialUseDeepLLM,
    isRunningEditorialHarness,
    runAutonomousEditorialHarness,
    draftedList,
    fullTelemetry,
    harness,
}: EditorialTabTelemetryProps) {
    const nsg = (harness.nsg ||
        (fullTelemetry
            ? compileNarrativeStateGraph(
                  story as unknown as Parameters<typeof compileNarrativeStateGraph>[0],
                  fullTelemetry as unknown as Parameters<typeof compileNarrativeStateGraph>[1]
              )
            : null)) as NonNullable<EditorialStory['editorial_harness']>['nsg'] | null;
    const layer0Map = harness.layer0Map || {};

    return (
                <div className="space-y-6">
                    {/* Ebbinghaus Thread Memory Decay Strip */}
                    {nsg && Array.isArray(nsg.threadsLedger) && nsg.threadsLedger.length > 0 && (
                        <div className="bg-surface p-6 rounded-2xl border border-edge shadow-sm space-y-3">
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-bold font-serif text-ink-900 uppercase tracking-wider font-mono flex items-center gap-2">
                                    <GitBranch size={15} className="text-gold-ink" /> Ebbinghaus
                                    Narrative Thread &amp; Clue Memory Retention S(W)
                                </h3>
                                <span className="text-xs font-mono text-ink-400">
                                    Alert Threshold: S(W) &lt; 0.22
                                </span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {computeEbbinghausMemoryDecay(
                                    nsg as unknown as Parameters<
                                        typeof computeEbbinghausMemoryDecay
                                    >[0],
                                    nsg.totalWords || 0
                                ).map((th, idx) => (
                                    <div
                                        key={idx}
                                        className={`p-3.5 rounded-xl border ${th.evaporated ? 'bg-blush-tint/40 border-blush-edge' : 'bg-inset border-edge-strong'}`}
                                    >
                                        <div className="flex items-center justify-between text-xs font-mono mb-1">
                                            <span className="font-bold text-ink-900 truncate">
                                                {th.id}: {th.label}
                                            </span>
                                            <span
                                                className={`px-2 py-0.5 rounded-full font-bold shrink-0 ${th.evaporated ? 'bg-blush-tint text-blush-800' : 'bg-sage-tint text-sage-800'}`}
                                            >
                                                S(W) = {th.salience}
                                            </span>
                                        </div>
                                        <div className="text-[0.6875rem] text-ink-500 font-mono">
                                            ΔW since reinforcement: {th.wordsSinceLastReinforcement}
                                            w • Type: {th.type}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Per-Scene Telemetry & Layer 0 Divergence Cards */}
                    <div className="grid grid-cols-1 gap-4">
                        {draftedList.length === 0 ? (
                            <div className="bg-surface p-10 rounded-2xl border border-edge text-center text-xs text-ink-400 italic">
                                No drafted scenes available for telemetry analysis.
                            </div>
                        ) : (
                            draftedList.map((sc) => {
                                const scTel = fullTelemetry?.sceneTelemetryMap?.[sc.sceneId];
                                const l0 = layer0Map[sc.sceneId];
                                return (
                                    <div
                                        key={sc.sceneId}
                                        className="bg-surface p-5 rounded-2xl border border-edge shadow-sm space-y-4"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge-soft pb-3">
                                            <div>
                                                <span className="text-xs font-mono font-bold text-gold-ink bg-gold-tint border border-gold-edge px-2.5 py-0.5 rounded-full mr-2">
                                                    {sc.sceneId}
                                                </span>
                                                <span className="font-serif font-bold text-base text-ink-900">
                                                    Seq {sc.seqIdx + 1}.{sc.sceneIdx + 1}:{' '}
                                                    {sc.title}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 text-xs font-mono">
                                                <span className="px-2.5 py-0.5 rounded-full bg-inset border border-edge-strong text-ink-700">
                                                    {sc.normalized.wordCount} words
                                                </span>
                                                {l0 && l0.dTotal !== undefined && (
                                                    <span
                                                        className={`px-2.5 py-0.5 rounded-full font-bold border ${l0.dTotal > 0.25 ? 'bg-blush-tint border-blush-edge text-blush-800' : 'bg-sage-tint border-sage-edge text-sage-800'}`}
                                                    >
                                                        Layer 0 D_total: {l0.dTotal}
                                                    </span>
                                                )}
                                                <button
                                                    onClick={() => {
                                                        setEditorialScopeSceneId(sc.sceneId);
                                                        runAutonomousEditorialHarness({
                                                            mode: 'full_pipeline',
                                                            scopeSceneId: sc.sceneId,
                                                            useLLM: editorialUseDeepLLM
                                                        });
                                                    }}
                                                    disabled={isRunningEditorialHarness}
                                                    className="px-3 py-1 rounded-lg bg-btn text-btn-ink font-bold text-xs cursor-pointer disabled:opacity-50"
                                                >
                                                    Revise Scene
                                                </button>
                                            </div>
                                        </div>

                                        {scTel && (
                                            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
                                                <div className="bg-inset p-2.5 rounded-xl border border-edge-soft">
                                                    <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                                        Rhythm CV
                                                    </span>
                                                    <span
                                                        className={`font-mono font-bold ${scTel.sentenceLengthCV < 0.22 ? 'text-blush-700' : 'text-ink-900'}`}
                                                    >
                                                        {scTel.sentenceLengthCV}
                                                    </span>
                                                </div>
                                                <div className="bg-inset p-2.5 rounded-xl border border-edge-soft">
                                                    <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                                        Psychic Distance
                                                    </span>
                                                    <span className="font-mono font-bold text-ink-900">
                                                        {scTel.meanPsychicDistance}
                                                    </span>
                                                </div>
                                                <div className="bg-inset p-2.5 rounded-xl border border-edge-soft">
                                                    <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                                        Filter / 1k
                                                    </span>
                                                    <span
                                                        className={`font-mono font-bold ${scTel.filterWordDensityPer1k > 8 ? 'text-amber-700' : 'text-ink-900'}`}
                                                    >
                                                        {scTel.filterWordDensityPer1k}
                                                    </span>
                                                </div>
                                                <div className="bg-inset p-2.5 rounded-xl border border-edge-soft">
                                                    <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                                        Lexical Echoes
                                                    </span>
                                                    <span
                                                        className={`font-mono font-bold ${(scTel.lexicalEchoes || []).length > 0 ? 'text-amber-700' : 'text-sage-800'}`}
                                                    >
                                                        {(scTel.lexicalEchoes || []).length}
                                                    </span>
                                                </div>
                                                <div className="bg-inset p-2.5 rounded-xl border border-edge-soft">
                                                    <span className="text-[0.625rem] font-mono uppercase text-ink-500 block">
                                                        White-Room Spans
                                                    </span>
                                                    <span
                                                        className={`font-mono font-bold ${(scTel.whiteRoomSpans || []).length > 0 ? 'text-amber-700' : 'text-sage-800'}`}
                                                    >
                                                        {(scTel.whiteRoomSpans || []).length}
                                                    </span>
                                                </div>
                                                <div className="bg-inset p-2.5 rounded-xl border border-edge-soft">
                                                    <div className="flex items-center justify-between gap-1">
                                                        <span className="text-[0.625rem] font-mono uppercase text-ink-500">
                                                            AI Slop Audit
                                                        </span>
                                                        {(scTel.closerViolations || []).length >
                                                            0 && (
                                                            <span className="px-1.5 py-0.5 rounded bg-blush-tint border border-blush-edge text-[0.5625rem] font-mono font-bold text-blush-700 uppercase">
                                                                Closer{' '}
                                                                {
                                                                    (scTel.closerViolations || [])
                                                                        .length
                                                                }
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-baseline gap-2 mt-0.5">
                                                        <span
                                                            className={`font-mono font-bold ${(scTel.hardSlopViolations || []).length > 0 ? 'text-blush-700' : 'text-sage-800'}`}
                                                        >
                                                            {(scTel.hardSlopViolations || []).length}{' '}
                                                            hard
                                                        </span>
                                                        <span className="text-[0.625rem] font-mono text-ink-500">
                                                            ·{' '}
                                                            {(scTel.flagSlopViolations || [])
                                                                .length +
                                                                (scTel.rhetoricalViolations || [])
                                                                    .length}{' '}
                                                            flags
                                                        </span>
                                                    </div>
                                                    {(scTel.slopViolations || []).length > 0 && (
                                                        <div className="flex flex-wrap gap-1 mt-1.5">
                                                            {(scTel.slopViolations || [])
                                                                .slice(0, 4)
                                                                .map((v, vi) => (
                                                                    <span
                                                                        key={vi}
                                                                        className={`px-1.5 py-0.5 rounded text-[0.5625rem] font-mono truncate max-w-[8.125rem] ${
                                                                            v.severity === 'hard' ||
                                                                            v.severity ===
                                                                                'high_closer'
                                                                                ? 'bg-blush-tint text-blush-700 border border-blush-edge'
                                                                                : 'bg-surface text-ink-700 border border-edge'
                                                                        }`}
                                                                        title={`${v.categoryLabel || v.category || 'Slop'}: ${v.term || v.phrase}`}
                                                                    >
                                                                        {v.term || v.phrase}
                                                                    </span>
                                                                ))}
                                                            {(scTel.slopViolations || []).length >
                                                                4 && (
                                                                <span className="text-[0.5625rem] font-mono text-ink-500 px-1">
                                                                    +
                                                                    {(scTel.slopViolations || [])
                                                                        .length - 4}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {l0 && l0.axisScores && (
                                            <div className="bg-inset p-3.5 rounded-xl border border-edge-strong space-y-2 text-xs">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="font-mono font-bold uppercase text-gold-ink">
                                                        Layer 0 Blind Reader 5-Axis Divergence
                                                    </span>
                                                    <div className="flex flex-wrap gap-2 font-mono text-[0.6875rem]">
                                                        <span>
                                                            Causal:{' '}
                                                            <strong>{l0.axisScores.d1_causal}</strong>
                                                        </span>
                                                        <span>
                                                            Subtext:{' '}
                                                            <strong>
                                                                {l0.axisScores.d2_subtext}
                                                            </strong>
                                                        </span>
                                                        <span>
                                                            Value:{' '}
                                                            <strong>
                                                                {l0.axisScores.d3_value_shift}
                                                            </strong>
                                                        </span>
                                                        <span>
                                                            Epistemic:{' '}
                                                            <strong>
                                                                {l0.axisScores.d4_epistemic}
                                                            </strong>
                                                        </span>
                                                        <span>
                                                            Pacing:{' '}
                                                            <strong>{l0.axisScores.d5_pacing}</strong>
                                                        </span>
                                                    </div>
                                                </div>
                                                <p className="text-ink-700 font-serif italic">
                                                    {l0.takeawaySummary}
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
    );
}
