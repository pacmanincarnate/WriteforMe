/**
 * @module views/writer/writerTypes
 * Shared TypeScript interfaces for the Scene Studio (`view === 'writer'`).
 */

import type React from 'react';
import type {
    ProseEntry,
    SceneBlueprint,
    SlopAuditReport,
    Story
} from '@/types';
import type { AskFirst, OpenPlanForm } from '@/components';
import type { PassageRewriteRequest, PassageRewriteResult } from '@/pipeline/passageRewritePipeline';
import type { PassageDiffPart } from '@/domain/editing';
import type { PlannedScene } from '@/domain/story';
import type { SlopHitGroup } from '@/domain/slop';

export interface WriterCharacterStateFields {
    name?: string;
    character?: string;
    location?: string;
    emotional_state?: string;
    physical_state?: string;
    unresolved_tension?: string;
    holding?: string;
    immediate_objective?: string;
    epistemic_knowledge?: string;
    [key: string]: unknown;
}

export type WriterSceneRecord = SceneBlueprint &
    PlannedScene & {
        user_edited?: boolean;
        is_bridge_scene?: boolean;
        transition_jump?: string;
    };

export interface WriterProseStaleInfo {
    reason?: string;
    changedFields?: string[];
    moved_from?: string;
}

export interface WriterProseRecord extends ProseEntry {
    failed?: boolean;
    critique?: string;
    user_edited?: boolean;
    staleInfo?: WriterProseStaleInfo;
}

export interface WriterStory extends Story {
    character_states?: Record<string, WriterCharacterStateFields>;
    slop_allowlist?: string[];
}

export interface WriterAudioStatus {
    status: 'none' | 'ready' | 'stale' | 'error' | string;
    [key: string]: unknown;
}

export type WriterOpenEditModalFn = (
    title: string,
    currentValue: string,
    onSave: (val: string) => void
) => void;

export type WriterShowToastFn = (
    message: string,
    type?: string,
    options?: { actionLabel?: string; onAction?: () => void }
) => void;

export interface WriterViewProps {
    view: string;
    setView: (viewId: string) => void;
    story: WriterStory;
    storyRef: React.MutableRefObject<WriterStory>;
    setStory: React.Dispatch<React.SetStateAction<WriterStory>>;
    isInspectorMode: boolean;
    selectedSequence: number | null;
    selectedScene: number | null;
    setSelectedScene: (sceneIdx: number | null) => void;
    activeSceneDropdown: string | null;
    setActiveSceneDropdown: React.Dispatch<React.SetStateAction<string | null>>;
    sceneWorkspaceTab: string;
    setSceneWorkspaceTab: (tab: string) => void;
    isSceneSplitView: boolean;
    setIsSceneSplitView: React.Dispatch<React.SetStateAction<boolean>>;
    allNarrativeModes: Record<string, unknown>;
    enableNarrativeLenses: boolean;
    loading: boolean;
    loadingImages: Record<string, boolean>;
    loadedImages: Record<string, string>;
    isExportingSceneAudio: boolean;
    isRegeneratingSceneAudio: boolean;
    isDirectingVoices: boolean;
    isAnyAudioPlaying: boolean;
    isRunningManualSlopClean: boolean;
    writerSlopAudit: SlopAuditReport | null;
    slopAuditDrawerOpen: boolean;
    setSlopAuditDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
    getSceneAudioStatus: (seqIdx: number, sceneIdx: number) => WriterAudioStatus;
    updateSceneBlueprint: (seqIdx: number, sceneIdx: number, updates: Record<string, unknown>) => void;
    updateCharacterStateForScene: (charName: string, updates: Record<string, unknown>) => void;
    handleAutoGenerateScene: (
        seqIdx: number,
        sceneIdx: number,
        opts?: { forceFullRewrite?: boolean }
    ) => void | Promise<void>;
    handleCascadeSceneToProse: (seqIdx: number, sceneIdx: number) => void | Promise<void>;
    handleDismissStaleProse: (seqIdx: number, sceneIdx: number) => void;
    handleDownloadSceneAudio: (seqIdx: number, sceneIdx: number) => void | Promise<void>;
    handleRegenerateSceneAudio: (seqIdx: number, sceneIdx: number) => void | Promise<void>;
    handleDirectSceneVoices: (seqIdx: number, sceneIdx: number) => void | Promise<void>;
    handleRearchiveSceneMemory?: (seqIdx: number, sceneIdx: number) => void | Promise<void>;
    generateSceneImage: (seqIdx: number, sceneIdx: number) => void | Promise<void>;
    deleteSceneImage: (seqIdx: number, sceneIdx: number) => void;
    deleteBeatImage: (seqIdx: number, sceneIdx: number, beatIdx: number) => void;
    copyFullScene: () => void;
    enterReaderMode: (seqIdx?: number, sceneIdx?: number) => void;
    playSceneAudio: (
        seqIdx: number,
        sceneIdx: number,
        opts?: { autoplay?: boolean; follow?: boolean }
    ) => void | Promise<void>;
    stopAllAudioPlayback: () => void;
    setEditorialScopeSceneId: (sceneId: string) => void;
    handleRunManualSlopClean: (seqIdx: number, sceneIdx: number, group?: SlopHitGroup) => void | Promise<void>;
    /** Rewrites only the selected passage of the editor's draft; absent where no model is wired. */
    handleRewritePassage?: (request: PassageRewriteRequest) => Promise<PassageRewriteResult>;
    handleAddStoryAllowlistItem: (term: string) => void;
    handleRemoveStoryAllowlistItem: (term: string) => void;
    openEditModal: WriterOpenEditModalFn;
    openFormModal: OpenPlanForm;
    requestConfirm: AskFirst;
    openCritiqueModal: (critique: string) => void;
    showToast: WriterShowToastFn;
}

export type Stage =
    | { kind: 'menu' }
    | { kind: 'edit'; draft: string }
    | { kind: 'ask'; instruction: string; problem?: string }
    | { kind: 'busy'; instruction: string }
    /** `redline` is the rewrite against the original, or null when they share too little to read that way. */
    | { kind: 'result'; instruction: string; rewrite: string; redline: PassageDiffPart[] | null }
    /** A change was saved: its new words are marked in the scene and `before` puts the old ones back. */
    | { kind: 'kept'; before: string; added: Range[] };
