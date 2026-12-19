/**
 * @module views/editorial/EditorialTabTribunal
 * Phase 2C-2D tab: investigation dossiers and the adversarial tribunal verdict board.
 */

import { Gavel } from '@/components';
import type { EditorialStory } from './editorialTypes';

type EditorialTabTribunalProps = {
    harness: NonNullable<EditorialStory['editorial_harness']>;
};

export function EditorialTabTribunal({
    harness,
}: EditorialTabTribunalProps) {
    const deliberations =
        harness.tribunalResult?.tribunalCases || harness.tribunalResult?.deliberations || [];

    return (
                <div className="space-y-4">
                    {deliberations.length === 0 ? (
                        <div className="bg-surface p-10 rounded-2xl border border-edge text-center text-xs text-ink-400 italic">
                            No Adversarial Tribunal deliberations recorded yet. Click &quot;Run Full
                            Review &amp; 3-Wave Revision&quot; or &quot;Diagnostic Review Only&quot;
                            above.
                        </div>
                    ) : (
                        deliberations.map((delib, idx) => {
                            const tTicket = delib.ticket || {};
                            return (
                                <div
                                    key={delib.dossierId || idx}
                                    className="bg-surface p-6 rounded-2xl border border-edge shadow-sm space-y-4"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge-soft pb-3">
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-gold-tint border border-gold-edge text-gold-ink">
                                                {tTicket.sceneId || delib.dossierId}
                                            </span>
                                            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-mist-100 border border-edge-strong text-ink-800">
                                                {tTicket.category || 'EDITORIAL_CASE'}
                                            </span>
                                            <span className="text-xs font-mono text-ink-500">
                                                {tTicket.wave} • {tTicket.startAnchor}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 font-mono text-xs">
                                            <span className="px-2.5 py-0.5 rounded-full bg-inset border border-edge-strong text-ink-800 font-bold">
                                                S_priority = {delib.priorityScore} / 100
                                            </span>
                                            <span
                                                className={`px-3 py-0.5 rounded-full font-bold border ${delib.verdict !== 'DISMISSED_BY_DEFENSE' ? 'bg-sage-tint border-sage-edge text-sage-800' : 'bg-mist-100 border-edge-strong text-ink-500'}`}
                                            >
                                                {delib.verdict}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                                        <div className="p-3.5 rounded-xl bg-blush-tint/25 border border-blush-edge space-y-1">
                                            <div className="font-mono font-bold uppercase text-blush-800">
                                                Prosecutor Argument (Continuity &amp; Rigor)
                                            </div>
                                            <p className="text-ink-800 leading-relaxed">
                                                {delib.prosecutorArgument}
                                            </p>
                                        </div>
                                        <div className="p-3.5 rounded-xl bg-sage-tint/25 border border-sage-edge space-y-1">
                                            <div className="font-mono font-bold uppercase text-sage-800">
                                                Defense Counsel Argument (Voice &amp; Subtext)
                                            </div>
                                            <p className="text-ink-800 leading-relaxed">
                                                {delib.defenseArgument}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="p-3.5 rounded-xl bg-inset border border-edge-strong space-y-2 text-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="font-mono font-bold uppercase text-gold-ink flex items-center gap-1.5">
                                                <Gavel size={13} /> Managing Editor Judge Rubric
                                                &amp; Surgical Directive
                                            </span>
                                            <div className="flex flex-wrap gap-2 font-mono text-[0.6875rem] text-ink-600">
                                                <span>
                                                    Evidence(E):{' '}
                                                    <strong>{delib.rubricScores?.E}</strong>
                                                </span>
                                                <span>
                                                    Impact(I):{' '}
                                                    <strong>{delib.rubricScores?.I}</strong>
                                                </span>
                                                <span>
                                                    Divergence(D):{' '}
                                                    <strong>{delib.rubricScores?.D}</strong>
                                                </span>
                                                <span>
                                                    Confidence(C):{' '}
                                                    <strong>{delib.rubricScores?.C}</strong>
                                                </span>
                                                <span>
                                                    BlastRisk(R):{' '}
                                                    <strong>{delib.rubricScores?.R}</strong>
                                                </span>
                                            </div>
                                        </div>
                                        <p className="text-ink-800 font-serif">
                                            {tTicket.surgicalDirective || delib.judicialRationale}
                                        </p>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
    );
}
