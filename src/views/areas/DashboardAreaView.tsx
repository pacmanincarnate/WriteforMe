/**
 * @module views/areas/DashboardAreaView
 * Phase 7b: the dashboard view branch, lifted verbatim out of src/App.tsx.
 * Pure props forwarding from the domain composer results; no stores are read
 * and no globals are published here.
 */

import { handOff, setStoryFor, storyFor } from '@/compat/shellBoundary';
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
        deleteCoverImage, generateCoverImage, handleCoverUpload, initializingStoryId, loadedImages,
        loadingCover, setStory, story
    } = props.storyDomain;
    const { setEditorialScopeSceneId } = props.pipelineDomain;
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
        finishCreation, generateStoryArc, handleExportAudioDramaTxt, handleExportEpub, handleExportMarkdown, handleExportPdf,
        handleResetStoryStage, initStory, rebuildStorySoFar, retroactivelyInjectClue,
        startNextBook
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
            setEditorialScopeSceneId={setEditorialScopeSceneId}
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
            finishCreation={finishCreation}
            generateStoryArc={handOff(generateStoryArc)}
            rebuildStorySoFar={rebuildStorySoFar}
            startNextBook={startNextBook}
            retroactivelyInjectClue={handOff(retroactivelyInjectClue)}
            openEditModal={openEditModal}
            openFormModal={handOff(openFormModal)}
            requestConfirm={requestConfirm}
            showToast={showToast}
        />
    );
}
