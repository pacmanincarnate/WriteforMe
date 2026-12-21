/**
 * @module views/areas/DashboardAreaView
 * Phase 7b: the dashboard view branch, lifted verbatim out of src/App.tsx.
 * Pure props forwarding from the domain composer results; no stores are read
 * and no globals are published here.
 */

import { handOff, setStoryFor, storyFor } from '@/compat/shellBoundary';
import { hasMissingCloudEmbeddingKey } from '@/domain/memory';
import type { RefObject } from 'react';
import type { UseAudioDomainResult, UseGenerationStatusResult, UseOrchestrationDomainResult, UsePipelineDomainResult, UseReaderDomainResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { DashboardView } from '../dashboard/DashboardView';

export interface DashboardAreaViewProps {
    storyDomain: UseStoryDomainResult;
    pipelineDomain: UsePipelineDomainResult;
    shellDomain: UseShellDomainResult;
    readerDomain: UseReaderDomainResult;
    audioDomain: UseAudioDomainResult;
    orchestrationDomain: UseOrchestrationDomainResult;
    generation: UseGenerationStatusResult;
    /** App-local file input ref for the cover uploader (documented 7a residue). */
    coverUploadInputRef: RefObject<HTMLInputElement>;
}

export function DashboardAreaView(props: DashboardAreaViewProps) {
    const {
        deleteCoverImage, epistemicFilterChar, epistemicScrubberCoord, epistemicSearchQuery, epistemicViewTab,
        generateCoverImage, handleCoverUpload, handleDeleteProposition, handleInvalidateBelief,
        initializingStoryId, loadedImages, loadingCover, setEditingBeliefModal, setEditingPropModal,
        setEpistemicFilterChar, setEpistemicScrubberCoord, setEpistemicSearchQuery, setEpistemicViewTab,
        setStory, story
    } = props.storyDomain;
    const {
        apiKey, embeddingProvider, isRunningEditorialHarness, nanoGptKey, openRouterKey, setEditorialScopeSceneId
    } = props.pipelineDomain;
    const memoryHealthOptions = {
        embeddingProvider,
        hasMissingEmbeddingKey: hasMissingCloudEmbeddingKey(embeddingProvider, {
            apiKey,
            openRouterKey,
            nanoGptKey
        })
    };
    const {
        isInspectorMode, openEditModal, openFormModal, requestConfirm, selectedScene, selectedSequence, setView,
        showToast, theme, view
    } = props.shellDomain;
    const { enterReaderMode, readingProgress } = props.readerDomain;
    const {
        availableSceneAudioMap, handleDownloadStoryAudio, handleToggleAudioAutopilot, isAudioAutopilotQueued,
        isAudioAutopilotRunning, isExportingSceneAudio, isExportingSequenceAudio, isExportingStoryAudio,
        storyAudioSummary
    } = props.audioDomain;
    const {
        generateStoryArc, handleExportAudioDramaTxt, handleExportEpub, handleExportMarkdown, handleExportPdf,
        handleResetStoryStage, initStory, rebuildStorySoFar, retroactivelyInjectClue,
        runAutonomousEditorialHarness, startNextBook
    } = props.orchestrationDomain;
    const { continuousAutopilot, loading, loadingStep } = props.generation;
    const { coverUploadInputRef } = props;
    return (
        <DashboardView
            view={view}
            setView={setView}
            story={storyFor(story)}
            setStory={setStoryFor(setStory)}
            theme={theme}
            isInspectorMode={isInspectorMode}
            selectedSequence={selectedSequence}
            selectedScene={selectedScene}
            loadedImages={loadedImages}
            loadingCover={loadingCover}
            coverUploadInputRef={coverUploadInputRef}
            generateCoverImage={generateCoverImage}
            handleCoverUpload={handleCoverUpload}
            deleteCoverImage={deleteCoverImage}
            storyAudioSummary={storyAudioSummary}
            availableSceneAudioMap={availableSceneAudioMap}
            readingProgress={handOff(readingProgress)}
            enterReaderMode={enterReaderMode}
            loading={loading}
            loadingStep={loadingStep}
            initializingStoryId={initializingStoryId}
            continuousAutopilot={continuousAutopilot}
            isRunningEditorialHarness={isRunningEditorialHarness}
            setEditorialScopeSceneId={setEditorialScopeSceneId}
            runAutonomousEditorialHarness={handOff(runAutonomousEditorialHarness)}
            handleExportEpub={handleExportEpub}
            handleDownloadStoryAudio={handleDownloadStoryAudio}
            handleExportAudioDramaTxt={handleExportAudioDramaTxt}
            handleExportMarkdown={handleExportMarkdown}
            handleExportPdf={handleExportPdf}
            isExportingStoryAudio={isExportingStoryAudio}
            isExportingSequenceAudio={isExportingSequenceAudio}
            isExportingSceneAudio={isExportingSceneAudio}
            isAudioAutopilotRunning={isAudioAutopilotRunning}
            isAudioAutopilotQueued={isAudioAutopilotQueued}
            handleToggleAudioAutopilot={handleToggleAudioAutopilot}
            handleResetStoryStage={handleResetStoryStage}
            initStory={handOff(initStory)}
            generateStoryArc={handOff(generateStoryArc)}
            rebuildStorySoFar={rebuildStorySoFar}
            startNextBook={startNextBook}
            epistemicViewTab={epistemicViewTab}
            setEpistemicViewTab={setEpistemicViewTab}
            epistemicScrubberCoord={epistemicScrubberCoord}
            setEpistemicScrubberCoord={setEpistemicScrubberCoord}
            epistemicFilterChar={epistemicFilterChar}
            setEpistemicFilterChar={setEpistemicFilterChar}
            epistemicSearchQuery={epistemicSearchQuery}
            setEpistemicSearchQuery={setEpistemicSearchQuery}
            setEditingPropModal={handOff(setEditingPropModal)}
            setEditingBeliefModal={handOff(setEditingBeliefModal)}
            handleDeleteProposition={handleDeleteProposition}
            handleInvalidateBelief={handOff(handleInvalidateBelief)}
            retroactivelyInjectClue={handOff(retroactivelyInjectClue)}
            openEditModal={openEditModal}
            openFormModal={handOff(openFormModal)}
            requestConfirm={requestConfirm}
            showToast={showToast}
            memoryHealthOptions={memoryHealthOptions}
        />
    );
}
