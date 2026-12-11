/**
 * @module views/structure/StructureView
 * Acts & Sequences outline view (`view === 'structure'`) and Sequence / Chapter Dashboard
 * (`view === 'sequence_dashboard' | 'chapter_dashboard'`), sharing `SceneRow` cards and audio actions.
 */

import type React from 'react';
import { EditorialSubNav, Layers, Plus, SceneRow, Sparkles, type EditorialSubNavProps } from '@/components';
import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import { getStaleMeta, hasSceneProseEntry } from './structureViewHelpers';
import { StructureActSection } from './StructureActSection';
import { StructureActSequenceList } from './StructureActSequenceList';
import { StructureDashboardHeader } from './StructureDashboardHeader';
import { StructureHeaderView } from './StructureHeaderView';
import type { StructureActItem, StructureSceneItem, StructureViewProps } from './structureViewTypes';

export function StructureView({
    view,
    setView,
    story,
    setStory,
    isInspectorMode,
    selectedSequence,
    setSelectedSequence,
    selectedScene,
    setSelectedScene,
    activeActTab,
    setActiveActTab,
    expandedSequences,
    toggleSequence,
    toggleAllSequencesInAct,
    loading,
    enableNarrativeLenses,
    allNarrativeModes,
    getModeIcon,
    getSceneProseText,
    getSceneAudioStatus,
    availableSceneAudioMap,
    availableSequenceAudioMap,
    isAnyAudioPlaying,
    isExportingSceneAudio,
    isExportingSequenceAudio,
    isExportingStoryAudio,
    enterReaderMode,
    generateActsAndSequences,
    handleResetStoryStage,
    handleAddScene,
    handleDeleteScene,
    handleMoveScene,
    handleDownloadSceneAudio,
    handleDownloadSequenceAudio,
    playSceneAudio,
    playStoredOrLiveSceneAudio,
    stopAllAudioPlayback,
    requestConfirm,
    requestSceneWeaving,
    requestSequenceWeaving,
    updateSceneBlueprint,
    openEditModal,
    showToast
}: StructureViewProps) {
    if (view === 'structure') {
        const hasExplicitActs = Array.isArray(story.acts) && story.acts.length > 0;
        const hasSequences = Array.isArray(story.sequences) && story.sequences.length > 0;
        const displayActs: StructureActItem[] = hasExplicitActs
            ? story.acts || []
            : hasSequences
              ? [
                    {
                        number: 1,
                        title: 'Act I — Setup & Inciting Incident',
                        description:
                            'The exposition, inciting incident, and the protagonist taking up the dramatic question.'
                    },
                    {
                        number: 2,
                        title: 'Act II — Confrontation & Midpoint',
                        description:
                            'Rising stakes, trials, the major midpoint reversal, and the dark night of the soul.'
                    },
                    {
                        number: 3,
                        title: 'Act III — Climax & Resolution',
                        description:
                            'The final confrontation, highest tension, resolution of main tension, and aftermath.'
                    }
                ]
              : [];
        const hasStructure = displayActs.length > 0;
        const safeActTab = Math.min(
            Math.max(0, activeActTab || 0),
            Math.max(0, displayActs.length - 1)
        );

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
                <StructureHeaderView
                    story={story}
                    loading={loading}
                    availableSceneAudioMap={availableSceneAudioMap}
                    generateActsAndSequences={generateActsAndSequences}
                    handleResetStoryStage={handleResetStoryStage}
                    requestConfirm={requestConfirm}
                    requestSequenceWeaving={requestSequenceWeaving}
                    hasStructure={hasStructure}
                />

                {/* Empty Acts Callout Banner when no acts exist */}
                {!hasStructure && (
                    <div className="p-12 bg-surface rounded-2xl border border-edge text-center space-y-4 shadow-sm animate-fade-in">
                        <div className="w-14 h-14 rounded-2xl bg-gold-tint border border-gold-edge flex items-center justify-center mx-auto text-gold-ink shadow-sm">
                            <Layers size={26} />
                        </div>
                        <div className="space-y-1.5">
                            <h3 className="text-xl font-bold font-serif text-ink-900">
                                No Acts Structured Yet
                            </h3>
                            <p className="text-xs text-ink-500 max-w-md mx-auto leading-relaxed">
                                Your story overview is ready. Generate the 3-Act narrative
                                architecture (Tier 2.1) and sequences (Tier 2.2) to structure the
                                novel.
                            </p>
                        </div>
                        <div className="pt-2">
                            <button
                                onClick={() => generateActsAndSequences()}
                                disabled={loading}
                                className="bg-btn hover:bg-btn-hover text-btn-ink font-bold px-6 py-3 rounded-xl text-xs shadow-md transition-all active:scale-95 inline-flex items-center gap-2 disabled:opacity-50"
                            >
                                <Sparkles size={14} className="text-amber-300 fill-current" />{' '}
                                Generate Acts &amp; Sequences (Tier 2.1 &amp; 2.2)
                            </button>
                        </div>
                    </div>
                )}

                {/* Connected Act Timeline Tabs */}
                {hasStructure && (
                    <div className="act-timeline-track">
                        {displayActs.map((act, idx) => {
                            const actNum = parseActNumber(act.number || idx + 1, idx + 1);
                            const cleanTitle = act.title
                                ? act.title.replace(/^Act\s+[0-9IVXLCDM]+[:\s-]*/i, '').trim()
                                : '';
                            const displayTitle = cleanTitle
                                ? `Act ${actNum}: ${cleanTitle}`
                                : act.title
                                  ? /^Act\s+/i.test(act.title)
                                      ? act.title
                                      : `Act ${actNum}: ${act.title}`
                                  : `Act ${actNum}`;
                            return (
                                <button
                                    key={idx}
                                    onClick={() => setActiveActTab(idx)}
                                    className={`act-node-btn ${safeActTab === idx ? 'active' : ''}`}
                                    title={displayTitle}
                                    aria-label={displayTitle}
                                    aria-pressed={safeActTab === idx}
                                >
                                    <span className="act-node-badge">{actNum}</span>
                                    <span className="act-node-title truncate font-serif">
                                        {cleanTitle || `Act ${actNum}`}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* Active Act Content Panel */}
                {hasStructure &&
                    displayActs.map((act, idx) => {
                        if (idx !== safeActTab) return null;
                        const actNum = parseActNumber(act.number || idx + 1, idx + 1);
                        const actSequences = (story.sequences || [])
                            .map((seq, sIdx) => ({ ...seq, origIdx: sIdx }))
                            .filter((seq) => {
                                const pAct = parseActNumber(
                                    seq.parent_act != null
                                        ? seq.parent_act
                                        : actForSequence(seq.number || seq.origIdx + 1, formOf(story)),
                                    actForSequence(seq.origIdx + 1, formOf(story))
                                );
                                return pAct === actNum;
                            });
                        const isAllExpanded =
                            actSequences.length > 0 &&
                            actSequences.every((seq) => !!expandedSequences[seq.origIdx]);
                        const actDesc = act.description || act.act_mandate || '';
                        return (
                            <StructureActSection
                                story={story}
                                setStory={setStory}
                                toggleAllSequencesInAct={toggleAllSequencesInAct}
                                loading={loading}
                                requestSequenceWeaving={requestSequenceWeaving}
                                openEditModal={openEditModal}
                                act={act}
                                idx={idx}
                                actNum={actNum}
                                actDesc={actDesc}
                                actSequences={actSequences}
                                displayActs={displayActs}
                                isAllExpanded={isAllExpanded}
                            >
                                <StructureActSequenceList
                                    setView={setView}
                                    story={story}
                                    setStory={setStory}
                                    setSelectedSequence={setSelectedSequence}
                                    setSelectedScene={setSelectedScene}
                                    expandedSequences={expandedSequences}
                                    toggleSequence={toggleSequence}
                                    loading={loading}
                                    enableNarrativeLenses={enableNarrativeLenses}
                                    allNarrativeModes={allNarrativeModes}
                                    getModeIcon={getModeIcon}
                                    getSceneProseText={getSceneProseText}
                                    getSceneAudioStatus={getSceneAudioStatus}
                                    availableSceneAudioMap={availableSceneAudioMap}
                                    availableSequenceAudioMap={availableSequenceAudioMap}
                                    isAnyAudioPlaying={isAnyAudioPlaying}
                                    isExportingSceneAudio={isExportingSceneAudio}
                                    isExportingSequenceAudio={isExportingSequenceAudio}
                                    isExportingStoryAudio={isExportingStoryAudio}
                                    handleAddScene={handleAddScene}
                                    handleDeleteScene={handleDeleteScene}
                                    handleMoveScene={handleMoveScene}
                                    handleDownloadSceneAudio={handleDownloadSceneAudio}
                                    handleDownloadSequenceAudio={handleDownloadSequenceAudio}
                                    playStoredOrLiveSceneAudio={playStoredOrLiveSceneAudio}
                                    stopAllAudioPlayback={stopAllAudioPlayback}
                                    requestSceneWeaving={requestSceneWeaving}
                                    updateSceneBlueprint={updateSceneBlueprint}
                                    openEditModal={openEditModal}
                                    showToast={showToast}
                                    actSequences={actSequences}
                                />
                            </StructureActSection>
                        );
                    })}
            </div>
        );
    }

    if (
        (view === 'sequence_dashboard' || view === 'chapter_dashboard') &&
        selectedSequence !== null
    ) {
        const sequence = (story.sequences || [])[selectedSequence];
        if (!sequence) return null;
        const dashScenes = (story.scenes?.[String(selectedSequence)] || []) as StructureSceneItem[];

        let dashDrafted = 0;
        let dashReady = 0;
        let firstPlayableIdx = 0;
        let foundFirst = false;
        dashScenes.forEach((_, sIdx) => {
            const hasP = Boolean(getSceneProseText(story, selectedSequence, sIdx));
            const isR = getSceneAudioStatus(selectedSequence, sIdx).status === 'ready';
            if (hasP) dashDrafted++;
            if (isR) dashReady++;
            if (!foundFirst && (hasP || isR)) {
                firstPlayableIdx = sIdx;
                foundFirst = true;
            }
        });
        const hasAudioOrProse =
            dashDrafted > 0 ||
            dashReady > 0 ||
            Boolean(availableSequenceAudioMap?.[String(selectedSequence)]);
        const allReady = dashDrafted > 0 && dashReady >= dashDrafted;

        return (
            <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
                <EditorialSubNav
                    activeView={view}
                    onSelectView={setView}
                    story={story as EditorialSubNavProps['story']}
                    isInspectorMode={isInspectorMode}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                />
                <StructureDashboardHeader
                    setView={setView}
                    story={story}
                    setStory={setStory}
                    selectedSequence={selectedSequence}
                    loading={loading}
                    isAnyAudioPlaying={isAnyAudioPlaying}
                    isExportingSceneAudio={isExportingSceneAudio}
                    isExportingSequenceAudio={isExportingSequenceAudio}
                    isExportingStoryAudio={isExportingStoryAudio}
                    enterReaderMode={enterReaderMode}
                    handleDownloadSequenceAudio={handleDownloadSequenceAudio}
                    playSceneAudio={playSceneAudio}
                    stopAllAudioPlayback={stopAllAudioPlayback}
                    requestSceneWeaving={requestSceneWeaving}
                    openEditModal={openEditModal}
                    sequence={sequence}
                    dashScenes={dashScenes}
                    dashDrafted={dashDrafted}
                    dashReady={dashReady}
                    firstPlayableIdx={firstPlayableIdx}
                    hasAudioOrProse={hasAudioOrProse}
                    allReady={allReady}
                />

                {dashScenes.length > 0 && (
                    <div className="bg-surface rounded-2xl border border-edge shadow-sm overflow-hidden">
                        <div className="p-4 sm:p-5 bg-mist-50/60 border-b border-edge-strong flex items-center justify-between gap-3">
                            <h3 className="text-xs font-bold text-ink-500 uppercase tracking-wider font-mono">
                                Scenes ({dashScenes.length})
                            </h3>
                            <button
                                type="button"
                                onClick={() => handleAddScene(selectedSequence)}
                                className="bg-surface hover:bg-lift border border-edge-strong text-ink-800 px-3 py-1.5 rounded-xl font-bold text-xs shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"
                            >
                                <Plus size={13} className="text-gold-ink" /> Add Scene
                            </button>
                        </div>
                        <div className="divide-y divide-edge-soft">
                            {dashScenes.map((s, si) => (
                                <SceneRow
                                    key={si}
                                    variant="dashboard"
                                    scene={s}
                                    sceneIdx={si}
                                    seqIdx={selectedSequence}
                                    siblings={dashScenes}
                                    proseStale={getStaleMeta(
                                        story.prose?.[`${selectedSequence}-${si}`]
                                    )}
                                    sequence={sequence}
                                    getModeIcon={getModeIcon}
                                    allNarrativeModes={allNarrativeModes}
                                    openEditModal={openEditModal}
                                    onUpdateField={updateSceneBlueprint}
                                    onMoveScene={handleMoveScene}
                                    onAddSceneAfter={handleAddScene}
                                    setStory={
                                        setStory as unknown as NonNullable<
                                            React.ComponentProps<typeof SceneRow>['setStory']
                                        >
                                    }
                                    showToast={showToast}
                                    setSelectedSequence={setSelectedSequence}
                                    setSelectedScene={setSelectedScene}
                                    setView={setView}
                                    handleDeleteScene={handleDeleteScene}
                                    enableNarrativeLenses={enableNarrativeLenses}
                                    handleDownloadSceneAudio={handleDownloadSceneAudio}
                                    isExportingSceneAudio={isExportingSceneAudio}
                                    hasProse={hasSceneProseEntry(
                                        story.prose?.[`${selectedSequence}-${si}`]
                                    )}
                                    availableSceneAudioMap={availableSceneAudioMap}
                                    getSceneAudioStatus={getSceneAudioStatus}
                                    playStoredOrLiveSceneAudio={playStoredOrLiveSceneAudio}
                                    isAnyAudioPlaying={isAnyAudioPlaying}
                                    stopAllAudioPlayback={stopAllAudioPlayback}
                                />
                            ))}
                        </div>
                    </div>
                )}

                {dashScenes.length === 0 && (
                    <div className="text-center py-20 bg-surface rounded-2xl border border-edge p-8 shadow-sm space-y-4">
                        <Sparkles className="w-12 h-12 text-gold/50 mx-auto" />
                        <div>
                            <p className="font-serif text-lg font-bold text-ink-800">
                                No scenes yet
                            </p>
                            <p className="text-ink-500 text-xs mt-1">
                                Click &quot;Weave Scenes&quot; above to generate 4–12 scenes, or add
                                one manually.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => handleAddScene(selectedSequence)}
                            className="inline-flex items-center gap-1.5 bg-surface hover:bg-lift border border-edge-strong text-ink-800 px-4 py-2 rounded-xl font-bold text-xs shadow-2xs transition-all cursor-pointer"
                        >
                            <Plus size={14} className="text-gold-ink" /> Add Scene Manually
                        </button>
                    </div>
                )}
            </div>
        );
    }

    return null;
}
