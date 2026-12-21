/**
 * @module views/writer/WriterView
 * Scene Studio view (`view === 'writer'`): Director Card, 6-cell Bento Metadata Grid,
 * and Unified Scene Workspace (Blueprint | Manuscript | Split View).
 */

import React from 'react';
import { EditorialSubNav } from '@/components';
import { STRUCTURAL_MODALITIES } from '@/config';
import { cleanCharacterNames } from '@/domain/continuity/characterNames';
import { parseValueShiftInput } from '@/domain/story';
import type { SceneBlueprintDraft, WriterPlotCommitment, WriterProseRecord, WriterRelationshipChange, WriterSceneRecord, WriterTargetEpistemicDelta, WriterViewProps } from './writerTypes';
import { WriterSceneStepper } from './WriterSceneStepper';
import { WriterSceneActions } from './WriterSceneActions';
import { WriterSceneBento } from './WriterSceneBento';
import { WriterWorkspaceBar } from './WriterWorkspaceBar';
import { WriterWorkspacePanes } from './WriterWorkspacePanes';

function extractCleanNames(raw: unknown): string[] {
    return Array.isArray(raw) ? cleanCharacterNames(raw) : [];
}

function buildDraftFromScene(sc: WriterSceneRecord): SceneBlueprintDraft {
    const vs = parseValueShiftInput(sc.value_shift);
    const chars = extractCleanNames(sc.characters_present);

    const deltas: WriterTargetEpistemicDelta[] = Array.isArray(sc.target_epistemic_deltas)
        ? sc.target_epistemic_deltas.map((d) => ({
              holder: d?.holder || '',
              proposition_id: d?.proposition_id || d?.proposition || '',
              operation: d?.operation || 'ELEVATE_SUSPICION',
              to_stance: d?.to_stance || 'SUSPECTS_TRUE',
              to_confidence: d?.to_confidence ?? 0.45,
              trigger_clue: d?.trigger_clue || ''
          }))
        : [];

    const commitments: WriterPlotCommitment[] = Array.isArray(sc.plot_commitments)
        ? sc.plot_commitments.map((pc) =>
              typeof pc === 'object' && pc !== null ? { ...pc } : String(pc || '')
          )
        : typeof sc.plot_commitments === 'string' && sc.plot_commitments.trim()
          ? [sc.plot_commitments.trim()]
          : [];

    const mapRel = (rc: WriterRelationshipChange | string): WriterRelationshipChange =>
        typeof rc === 'object' && rc !== null
            ? { ...rc }
            : { from: '', to: '', feeling: String(rc || ''), trigger: '' };

    const rels: WriterRelationshipChange[] =
        Array.isArray(sc.relationship_changes) && sc.relationship_changes.length > 0
            ? sc.relationship_changes.map(mapRel)
            : Array.isArray(sc.relationship_shifts)
              ? sc.relationship_shifts.map(mapRel)
              : [];

    return {
        title: sc.title || '',
        scene_type: String(sc.scene_type || 'PROACTIVE').toUpperCase(),
        pov_character: sc.pov_character || '',
        setting: sc.setting || '',
        transition_jump: sc.transition_jump || '',
        dominant_narrative_mode: sc.dominant_narrative_mode || 'BASELINE_NEUTRAL',
        characters_present: chars,
        objective: sc.objective || sc.goal || '',
        scene_events: sc.scene_events || '',
        value_shift_start: vs.start_state || '',
        value_shift_end: vs.end_state || '',
        exit_hook: sc.exit_hook || '',
        surface_activity: sc.surface_activity || '',
        the_hinge_moment: sc.the_hinge_moment || '',
        main_character_heart: sc.main_character_heart || '',
        other_character_heart: sc.other_character_heart || '',
        atmospheric_overview: sc.atmospheric_overview || '',
        modality_hand: Array.isArray(sc.modality_hand) ? [...sc.modality_hand] : [],
        entrance_conditions: sc.entrance_conditions || sc.entrance_condition || '',
        exit_conditions: sc.exit_conditions || sc.exit_condition || '',
        micro_conflict_and_tactic: sc.micro_conflict_and_tactic || '',
        sensory_palette: sc.sensory_palette || '',
        scene_pacing_tempo: sc.scene_pacing_tempo || '',
        character_voice_directives: sc.character_voice_directives || '',
        epistemic_friction_level: sc.epistemic_friction_level || '',
        target_epistemic_deltas: deltas,
        active_thread_ids_text: Array.isArray(sc.active_thread_ids)
            ? sc.active_thread_ids.join(', ')
            : '',
        thread_weaving_notes: sc.thread_weaving_notes || '',
        plot_commitments: commitments,
        relationship_changes: rels
    };
}

export const WriterView: React.FC<WriterViewProps> = ({
    view,
    setView,
    story,
    storyRef,
    setStory,
    isInspectorMode,
    selectedSequence,
    selectedScene,
    setSelectedScene,
    activeSceneDropdown,
    setActiveSceneDropdown,
    sceneWorkspaceTab,
    setSceneWorkspaceTab,
    isSceneSplitView,
    setIsSceneSplitView,
    setIsBlueprintCollapsed,
    blueprintActiveTab,
    setBlueprintActiveTab,
    isEditingSceneBlueprint,
    setIsEditingSceneBlueprint,
    sceneBlueprintDraft,
    setSceneBlueprintDraft,
    isEditingProseInline,
    setIsEditingProseInline,
    inlineProseDraft,
    setInlineProseDraft,
    allNarrativeModes,
    enableNarrativeLenses,
    setEnableNarrativeLenses,
    collapsedBeats,
    toggleBeats,
    expandedBeatAnalysis,
    toggleBeatAnalysis,
    loading,
    loadingImages,
    loadedImages,
    isExportingSceneAudio,
    isRegeneratingSceneAudio,
    isDirectingVoices,
    isAnyAudioPlaying,
    isRunningEditorialHarness,
    isRunningManualSlopClean,
    writerSlopAudit,
    slopAuditDrawerOpen,
    setSlopAuditDrawerOpen,
    slopAuditFilter,
    setSlopAuditFilter,
    slopAllowlistExpanded,
    setSlopAllowlistExpanded,
    getSceneAudioStatus,
    updateSceneBlueprint,
    updateCharacterStateForScene,
    handleAutoGenerateScene,
    handleCascadeSceneToProse,
    handleDismissStaleProse,
    handleDownloadSceneAudio,
    handleRegenerateSceneAudio,
    handleDirectSceneVoices,
    handleRearchiveSceneMemory,
    handleAddBeat,
    handleBeatChange,
    handleDeleteBeat,
    generateSceneImage,
    generateBeatImage,
    deleteSceneImage,
    deleteBeatImage,
    copyFullScene,
    enterReaderMode,
    playSceneAudio,
    stopAllAudioPlayback,
    runAutonomousEditorialHarness,
    setEditorialScopeSceneId,
    handleRunManualSlopClean,
    handleRewritePassage,
    handleAddStoryAllowlistItem,
    handleRemoveStoryAllowlistItem,
    openEditModal,
    openCritiqueModal,
    showToast
}) => {
    if (view !== 'writer' || selectedSequence === null || selectedScene === null) {
        return null;
    }

    const writerSceneKey = `${selectedSequence}`;
    const writerBeatKey = `${selectedSequence}-${selectedScene}`;
    const seqScenes = (story.scenes?.[writerSceneKey] || []) as WriterSceneRecord[];
    const currentScene = seqScenes[selectedScene];
    if (!currentScene) return null;

    const currentProseRaw = story.prose?.[writerBeatKey];
    const currentProseObj: WriterProseRecord | null =
        currentProseRaw && typeof currentProseRaw === 'object'
            ? (currentProseRaw as WriterProseRecord)
            : null;
    const hasSceneProse = Boolean(
        currentProseRaw &&
            ((currentProseObj &&
                (currentProseObj.final || currentProseObj.draft || currentProseObj.prose)) ||
                (typeof currentProseRaw === 'string' && currentProseRaw.trim()))
    );
    const parsedVS = parseValueShiftInput(currentScene.value_shift);
    const allModalityNames = Object.values(STRUCTURAL_MODALITIES || {}).map((m) => m.name);

    const presentCharList = extractCleanNames(currentScene.characters_present);
    const enterBlueprintEditMode = (
        targetTab: string | null = null,
        mutateDraft: ((base: SceneBlueprintDraft) => SceneBlueprintDraft) | null = null
    ) => {
        const baseDraft =
            isEditingSceneBlueprint && sceneBlueprintDraft
                ? sceneBlueprintDraft
                : buildDraftFromScene(currentScene);
        const nextDraft = mutateDraft ? mutateDraft(baseDraft) : baseDraft;
        setSceneBlueprintDraft(nextDraft);
        setIsEditingSceneBlueprint(true);
        setIsBlueprintCollapsed(false);
        setSceneWorkspaceTab('blueprint');
        if (targetTab) setBlueprintActiveTab(targetTab);
    };

    return (
        <div className="max-w-7xl mx-auto space-y-4 animate-fade-in pb-32">
            <EditorialSubNav
                activeView={view}
                onSelectView={setView}
                story={story}
                isInspectorMode={isInspectorMode}
                selectedSequence={selectedSequence}
                selectedScene={selectedScene}
            />

            {/* 1. Director Card: Inline Seq/Scene + Stepper, Title + 3 Square Action Tiles, Symmetrical 6-Cell Bento Grid */}
            <div className="bg-surface p-4 sm:p-5 rounded-2xl border border-edge shadow-sm">
                <WriterSceneStepper
                    setView={setView}
                    setSelectedScene={setSelectedScene}
                    story={story}
                    seqScenes={seqScenes}
                    currentScene={currentScene}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                />
                <WriterSceneActions
                    setView={setView}
                    story={story}
                    activeSceneDropdown={activeSceneDropdown}
                    setActiveSceneDropdown={setActiveSceneDropdown}
                    loading={loading}
                    loadingImages={loadingImages}
                    loadedImages={loadedImages}
                    isExportingSceneAudio={isExportingSceneAudio}
                    isRegeneratingSceneAudio={isRegeneratingSceneAudio}
                    isDirectingVoices={isDirectingVoices}
                    isAnyAudioPlaying={isAnyAudioPlaying}
                    isRunningEditorialHarness={isRunningEditorialHarness}
                    getSceneAudioStatus={getSceneAudioStatus}
                    updateSceneBlueprint={updateSceneBlueprint}
                    handleAutoGenerateScene={handleAutoGenerateScene}
                    handleDownloadSceneAudio={handleDownloadSceneAudio}
                    handleRegenerateSceneAudio={handleRegenerateSceneAudio}
                    handleDirectSceneVoices={handleDirectSceneVoices}
                    handleRearchiveSceneMemory={handleRearchiveSceneMemory}
                    generateSceneImage={generateSceneImage}
                    copyFullScene={copyFullScene}
                    enterReaderMode={enterReaderMode}
                    playSceneAudio={playSceneAudio}
                    stopAllAudioPlayback={stopAllAudioPlayback}
                    runAutonomousEditorialHarness={runAutonomousEditorialHarness}
                    setEditorialScopeSceneId={setEditorialScopeSceneId}
                    currentScene={currentScene}
                    writerBeatKey={writerBeatKey}
                    hasSceneProse={hasSceneProse}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                />
                <WriterSceneBento
                    story={story}
                    allNarrativeModes={allNarrativeModes}
                    enableNarrativeLenses={enableNarrativeLenses}
                    setEnableNarrativeLenses={setEnableNarrativeLenses}
                    updateSceneBlueprint={updateSceneBlueprint}
                    openEditModal={openEditModal}
                    showToast={showToast}
                    currentScene={currentScene}
                    presentCharList={presentCharList}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                />
            </div>

            {/* 2. Unified Scene Workspace Card (Blueprint | Manuscript | Desktop Split View + Integrated Stale Bar) */}
            {/* Clipped, not hidden: `overflow-hidden` would make this the scroll box and stop the
                full editor's rewrite bar from sticking to the foot of the window. */}
            <div className="bg-surface rounded-2xl border border-edge shadow-sm overflow-clip">
                <WriterWorkspaceBar
                    setActiveSceneDropdown={setActiveSceneDropdown}
                    sceneWorkspaceTab={sceneWorkspaceTab}
                    setSceneWorkspaceTab={setSceneWorkspaceTab}
                    isSceneSplitView={isSceneSplitView}
                    setIsSceneSplitView={setIsSceneSplitView}
                    loading={loading}
                    handleAutoGenerateScene={handleAutoGenerateScene}
                    handleCascadeSceneToProse={handleCascadeSceneToProse}
                    handleDismissStaleProse={handleDismissStaleProse}
                    hasSceneProse={hasSceneProse}
                    currentProseObj={currentProseObj}
                    currentProseRaw={currentProseRaw}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                />
                <WriterWorkspacePanes
                    story={story}
                    storyRef={storyRef}
                    setStory={setStory}
                    isInspectorMode={isInspectorMode}
                    sceneWorkspaceTab={sceneWorkspaceTab}
                    isSceneSplitView={isSceneSplitView}
                    blueprintActiveTab={blueprintActiveTab}
                    setBlueprintActiveTab={setBlueprintActiveTab}
                    isEditingSceneBlueprint={isEditingSceneBlueprint}
                    setIsEditingSceneBlueprint={setIsEditingSceneBlueprint}
                    sceneBlueprintDraft={sceneBlueprintDraft}
                    setSceneBlueprintDraft={setSceneBlueprintDraft}
                    isEditingProseInline={isEditingProseInline}
                    setIsEditingProseInline={setIsEditingProseInline}
                    inlineProseDraft={inlineProseDraft}
                    setInlineProseDraft={setInlineProseDraft}
                    collapsedBeats={collapsedBeats}
                    toggleBeats={toggleBeats}
                    expandedBeatAnalysis={expandedBeatAnalysis}
                    toggleBeatAnalysis={toggleBeatAnalysis}
                    loading={loading}
                    loadingImages={loadingImages}
                    loadedImages={loadedImages}
                    isRunningManualSlopClean={isRunningManualSlopClean}
                    writerSlopAudit={writerSlopAudit}
                    slopAuditDrawerOpen={slopAuditDrawerOpen}
                    setSlopAuditDrawerOpen={setSlopAuditDrawerOpen}
                    slopAuditFilter={slopAuditFilter}
                    setSlopAuditFilter={setSlopAuditFilter}
                    slopAllowlistExpanded={slopAllowlistExpanded}
                    setSlopAllowlistExpanded={setSlopAllowlistExpanded}
                    updateSceneBlueprint={updateSceneBlueprint}
                    updateCharacterStateForScene={updateCharacterStateForScene}
                    handleAutoGenerateScene={handleAutoGenerateScene}
                    handleAddBeat={handleAddBeat}
                    handleBeatChange={handleBeatChange}
                    handleDeleteBeat={handleDeleteBeat}
                    generateSceneImage={generateSceneImage}
                    generateBeatImage={generateBeatImage}
                    deleteSceneImage={deleteSceneImage}
                    deleteBeatImage={deleteBeatImage}
                    handleRunManualSlopClean={handleRunManualSlopClean}
                    handleRewritePassage={handleRewritePassage}
                    handleAddStoryAllowlistItem={handleAddStoryAllowlistItem}
                    handleRemoveStoryAllowlistItem={handleRemoveStoryAllowlistItem}
                    openEditModal={openEditModal}
                    openCritiqueModal={openCritiqueModal}
                    showToast={showToast}
                    currentScene={currentScene}
                    writerBeatKey={writerBeatKey}
                    parsedVS={parsedVS}
                    allModalityNames={allModalityNames}
                    enterBlueprintEditMode={enterBlueprintEditMode}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                />
            </div>
        </div>
    );
};
