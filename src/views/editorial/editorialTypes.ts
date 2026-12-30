/**
 * @module views/editorial/editorialTypes
 * What the Polish page reads and calls (`view === 'editorial'`).
 */

import type React from 'react';
import type { DraftedStorySceneItem, MemoryTraceEntry, NovelIgnoreRuleDraft, PolishHarness, SceneMeasures } from '@/domain/editorial';

/** A written scene, as the page names it and points at it. */
export type PolishScene = Pick<DraftedStorySceneItem, 'sceneId' | 'seqIdx' | 'sceneIdx' | 'displayCoord' | 'title'>;

export interface EditorialVoice {
    syntacticCadence?: { meanWords?: number | string };
    perceptualProfile?: { dialogueRatio?: number };
    exemplars?: Array<{ verbatimText?: string }>;
    [key: string]: unknown;
}

export interface EditorialHarnessLogEntry {
    id: string | number;
    timestamp: string;
    phase: string;
    status?: string;
    message: string;
}

export interface EditorialHarness extends PolishHarness {
    lastRunAt?: string | number;
    fullTelemetry?: { sceneTelemetryMap?: Record<string, SceneMeasures>; [key: string]: unknown } | null;
    layer0Map?: Record<string, { takeawaySummary?: string; memoryTraces?: MemoryTraceEntry[]; [key: string]: unknown }>;
    voiceDna?: EditorialVoice | null;
    logs?: EditorialHarnessLogEntry[];
    [key: string]: unknown;
}

export interface EditorialStory {
    editorial_harness?: EditorialHarness;
    [key: string]: unknown;
}

export interface EditorialToolArgsState {
    scene_id: string;
    query?: string;
    pattern?: string;
    character_id?: string;
    topic_or_entity_id?: string;
    thread_id?: string;
    [key: string]: unknown;
}

export interface PolishRunOptions {
    mode: string;
    scopeSceneId: string;
    useLLM?: boolean;
}

export interface EditorialViewProps {
    view: string;
    setView: (viewId: string) => void;
    story: EditorialStory;
    isInspectorMode: boolean;
    selectedSequence: number | null;
    selectedScene: number | null;
    /** Opens a scene in Scenes. */
    openScene: (sequence: number, scene: number) => void;
    /** Any step is running, this one or another. */
    isBusy: boolean;
    isRunningEditorialHarness: boolean;
    editorialScopeSceneId: string;
    setEditorialScopeSceneId: (sceneId: string) => void;
    editorialUseDeepLLM: boolean;
    setEditorialUseDeepLLM: (useDeep: boolean) => void;
    runAutonomousEditorialHarness: (opts: PolishRunOptions) => void | Promise<void>;
    revertAllHarnessTransactions: () => void | Promise<void>;
    executeSingleHarnessTransaction: (transactionId: string) => void | Promise<void>;
    revertHarnessTransaction: (transactionId: string) => void | Promise<void>;
    handleAddNovelIgnoreRule: (rule: NovelIgnoreRuleDraft) => void;
    handleRemoveNovelIgnoreRule: (index: number) => void;
    editorialToolName: string;
    setEditorialToolName: (toolName: string) => void;
    editorialToolArgs: EditorialToolArgsState;
    setEditorialToolArgs: React.Dispatch<React.SetStateAction<EditorialToolArgsState>>;
    editorialToolOutput: unknown;
    handleRunHarnessInspectorTool: () => void | Promise<void>;
}

/** "Scene 1.2 · Signal Fire", or without the title when it has none of its own. */
export function polishSceneName(scene: PolishScene | undefined): string {
    if (!scene) return 'A scene that is gone';
    const name = `Scene ${scene.displayCoord}`;
    return !scene.title || /^scene \d+\.\d+$/i.test(scene.title) ? name : `${name} · ${scene.title}`;
}
