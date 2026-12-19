/**
 * @module views/writer/WriterWorkspacePanes
 * Workspace panes: Blueprint and Manuscript panes (tabbed or split) plus the pane-only blueprint save and active-state derivations.
 */

import { buildSceneCharacterStates } from '@/domain/continuity/characterStates';
import { getSceneActiveCast } from '@/domain/story';
import { WriterBlueprintPane } from './WriterBlueprintPane';
import { WriterManuscriptPane } from './WriterManuscriptPane';
import type { WriterActiveCharacterState, WriterBeatRecord, WriterBlueprintPaneProps, WriterCharacterStateFields, WriterSceneRecord, WriterViewProps } from './writerTypes';

type WriterWorkspacePanesProps = Pick<
    WriterViewProps,
    | 'story'
    | 'storyRef'
    | 'setStory'
    | 'isInspectorMode'
    | 'sceneWorkspaceTab'
    | 'isSceneSplitView'
    | 'blueprintActiveTab'
    | 'setBlueprintActiveTab'
    | 'isEditingSceneBlueprint'
    | 'setIsEditingSceneBlueprint'
    | 'sceneBlueprintDraft'
    | 'setSceneBlueprintDraft'
    | 'isEditingProseInline'
    | 'setIsEditingProseInline'
    | 'inlineProseDraft'
    | 'setInlineProseDraft'
    | 'collapsedBeats'
    | 'toggleBeats'
    | 'expandedBeatAnalysis'
    | 'toggleBeatAnalysis'
    | 'loading'
    | 'loadingImages'
    | 'loadedImages'
    | 'isRunningManualSlopClean'
    | 'writerSlopAudit'
    | 'slopAuditDrawerOpen'
    | 'setSlopAuditDrawerOpen'
    | 'slopAuditFilter'
    | 'setSlopAuditFilter'
    | 'slopAllowlistExpanded'
    | 'setSlopAllowlistExpanded'
    | 'updateSceneBlueprint'
    | 'updateCharacterStateForScene'
    | 'handleAutoGenerateScene'
    | 'handleAddBeat'
    | 'handleBeatChange'
    | 'handleDeleteBeat'
    | 'generateSceneImage'
    | 'generateBeatImage'
    | 'deleteSceneImage'
    | 'deleteBeatImage'
    | 'handleRunManualSlopClean'
    | 'handleRewritePassage'
    | 'handleAddStoryAllowlistItem'
    | 'handleRemoveStoryAllowlistItem'
    | 'openEditModal'
    | 'openCritiqueModal'
    | 'showToast'
> & {
    currentScene: WriterSceneRecord;
    writerBeatKey: string;
    parsedVS: WriterBlueprintPaneProps['parsedVS'];
    allModalityNames: string[];
    enterBlueprintEditMode: WriterBlueprintPaneProps['enterBlueprintEditMode'];
    selectedSequence: number;
    selectedScene: number;
};

export function WriterWorkspacePanes({
    story,
    storyRef,
    setStory,
    isInspectorMode,
    sceneWorkspaceTab,
    isSceneSplitView,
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
    collapsedBeats,
    toggleBeats,
    expandedBeatAnalysis,
    toggleBeatAnalysis,
    loading,
    loadingImages,
    loadedImages,
    isRunningManualSlopClean,
    writerSlopAudit,
    slopAuditDrawerOpen,
    setSlopAuditDrawerOpen,
    slopAuditFilter,
    setSlopAuditFilter,
    slopAllowlistExpanded,
    setSlopAllowlistExpanded,
    updateSceneBlueprint,
    updateCharacterStateForScene,
    handleAutoGenerateScene,
    handleAddBeat,
    handleBeatChange,
    handleDeleteBeat,
    generateSceneImage,
    generateBeatImage,
    deleteSceneImage,
    deleteBeatImage,
    handleRunManualSlopClean,
    handleRewritePassage,
    handleAddStoryAllowlistItem,
    handleRemoveStoryAllowlistItem,
    openEditModal,
    openCritiqueModal,
    showToast,
    currentScene,
    writerBeatKey,
    parsedVS,
    allModalityNames,
    enterBlueprintEditMode,
    selectedSequence,
    selectedScene,
}: WriterWorkspacePanesProps) {
function parseLooseCharacterList(val: unknown): string[] {
    if (!val) return [];
    if (Array.isArray(val)) {
        return val
            .map((item) => {
                if (typeof item === 'string') return item.trim();
                if (item && typeof item === 'object') {
                    const obj = item as { name?: unknown; character?: unknown };
                    return String(obj.name || obj.character || '');
                }
                return String(item || '');
            })
            .filter(Boolean);
    }
    if (typeof val === 'string') {
        return val
            .split(/[,;\n]+/)
            .map((s) => s.trim().replace(/^-\s*/, ''))
            .filter(Boolean);
    }
    return [];
}
    const handleSaveBlueprintDraft = () => {
        if (!sceneBlueprintDraft) return;
        const d = sceneBlueprintDraft;
        const parsedThreadIds = String(d.active_thread_ids_text || '')
            .split(/[,;\n]+/)
            .map((x) => x.trim())
            .filter(Boolean);
        const cleanedDeltas = (Array.isArray(d.target_epistemic_deltas) ? d.target_epistemic_deltas : [])
            .map((item) => ({
                holder: String(item.holder || '').trim(),
                proposition_id: String(item.proposition_id || '').trim(),
                operation: String(item.operation || 'ELEVATE_SUSPICION').trim(),
                to_stance: String(item.to_stance || 'SUSPECTS_TRUE').trim(),
                to_confidence: Number.isFinite(parseFloat(String(item.to_confidence)))
                    ? parseFloat(String(item.to_confidence))
                    : 0.45,
                trigger_clue: String(item.trigger_clue || '').trim()
            }))
            .filter((item) => item.holder || item.proposition_id || item.trigger_clue);
        const cleanedCommitments = (Array.isArray(d.plot_commitments) ? d.plot_commitments : [])
            .map((pc) => (typeof pc === 'object' && pc !== null ? pc : String(pc || '').trim()))
            .filter((pc) =>
                typeof pc === 'object' ? Boolean(pc.description || pc.exact_terms || pc.consequence) : Boolean(pc)
            );
        const cleanedRels = (Array.isArray(d.relationship_changes) ? d.relationship_changes : []).filter(
            (rc) => rc && (rc.from || rc.to || rc.feeling || rc.trigger)
        );

        updateSceneBlueprint(selectedSequence, selectedScene, {
            title: d.title,
            scene_type: d.scene_type,
            pov_character: d.pov_character,
            setting: d.setting,
            transition_jump: d.transition_jump,
            dominant_narrative_mode: d.dominant_narrative_mode,
            characters_present: Array.isArray(d.characters_present) ? [...d.characters_present] : [],
            objective: d.objective,
            goal: d.objective,
            scene_events: d.scene_events,
            value_shift: { start_state: d.value_shift_start, end_state: d.value_shift_end },
            exit_hook: d.exit_hook,
            surface_activity: d.surface_activity,
            the_hinge_moment: d.the_hinge_moment,
            main_character_heart: d.main_character_heart,
            other_character_heart: d.other_character_heart,
            atmospheric_overview: d.atmospheric_overview,
            modality_hand: d.modality_hand,
            entrance_conditions: d.entrance_conditions,
            exit_conditions: d.exit_conditions,
            micro_conflict_and_tactic: d.micro_conflict_and_tactic,
            sensory_palette: d.sensory_palette,
            scene_pacing_tempo: d.scene_pacing_tempo,
            character_voice_directives: d.character_voice_directives,
            epistemic_friction_level: d.epistemic_friction_level,
            target_epistemic_deltas: cleanedDeltas,
            active_thread_ids: parsedThreadIds,
            thread_weaving_notes: d.thread_weaving_notes,
            plot_commitments: cleanedCommitments,
            relationship_changes: cleanedRels,
            relationship_shifts: cleanedRels
        });
        setIsEditingSceneBlueprint(false);
        setSceneBlueprintDraft(null);
        showToast('Scene Blueprint saved.', 'success');
    };

    const activeStates: WriterActiveCharacterState[] = (() => {
        const rawChars = [
            ...parseLooseCharacterList(currentScene.characters_present),
            ...parseLooseCharacterList(currentScene.cast_ids)
        ];
        if (currentScene.pov_character) rawChars.push(currentScene.pov_character);
        const detectedCast = getSceneActiveCast(currentScene, story.cast || []);
        detectedCast.forEach((c) => {
            if (c && c.name) rawChars.push(c.name);
        });
        const sceneBeats = (story.beats?.[writerBeatKey] || []) as WriterBeatRecord[];
        sceneBeats.forEach((b) => {
            if (b.character) rawChars.push(b.character);
            if (b.target_character) rawChars.push(b.target_character);
            if (Array.isArray(b.characters_involved)) rawChars.push(...b.characters_involved);
        });

        return buildSceneCharacterStates<WriterCharacterStateFields>(
            rawChars,
            story.character_states,
            story.cast,
            currentScene.setting
        );
    })();

    return (
        <>
                {/* Workspace Panes (Tabbed on Mobile, Tabbed or Split View on Desktop) */}
                <div className={isSceneSplitView ? 'grid grid-cols-1 lg:grid-cols-2 lg:divide-x lg:divide-edge' : 'block'}>
                    <WriterBlueprintPane
                        isVisible={sceneWorkspaceTab === 'blueprint' || isSceneSplitView}
                        selectedSequence={selectedSequence}
                        selectedScene={selectedScene}
                        currentScene={currentScene}
                        activeStates={activeStates}
                        allModalityNames={allModalityNames}
                        parsedVS={parsedVS}
                        blueprintActiveTab={blueprintActiveTab}
                        setBlueprintActiveTab={setBlueprintActiveTab}
                        isEditingSceneBlueprint={isEditingSceneBlueprint}
                        setIsEditingSceneBlueprint={setIsEditingSceneBlueprint}
                        sceneBlueprintDraft={sceneBlueprintDraft}
                        setSceneBlueprintDraft={setSceneBlueprintDraft}
                        enterBlueprintEditMode={enterBlueprintEditMode}
                        handleSaveBlueprintDraft={handleSaveBlueprintDraft}
                        updateSceneBlueprint={updateSceneBlueprint}
                        updateCharacterStateForScene={updateCharacterStateForScene}
                        openEditModal={openEditModal}
                    />
                    <WriterManuscriptPane
                        isVisible={sceneWorkspaceTab === 'manuscript' || isSceneSplitView}
                        writerBeatKey={writerBeatKey}
                        selectedSequence={selectedSequence}
                        selectedScene={selectedScene}
                        story={story}
                        storyRef={storyRef}
                        setStory={setStory}
                        isInspectorMode={isInspectorMode}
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
                        isEditingProseInline={isEditingProseInline}
                        setIsEditingProseInline={setIsEditingProseInline}
                        inlineProseDraft={inlineProseDraft}
                        setInlineProseDraft={setInlineProseDraft}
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
                    />
                </div>
        </>
    );
}
