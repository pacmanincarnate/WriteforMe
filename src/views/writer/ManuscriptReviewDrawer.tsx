/**
 * @module views/writer/ManuscriptReviewDrawer
 * Inline Scene Slop Audit drawer: filtered hit list, filters, allowlist management, and manual re-clean.
 */

import { ChevronDown, ChevronRight, Loader2, Wand2, X } from '@/components';
import type { WriterManuscriptPaneProps } from './writerTypes';

type ManuscriptReviewDrawerProps = Pick<
    WriterManuscriptPaneProps,
    | 'selectedSequence'
    | 'selectedScene'
    | 'story'
    | 'isRunningManualSlopClean'
    | 'writerSlopAudit'
    | 'slopAuditDrawerOpen'
    | 'setSlopAuditDrawerOpen'
    | 'slopAuditFilter'
    | 'setSlopAuditFilter'
    | 'slopAllowlistExpanded'
    | 'setSlopAllowlistExpanded'
    | 'handleRunManualSlopClean'
    | 'handleAddStoryAllowlistItem'
    | 'handleRemoveStoryAllowlistItem'
>;

const STRUCTURAL_SLOP_IDS = new Set([
    'not_x_but_y',
    'triad',
    'em_dash',
    'smart_quotes',
    'echo_chamber',
    'punctuation_collapse',
    'question_free_dialogue',
    'dialogue_ping_pong',
    'dialogue_echo'
]);

export function ManuscriptReviewDrawer({
    selectedSequence,
    selectedScene,
    story,
    isRunningManualSlopClean,
    writerSlopAudit,
    slopAuditDrawerOpen,
    setSlopAuditDrawerOpen,
    slopAuditFilter,
    setSlopAuditFilter,
    slopAllowlistExpanded,
    setSlopAllowlistExpanded,
    handleRunManualSlopClean,
    handleAddStoryAllowlistItem,
    handleRemoveStoryAllowlistItem,
}: ManuscriptReviewDrawerProps) {
                            const allowlist = Array.isArray(story?.slop_allowlist) ? story.slop_allowlist : [];
                            const rawHits = Array.isArray(writerSlopAudit?.allHits)
                                ? writerSlopAudit.allHits
                                : [];
                            const filteredHits = rawHits.filter((h) => {
                                if (slopAuditFilter === 'hard') return h.severity === 'hard';
                                if (slopAuditFilter === 'flag') return h.severity === 'flag' && !h.isTrailingCloser;
                                if (slopAuditFilter === 'closer') {
                                    return Boolean(h.isTrailingCloser || h.severity === 'high_closer');
                                }
                                if (slopAuditFilter === 'rhetoric') return STRUCTURAL_SLOP_IDS.has(h.categoryId);
                                return true;
                            });

    return (
        <>
                                    {slopAuditDrawerOpen && writerSlopAudit && (
                                        <div
                                            data-testid="writer-slop-drawer"
                                            className="border-b border-edge bg-wash px-4 sm:px-6 py-4 space-y-3 animate-fade-in"
                                        >
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="text-xs font-bold text-ink-900 font-mono uppercase tracking-wider">
                                                        Scene Slop Audit
                                                    </span>
                                                    <span className="text-[0.6875rem] font-mono text-ink-500">
                                                        {writerSlopAudit.summary?.hardCount || 0} hard ·{' '}
                                                        {writerSlopAudit.summary?.closerCount || 0} closer ·{' '}
                                                        {rawHits.filter((h) => h.severity === 'flag').length} flags ·
                                                        em-dash {writerSlopAudit.summary?.emDashPer1k ?? 0}/1k
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleRunManualSlopClean(selectedSequence, selectedScene)
                                                        }
                                                        disabled={isRunningManualSlopClean || rawHits.length === 0}
                                                        className="px-3 py-1 rounded-lg text-[0.6875rem] font-bold bg-btn hover:bg-btn-hover text-btn-ink flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-45 active:scale-95"
                                                    >
                                                        {isRunningManualSlopClean ? (
                                                            <Loader2 size={12} className="animate-spin" />
                                                        ) : (
                                                            <Wand2 size={12} />
                                                        )}
                                                        <span>Surgical Clean</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setSlopAuditDrawerOpen(false)}
                                                        className="p-1 text-ink-400 hover:text-ink-800 cursor-pointer"
                                                        title="Close audit drawer"
                                                    >
                                                        <X size={14} />
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Filter chips */}
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {[
                                                    { id: 'all', label: `All (${rawHits.length})` },
                                                    {
                                                        id: 'hard',
                                                        label: `Hard (${rawHits.filter((h) => h.severity === 'hard').length})`
                                                    },
                                                    {
                                                        id: 'closer',
                                                        label: `Closer (${
                                                            rawHits.filter((h) =>
                                                                Boolean(
                                                                    h.isTrailingCloser || h.severity === 'high_closer'
                                                                )
                                                            ).length
                                                        })`
                                                    },
                                                    {
                                                        id: 'flag',
                                                        label: `Flags (${
                                                            rawHits.filter(
                                                                (h) => h.severity === 'flag' && !h.isTrailingCloser
                                                            ).length
                                                        })`
                                                    },
                                                    {
                                                        id: 'rhetoric',
                                                        label: `Rhetoric/Rhythm (${
                                                            rawHits.filter((h) => STRUCTURAL_SLOP_IDS.has(h.categoryId))
                                                                .length
                                                        })`
                                                    }
                                                ].map((fc) => (
                                                    <button
                                                        key={fc.id}
                                                        type="button"
                                                        onClick={() => setSlopAuditFilter(fc.id)}
                                                        className={`px-2 py-0.5 rounded-full text-[0.625rem] font-mono border cursor-pointer transition-colors ${
                                                            slopAuditFilter === fc.id
                                                                ? 'bg-surface border-gold text-gold-ink font-bold'
                                                                : 'bg-inset border-edge text-ink-500 hover:text-ink-800'
                                                        }`}
                                                    >
                                                        {fc.label}
                                                    </button>
                                                ))}
                                            </div>

                                            {/* Hit Cards */}
                                            {filteredHits.length === 0 ? (
                                                <div className="text-xs text-ink-500 italic bg-surface p-3 rounded-xl border border-edge">
                                                    No hits match the selected filter.
                                                </div>
                                            ) : (
                                                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                                    {filteredHits.map((hit, hi) => (
                                                        <div
                                                            key={`${hit.categoryId}-${hit.start}-${hi}`}
                                                            className="bg-surface border border-edge-strong rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                                                        >
                                                            <div className="space-y-1 min-w-0">
                                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                                    <span
                                                                        className={`px-1.5 py-0.5 rounded text-[0.5625rem] font-mono font-bold uppercase ${
                                                                            hit.severity === 'hard' ||
                                                                            hit.severity === 'high_closer'
                                                                                ? 'bg-blush-tint text-blush-700 border border-blush-edge'
                                                                                : 'bg-inset text-gold-ink border border-gold/40'
                                                                        }`}
                                                                    >
                                                                        {hit.severity === 'high_closer'
                                                                            ? 'closer'
                                                                            : hit.severity}
                                                                    </span>
                                                                    {(hit.isTrailingCloser ||
                                                                        hit.severity === 'high_closer') && (
                                                                        <span className="px-1.5 py-0.5 rounded text-[0.5625rem] font-mono font-bold uppercase bg-blush-tint text-blush-700 border border-blush-edge">
                                                                            Final 2 Sentences
                                                                        </span>
                                                                    )}
                                                                    <span className="text-[0.6875rem] font-bold text-ink-800">
                                                                        {hit.categoryTitle || hit.categoryId}
                                                                    </span>
                                                                    <span className="text-[0.6875rem] font-mono text-gold-ink bg-inset px-1.5 py-0.2 rounded border border-edge">
                                                                        {hit.match}
                                                                    </span>
                                                                </div>
                                                                {hit.sentence && (
                                                                    <p className="text-[0.6875rem] text-ink-600 leading-snug line-clamp-2">
                                                                        &ldquo;{hit.sentence}&rdquo;
                                                                    </p>
                                                                )}
                                                            </div>
                                                            {hit.match && !STRUCTURAL_SLOP_IDS.has(hit.categoryId) && (
                                                                <button
                                                                    type="button"
                                                                    data-testid="slop-allow-btn"
                                                                    onClick={() => handleAddStoryAllowlistItem(hit.match)}
                                                                    className="px-2 py-1 rounded-lg text-[0.625rem] font-bold bg-inset hover:bg-lift border border-edge-strong text-ink-700 whitespace-nowrap shrink-0 cursor-pointer"
                                                                    title="Allow this term intentionally in this story"
                                                                >
                                                                    + Allow in Story
                                                                </button>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            {/* Story Allowlist Strip */}
                                            {allowlist.length > 0 && (
                                                <div className="pt-2 border-t border-edge">
                                                    <button
                                                        type="button"
                                                        onClick={() => setSlopAllowlistExpanded((v) => !v)}
                                                        className="text-[0.6875rem] font-mono text-ink-600 hover:text-ink-900 flex items-center gap-1 cursor-pointer"
                                                    >
                                                        {slopAllowlistExpanded ? (
                                                            <ChevronDown size={12} />
                                                        ) : (
                                                            <ChevronRight size={12} />
                                                        )}
                                                        <span>Allowed in This Story ({allowlist.length})</span>
                                                    </button>
                                                    {slopAllowlistExpanded && (
                                                        <div className="flex flex-wrap gap-1.5 mt-2">
                                                            {allowlist.map((term, ai) => (
                                                                <span
                                                                    key={`${term}-${ai}`}
                                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sage-tint border border-sage-edge text-[0.625rem] font-mono text-sage-800"
                                                                >
                                                                    <span>{term}</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            handleRemoveStoryAllowlistItem(term)
                                                                        }
                                                                        className="hover:text-blush-700 cursor-pointer"
                                                                        title="Remove allowlist exemption"
                                                                    >
                                                                        <X size={10} />
                                                                    </button>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
        </>
    );
}
