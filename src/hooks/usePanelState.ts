/**
 * @module hooks/usePanelState
 * Plain UI state for three panels, extracted from the legacy shell in Phase 7:
 *   - `usePipelineViewState`: Live Progress (open tab, live work indicator, audio autopilot progress, log filter).
 *   - `useRagPanelState`: the RAG index status and the RAG inspector's test query.
 *   - `useOutlineCollapseState`: folded acts in the outline.
 * State only; the pipeline and the index are driven from `@/pipeline` and the shell.
 */

import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { AudioRun, RunningWork } from '@/domain/story';

type Setter<T> = Dispatch<SetStateAction<T>>;

export type PipelineTab = 'story' | 'audio' | 'steps';

export interface UsePipelineViewStateResult {
    /** The open tab of Live Progress. */
    pipelineDisplayMode: PipelineTab;
    setPipelineDisplayMode: Setter<PipelineTab>;
    /** What the pipeline is working on right now, for the live indicator. */
    activePipelineWork: RunningWork | null;
    setActivePipelineWork: Setter<RunningWork | null>;
    audioAutopilotProgress: AudioRun | null;
    setAudioAutopilotProgress: Setter<AudioRun | null>;
    logFilter: string;
    setLogFilter: Setter<string>;
}

export function usePipelineViewState(): UsePipelineViewStateResult {
    const [pipelineDisplayMode, setPipelineDisplayMode] = useState<PipelineTab>('story');
    const [activePipelineWork, setActivePipelineWork] = useState<RunningWork | null>(null);
    const [audioAutopilotProgress, setAudioAutopilotProgress] = useState<AudioRun | null>(null);
    const [logFilter, setLogFilter] = useState('all');
    return {
        pipelineDisplayMode,
        setPipelineDisplayMode,
        activePipelineWork,
        setActivePipelineWork,
        audioAutopilotProgress,
        setAudioAutopilotProgress,
        logFilter,
        setLogFilter
    };
}

export interface UseRagPanelStateResult {
    /** 'idle' | 'indexing' | 'ready' */
    ragStatus: string;
    setRagStatus: Setter<string>;
    isRebuildingRag: boolean;
    setIsRebuildingRag: Setter<boolean>;
    ragTestQuery: string;
    setRagTestQuery: Setter<string>;
    /** Null until something was asked and answered. */
    ragTestResults: unknown[] | null;
    setRagTestResults: Setter<unknown[] | null>;
    ragTestLoading: boolean;
    setRagTestLoading: Setter<boolean>;
}

export function useRagPanelState(): UseRagPanelStateResult {
    const [ragStatus, setRagStatus] = useState('idle');
    const [isRebuildingRag, setIsRebuildingRag] = useState(false);
    const [ragTestQuery, setRagTestQuery] = useState('');
    const [ragTestResults, setRagTestResults] = useState<unknown[] | null>(null);
    const [ragTestLoading, setRagTestLoading] = useState(false);
    return {
        ragStatus,
        setRagStatus,
        isRebuildingRag,
        setIsRebuildingRag,
        ragTestQuery,
        setRagTestQuery,
        ragTestResults,
        setRagTestResults,
        ragTestLoading,
        setRagTestLoading
    };
}

export interface UseOutlineCollapseStateResult {
    /** Collapsed acts in the sidebar outline, keyed by act index. */
    collapsedActs: Record<string, boolean>;
    setCollapsedActs: Setter<Record<string, boolean>>;
    /** Act shown in the Structure view's tab strip. */
    activeActTab: number;
    setActiveActTab: Setter<number>;
}

/** Which acts are folded. They start open. */
export function useOutlineCollapseState(): UseOutlineCollapseStateResult {
    const [collapsedActs, setCollapsedActs] = useState<Record<string, boolean>>({});
    const [activeActTab, setActiveActTab] = useState(0);
    return {
        activeActTab,
        setActiveActTab,
        collapsedActs,
        setCollapsedActs
    };
}
