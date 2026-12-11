/**
 * @module views/areas/PipelineAreaView
 * Phase 7b: the pipeline view, lifted verbatim out of src/App.tsx.
 * Pure props forwarding from the domain composer results; no stores are read
 * and no globals are published here.
 */

import { handOff } from '@/compat/shellBoundary';
import { copyVerboseLogToClipboard } from '@/services/browser';
import type { UseAudioDomainResult, UseGenerationStatusResult, UseOrchestrationDomainResult, UseReaderDomainResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { PipelineView } from '../pipeline/PipelineView';

export interface PipelineAreaViewProps {
    storyDomain: UseStoryDomainResult;
    shellDomain: UseShellDomainResult;
    readerDomain: UseReaderDomainResult;
    audioDomain: UseAudioDomainResult;
    orchestrationDomain: UseOrchestrationDomainResult;
    generation: UseGenerationStatusResult;
}

export function PipelineAreaView(props: PipelineAreaViewProps) {
    const { story } = props.storyDomain;
    const {
        activePipelineWork, audioAutopilotProgress, currentPipelineStep, inspectedStepId, openLogDetailModal,
        pipelineDisplayMode, pipelineViewMode, promptLog, setInspectedStepId, setPipelineDisplayMode,
        setPipelineViewMode, setSelectedScene, setSelectedSequence, setSettingsTab, setView, showToast,
        toggleContinuousAutopilot, view
    } = props.shellDomain;
    const { enterReaderMode } = props.readerDomain;
    const {
        audioProgress, handleToggleAudioAutopilot, isAnyAudioPlaying, isAudioAutopilotQueued,
        isAudioAutopilotRunning, novelProgress, playSceneAudio, stopAllAudioPlayback
    } = props.audioDomain;
    const { handleAutopilot } = props.orchestrationDomain;
    const { continuousAutopilot, loading, loadingStep } = props.generation;

    return (
        <PipelineView
            view={view}
            setView={setView}
            story={story}
            setSelectedSequence={setSelectedSequence}
            setSelectedScene={setSelectedScene}
            setSettingsTab={setSettingsTab}
            loading={loading}
            loadingStep={loadingStep}
            currentPipelineStep={currentPipelineStep}
            inspectedStepId={handOff(inspectedStepId)}
            setInspectedStepId={handOff(setInspectedStepId)}
            pipelineViewMode={pipelineViewMode}
            setPipelineViewMode={setPipelineViewMode}
            pipelineDisplayMode={pipelineDisplayMode}
            setPipelineDisplayMode={setPipelineDisplayMode}
            activePipelineWork={handOff(activePipelineWork)}
            promptLog={handOff(promptLog)}
            continuousAutopilot={continuousAutopilot}
            handleAutopilot={handleAutopilot}
            toggleContinuousAutopilot={toggleContinuousAutopilot}
            novelProgress={novelProgress}
            audioProgress={handOff(audioProgress)}
            isAudioAutopilotRunning={isAudioAutopilotRunning}
            isAudioAutopilotQueued={isAudioAutopilotQueued}
            audioAutopilotProgress={handOff(audioAutopilotProgress)}
            handleToggleAudioAutopilot={handleToggleAudioAutopilot}
            isAnyAudioPlaying={isAnyAudioPlaying}
            playSceneAudio={playSceneAudio}
            stopAllAudioPlayback={stopAllAudioPlayback}
            enterReaderMode={enterReaderMode}
            openLogDetailModal={openLogDetailModal}
            copyVerboseLogToClipboard={copyVerboseLogToClipboard}
            showToast={showToast}
        />
    );
}
