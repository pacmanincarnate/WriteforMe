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
        allNarrativeModes, copyFullScene, deleteBeatImage, deleteSceneImage,
        generateSceneImage, handleAddStoryAllowlistItem,
        handleDismissStaleProse, handleRemoveStoryAllowlistItem, loadedImages, loadingImages, setStory,
        story, storyRef, updateCharacterStateForScene, updateSceneBlueprint
    } = props.storyDomain;
    const { setEditorialScopeSceneId } = props.pipelineDomain;
    const {
        activeSceneDropdown, enableNarrativeLenses, isInspectorMode,
        isRunningManualSlopClean, isSceneSplitView, openCritiqueModal, openEditModal, openFormModal,
        requestConfirm, sceneWorkspaceTab, selectedScene, selectedSequence, setActiveSceneDropdown,
        setIsSceneSplitView, setSceneWorkspaceTab, setSelectedScene, setSlopAuditDrawerOpen, setView,
        showToast, slopAuditDrawerOpen, view, writerSlopAudit
    } = props.shellDomain;
    const { enterReaderMode } = props.readerDomain;
    const {
        getSceneAudioStatus, handleDownloadSceneAudio, handleRegenerateSceneAudio, isAnyAudioPlaying,
        isExportingSceneAudio, isRegeneratingSceneAudio, playSceneAudio, stopAllAudioPlayback
    } = props.audioDomain;
    const {
        handleAutoGenerateScene, handleCascadeSceneToProse, handleDirectSceneVoices, handleRearchiveSceneMemory, handleRewritePassage,
        handleRunManualSlopClean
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
            allNarrativeModes={allNarrativeModes}
            enableNarrativeLenses={enableNarrativeLenses}
            loading={loading}
            loadingImages={loadingImages}
            loadedImages={handOff(loadedImages)}
            isExportingSceneAudio={isExportingSceneAudio}
            isRegeneratingSceneAudio={isRegeneratingSceneAudio}
            isDirectingVoices={isDirectingVoices}
            isAnyAudioPlaying={isAnyAudioPlaying}
            isRunningManualSlopClean={isRunningManualSlopClean}
            writerSlopAudit={writerSlopAudit}
            slopAuditDrawerOpen={slopAuditDrawerOpen}
            setSlopAuditDrawerOpen={setSlopAuditDrawerOpen}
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
            generateSceneImage={generateSceneImage}
            deleteSceneImage={deleteSceneImage}
            deleteBeatImage={deleteBeatImage}
            copyFullScene={copyFullScene}
            enterReaderMode={enterReaderMode}
            playSceneAudio={playSceneAudio}
            stopAllAudioPlayback={stopAllAudioPlayback}
            setEditorialScopeSceneId={setEditorialScopeSceneId}
            handleRunManualSlopClean={handleRunManualSlopClean}
            handleRewritePassage={handleRewritePassage}
            handleAddStoryAllowlistItem={handleAddStoryAllowlistItem}
            handleRemoveStoryAllowlistItem={handleRemoveStoryAllowlistItem}
            openEditModal={openEditModal}
            openFormModal={handOff(openFormModal)}
            requestConfirm={requestConfirm}
            openCritiqueModal={openCritiqueModal}
            showToast={showToast}
        />
    );
}
