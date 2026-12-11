/**
 * @module views/editorial/EditorialView
 * Autonomous Editorial Harness (`view === 'editorial'`): 1-click orchestration bar,
 * convergence telemetry, 5-tab suite (Voice DNA & `.novelignore`, NSG/NLP & Layer 0 Blind Reader,
 * Adversarial Tribunal, 3-Wave Plan & 4-Gate CI/CD, 11-Tool XML Manuscript Inspector), and log stream.
 */

import {
    Activity,
    EditorialSubNav,
    Fingerprint,
    Gavel,
    GitMerge,
    Microscope,
    Terminal,
    type EditorialSubNavProps
} from '@/components';
import { getDraftedStoryScenesList, runFullManuscriptNlpTelemetry } from '@/domain/editorial';
import type {
    EditorialSceneEntry,
    EditorialSceneTelemetry,
    EditorialStory,
    EditorialViewProps
} from './editorialTypes';

import { EditorialOrchestrationBar } from './EditorialOrchestrationBar';
import { EditorialTabOverview } from './EditorialTabOverview';
import { EditorialTabTelemetry } from './EditorialTabTelemetry';
import { EditorialTabTools } from './EditorialTabTools';
import { EditorialTabTribunal } from './EditorialTabTribunal';
import { EditorialTabWaves } from './EditorialTabWaves';

export function EditorialView({
    view,
    setView,
    story,
    isInspectorMode,
    selectedSequence,
    selectedScene,
    bannedPhrases,
    slopConfig,
    editorialHarnessTab,
    setEditorialHarnessTab,
    editorialScopeSceneId,
    setEditorialScopeSceneId,
    editorialUseDeepLLM,
    setEditorialUseDeepLLM,
    enableEditorialHarnessAutopilot,
    setEnableEditorialHarnessAutopilot,
    isRunningEditorialHarness,
    editorialHarnessPhase,
    editorialHarnessProgress,
    runAutonomousEditorialHarness,
    revertAllHarnessTransactions,
    executeSingleHarnessTransaction,
    revertHarnessTransaction,
    novelIgnoreDraftRule,
    setNovelIgnoreDraftRule,
    handleAddNovelIgnoreRule,
    handleRemoveNovelIgnoreRule,
    editorialToolName,
    setEditorialToolName,
    editorialToolArgs,
    setEditorialToolArgs,
    editorialToolOutput,
    handleRunHarnessInspectorTool
}: EditorialViewProps) {
    const draftedList = getDraftedStoryScenesList(
        story as unknown as Parameters<typeof getDraftedStoryScenesList>[0]
    ) as unknown as EditorialSceneEntry[];
    const harness: NonNullable<EditorialStory['editorial_harness']> = story.editorial_harness || {};
    const nlpStoryArg = story as unknown as Parameters<typeof runFullManuscriptNlpTelemetry>[0];
    const fullTelemetry = (harness.fullTelemetry ||
        (draftedList.length > 0
            ? runFullManuscriptNlpTelemetry(nlpStoryArg, bannedPhrases, slopConfig)
            : null)) as {
        sceneTelemetryMap?: Record<string, EditorialSceneTelemetry>;
        [key: string]: unknown;
    } | null;
    const voiceDna = harness.voiceDna || null;
    const verifiedTickets = harness.tribunalResult?.verifiedTickets || [];
    const editPlan = harness.editPlan || null;
    const totalTransactionsCount =
        editPlan?.allTransactions?.length ?? editPlan?.total_transactions ?? 0;
    const logs = harness.logs || [];


    const tabs = [
        { id: 'overview', label: 'Phase 1: Voice DNA & Constitution', icon: Fingerprint },
        { id: 'telemetry', label: 'Phase 2A–2B: NSG, NLP & Layer 0 Reader', icon: Activity },
        {
            id: 'tribunal',
            label: `Phase 2C–2D: Dossiers & Tribunal (${verifiedTickets.length})`,
            icon: Gavel
        },
        {
            id: 'waves',
            label: `Phases 3–5: 3-Wave Plan & 4-Gate CI/CD (${totalTransactionsCount})`,
            icon: GitMerge
        },
        { id: 'tools', label: '11-Tool XML Manuscript Inspector', icon: Microscope }
    ];

    return (
        <div className="max-w-7xl mx-auto space-y-6 animate-fade-in pb-24">
            <EditorialSubNav
                activeView={view}
                onSelectView={setView}
                story={story as EditorialSubNavProps['story']}
                isInspectorMode={isInspectorMode}
                selectedSequence={selectedSequence}
                selectedScene={selectedScene}
            />
            {/* ── TOP HERO & 1-CLICK ORCHESTRATION BAR ── */}
            <EditorialOrchestrationBar
                editorialHarnessPhase={editorialHarnessPhase}
                editorialHarnessProgress={editorialHarnessProgress}
                editorialScopeSceneId={editorialScopeSceneId}
                editorialUseDeepLLM={editorialUseDeepLLM}
                enableEditorialHarnessAutopilot={enableEditorialHarnessAutopilot}
                isRunningEditorialHarness={isRunningEditorialHarness}
                revertAllHarnessTransactions={revertAllHarnessTransactions}
                runAutonomousEditorialHarness={runAutonomousEditorialHarness}
                setEditorialScopeSceneId={setEditorialScopeSceneId}
                setEditorialUseDeepLLM={setEditorialUseDeepLLM}
                setEnableEditorialHarnessAutopilot={setEnableEditorialHarnessAutopilot}
                draftedList={draftedList}
                harness={harness}
                voiceDna={voiceDna}
                verifiedTickets={verifiedTickets}
                editPlan={editPlan}
                totalTransactionsCount={totalTransactionsCount}
                fullTelemetry={fullTelemetry}
            />

            {/* ── SUB-NAVIGATION TABS ── */}
            <div className="flex flex-wrap gap-2 bg-surface p-2 rounded-2xl border border-edge shadow-2xs">
                {tabs.map((tab) => {
                    const TabIcon = tab.icon;
                    const isActive = editorialHarnessTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            onClick={() => setEditorialHarnessTab(tab.id)}
                            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                                isActive
                                    ? 'bg-btn text-btn-ink shadow-2xs'
                                    : 'text-ink-600 hover:text-ink-900 hover:bg-wash'
                            }`}
                        >
                            <TabIcon
                                size={14}
                                className={isActive ? 'text-amber-300' : 'text-gold-ink'}
                            />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* ── TAB 1: PHASE 1 VOICE DNA & AESTHETIC CONSTITUTION ── */}
            {editorialHarnessTab === 'overview' && (
                <EditorialTabOverview
                    story={story}
                    novelIgnoreDraftRule={novelIgnoreDraftRule}
                    setNovelIgnoreDraftRule={setNovelIgnoreDraftRule}
                    handleAddNovelIgnoreRule={handleAddNovelIgnoreRule}
                    handleRemoveNovelIgnoreRule={handleRemoveNovelIgnoreRule}
                    harness={harness}
                    voiceDna={voiceDna}
                />
            )}

            {/* ── TAB 2: PHASE 2A–2B NSG, NLP TELEMETRY & LAYER 0 BLIND READER ── */}
            {editorialHarnessTab === 'telemetry' && (
                <EditorialTabTelemetry
                    story={story}
                    setEditorialScopeSceneId={setEditorialScopeSceneId}
                    editorialUseDeepLLM={editorialUseDeepLLM}
                    isRunningEditorialHarness={isRunningEditorialHarness}
                    runAutonomousEditorialHarness={runAutonomousEditorialHarness}
                    draftedList={draftedList}
                    fullTelemetry={fullTelemetry}
                    harness={harness}
                />
            )}

            {/* ── TAB 3: PHASE 2C–2D INVESTIGATION DOSSIERS & ADVERSARIAL TRIBUNAL ── */}
            {editorialHarnessTab === 'tribunal' && (
                <EditorialTabTribunal
                    harness={harness}
                />
            )}

            {/* ── TAB 4: PHASES 3–5 3-WAVE EDIT PLAN & 4-GATE LITERARY CI/CD ── */}
            {editorialHarnessTab === 'waves' && (
                <EditorialTabWaves
                    isRunningEditorialHarness={isRunningEditorialHarness}
                    executeSingleHarnessTransaction={executeSingleHarnessTransaction}
                    revertHarnessTransaction={revertHarnessTransaction}
                    editPlan={editPlan}
                />
            )}

            {/* ── TAB 5: INTERACTIVE 11-TOOL XML MANUSCRIPT INSPECTOR ── */}
            {editorialHarnessTab === 'tools' && (
                <EditorialTabTools
                    editorialToolName={editorialToolName}
                    setEditorialToolName={setEditorialToolName}
                    editorialToolArgs={editorialToolArgs}
                    setEditorialToolArgs={setEditorialToolArgs}
                    editorialToolOutput={editorialToolOutput}
                    handleRunHarnessInspectorTool={handleRunHarnessInspectorTool}
                    draftedList={draftedList}
                />
            )}

            {/* ── HARNESS EXECUTION LOG STREAM ── */}
            {logs.length > 0 && (
                <div className="bg-surface p-5 rounded-2xl border border-edge shadow-sm space-y-3">
                    <div className="flex items-center justify-between border-b border-edge-soft pb-2">
                        <h4 className="text-xs font-bold font-mono uppercase tracking-wider text-ink-700 flex items-center gap-1.5">
                            <Terminal size={14} className="text-gold-ink" /> Editorial Harness
                            Execution Stream
                        </h4>
                        <span className="text-xs font-mono text-ink-400">
                            {logs.length} events
                        </span>
                    </div>
                    <div className="bg-inset p-4 rounded-xl border border-edge-strong font-mono text-xs max-h-48 overflow-y-auto space-y-1.5">
                        {logs.map((l) => (
                            <div key={l.id} className="flex items-start gap-2">
                                <span className="text-ink-400 shrink-0">[{l.timestamp}]</span>
                                <span className="font-bold text-gold-ink shrink-0">[{l.phase}]</span>
                                <span
                                    className={
                                        l.status === 'error'
                                            ? 'text-blush-700 font-bold'
                                            : l.status === 'warning'
                                              ? 'text-amber-700'
                                              : 'text-ink-800'
                                    }
                                >
                                    {l.message}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
