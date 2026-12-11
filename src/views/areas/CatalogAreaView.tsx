/**
 * @module views/areas/CatalogAreaView
 * Phase 7b: the eight small catalog branches (setup, cast, lore, relationships,
 * editorial, logs, inspector, library), lifted verbatim out of src/App.tsx.
 * Pure props forwarding from the domain composer results; no stores are read
 * and no globals are published here.
 */

import { handOff, setStoryFor, storyFor, storyRefFor } from '@/compat/shellBoundary';
import { findCastIndexForChar } from '@/hooks';
import type { RefObject } from 'react';
import type { UseAudioDomainResult, UseGenerationStatusResult, UseOrchestrationDomainResult, UsePipelineDomainResult, UseReaderDomainResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { CastView } from '../cast/CastView';
import { EditorialView } from '../editorial/EditorialView';
import { InspectorView } from '../inspector/InspectorView';
import { LibraryView } from '../library/LibraryView';
import { LogsView } from '../logs/LogsView';
import { LoreView } from '../lore/LoreView';
import { RelationshipsView } from '../relationships/RelationshipsView';
import { SetupView } from '../setup/SetupView';

export interface CatalogAreaViewProps {
    storyDomain: UseStoryDomainResult;
    pipelineDomain: UsePipelineDomainResult;
    shellDomain: UseShellDomainResult;
    readerDomain: UseReaderDomainResult;
    audioDomain: UseAudioDomainResult;
    orchestrationDomain: UseOrchestrationDomainResult;
    generation: UseGenerationStatusResult;
    /** App-local residue (documented 7a/7b): handlers + refs that live in no composer. */
    clearImportedLore: () => void;
    handleRunHarnessInspectorTool: () => void;
    loreInputRef: RefObject<HTMLInputElement>;
}

export function CatalogAreaView(props: CatalogAreaViewProps) {
    const {
        lorePageSize: LORE_PAGE_SIZE, activeStoryId, filteredLore, generateCharacterPortrait,
        handleAddNovelIgnoreRule, handleDeleteLibraryStory, handleDeleteLore, handleDuplicateStory,
        handleLoreImport, handleLorebookImport, handlePostGenLoreImport, handleRemoveLoreFile,
        handleRemoveNovelIgnoreRule, handleSelectLibraryStory, handleUpdateLoreFile,
        handleUpdateStoryCoverStyle, importedLoreFiles, importingLore, initializingStoryId, isDraggingLoreTab,
        isDraggingSetupLore, libraryAudioCounts, libraryCovers, librarySearchQuery, libraryStories,
        loadedImages, lorePage, loreSearch, novelIgnoreDraftRule, paginatedLore, portraitLoading,
        removeCharacterPortrait, setIsDraggingLoreTab, setIsDraggingSetupLore, setLibrarySearchQuery,
        setLorePage, setLoreSearch, setNovelIgnoreDraftRule, setStory, story, storyRef, totalLorePages,
        uploadCharacterPortrait
    } = props.storyDomain;
    const {
        editorialHarnessPhase, editorialHarnessProgress, editorialHarnessTab, editorialScopeSceneId,
        editorialToolArgs, editorialToolName, editorialToolOutput, editorialUseDeepLLM,
        enableEditorialHarnessAutopilot, handleRagTest, isRebuildingRag, isRunningEditorialHarness,
        matrixScroll, matrixScrollRef, matrixView, measureMatrixScroll, ragStatus, ragTestLoading, ragTestQuery,
        ragTestResults, selectMatrixRelationship, selectedRel, setEditorialHarnessTab, setEditorialScopeSceneId,
        setEditorialToolArgs, setEditorialToolName, setEditorialUseDeepLLM, setEnableEditorialHarnessAutopilot,
        setMatrixView, setRagTestQuery, setSelectedRel
    } = props.pipelineDomain;
    const {
        archetypeOptions, bannedPhrases, inputAuthorNote, inputBookType, inputConcept, inputContentPreset,
        inputCustomWords, inputSerial, inputSerialRotation, inputSeriesOpener, inputSeriesTitle, inputStoryForm,
        inputTitle, inputWritingMode, isInspectorMode, logFilter, openEditModal, openFormModal,
        openLogDetailModal, promptLog, requestConfirm, selectedScene, selectedSequence, setArchetypeOptions,
        setInputAuthorNote, setInputBookType, setInputConcept, setInputContentPreset, setInputCustomWords,
        setInputSerial, setInputSerialRotation, setInputSeriesOpener, setInputSeriesTitle, setInputStoryForm,
        setInputTitle, setInputWritingMode, setLogFilter, setPromptLog, setView, showToast, slopConfig, theme,
        view
    } = props.shellDomain;
    const { scenesByAct } = props.readerDomain;
    const {
        commitVoiceEditUpdate, handleRerollCharacterSeed, handleResetCharacterReferenceText, isAnyAudioPlaying,
        isAuditioningVoice, stopAllAudioPlayback, testAuditionCharacterVoice
    } = props.audioDomain;
    const {
        executeSingleHarnessTransaction, handleAutopilot, handleBuildWorld, handleImport, ingestLore, initStory,
        rebuildRagIndex, revertAllHarnessTransactions, revertHarnessTransaction, runAutonomousEditorialHarness
    } = props.orchestrationDomain;
    const { continuousAutopilot, loading, worldPrimer } = props.generation;
    const { clearImportedLore, handleRunHarnessInspectorTool, loreInputRef } = props;

    return (
        <>
            {view === 'setup' && (
                <SetupView
                    inputTitle={inputTitle}
                    setInputTitle={setInputTitle}
                    inputConcept={inputConcept}
                    setInputConcept={setInputConcept}
                    inputAuthorNote={inputAuthorNote}
                    setInputAuthorNote={setInputAuthorNote}
                    inputBookType={inputBookType}
                    setInputBookType={setInputBookType}
                    inputCustomWords={inputCustomWords}
                    setInputCustomWords={setInputCustomWords}
                    inputSeriesOpener={inputSeriesOpener}
                    setInputSeriesOpener={setInputSeriesOpener}
                    inputSeriesTitle={inputSeriesTitle}
                    setInputSeriesTitle={setInputSeriesTitle}
                    inputSerial={inputSerial}
                    setInputSerial={setInputSerial}
                    inputSerialRotation={inputSerialRotation}
                    setInputSerialRotation={setInputSerialRotation}
                    inputContentPreset={inputContentPreset} setInputContentPreset={setInputContentPreset} inputStoryForm={inputStoryForm} setInputStoryForm={setInputStoryForm}
                    inputWritingMode={inputWritingMode}
                    setInputWritingMode={handOff(setInputWritingMode)}
                    archetypeOptions={archetypeOptions}
                    setArchetypeOptions={setArchetypeOptions}
                    importedLoreFiles={importedLoreFiles}
                    importingLore={importingLore}
                    isDraggingSetupLore={isDraggingSetupLore}
                    setIsDraggingSetupLore={setIsDraggingSetupLore}
                    loreInputRef={loreInputRef}
                    handleLoreImport={handleLoreImport}
                    handleUpdateLoreFile={handleUpdateLoreFile}
                    handleRemoveLoreFile={handleRemoveLoreFile}
                    clearImportedLore={clearImportedLore}
                    loading={loading}
                    continuousAutopilot={continuousAutopilot}
                    initStory={handOff(initStory)}
                    handleAutopilot={handleAutopilot}
                />
            )}

            {view === 'cast' && (
                <CastView
                    view={view}
                    setView={setView}
                    story={storyFor(story)}
                    storyRef={storyRefFor(storyRef)}
                    setStory={setStoryFor(setStory)}
                    isInspectorMode={isInspectorMode}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                    loadedImages={loadedImages}
                    portraitLoading={portraitLoading}
                    isAnyAudioPlaying={isAnyAudioPlaying}
                    isAuditioningVoice={isAuditioningVoice}
                    openEditModal={openEditModal}
                    openFormModal={handOff(openFormModal)}
                    showToast={showToast}
                    findCastIndexForChar={findCastIndexForChar}
                    commitVoiceEditUpdate={handOff(commitVoiceEditUpdate)}
                    generateCharacterPortrait={generateCharacterPortrait}
                    uploadCharacterPortrait={uploadCharacterPortrait}
                    removeCharacterPortrait={removeCharacterPortrait}
                    handleRerollCharacterSeed={handleRerollCharacterSeed}
                    handleResetCharacterReferenceText={handleResetCharacterReferenceText}
                    testAuditionCharacterVoice={testAuditionCharacterVoice}
                    stopAllAudioPlayback={stopAllAudioPlayback}
                />
            )}

            {view === 'lore' && (
                <LoreView
                    view={view}
                    setView={setView}
                    story={story}
                    setStory={setStoryFor(setStory)}
                    isInspectorMode={isInspectorMode}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                    loreSearch={loreSearch}
                    setLoreSearch={setLoreSearch}
                    lorePage={lorePage}
                    setLorePage={setLorePage}
                    lorePageSize={LORE_PAGE_SIZE}
                    filteredLore={filteredLore}
                    paginatedLore={paginatedLore}
                    totalLorePages={totalLorePages}
                    scenesByAct={handOff(scenesByAct)}
                    isDraggingLoreTab={isDraggingLoreTab}
                    setIsDraggingLoreTab={setIsDraggingLoreTab}
                    ragStatus={ragStatus}
                    isRebuildingRag={isRebuildingRag}
                    rebuildRagIndex={rebuildRagIndex}
                    handlePostGenLoreImport={handlePostGenLoreImport}
                    handleLorebookImport={handleLorebookImport}
                    buildWorld={handleBuildWorld}
                    ingestLore={ingestLore}
                    handleDeleteLore={handleDeleteLore}
                    openEditModal={openEditModal}
                    openFormModal={handOff(openFormModal)}
                    showToast={showToast}
                />
            )}

            {view === 'relationships' && (
                <RelationshipsView
                    view={view}
                    setView={setView}
                    story={storyFor(story)}
                    setStory={setStoryFor(setStory)}
                    isInspectorMode={isInspectorMode}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                    loadedImages={loadedImages}
                    matrixView={matrixView}
                    setMatrixView={handOff(setMatrixView)}
                    matrixScroll={matrixScroll}
                    matrixScrollRef={matrixScrollRef}
                    measureMatrixScroll={measureMatrixScroll}
                    selectedRel={selectedRel}
                    setSelectedRel={setSelectedRel}
                    selectMatrixRelationship={selectMatrixRelationship}
                    openFormModal={handOff(openFormModal)}
                    requestConfirm={requestConfirm}
                    showToast={showToast}
                />
            )}

            {view === 'editorial' && (
                <EditorialView
                    view={view}
                    setView={setView}
                    story={story}
                    isInspectorMode={isInspectorMode}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                    bannedPhrases={bannedPhrases}
                    slopConfig={slopConfig}
                    editorialHarnessTab={editorialHarnessTab}
                    setEditorialHarnessTab={setEditorialHarnessTab}
                    editorialScopeSceneId={editorialScopeSceneId}
                    setEditorialScopeSceneId={setEditorialScopeSceneId}
                    editorialUseDeepLLM={editorialUseDeepLLM}
                    setEditorialUseDeepLLM={setEditorialUseDeepLLM}
                    enableEditorialHarnessAutopilot={enableEditorialHarnessAutopilot}
                    setEnableEditorialHarnessAutopilot={setEnableEditorialHarnessAutopilot}
                    isRunningEditorialHarness={isRunningEditorialHarness}
                    editorialHarnessPhase={editorialHarnessPhase}
                    editorialHarnessProgress={editorialHarnessProgress}
                    runAutonomousEditorialHarness={handOff(runAutonomousEditorialHarness)}
                    revertAllHarnessTransactions={revertAllHarnessTransactions}
                    executeSingleHarnessTransaction={executeSingleHarnessTransaction}
                    revertHarnessTransaction={revertHarnessTransaction}
                    novelIgnoreDraftRule={novelIgnoreDraftRule}
                    setNovelIgnoreDraftRule={handOff(setNovelIgnoreDraftRule)}
                    handleAddNovelIgnoreRule={handleAddNovelIgnoreRule}
                    handleRemoveNovelIgnoreRule={handleRemoveNovelIgnoreRule}
                    editorialToolName={editorialToolName}
                    setEditorialToolName={setEditorialToolName}
                    editorialToolArgs={editorialToolArgs}
                    setEditorialToolArgs={handOff(setEditorialToolArgs)}
                    editorialToolOutput={editorialToolOutput}
                    handleRunHarnessInspectorTool={handleRunHarnessInspectorTool}
                />
            )}

            {view === 'logs' && (
                <LogsView
                    promptLog={handOff(promptLog)}
                    setPromptLog={handOff(setPromptLog)}
                    logFilter={logFilter}
                    setLogFilter={setLogFilter}
                    openLogDetailModal={openLogDetailModal}
                    showToast={showToast}
                    storyTitle={story?.title || "EllipsisProse Project"}
                />
            )}

            {view === 'inspector' && (
                <InspectorView
                    view={view}
                    setView={setView}
                    story={story}
                    isInspectorMode={isInspectorMode}
                    selectedSequence={selectedSequence}
                    selectedScene={selectedScene}
                    worldPrimer={worldPrimer}
                    ragTestQuery={ragTestQuery}
                    setRagTestQuery={setRagTestQuery}
                    ragTestLoading={ragTestLoading}
                    ragTestResults={handOff(ragTestResults)}
                    handleRagTest={handleRagTest}
                />
            )}

            {view === 'library' && (
                <LibraryView
                    activeStoryId={activeStoryId}
                    theme={theme}
                    libraryStories={libraryStories}
                    libraryCovers={libraryCovers}
                    libraryAudioCounts={libraryAudioCounts}
                    librarySearchQuery={librarySearchQuery}
                    setLibrarySearchQuery={setLibrarySearchQuery}
                    initializingStoryId={initializingStoryId}
                    setView={setView}
                    handleImport={handleImport}
                    handleDeleteLibraryStory={handOff(handleDeleteLibraryStory)}
                    handleDuplicateStory={handOff(handleDuplicateStory)}
                    handleUpdateStoryCoverStyle={handleUpdateStoryCoverStyle}
                    onSelectStory={handleSelectLibraryStory}
                />
            )}
        </>
    );
}
