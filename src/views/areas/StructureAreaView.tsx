/**
 * @module views/areas/StructureAreaView
 * Phase 7b: the structure/board/sequence/chapter outline branch, lifted verbatim out of src/App.tsx.
 * Pure props forwarding from the domain composer results; no stores are read
 * and no globals are published here.
 */

import { handOff, setStoryFor, storyFor } from '@/compat/shellBoundary';
import { describeRunningWork } from '@/domain/story';
import type { UseAudioDomainResult, UseGenerationStatusResult, UseOrchestrationDomainResult, UseReaderDomainResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { OutlineViews } from '../structure/OutlineViews';

export interface StructureAreaViewProps {
    storyDomain: UseStoryDomainResult;
    shellDomain: UseShellDomainResult;
    readerDomain: UseReaderDomainResult;
    audioDomain: UseAudioDomainResult;
    orchestrationDomain: UseOrchestrationDomainResult;
    generation: UseGenerationStatusResult;
    /** App-local weaving entry points (documented 7a residue) — passed in from App. */
    requestSceneWeaving: (seqIdx?: unknown) => void;
    requestSequenceWeaving: (actNumber?: number) => void;
}

export function StructureAreaView(props: StructureAreaViewProps) {
    const {
        allNarrativeModes, expandedSequences, handleAddScene, handleDeleteScene, handleMoveScene,
        setStory, story, toggleAllSequencesInAct, toggleSequence, updateSceneBlueprint
    } = props.storyDomain;
    const {
        activeActTab, enableNarrativeLenses, isInspectorMode, openEditModal, openFormModal, requestConfirm, selectedScene,
        selectedSequence, setActiveActTab, setSelectedScene, setSelectedSequence, setView, showToast, view
    } = props.shellDomain;
    const { enterReaderMode } = props.readerDomain;
    const {
        availableSceneAudioMap, availableSequenceAudioMap, getSceneAudioStatus, getSceneProseText,
        handleDownloadSceneAudio, handleDownloadSequenceAudio, isAnyAudioPlaying, isExportingSceneAudio,
        isExportingSequenceAudio, isExportingStoryAudio, playSceneAudio, playStoredOrLiveSceneAudio,
        stopAllAudioPlayback
    } = props.audioDomain;
    const { fillEmptyScenes, generateActsAndSequences, handleAutoGenerateScene, handleResetStoryStage } =
        props.orchestrationDomain;
    const { continuousAutopilot, loading, loadingStep } = props.generation;
    const { requestSceneWeaving, requestSequenceWeaving } = props;
    const writeScene = (seqIdx: number, sceneIdx: number): void => {
        setSelectedSequence(seqIdx);
        setSelectedScene(sceneIdx);
        setView('writer');
        void handleAutoGenerateScene(seqIdx, sceneIdx, { forceFullRewrite: false });
    };
    return (
        <OutlineViews
            view={view}
            setView={setView}
            story={storyFor(story)}
            setStory={setStoryFor(setStory)}
            isInspectorMode={isInspectorMode}
            selectedSequence={selectedSequence}
            setSelectedSequence={setSelectedSequence}
            selectedScene={selectedScene}
            setSelectedScene={setSelectedScene}
            activeActTab={activeActTab}
            setActiveActTab={setActiveActTab}
            expandedSequences={expandedSequences}
            toggleSequence={toggleSequence}
            toggleAllSequencesInAct={toggleAllSequencesInAct}
            loading={loading}
            runningStep={
                loading || continuousAutopilot
                    ? describeRunningWork(loadingStep, props.shellDomain.activePipelineWork).title
                    : ''
            }
            writeScene={writeScene}
            enableNarrativeLenses={enableNarrativeLenses}
            allNarrativeModes={allNarrativeModes}
            getSceneProseText={handOff(getSceneProseText)}
            getSceneAudioStatus={getSceneAudioStatus}
            availableSceneAudioMap={availableSceneAudioMap}
            availableSequenceAudioMap={availableSequenceAudioMap}
            isAnyAudioPlaying={isAnyAudioPlaying}
            isExportingSceneAudio={isExportingSceneAudio}
            isExportingSequenceAudio={isExportingSequenceAudio}
            isExportingStoryAudio={isExportingStoryAudio}
            enterReaderMode={enterReaderMode}
            generateActsAndSequences={handOff(generateActsAndSequences)}
            fillEmptyScenes={fillEmptyScenes}
            handleResetStoryStage={handleResetStoryStage}
            handleAddScene={handleAddScene}
            handleDeleteScene={handleDeleteScene}
            handleMoveScene={handleMoveScene}
            handleDownloadSceneAudio={handleDownloadSceneAudio}
            handleDownloadSequenceAudio={handleDownloadSequenceAudio}
            playSceneAudio={playSceneAudio}
            playStoredOrLiveSceneAudio={playStoredOrLiveSceneAudio}
            stopAllAudioPlayback={stopAllAudioPlayback}
            requestConfirm={requestConfirm}
            requestSceneWeaving={requestSceneWeaving}
            requestSequenceWeaving={requestSequenceWeaving}
            updateSceneBlueprint={updateSceneBlueprint}
            openEditModal={openEditModal}
            openFormModal={handOff(openFormModal)}
            showToast={showToast}
        />
    );
}
