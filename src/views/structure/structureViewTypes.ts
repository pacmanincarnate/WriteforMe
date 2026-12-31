/**
 * @module views/structure/structureViewTypes
 * Shared TypeScript interfaces for the Acts & Sequences outline view.
 */

import type { OpenPlanForm, SceneRowData } from '@/components';
import type { StoryResetStageKey } from '@/domain/lifecycle';
import type {
    ActEndHandoff,
    ActKnot,
    ActRelationshipShift,
    ActSetupPayoffItem,
    SequenceThreadStoryline
} from '@/types';

export interface StructureActItem {
    number?: number;
    title?: string;
    description?: string;
    act_mandate?: string;
    opposition_and_counterpressure?: string;
    world_building_developments?: string;
    knots?: ActKnot[];
    setups_and_payoffs?: ActSetupPayoffItem[];
    relationship_shifts?: ActRelationshipShift[];
    act_end_handoff?: ActEndHandoff;
    [key: string]: unknown;
}

export interface StructureSequenceItem {
    number?: number;
    title?: string;
    parent_act?: number | string | null;
    sequence_function?: string;
    tactical_question?: string;
    four_corner_movement?: string;
    dramatic_question?: string;
    description?: string;
    summary?: string;
    canonical_locations?: string[];
    opposition_move?: string;
    setups_and_payoffs?: ActSetupPayoffItem[];
    relationship_shifts?: ActRelationshipShift[];
    thread_storylines?: SequenceThreadStoryline[];
    [key: string]: unknown;
}

export interface StructureSceneItem extends SceneRowData {
    scene_idx?: number;
    [key: string]: unknown;
}

export interface StructureProseEntry {
    final?: string;
    draft?: string;
    stale?: { reason?: string } | null;
    [key: string]: unknown;
}

export interface StructureStory {
    acts?: StructureActItem[];
    sequences?: StructureSequenceItem[];
    scenes: Record<string, Array<Record<string, unknown>>>;
    prose?: Record<string, StructureProseEntry | string | null | undefined>;
    cast?: unknown[];
    lore?: unknown[];
    [key: string]: unknown;
}

export interface StructureRequestConfirmOptions {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
    onConfirm?: () => void;
}

export interface StructureViewProps {
    view: string;
    setView: (viewId: string) => void;
    story: StructureStory;
    setStory: (updater: (prev: StructureStory) => StructureStory) => void;
    isInspectorMode: boolean;
    selectedSequence: number | null;
    setSelectedSequence: (seqIdx: number) => void;
    selectedScene: number | null;
    setSelectedScene: (sceneIdx: number) => void;
    activeActTab: number;
    setActiveActTab: (tabIdx: number) => void;
    expandedSequences: Record<number, boolean>;
    toggleSequence: (seqIdx: number) => void;
    toggleAllSequencesInAct: (actIdx: number, shouldExpand: boolean, seqIndices: number[]) => void;
    loading: boolean;
    /** The step that is running, in words; '' while nothing runs. */
    runningStep: string;
    /** Opens the scene in Scene Studio and starts writing it. */
    writeScene: (seqIdx: number, sceneIdx: number) => void;
    enableNarrativeLenses: boolean;
    allNarrativeModes: Record<string, unknown>;
    getSceneProseText: (storyObj: StructureStory, seqIdx: number, sceneIdx: number) => string;
    getSceneAudioStatus: (seqIdx: number, sceneIdx: number) => { status?: string };
    availableSceneAudioMap: Record<string, unknown>;
    availableSequenceAudioMap: Record<string, unknown>;
    isAnyAudioPlaying: boolean;
    isExportingSceneAudio: boolean;
    isExportingSequenceAudio: boolean;
    isExportingStoryAudio: boolean;
    enterReaderMode: (seqIdx?: number | null, sceneIdx?: number | null) => void;
    generateActsAndSequences: () => void | Promise<void>;
    handleResetStoryStage: (stage: StoryResetStageKey) => void;
    handleAddScene: (seqIdx: number, insertIdx?: number) => void;
    handleDeleteScene: (seqIdx: number, sceneIdx: number) => void;
    handleMoveScene: (seqIdx: number, sceneIdx: number, delta: number) => void;
    handleDownloadSceneAudio: (seqIdx: number, sceneIdx: number) => void | Promise<void>;
    handleDownloadSequenceAudio: (seqIdx: number) => void | Promise<void>;
    playSceneAudio: (
        targetSeq: number | null,
        targetScene: number | null,
        opts?: Record<string, unknown>
    ) => void | Promise<void>;
    playStoredOrLiveSceneAudio: (
        seqIdx: number,
        sceneIdx: number,
        opts?: { enterReader?: boolean; syncView?: boolean }
    ) => void;
    stopAllAudioPlayback: () => void;
    requestConfirm: (opts: StructureRequestConfirmOptions) => unknown;
    requestSceneWeaving: (seqIdx: number) => void | Promise<void>;
    requestSequenceWeaving: (actNumber?: number) => void | Promise<void>;
    updateSceneBlueprint: (
        seqIdx: number,
        sceneIdx: number,
        patch: Record<string, unknown>
    ) => void;
    openEditModal: (title: string, initialVal: string, onSave: (val: string) => void) => void;
    /** Opens the small form dialog. */
    openFormModal: OpenPlanForm;
    showToast: (msg: string, type?: string, options?: Record<string, unknown>) => void;
}
