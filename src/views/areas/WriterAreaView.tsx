/**
 * @module views/areas/WriterAreaView
 * Phase 7b: the writer (scene workspace) view, lifted verbatim out of
 * src/App.tsx. Pure props forwarding from the domain composer results.
 */

import { handOff } from '@/compat/shellBoundary';
import type { UseAudioDomainResult, UseGenerationStatusResult, UseOrchestrationDomainResult, UsePipelineDomainResult, UseReaderDomainResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { WriterView } from '../writer/WriterView';

export interface WriterAreaViewProps {
    storyDomain: UseStoryDomainResult;
    pipelineDomain: UsePipelineDomainResult;
    shellDomain: UseShellDomainResult;
    readerDomain: UseReaderDomainResult;
    audioDomain: UseAudioDomainResult;
    orchestrationDomain: UseOrchestrationDomainResult;
    generation: UseGenerationStatusResult;
}

export function WriterAreaView(props: WriterAreaViewProps) {
    const {
        allNarrativeModes, copyFullScene, deleteBeatImage, deleteSceneImage, generateBeatImage,
        generateSceneImage, handleAddBeat, handleAddStoryAllowlistItem, handleBeatChange, handleDeleteBeat,
        handleDismissStaleProse, handleRemoveStoryAllowlistItem, loadedImages, loadingImages, setStory,
        story, storyRef, updateCharacterStateForScene, updateSceneBlueprint
    } = props.storyDomain;
    const { isRunningEditorialHarness, setEditorialScopeSceneId } = props.pipelineDomain;
    const {
        activeSceneDropdown, blueprintActiveTab, collapsedBeats, enableNarrativeLenses, expandedBeatAnalysis,
        inlineProseDraft, isEditingProseInline, isEditingSceneBlueprint, isInspectorMode,
        isRunningManualSlopClean, isSceneSplitView, openCritiqueModal, openEditModal, sceneBlueprintDraft,
        sceneWorkspaceTab, selectedScene, selectedSequence, setActiveSceneDropdown, setBlueprintActiveTab,
        setEnableNarrativeLenses, setInlineProseDraft, setIsBlueprintCollapsed, setIsEditingProseInline,
        setIsEditingSceneBlueprint, setIsSceneSplitView, setSceneBlueprintDraft, setSceneWorkspaceTab,
        setSelectedScene, setSlopAllowlistExpanded, setSlopAuditDrawerOpen, setSlopAuditFilter, setView,
        showToast, slopAllowlistExpanded, slopAuditDrawerOpen, slopAuditFilter, toggleBeatAnalysis, toggleBeats,
        view, writerSlopAudit
    } = props.shellDomain;
    const { enterReaderMode } = props.readerDomain;
    const {
        getSceneAudioStatus, handleDownloadSceneAudio, handleRegenerateSceneAudio, isAnyAudioPlaying,
        isExportingSceneAudio, isRegeneratingSceneAudio, playSceneAudio, stopAllAudioPlayback
    } = props.audioDomain;
    const {
        handleAutoGenerateScene, handleCascadeSceneToProse, handleDirectSceneVoices, handleRearchiveSceneMemory, handleRewritePassage,
        handleRunManualSlopClean, runAutonomousEditorialHarness
    } = props.orchestrationDomain;
    const { isDirectingVoices, loading } = props.generation;

    return (
        <WriterView
            view={view}
            setView={setView}
            story={story}
            storyRef={storyRef}
            setStory={setStory}
            isInspectorMode={isInspectorMode}
            selectedSequence={selectedSequence}
            selectedScene={selectedScene}
            setSelectedScene={setSelectedScene}
            activeSceneDropdown={activeSceneDropdown}
            setActiveSceneDropdown={setActiveSceneDropdown}
            sceneWorkspaceTab={sceneWorkspaceTab}
            setSceneWorkspaceTab={setSceneWorkspaceTab}
            isSceneSplitView={isSceneSplitView}
            setIsSceneSplitView={setIsSceneSplitView}
            setIsBlueprintCollapsed={setIsBlueprintCollapsed}
            blueprintActiveTab={blueprintActiveTab}
            setBlueprintActiveTab={setBlueprintActiveTab}
            isEditingSceneBlueprint={isEditingSceneBlueprint}
            setIsEditingSceneBlueprint={setIsEditingSceneBlueprint}
            sceneBlueprintDraft={handOff(sceneBlueprintDraft)}
            setSceneBlueprintDraft={handOff(setSceneBlueprintDraft)}
            isEditingProseInline={isEditingProseInline}
            setIsEditingProseInline={setIsEditingProseInline}
            inlineProseDraft={inlineProseDraft}
            setInlineProseDraft={setInlineProseDraft}
            allNarrativeModes={allNarrativeModes}
            enableNarrativeLenses={enableNarrativeLenses}
            setEnableNarrativeLenses={setEnableNarrativeLenses}
            collapsedBeats={collapsedBeats}
            toggleBeats={toggleBeats}
            expandedBeatAnalysis={expandedBeatAnalysis}
            toggleBeatAnalysis={toggleBeatAnalysis}
            loading={loading}
            loadingImages={loadingImages}
            loadedImages={handOff(loadedImages)}
            isExportingSceneAudio={isExportingSceneAudio}
            isRegeneratingSceneAudio={isRegeneratingSceneAudio}
            isDirectingVoices={isDirectingVoices}
            isAnyAudioPlaying={isAnyAudioPlaying}
            isRunningEditorialHarness={isRunningEditorialHarness}
            isRunningManualSlopClean={isRunningManualSlopClean}
            writerSlopAudit={writerSlopAudit}
            slopAuditDrawerOpen={slopAuditDrawerOpen}
            setSlopAuditDrawerOpen={setSlopAuditDrawerOpen}
            slopAuditFilter={slopAuditFilter}
            setSlopAuditFilter={setSlopAuditFilter}
            slopAllowlistExpanded={slopAllowlistExpanded}
            setSlopAllowlistExpanded={setSlopAllowlistExpanded}
            getSceneAudioStatus={handOff(getSceneAudioStatus)}
            updateSceneBlueprint={updateSceneBlueprint}
            updateCharacterStateForScene={updateCharacterStateForScene}
            handleAutoGenerateScene={handleAutoGenerateScene}
            handleCascadeSceneToProse={handleCascadeSceneToProse}
            handleDismissStaleProse={handleDismissStaleProse}
            handleDownloadSceneAudio={handleDownloadSceneAudio}
            handleRegenerateSceneAudio={handleRegenerateSceneAudio}
            handleDirectSceneVoices={handleDirectSceneVoices}
            handleRearchiveSceneMemory={handleRearchiveSceneMemory}
            handleAddBeat={handleAddBeat}
            handleBeatChange={handleBeatChange}
            handleDeleteBeat={handleDeleteBeat}
            generateSceneImage={generateSceneImage}
            generateBeatImage={generateBeatImage}
            deleteSceneImage={deleteSceneImage}
            deleteBeatImage={deleteBeatImage}
            copyFullScene={copyFullScene}
            enterReaderMode={enterReaderMode}
            playSceneAudio={playSceneAudio}
            stopAllAudioPlayback={stopAllAudioPlayback}
            runAutonomousEditorialHarness={handOff(runAutonomousEditorialHarness)}
            setEditorialScopeSceneId={setEditorialScopeSceneId}
            handleRunManualSlopClean={handleRunManualSlopClean}
            handleRewritePassage={handleRewritePassage}
            handleAddStoryAllowlistItem={handleAddStoryAllowlistItem}
            handleRemoveStoryAllowlistItem={handleRemoveStoryAllowlistItem}
            openEditModal={openEditModal}
            openCritiqueModal={openCritiqueModal}
            showToast={showToast}
        />
    );
}