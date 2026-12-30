/**
 * @module views/areas/PipelineAreaView
 * Hands Live Progress what it needs from the domains. Forwards props only: it reads no store.
 */

import { handOff } from '@/compat/shellBoundary';
import type {
    UseAudioDomainResult,
    UseGenerationStatusResult,
    UseOrchestrationDomainResult,
    UseReaderDomainResult,
    UseShellDomainResult,
    UseStoryDomainResult
} from '@/hooks';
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
    const { shellDomain, audioDomain, generation } = props;

    return (
        <PipelineView
            view={shellDomain.view}
            setView={shellDomain.setView}
            tab={shellDomain.pipelineDisplayMode}
            setTab={shellDomain.setPipelineDisplayMode}
            story={props.storyDomain.story}
            setSelectedSequence={shellDomain.setSelectedSequence}
            setSelectedScene={shellDomain.setSelectedScene}
            setSettingsTab={shellDomain.setSettingsTab}
            loading={generation.loading}
            loadingStep={generation.loadingStep}
            currentPipelineStep={shellDomain.currentPipelineStep}
            activePipelineWork={shellDomain.activePipelineWork}
            promptLog={handOff(shellDomain.promptLog)}
            continuousAutopilot={generation.continuousAutopilot}
            handleAutopilot={props.orchestrationDomain.handleAutopilot}
            storyProgress={audioDomain.storyProgress}
            audioProgress={audioDomain.audioProgress}
            audioRun={shellDomain.audioAutopilotProgress}
            isAudioAutopilotRunning={audioDomain.isAudioAutopilotRunning}
            isAudioAutopilotQueued={audioDomain.isAudioAutopilotQueued}
            handleToggleAudioAutopilot={audioDomain.handleToggleAudioAutopilot}
            playingScene={audioDomain.isTtsBusyOrPlaying ? audioDomain.ttsPlayingScene : null}
            playSceneAudio={audioDomain.playSceneAudio}
            stopAllAudioPlayback={audioDomain.stopAllAudioPlayback}
            enterReaderMode={props.readerDomain.enterReaderMode}
            openLogDetailModal={shellDomain.openLogDetailModal}
        />
    );
}
