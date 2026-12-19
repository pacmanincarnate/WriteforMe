/**
 * @module views/dashboard/DashboardEpistemicPanel
 * Secret Vault & Epistemic State Machine (GESM) card: tab switcher, the GESM
 * graph tab (scrubber, filters, proposition list), the Secret Vault tab, and the
 * Provenance & Sleep Log tab. Tab contents live in sibling DashboardEpistemic*
 * products; this orchestrator owns the graph derived values and tab gating.
 */

import { DashboardEpistemicLogTab } from './DashboardEpistemicLogTab';
import { DashboardEpistemicPropositionsList } from './DashboardEpistemicPropositionsList';
import { DashboardEpistemicVaultTab } from './DashboardEpistemicVaultTab';
import {
    Clock,
    History,
    Lock,
    Plus,
    Search,
    Share2,
    Users,
    FoldedSection
} from '@/components';
import {
    compareSceneCoordinates,
    ensureEpistemicGraph,
    formatSceneCoord,
    isBeliefActiveAt,
    normalizeEntityId
} from '@/domain/continuity';
import type { DashboardEpistemicBeliefEdge, DashboardEpistemicProposition, DashboardEpistemicPanelProps } from './dashboardTypes';

export function DashboardEpistemicPanel({
    story,
    setStory,
    isInspectorMode,
    epistemicViewTab,
    setEpistemicViewTab,
    epistemicScrubberCoord,
    setEpistemicScrubberCoord,
    epistemicFilterChar,
    setEpistemicFilterChar,
    epistemicSearchQuery,
    setEpistemicSearchQuery,
    setEditingPropModal,
    setEditingBeliefModal,
    handleDeleteProposition,
    handleInvalidateBelief,
    retroactivelyInjectClue,
    openEditModal
}: DashboardEpistemicPanelProps) {
    return (
        <FoldedSection
            title={
                isInspectorMode
                    ? 'Secrets and beliefs (Bi-Temporal Hard Sandbox)'
                    : 'Secrets and beliefs'
            }
            summary={`${Array.isArray(story.secret_vault) ? story.secret_vault.length : 0} secrets`}
        >
            {/* Header with Title and Tab Switcher */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-edge">
                {/* Tab Switcher */}
                <div className="flex flex-wrap max-w-full items-center gap-1 p-1 bg-inset rounded-xl border border-edge self-start sm:self-auto">
                    <button
                        type="button"
                        onClick={() => setEpistemicViewTab('gesm')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium font-mono whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                            epistemicViewTab === 'gesm'
                                ? 'bg-surface text-ink-900 shadow-2xs font-bold border border-edge'
                                : 'text-ink-600 hover:text-ink-900'
                        }`}
                    >
                        <Share2 size={12} /> Epistemic Graph
                    </button>
                    <button
                        type="button"
                        onClick={() => setEpistemicViewTab('vault')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium font-mono whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                            epistemicViewTab === 'vault'
                                ? 'bg-surface text-ink-900 shadow-2xs font-bold border border-edge'
                                : 'text-ink-600 hover:text-ink-900'
                        }`}
                    >
                        <Lock size={12} /> Secret Vault (
                        {Array.isArray(story.secret_vault) ? story.secret_vault.length : 0})
                    </button>
                    <button
                        type="button"
                        onClick={() => setEpistemicViewTab('log')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium font-mono whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                            epistemicViewTab === 'log'
                                ? 'bg-surface text-ink-900 shadow-2xs font-bold border border-edge'
                                : 'text-ink-600 hover:text-ink-900'
                        }`}
                    >
                        <History size={12} /> Sleep &amp; Cascades (
                        {(story.epistemic_graph?.cascade_log || []).length +
                            (story.epistemic_graph?.sleep_cycle_log || []).length}
                        )
                    </button>
                </div>
            </div>

            {/* TAB 1: EPISTEMIC GRAPH (GESM) */}
            {epistemicViewTab === 'gesm' &&
                (() => {
                    const currentGraph = ensureEpistemicGraph(
                        story as unknown as Parameters<typeof ensureEpistemicGraph>[0]
                    );
                    const availableCoords = ['0.0'];
                    (story.sequences || []).forEach((_seq, sIdx) => {
                        (story.scenes?.[String(sIdx)] || []).forEach((_scn, scnIdx) => {
                            const cStr = formatSceneCoord(sIdx + 1, scnIdx + 1);
                            if (!availableCoords.includes(cStr)) availableCoords.push(cStr);
                        });
                    });

                    const allPropsList: DashboardEpistemicProposition[] = Array.isArray(
                        currentGraph.propositions
                    )
                        ? (currentGraph.propositions as unknown as DashboardEpistemicProposition[])
                        : (Object.values(
                              currentGraph.propositions || {}
                          ) as unknown as DashboardEpistemicProposition[]);

                    const rawEdges = (Array.isArray(currentGraph.holds_belief_edges)
                        ? currentGraph.holds_belief_edges
                        : []) as unknown as DashboardEpistemicBeliefEdge[];

                    const storyArg = story as unknown as Parameters<
                        typeof compareSceneCoordinates
                    >[2];

                    const activeProps = allPropsList.filter((p) => {
                        if (!p || typeof p !== 'object') return false;
                        const matchesQuery =
                            !epistemicSearchQuery ||
                            (p.claim_text || '')
                                .toLowerCase()
                                .includes(epistemicSearchQuery.toLowerCase()) ||
                            (p.id || '')
                                .toLowerCase()
                                .includes(epistemicSearchQuery.toLowerCase()) ||
                            (p.subject_id || '')
                                .toLowerCase()
                                .includes(epistemicSearchQuery.toLowerCase()) ||
                            (p.object_id || '')
                                .toLowerCase()
                                .includes(epistemicSearchQuery.toLowerCase());
                        if (!matchesQuery) return false;

                        const isFromValid =
                            compareSceneCoordinates(
                                p.world_valid_from_scene || '0.0',
                                epistemicScrubberCoord,
                                storyArg
                            ) <= 0;
                        const isToValid =
                            !p.world_valid_to_scene ||
                            compareSceneCoordinates(
                                p.world_valid_to_scene,
                                epistemicScrubberCoord,
                                storyArg
                            ) > 0;
                        return isFromValid && isToValid;
                    });

                    const beliefStoryArg = story as unknown as Parameters<
                        typeof isBeliefActiveAt
                    >[2];
                    const totalActiveBeliefs = rawEdges.filter((edge) =>
                        isBeliefActiveAt(
                            edge as unknown as Parameters<typeof isBeliefActiveAt>[0],
                            epistemicScrubberCoord,
                            beliefStoryArg
                        )
                    ).length;

                    return (
                        <div className="space-y-4">
                            {/* Scrubber and Filters Controls */}
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 bg-inset rounded-xl border border-edge">
                                <div className="md:col-span-4 space-y-1">
                                    <label className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-500 font-bold flex items-center gap-1">
                                        <Clock size={11} /> Scene Timeline Scrubber
                                    </label>
                                    <select
                                        value={epistemicScrubberCoord}
                                        onChange={(e) => setEpistemicScrubberCoord(e.target.value)}
                                        className="w-full text-xs font-mono bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-ink-900 focus:outline-none focus:border-gold-ink"
                                    >
                                        {availableCoords.map((c) => {
                                            const isBaseline = c === '0.0';
                                            return (
                                                <option key={c} value={c}>
                                                    {isBaseline
                                                        ? 'Scene 0.0 (Pre-Story Baseline)'
                                                        : `Scene ${c}`}
                                                </option>
                                            );
                                        })}
                                    </select>
                                </div>

                                <div className="md:col-span-3 space-y-1">
                                    <label className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-500 font-bold flex items-center gap-1">
                                        <Users size={11} /> Filter Character
                                    </label>
                                    <select
                                        value={epistemicFilterChar}
                                        onChange={(e) => setEpistemicFilterChar(e.target.value)}
                                        className="w-full text-xs font-mono bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-ink-900 focus:outline-none focus:border-gold-ink"
                                    >
                                        <option value="ALL">All Characters &amp; Reader</option>
                                        <option value="meta_reader">Reader (Dramatic Irony)</option>
                                        {(story.cast || []).map((c) => (
                                            <option
                                                key={c.id || c.name}
                                                value={normalizeEntityId(c.id || c.name)}
                                            >
                                                {c.name} ({c.role || 'Cast'})
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="md:col-span-3 space-y-1">
                                    <label className="text-[0.625rem] font-mono uppercase tracking-wider text-ink-500 font-bold flex items-center gap-1">
                                        <Search size={11} /> Search Claims
                                    </label>
                                    <input
                                        type="text"
                                        value={epistemicSearchQuery}
                                        onChange={(e) => setEpistemicSearchQuery(e.target.value)}
                                        placeholder="Filter claims or entities..."
                                        className="w-full text-xs font-sans bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-ink-900 placeholder:text-ink-400 focus:outline-none focus:border-gold-ink"
                                    />
                                </div>

                                <div className="md:col-span-2 flex flex-col justify-end gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setEditingPropModal({
                                                isOpen: true,
                                                isNew: true,
                                                id: `prop_${Date.now()}`,
                                                claim_text: '',
                                                subject_id: story.cast?.[0]?.id || 'world',
                                                predicate: 'FACT',
                                                object_id: '',
                                                objective_truth: 'TRUE',
                                                world_valid_from_scene: epistemicScrubberCoord,
                                                world_valid_to_scene: ''
                                            })
                                        }
                                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium font-mono bg-btn text-btn-ink hover:opacity-90 transition-opacity flex items-center justify-center gap-1 shadow-2xs"
                                    >
                                        <Plus size={11} /> New Prop
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setEditingBeliefModal({
                                                isOpen: true,
                                                isNew: true,
                                                holder_id: story.cast?.[0]?.id || 'meta_reader',
                                                proposition_id: activeProps[0]?.id || '',
                                                stance: 'BELIEVES_TRUE',
                                                confidence: 0.85,
                                                source_type: 'DIRECT_OBSERVATION',
                                                source_agent_id: '',
                                                acquired_at_scene: epistemicScrubberCoord,
                                                invalidated_at_scene: ''
                                            })
                                        }
                                        className="w-full px-2.5 py-1 rounded-lg text-[0.6875rem] font-medium font-mono bg-surface hover:bg-wash border border-edge text-ink-700 transition-colors flex items-center justify-center gap-1 shadow-2xs"
                                    >
                                        <Plus size={10} /> Add Belief
                                    </button>
                                </div>
                            </div>

                            {/* Scrubber Stat Strip */}
                            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[0.6875rem] font-mono text-ink-500">
                                <div className="flex items-center gap-3">
                                    <span>
                                        Active At Scene{' '}
                                        <strong className="text-ink-900">
                                            {epistemicScrubberCoord}
                                        </strong>
                                        :
                                    </span>
                                    <span className="text-gold-ink font-bold">
                                        {activeProps.length} Propositions
                                    </span>
                                    <span>·</span>
                                    <span className="text-ink-800 font-semibold">
                                        {totalActiveBeliefs} Character Beliefs
                                    </span>
                                </div>
                                <span className="text-[0.625rem] text-ink-400">
                                    Total Graph Capacity: {allPropsList.length} propositions,{' '}
                                    {rawEdges.length} belief edges
                                </span>
                            </div>

                            <DashboardEpistemicPropositionsList
                                story={story}
                                epistemicScrubberCoord={epistemicScrubberCoord}
                                epistemicFilterChar={epistemicFilterChar}
                                setEditingPropModal={setEditingPropModal}
                                setEditingBeliefModal={setEditingBeliefModal}
                                handleDeleteProposition={handleDeleteProposition}
                                handleInvalidateBelief={handleInvalidateBelief}
                                rawEdges={rawEdges}
                                activeProps={activeProps}
                                beliefStoryArg={beliefStoryArg}
                            />
                        </div>
                    );
                })()}

            {/* TAB 2: SECRET VAULT */}
            {epistemicViewTab === 'vault' && (
                <DashboardEpistemicVaultTab
                    story={story}
                    setStory={setStory}
                    retroactivelyInjectClue={retroactivelyInjectClue}
                    openEditModal={openEditModal}
                />
            )}

            {/* TAB 3: PROVENANCE & SLEEP LOG */}
            {epistemicViewTab === 'log' &&
                <DashboardEpistemicLogTab story={story} />
            }
        </FoldedSection>
    );
}
