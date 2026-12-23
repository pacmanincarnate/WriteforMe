/**
 * @module hooks/useShellDomain
 * Phase 7 composer: the app-shell slice — everything that is not story,
 * model/pipeline, reader or audio state.
 *
 * Owns the UI/pipeline/settings store reads (inspector mode, dialogs, toasts,
 * act/sequence/scene selection, view + viewRef, theme, sidebar, the prompt-log
 * surface), the app-update + desktop-backend hooks, slop configuration, scene
 * workspace UI, settings disclosures, outline collapse, autopilot bookkeeping,
 * the setup draft, prompt-log hydration/persistence, pipeline view state, the
 * audio-follow state and the shell modals. The shared `ttsStatusRef` /
 * `ttsPlayingSceneRef` live here so the reader and audio composers can both
 * depend on them without a cycle.
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { handOff } from '@/compat/shellBoundary';
import { publishAppGlobal } from '@/compat/windowBridge';
import { layoutWidthPx } from '@/config';
import { isAudioDramaScriptText } from '@/domain/audio';
import { scanTextForSlop } from '@/domain/slop';
import { PROMPT_LOG_CAP } from '@/pipeline';
import { logStore } from '@/services/storage';
import { usePipelineStore, useSettingsStore, useUiStore } from '@/stores';
import type { PipelineLogEntry } from '@/stores';
import type { Story } from '@/types';
import { useAppUpdates } from './useAppUpdates';
import { useAutopilotControl } from './useContinuousAutopilot';
import { useDesktopBackends } from './useDesktopBackends';
import { useLogDetailModal } from './useLogDetailModal';
import { useOutlineCollapseState, usePipelineViewState } from './usePanelState';
import { useSceneWorkspaceState } from './useSceneWorkspaceState';
import { useSetupDraft } from './useSetupDraft';
import { useShellModals } from './useShellModals';
import type { UseShellModalsResult } from './useShellModals';
import { useSlopConfig } from './useSlopConfig';
import {
    useAudioFollowState, useNarrativeLensesToggle, useSettingsDisclosures
} from './useShellViewState';
import type { UseGenerationStatusResult } from './useGenerationStatus';
import type { UsePipelineDomainResult } from './usePipelineDomain';

export interface UseShellDomainParams {
    story: Story;
    activeStoryId: string;
    /** Catalog model config; drives the Settings disclosure heuristics. */
    modelConfig: Pick<UsePipelineDomainResult, 'reviewModel' | 'proseModel' | 'reviewProvider' | 'proseProvider'>;
    /** Generation-status subset for autopilot bookkeeping and the scene-key reset. */
    generation: Pick<UseGenerationStatusResult, 'loading' | 'setLoading' | 'continuousAutopilot' | 'setContinuousAutopilot'>;
}

export function useShellDomain(params: UseShellDomainParams) {
    const { story, activeStoryId } = params;

    // Inspector Mode State (Toggled in Sidebar Footer)
    const isInspectorMode = useUiStore(s => s.isInspectorMode);
    publishAppGlobal('isInspectorMode', isInspectorMode);

    // Custom Editorial Dialog States (replacing window.confirm and window.prompt)
    const confirmModalState = useUiStore(s => s.confirmModalState);
    const requestConfirm = useUiStore(s => s.requestConfirm);
    publishAppGlobal('requestConfirm', requestConfirm);

    const formModalState = useUiStore(s => s.formModalState);
    const openFormModal = useUiStore(s => s.openFormModal);

    // Toasts and the Act / Sequence / Scene selection live in the UI store (Phase 7).
    const toast = useUiStore(s => s.toast);
    const actionToasts = useUiStore(s => s.actionToasts);
    const showToast = useUiStore(s => s.showToast);
    const dismissToast = useUiStore(s => s.dismissToast);

    // Automatic launch update check + Web hard-reload / Desktop download & install modal
    const updates = useAppUpdates({ showToast });
    useDesktopBackends({ showToast });

    const setSelectedAct = useUiStore(s => s.setSelectedAct);
    const selectedSequence = useUiStore(s => s.selectedSequence);
    const setSelectedSequence = useUiStore(s => s.setSelectedSequence);
    const selectedScene = useUiStore(s => s.selectedScene);
    const setSelectedScene = useUiStore(s => s.setSelectedScene);

    const promptLog = usePipelineStore(s => s.promptLog);
    const promptLogStoryId = usePipelineStore(s => s.promptLogStoryId);
    const setPromptLog = usePipelineStore(s => s.setPromptLog);
    const hydratePromptLog = usePipelineStore(s => s.hydratePromptLog);
    const currentPipelineStep = usePipelineStore(s => s.currentPipelineStep);
    const setCurrentPipelineStep = usePipelineStore(s => s.setCurrentPipelineStep);
    const logPipelineDelay = usePipelineStore(s => s.logPipelineDelay);
    const logPipelineValidation = usePipelineStore(s => s.logPipelineValidation);
    const logPipelineError = usePipelineStore(s => s.logPipelineError);
    const logAudioDramaPipelineStageStart = usePipelineStore(s => s.logAudioDramaPipelineStageStart);
    const logAudioDramaPipelineStageComplete = usePipelineStore(s => s.logAudioDramaPipelineStageComplete);
    const logAudioDramaPipelineStageError = usePipelineStore(s => s.logAudioDramaPipelineStageError);
    publishAppGlobal('logAudioDramaPipelineStageStart', logAudioDramaPipelineStageStart);
    publishAppGlobal('logAudioDramaPipelineStageComplete', logAudioDramaPipelineStageComplete);
    publishAppGlobal('logAudioDramaPipelineStageError', logAudioDramaPipelineStageError);
    publishAppGlobal('logPipelineValidation', logPipelineValidation);
    publishAppGlobal('logPipelineError', logPipelineError);
    publishAppGlobal('openFormModal', openFormModal);

    const view = useUiStore(s => s.view);
    const setView = useUiStore(s => s.setView);
    // Always the store's current view, including between a setView call and the next render.
    const viewRef = useMemo(() => ({
        get current() { return useUiStore.getState().view; },
        set current(_next) { /* the store is the source of truth */ }
    }), []);
    publishAppGlobal('setView', setView);
    // Views where autonomous background generation must NEVER pull the user away
    const isAutopilotProtectedView = useUiStore(s => s.isAutopilotProtectedView);
    publishAppGlobal('isAutopilotProtectedView', isAutopilotProtectedView);

    // Master toggle for Narrative Lenses, persisted (Phase 7).
    const [enableNarrativeLenses, setEnableNarrativeLenses] = useNarrativeLensesToggle();

    // AI Slop & Naming configuration (Phase 6E-3): state, persistence and editor handlers.
    const slop = useSlopConfig({ showToast });

    // Writer scene workspace UI state, closed/reset on scene or view change (Phase 7).
    const sceneWorkspace = useSceneWorkspaceState({ selectedSequence, selectedScene, view });

    const theme = useSettingsStore(s => s.theme);
    const setTheme = useSettingsStore(s => s.setTheme);

    const toggleTheme = useSettingsStore(s => s.toggleTheme);

    const settingsTab = useUiStore(s => s.settingsTab);
    const setSettingsTab = useUiStore(s => s.setSettingsTab);

    // Which collapsible Settings sections are open (Phase 7).
    const disclosures = useSettingsDisclosures(params.modelConfig);

    const isSidebarOpen = useUiStore(s => s.isSidebarOpen);
    const setIsSidebarOpen = useUiStore(s => s.setIsSidebarOpen);
    const isSidebarCollapsed = useUiStore(s => s.isSidebarCollapsed);
    const setIsSidebarCollapsed = useUiStore(s => s.setIsSidebarCollapsed);
    // Sidebar collapse is persisted by the UI store.

    useEffect(() => {
        const handleSidebarShortcut = (event: KeyboardEvent) => {
            const focused = document.activeElement;
            if (!(event.ctrlKey || event.metaKey) || event.key !== '\\' || event.repeat) return;
            if (layoutWidthPx() < 768) return;
            if (focused?.matches('input, textarea') || (focused instanceof HTMLElement && focused.isContentEditable)) return;
            event.preventDefault();
            setIsSidebarCollapsed(prev => !prev);
        };
        window.addEventListener('keydown', handleSidebarShortcut);
        return () => window.removeEventListener('keydown', handleSidebarShortcut);
    }, []);

    // Outline folding and the Structure act tab (Phase 7).
    const outlineCollapse = useOutlineCollapseState();
    const { setCollapsedActs, setCollapsedBeats, setExpandedBeatAnalysis } = outlineCollapse;

    const toggleAct = (idx: number | string) => {
        setCollapsedActs(prev => ({ ...prev, [idx]: !prev[idx] }));
    };

    const toggleBeats = (bId: string) => {
        setCollapsedBeats(prev => ({ ...prev, [bId]: !prev[bId] }));
    };

    const toggleBeatAnalysis = (bId: string) => {
        setExpandedBeatAnalysis(prev => ({ ...prev, [bId]: !prev[bId] }));
    };

    // Continuous Autopilot switch and run bookkeeping (Phase 7); the loop itself starts further down.
    const autopilot = useAutopilotControl<Promise<Record<string, unknown> | null>>({
        continuousAutopilot: params.generation.continuousAutopilot,
        setContinuousAutopilot: params.generation.setContinuousAutopilot,
        setLoading: params.generation.setLoading
    });

    // Live scene slop audit for Writer Manuscript pane (computed top-level to obey Rules of Hooks)
    const writerSlopAudit = useMemo(() => {
        if (view !== 'writer' || selectedSequence === null || selectedScene === null) return null;
        if (slop.slopConfig?.enableSlopAudit === false) return null;
        const sId = `${selectedSequence}-${selectedScene}`;
        const scProse = story?.prose?.[sId];
        const proseText = (scProse && typeof scProse === 'object' ? scProse.final || scProse.draft : "") || "";
        if (!proseText || !proseText.trim()) return null;
        const isAudioDramaScene = story?.writing_mode === 'audio_drama' ||
            (typeof isAudioDramaScriptText === 'function' && isAudioDramaScriptText(proseText));
        return scanTextForSlop(proseText, {
            slopConfig: slop.slopConfig,
            customBannedPhrases: slop.bannedPhrases,
            story,
            isAudioDrama: isAudioDramaScene
        });
    }, [view, selectedSequence, selectedScene, story?.prose, story?.slop_allowlist, story?.writing_mode, story?.cast, story?.concept, slop.slopConfig, slop.bannedPhrases]);

    // Unsaved Setup form fields, restored from and written to localStorage (Phase 7).
    const setupDraft = useSetupDraft();

    const isLogHydrated = useRef(false);

    useEffect(() => {
        let isMounted = true;
        const loadLogs = async () => {
            if (!activeStoryId) {
                hydratePromptLog(null, []);
                isLogHydrated.current = true;
                return;
            }
            try {
                const targetId = activeStoryId;
                let savedLogs = (await logStore.loadLogs(targetId)) as PipelineLogEntry[];
                if (!isMounted) return;

                // Auto-recovery guard: If this story is missing early setup logs (Conceptual Development
                // or Character Developer), check if they were left in 'story_default' during initialization.
                if (targetId !== 'story_default' && Array.isArray(savedLogs) && savedLogs.length > 0 && !savedLogs.some(l => l && l.function && l.function.includes('Character Developer'))) {
                    try {
                        const orphanLogs = (await logStore.loadLogs('story_default')) as PipelineLogEntry[];
                        if (Array.isArray(orphanLogs) && orphanLogs.length > 0) {
                            const earlyOrphans = orphanLogs.filter(l => l && l.function && (l.function.includes('Character Developer') || l.function.includes('Conceptual Development')));
                            if (earlyOrphans.length > 0) {
                                const existingIds = new Set(savedLogs.map(l => l.id));
                                const needed = earlyOrphans.filter(l => !existingIds.has(l.id));
                                if (needed.length > 0) {
                                    console.log(`[logStore] Auto-recovered ${needed.length} early setup log(s) from 'story_default' into active story '${targetId}'`);
                                    // Append older setup logs to the end of promptLog array (descending chronological order)
                                    savedLogs = [...savedLogs, ...needed];
                                    await logStore.saveLogs(targetId, savedLogs);
                                }
                            }
                        }
                    } catch (recoveryErr) {
                        console.warn("[logStore] Orphaned setup log recovery check failed:", recoveryErr);
                    }
                }

                const nextSaved = Array.isArray(savedLogs) ? savedLogs : [];
                const currentState = usePipelineStore.getState();
                if (currentState.promptLogStoryId === targetId && currentState.promptLog.length > 0) {
                    const existingIds = new Set(nextSaved.map(l => l.id));
                    const inFlight = currentState.promptLog.filter(l => l && l.id && !existingIds.has(l.id));
                    hydratePromptLog(targetId, [...inFlight, ...nextSaved].slice(0, PROMPT_LOG_CAP));
                } else {
                    hydratePromptLog(targetId, nextSaved.slice(0, PROMPT_LOG_CAP));
                }
                isLogHydrated.current = true;
            } catch (e) {
                console.error("Failed to load logs:", e);
                isLogHydrated.current = true;
            }
        };
        isLogHydrated.current = false;
        loadLogs();
        return () => { isMounted = false; };
    }, [activeStoryId]);

    useEffect(() => {
        if (activeStoryId && isLogHydrated.current && promptLogStoryId === activeStoryId) {
            logStore.saveLogs(activeStoryId, promptLog).catch(e => console.error("Failed to save logs:", e));
        }
    }, [promptLog, promptLogStoryId, activeStoryId]);

    // Pipeline view UI state (Phase 7).
    const pipelineView = usePipelineViewState();
    const setGeneratingSceneKey = usePipelineStore(s => s.setGeneratingSceneKey);

    useEffect(() => {
        if (!params.generation.loading) {
            setGeneratingSceneKey(null);
        }
    }, [params.generation.loading]);

    // --- EBOOK READER & AUDIO REFS ---
    const ttsStatusRef = useRef('idle');

    // --- AUDIO DRAMA STUDIO, VOICE MANAGEMENT & OFFLINE AUDIO PRODUCTION (extracted hooks) ---
    const ttsPlayingSceneRef = useRef(null);
    const audioFollow = useAudioFollowState();

    // Edit, escalation-intervention and critique dialogs (Phase 7).
    const shellModals = useShellModals({ showToast });
    const openEditModalRef = useRef<UseShellModalsResult['openEditModal']>(() => {});
    openEditModalRef.current = shellModals.openEditModal;
    const openEditModalStable = useCallback<UseShellModalsResult['openEditModal']>((title, value, onConfirm) => openEditModalRef.current(title, value, onConfirm), []);

    // Prompt-log detail dialog (Phase 6E-3).
    const logDetail = useLogDetailModal({ promptLog: handOff(promptLog) });

    return {
        isInspectorMode,
        confirmModalState, requestConfirm, formModalState, openFormModal,
        toast, actionToasts, showToast, dismissToast,
        ...updates,
        setSelectedAct, selectedSequence, setSelectedSequence, selectedScene, setSelectedScene,
        promptLog, setPromptLog, currentPipelineStep, setCurrentPipelineStep,
        logPipelineDelay, logPipelineValidation, logPipelineError,
        logAudioDramaPipelineStageStart, logAudioDramaPipelineStageComplete, logAudioDramaPipelineStageError,
        view, setView, viewRef, isAutopilotProtectedView,
        enableNarrativeLenses, setEnableNarrativeLenses,
        ...slop,
        ...sceneWorkspace,
        theme, setTheme, toggleTheme, settingsTab, setSettingsTab,
        ...disclosures,
        isSidebarOpen, setIsSidebarOpen, isSidebarCollapsed, setIsSidebarCollapsed,
        ...outlineCollapse,
        toggleAct, toggleBeats, toggleBeatAnalysis,
        ...autopilot,
        writerSlopAudit,
        ...setupDraft,
        isLogHydrated,
        ...pipelineView,
        setGeneratingSceneKey,
        ttsStatusRef, ttsPlayingSceneRef,
        ...audioFollow,
        ...shellModals,
        openEditModalRef, openEditModalStable,
        ...logDetail
    };
}

export type UseShellDomainResult = ReturnType<typeof useShellDomain>;