/**
 * @module views/areas/CatalogAreaView
 * Phase 7b: the eight small catalog branches (setup, cast, lore, relationships,
 * editorial, logs, inspector, library), lifted verbatim out of src/App.tsx.
 * Pure props forwarding from the domain composer results; no stores are read
 * and no globals are published here.
 */

import { handOff, setStoryFor, storyFor, storyRefFor } from '@/compat/shellBoundary';
import { storyMemoryOf } from '@/domain/memory';
import { useCanonEditors } from '@/hooks';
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
        activeStoryId, filteredLore, generateCharacterPortrait,
        handleAddNovelIgnoreRule, handleDeleteLibraryStory, handleDeleteLore, handleDuplicateStory,
        handleLoreImport, handlePostGenLoreImport, handleRemoveLoreFile,
        handleRemoveNovelIgnoreRule, handleSelectLibraryStory, handleUpdateLoreFile,
        handleUpdateStoryCoverStyle, importedLoreFiles, importingLore, initializingStoryId, isDraggingLoreTab,
        isDraggingSetupLore, libraryAudioCounts, libraryCovers, librarySearchQuery, libraryStories,
        loadedImages, lorePage, loreSearch, paginatedLore, portraitLoading,
        removeCharacterPortrait, setIsDraggingLoreTab, setIsDraggingSetupLore, setLibrarySearchQuery,
        setLorePage, setLoreSearch, setStory, story, storyRef, totalLorePages,
        uploadCharacterPortrait
    } = props.storyDomain;
    const {
        editorialScopeSceneId,
        editorialToolArgs, editorialToolName, editorialToolOutput, editorialUseDeepLLM,
        handleRagTest, isRebuildingRag, isRunningEditorialHarness,
        matrixScroll, matrixScrollRef, matrixView, measureMatrixScroll, ragStatus, ragTestLoading, ragTestQuery,
        ragTestResults, selectedPair, setEditorialScopeSceneId,
        setEditorialToolArgs, setEditorialToolName, setEditorialUseDeepLLM,
        setMatrixView, setRagTestQuery, setSelectedPair
    } = props.pipelineDomain;
    const {
        inputAuthorNote, inputBookType, inputConcept, inputContentPreset,
        inputCustomWords, inputSerial, inputSerialRotation, inputSeriesOpener, inputSeriesTitle, inputStoryForm,
        inputStyleSeed, inputTitle, inputWritingMode, isInspectorMode, logFilter, openEditModal, openFormModal,
        openLogDetailModal, promptLog, requestConfirm, selectedScene, selectedSequence,
        setInputAuthorNote, setInputBookType, setInputConcept, setInputContentPreset, setInputCustomWords,
        setInputSerial, setInputSerialRotation, setInputSeriesOpener, setInputSeriesTitle, setInputStoryForm,
        setInputStyleSeed, setInputTitle, setInputWritingMode, setLogFilter, setPromptLog, setSelectedScene, setSelectedSequence, setView, showToast, theme,
        view
    } = props.shellDomain;
    const {
        executeSingleHarnessTransaction, handleAutopilot, handleBuildWorld, handleImport, initStory,
        rebuildRagIndex, revertAllHarnessTransactions, revertHarnessTransaction, runAutonomousEditorialHarness,
        syncStoryCanon
    } = props.orchestrationDomain;
    const { continuousAutopilot, loading, worldPrimer } = props.generation;
    const { clearImportedLore, handleRunHarnessInspectorTool, loreInputRef } = props;
    const canonEditors = useCanonEditors<typeof story>({
        story, setStory: setStoryFor(setStory), openForm: handOff(openFormModal),
        deleteEntry: handleDeleteLore, showToast, refile: handOff(syncStoryCanon)
    });

    return (
        <>
            {view === 'setup' && (
                <SetupView
                    mainService={props.pipelineDomain}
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
                    inputStyleSeed={inputStyleSeed} setInputStyleSeed={setInputStyleSeed}
                    inputWritingMode={inputWritingMode}
                    setInputWritingMode={handOff(setInputWritingMode)}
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
                    openEditModal={openEditModal}
                    openFormModal={handOff(openFormModal)}
                    showToast={showToast}
                    generateCharacterPortrait={generateCharacterPortrait}
                    uploadCharacterPortrait={uploadCharacterPortrait}
                    removeCharacterPortrait={removeCharacterPortrait}
                    audio={props.audioDomain}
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
                    filteredLore={filteredLore}
                    paginatedLore={paginatedLore}
                    totalLorePages={totalLorePages}
                    isDraggingLoreTab={isDraggingLoreTab}
                    setIsDraggingLoreTab={setIsDraggingLoreTab}
                    ragStatus={ragStatus}
                    handlePostGenLoreImport={handlePostGenLoreImport}
                    buildWorld={handleBuildWorld}
                    addFact={canonEditors.addEntry}
                    editFact={canonEditors.editEntry}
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
                    selectedPair={selectedPair}
                    setSelectedPair={setSelectedPair}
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
                    openScene={(sequence, scene) => {
                        setSelectedSequence(sequence);
                        setSelectedScene(scene);
                        setView('writer');
                    }}
                    isBusy={loading || continuousAutopilot || isRunningEditorialHarness}
                    isRunningEditorialHarness={isRunningEditorialHarness}
                    editorialScopeSceneId={editorialScopeSceneId}
                    setEditorialScopeSceneId={setEditorialScopeSceneId}
                    editorialUseDeepLLM={editorialUseDeepLLM}
                    setEditorialUseDeepLLM={setEditorialUseDeepLLM}
                    runAutonomousEditorialHarness={handOff(runAutonomousEditorialHarness)}
                    revertAllHarnessTransactions={revertAllHarnessTransactions}
                    executeSingleHarnessTransaction={executeSingleHarnessTransaction}
                    revertHarnessTransaction={revertHarnessTransaction}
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
                    facts={storyMemoryOf(story).canon_entries.filter((fact) => fact.status === 'active')}
                    editFact={canonEditors.editEntry}
                    isRebuilding={isRebuildingRag || ragStatus === 'indexing'}
                    rebuildSearch={rebuildRagIndex}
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
