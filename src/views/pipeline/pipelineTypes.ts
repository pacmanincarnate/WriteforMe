/**
 * @module views/pipeline/pipelineTypes
 * What Live Progress (`view === 'pipeline'`) and its tabs receive.
 */

import type {
    AudioProgress,
    AudioRun,
    AudioScene,
    RecentStoryArtifacts,
    RunningWork,
    RunningWorkText,
    VerboseLogEntry
} from '@/domain/story';
import type { PipelineTab, StoryProgress, TtsPlayingSceneLocation } from '@/hooks';
import type { CastMember, Story } from '@/types';

/** The part of the story a running or a coming step works on. */
export type PipelineWorkTarget = Pick<RunningWork, 'elementType' | 'seqIdx' | 'sceneIdx'>;

export interface PipelinePromptLogEntry extends VerboseLogEntry {
    id: string | number;
}

export interface ExtendedCastArtifact extends CastMember {
    story_role?: string;
    corner_role?: string;
    archetype?: string;
    voice_sample?: string;
    sample_dialogue?: string;
}

export interface PipelineViewProps {
    view: string;
    setView: (viewId: string) => void;
    tab: PipelineTab;
    setTab: (tab: PipelineTab) => void;
    story: Story;
    setSelectedSequence: (seqIdx: number | null) => void;
    setSelectedScene: (sceneIdx: number | null) => void;
    setSettingsTab: (tab: string) => void;
    loading: boolean;
    loadingStep: string;
    currentPipelineStep: number | null;
    activePipelineWork: RunningWork | null;
    promptLog: PipelinePromptLogEntry[];
    continuousAutopilot: boolean;
    handleAutopilot: (opts?: { fromSetup?: boolean }) => void | Promise<void>;
    storyProgress: StoryProgress;
    audioProgress: AudioProgress;
    audioRun: AudioRun | null;
    isAudioAutopilotRunning: boolean;
    isAudioAutopilotQueued: boolean;
    handleToggleAudioAutopilot: () => void;
    /** The scene that is heard now, wherever it was started. */
    playingScene: TtsPlayingSceneLocation | null;
    playSceneAudio: (
        seqIdx: number,
        sceneIdx: number,
        opts?: { autoplay?: boolean; follow?: boolean }
    ) => void | Promise<void>;
    stopAllAudioPlayback: () => void;
    enterReaderMode: (seqIdx?: number, sceneIdx?: number) => void;
    openLogDetailModal: (entry: PipelinePromptLogEntry) => void;
}

export interface PipelineStoryTabProps extends Pick<
    PipelineViewProps,
    | 'story'
    | 'activePipelineWork'
    | 'continuousAutopilot'
    | 'storyProgress'
    | 'isAudioAutopilotRunning'
    | 'handleAutopilot'
    | 'enterReaderMode'
    | 'setSelectedSequence'
    | 'setView'
> {
    /** What is running, or null while nothing is. */
    runningText: RunningWorkText | null;
    artifacts: RecentStoryArtifacts;
    isStoryRunning: boolean;
    /** Opens the screen of the part a step works on. */
    openWork: (target: PipelineWorkTarget) => void;
}

export interface PipelineAudioTabProps extends Pick<
    PipelineViewProps,
    | 'audioProgress'
    | 'audioRun'
    | 'isAudioAutopilotRunning'
    | 'isAudioAutopilotQueued'
    | 'continuousAutopilot'
    | 'handleToggleAudioAutopilot'
    | 'playingScene'
    | 'playSceneAudio'
    | 'stopAllAudioPlayback'
    | 'enterReaderMode'
    | 'setSettingsTab'
    | 'setView'
> {
    /** Autopilot or a single step works on the story. */
    isStoryRunning: boolean;
    openScene: (scene: Pick<AudioScene, 'seqIdx' | 'sceneIdx'>) => void;
}
