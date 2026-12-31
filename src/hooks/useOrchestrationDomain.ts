/**
 * @module hooks/useOrchestrationDomain
 * Phase 7 composer: the isolated story updater, the runtime-context factory
 * (getPipelineCtx), every thin delegate over @/pipeline, the harness entry
 * points, reset/transfer, RAG re-index and the autopilot loop.
 *
 * The six upstream slices arrive as whole composer results; the moved code
 * keeps its original shape through top-level destructuring.
 */

import { useEffect } from 'react';
import { publishAppGlobal } from '@/compat/windowBridge';
import { refuseChangesAfterStop } from '@/pipeline/stopGuard';
import { handOff, setStoryFor, storyFor, storyRefFor } from '@/compat/shellBoundary';
import { createDefaultStoryTemplate } from '@/domain/lifecycle';
import { applyCascadingNameReplacements, auditEntityNamesAndPlaces, extractCandidatePlaceNames } from '@/domain/slop';
import type { PipelineRuntimeContext } from '@/pipeline';
import {
    distillLore as orchestrateDistillLore,
    retroactivelyInjectClue as orchestrateRetroactivelyInjectClue, generateCharacterProfile as orchestrateGenerateCharacterProfile,
    runAgentWithEscalation as orchestrateRunAgentWithEscalation, initStory as orchestrateInitStory, finishCreation as orchestrateFinishCreation,
    startNextBook as orchestrateStartNextBook, generateStoryArc as orchestrateGenerateStoryArc,
    generateActsAndSequences as orchestrateGenerateActsAndSequences, generateSequences as orchestrateGenerateSequences,
    generateScenes as orchestrateGenerateScenes, fillEmptyScenes as orchestrateFillEmptyScenes,
    handleRunManualSlopClean as orchestrateHandleRunManualSlopClean, rewritePassage as orchestrateRewritePassage,
    buildWorldFromPitch as orchestrateBuildWorldFromPitch, handleCascadeSceneToProse as orchestrateHandleCascadeSceneToProse,
    runAudioDramaVoiceDirectorPass as orchestrateRunAudioDramaVoiceDirectorPass, writeSceneProse as orchestrateWriteSceneProse,
    handleAutoGenerateScene as orchestrateHandleAutoGenerateScene, handleDirectSceneVoices as orchestrateHandleDirectSceneVoices,
    handleFixDirectiveReview as orchestrateHandleFixDirectiveReview, runDirectivePlanner as orchestrateRunDirectivePlanner,
    executeDirectivePlan as orchestrateExecuteDirectivePlan, revertDirectivePlan as orchestrateRevertDirectivePlan, runAutonomousEditorialHarness as orchestrateRunAutonomousEditorialHarness,
    executeSingleHarnessTransaction as orchestrateExecuteSingleHarnessTransaction, revertHarnessTransaction as orchestrateRevertHarnessTransaction,
    revertAllHarnessTransactions as orchestrateRevertAllHarnessTransactions, handleAutopilot as orchestrateHandleAutopilot,
    runContinuousAutopilotStep as orchestrateRunContinuousAutopilotStep, rebuildStorySoFar as orchestrateRebuildStorySoFar
} from '@/pipeline';
import { runPostSceneMemoryUpdate } from '@/pipeline/postSceneCommit';
import { ensureWorldPrimerCompiled } from '@/pipeline/worldPrimerCompiler';
import { syncCanonEmbeddings } from '@/services/rag';
import { storyStore, updateStoryRecordById } from '@/services/storage';
import { useUiStore } from '@/stores';
import type { Story, UnifiedStoryMemory } from '@/types';
import { problemInWords } from '@/utils';
import type { UseAudioDomainResult } from './useAudioDomain';
import { useAutopilotLoop } from './useContinuousAutopilot';
import type { UseGenerationStatusResult } from './useGenerationStatus';
import { useLocalEmbeddingReindex } from './useLocalEmbedding';
import { useSearchReindex } from './useSearchReindex';
import type { UsePipelineDomainResult } from './usePipelineDomain';
import type { UseReaderDomainResult } from './useReaderDomain';
import type { UseShellDomainResult } from './useShellDomain';
import type { UseStoryDomainResult } from './useStoryDomain';
import { useStoryReset } from './useStoryReset';
import { useStoryTransfer } from './useStoryTransfer';

/** Argument list of a pipeline orchestrator after its leading runtime context. */
type CtxArgs<F> = F extends (ctx: PipelineRuntimeContext, ...rest: infer R) => unknown ? R : never;

type ResetStory = Parameters<typeof useStoryReset>[0]['story'];

export interface UseOrchestrationDomainParams {
    storyDomain: UseStoryDomainResult;
    pipelineDomain: UsePipelineDomainResult;
    shellDomain: UseShellDomainResult;
    readerDomain: UseReaderDomainResult;
    audioDomain: UseAudioDomainResult;
    generation: UseGenerationStatusResult;
    /** App-owned handler; it touches the App-scoped lore-file input ref. */
    clearSetupDraft: () => void;
}

export function useOrchestrationDomain(params: UseOrchestrationDomainParams) {
    const showToast = useUiStore(s => s.showToast);
    const requestConfirm = useUiStore(s => s.requestConfirm);

    const { clearSetupDraft } = params;
    const {
        story, storyRef, setStory, activeStoryId, setActiveStoryId,
        initializingStoryIdRef, setInitializingStoryId, skipNextIdbHydrationIdRef,
        isInitialMountRef: isInitialMount, hasHydratedStoryRef: hasHydratedStory,
        storySnapshotsByIdRef, pendingSetupLoreRef, deletedStoryIdsRef,
        refreshLibrary, importingLore, allNarrativeModes, loreImportVersionRef,
        setLoadedImages, setLibraryStories, setLibraryCovers, setPortraitReload, importedLoreText
    } = params.storyDomain;
    const {
        apiProvider, enableReview, enableStylePolish, enableAudioDramaDirectionPass,
        callAI, ragStatusRef, setRagStatus, isRebuildingRagRef, setIsRebuildingRag,
        vectorStore, embeddingService, ragIndexRevision,
        apiKey, openRouterKey, nanoGptKey, anthropicKey, koboldUrl, basaltUrl, codexUrl, claudeUrl, openRouterMaxTokens,
        directiveInput, directivePlan, setDirectivePlan, setDirectivePlanHistory,
        isPlanningDirective, setIsPlanningDirective,
        isExecutingDirective, setIsExecutingDirective,
        setDirectiveUndoSnapshot, setDirectiveRefinement,
        setExpandedDirectiveActions, protectWrittenProse, cascadeSceneChanges,
        editorialScopeSceneId, editorialUseDeepLLM,
        enableEditorialHarnessAutopilot, setIsRunningEditorialHarness,
        getModelSettingsSnapshot, getEffectiveModelConfig, embeddingProvider
    } = params.pipelineDomain;
    const {
        slopConfig, bannedPhrases, enableNarrativeLenses,
        setCurrentPipelineStep, setActivePipelineWork, setGeneratingSceneKey, setGeneratingSceneDraft,
        setPromptLog, isLogHydrated, view, viewRef, setView,
        logPipelineDelay, logPipelineValidation, logPipelineError,
        continuousAutopilotRef, isAutopilotStepRunningRef, prefetchCacheRef, toggleContinuousAutopilot,
        isRunningManualSlopClean, setIsRunningManualSlopClean, setInterventionState,
        selectedSequence, setSelectedSequence, selectedScene, setSelectedScene,
        setSelectedAct, setActiveActTab, dismissToast, setCollapsedActs,
        inputConcept, inputTitle, inputAuthorNote, inputWritingMode,
        inputBookType, inputCustomWords, inputSeriesOpener, inputSeriesTitle,
        inputSerial, inputSerialRotation, inputContentPreset, inputStoryForm, inputStyleSeed
    } = params.shellDomain;
    const {
        loading, setLoading, continuousAutopilot, setContinuousAutopilot,
        isDirectingVoices, setIsDirectingVoices, failedReviewCritiques, setFailedReviewCritiques,
        feedbackLedgerRef, setFeedbackLedger, setWorldPrimer, setLoadingStep
    } = params.generation;
    const { enterReaderMode, setReadingProgress } = params.readerDomain;
    const {
        clearStoryTtsArtifacts, refreshAvailableSceneAudio, playSceneAudio,
        isAudioAutopilotQueuedRef, setIsAudioAutopilotQueued, setIsAudioAutopilotRunning
    } = params.audioDomain;

    // ============================================================================
    // HELPER: ISOLATED STORY STATE UPDATER (SUPPORTS BACKGROUND INITIALIZATION)
    // Updates React state + snapshot when targetStoryId is active, or updates
    // snapshot + IndexedDB directly without clobbering another active story.
    // ============================================================================
    const updateStoryById = (targetStoryId: string, updaterOrPatch: Parameters<PipelineRuntimeContext['updateStoryById']>[1]) => updateStoryRecordById<Story>({
        deletedStoryIds: deletedStoryIdsRef.current,
        getActiveStory: () => storyRef.current,
        setStory,
        snapshots: storySnapshotsByIdRef.current,
        store: storyStore,
        createDefaultStory: (id) => storyFor(handOff(createDefaultStoryTemplate(id)))
    }, targetStoryId, handOff(updaterOrPatch));

    const getPipelineCtx = (): PipelineRuntimeContext => refuseChangesAfterStop({
        getStory: () => storyRef.current || story,
        setStory: setStoryFor(setStory),
        getActiveStoryId: () => storyRef.current?.id || activeStoryId,
        updateStoryById,
        refreshLibrary,
        getModelSettings: () => getModelSettingsSnapshot(),
        getEffectiveModelConfig: (role = 'dev') => getEffectiveModelConfig(role),
        getApiProvider: () => apiProvider,
        getEnableReview: () => enableReview,
        getEnableNarrativeLenses: () => enableNarrativeLenses,
        getEnableStylePolish: () => enableStylePolish,
        getEnableAudioDramaDirectionPass: () => enableAudioDramaDirectionPass,
        getSlopConfig: () => slopConfig,
        getBannedPhrases: () => bannedPhrases,
        getFeedbackLedger: () => feedbackLedgerRef.current || {},
        setFeedbackLedger,
        setFailedReviewCritiques,
        setInterventionState: handOff(setInterventionState),
        setLoading,
        setLoadingStep,
        setCurrentPipelineStep,
        setActivePipelineWork,
        setGeneratingSceneKey,
        setGeneratingSceneDraft,
        setWorldPrimer,
        setRagStatus: (s) => { ragStatusRef.current = s; setRagStatus(s); },
        getRagStatus: () => ragStatusRef.current,
        setIsRebuildingRag: (b) => { isRebuildingRagRef.current = b; setIsRebuildingRag(b); },
        getIsRebuildingRag: () => isRebuildingRagRef.current,
        setView,
        setSelectedSequence,
        setSelectedScene,
        showToast,
        logPipelineValidation,
        logPipelineError,
        getVectorStore: () => vectorStore.current,
        getEmbeddingService: () => embeddingService.current,
        getRagIndexRevision: () => ragIndexRevision.current,
        bumpRagIndexRevision: () => { ragIndexRevision.current += 1; return ragIndexRevision.current; },
        getLoreImportVersion: () => loreImportVersionRef.current,
        callAI: (...args) => callAI(...args),
        auditEntityNamesAndPlaces,
        applyCascadingNameReplacements,
        extractCandidatePlaceNames,
        getSetupDraft: () => ({
            inputConcept,
            inputTitle,
            inputAuthorNote,
            inputWritingMode,
            inputBookType,
            inputCustomWords,
            inputSeriesOpener,
            inputSeriesTitle,
            inputSerial,
            inputSerialRotation, inputContentPreset, inputStoryForm, inputStyleSeed,
            importedLoreText
        }),
        clearSetupDraft,
        getPendingSetupLoreMap: () => pendingSetupLoreRef.current,
        getStorySnapshotsByIdMap: () => storySnapshotsByIdRef.current,
        getInitializingStoryIdRef: () => initializingStoryIdRef,
        setInitializingStoryId,
        getSkipNextIdbHydrationIdRef: () => skipNextIdbHydrationIdRef,
        getIsInitialMountRef: () => isInitialMount,
        getIsLogHydratedRef: () => isLogHydrated,
        getHasHydratedStoryRef: () => hasHydratedStory,
        getImportingLore: () => importingLore,
        setActiveStoryId,
        setPromptLog: handOff(setPromptLog),
        setSelectedAct,
        setActiveActTab,
        getSelectedSequence: () => selectedSequence,
        getView: () => viewRef.current,
        logPipelineDelay,
        getAllNarrativeModes: () => allNarrativeModes,
        getSelectedScene: () => selectedScene,
        getLoading: () => loading,
        getIsRunningManualSlopClean: () => isRunningManualSlopClean,
        setIsRunningManualSlopClean,
        getIsDirectingVoices: () => isDirectingVoices,
        setIsDirectingVoices,
        getFailedReviewCritiques: () => failedReviewCritiques,
        getApiCredentials: () => ({
            apiKey,
            openRouterKey,
            nanoGptKey,
            anthropicKey,
            koboldUrl,
            basaltUrl,
            codexUrl,
            claudeUrl,
            openRouterMaxTokens
        }),
        getDirectiveInput: () => directiveInput,
        getDirectivePlan: () => directivePlan,
        setDirectivePlan,
        setDirectivePlanHistory,
        getIsPlanningDirective: () => isPlanningDirective,
        setIsPlanningDirective,
        getIsExecutingDirective: () => isExecutingDirective,
        setIsExecutingDirective,
        setDirectiveUndoSnapshot,
        setDirectiveRefinement,
        setExpandedDirectiveActions,
        getProtectWrittenProse: () => protectWrittenProse,
        getCascadeSceneChanges: () => cascadeSceneChanges,
        getEditorialScopeSceneId: () => editorialScopeSceneId,
        getEditorialUseDeepLLM: () => editorialUseDeepLLM,
        getEnableEditorialHarnessAutopilot: () => enableEditorialHarnessAutopilot,
        setIsRunningEditorialHarness,
        getContinuousAutopilot: () => continuousAutopilot,
        setContinuousAutopilot,
        getContinuousAutopilotRef: () => continuousAutopilotRef,
        toggleContinuousAutopilot,
        getPrefetchCacheRef: () => prefetchCacheRef,
        requestConfirm
    });

    // ============================================================================
    // HELPER: SCALABLE MAP-REDUCE WORLD BIBLE DISTILLER
    // Handles world bibles of arbitrary length (5k to 500k+ characters)
    // without truncation cliffs, using Fast-Path (<=28k), Sequential Map-Reduce,
    // and Hierarchical Tree-Reduction (>20k briefings).
    // ============================================================================
    const distillLore = (text: CtxArgs<typeof orchestrateDistillLore>[0], options: CtxArgs<typeof orchestrateDistillLore>[1] = {}) => orchestrateDistillLore(getPipelineCtx(), text, options);
    publishAppGlobal('distillLore', distillLore);

    // ============================================================================
    // TIER 6.3: RETROACTIVE STATE INJECTION (RSI) AGENT
    // Associated Prompt: PROMPTS.rsiPrompt
    // ============================================================================

    /**
     * Retroactively Injects a Clue Directive into Preceding Drafted Scene Prose via RSI
     */
    const retroactivelyInjectClue = (secretId: CtxArgs<typeof orchestrateRetroactivelyInjectClue>[0], clueIdx: CtxArgs<typeof orchestrateRetroactivelyInjectClue>[1], currentStory: CtxArgs<typeof orchestrateRetroactivelyInjectClue>[2] = story) => orchestrateRetroactivelyInjectClue(getPipelineCtx(), secretId, clueIdx, currentStory);
    publishAppGlobal('retroactivelyInjectClue', retroactivelyInjectClue);

    const handleFixDirectiveReview = (actionIdx: CtxArgs<typeof orchestrateHandleFixDirectiveReview>[0]) => orchestrateHandleFixDirectiveReview(getPipelineCtx(), actionIdx);
    const handleRunManualSlopClean = (seqIdx: CtxArgs<typeof orchestrateHandleRunManualSlopClean>[0], sceneIdx: CtxArgs<typeof orchestrateHandleRunManualSlopClean>[1], group?: CtxArgs<typeof orchestrateHandleRunManualSlopClean>[2]) => orchestrateHandleRunManualSlopClean(getPipelineCtx(), seqIdx, sceneIdx, group);
    const handleRewritePassage = (request: CtxArgs<typeof orchestrateRewritePassage>[0]) => orchestrateRewritePassage(getPipelineCtx(), request);
    const handleBuildWorld = (request: CtxArgs<typeof orchestrateBuildWorldFromPitch>[0]) => orchestrateBuildWorldFromPitch(getPipelineCtx(), request);
    const executeDirectivePlan = (planActions: CtxArgs<typeof orchestrateExecuteDirectivePlan>[0]) => orchestrateExecuteDirectivePlan(getPipelineCtx(), planActions);
    const revertDirectivePlan = (before: CtxArgs<typeof orchestrateRevertDirectivePlan>[0]) => orchestrateRevertDirectivePlan(getPipelineCtx(), before);

    // ============================================================================
    // TIER 6.1: DIRECTIVE PLANNER AGENT
    // Associated Prompt: PROMPTS.directivePlanner
    // ============================================================================
    const runDirectivePlanner = (refinementRequest: CtxArgs<typeof orchestrateRunDirectivePlanner>[0] = '') => orchestrateRunDirectivePlanner(getPipelineCtx(), refinementRequest);

    // ============================================================================
    // TIER 6.0: AUTONOMOUS EDITORIAL HARNESS & LITERARY CI/CD ORCHESTRATOR
    // Executes Phases 1–5 across any drafted scene or the entire manuscript:
    //   - mode = 'full_pipeline': Runs Phases 1–3 (Review & Plan) + Phases 4–5 (3-Wave Surgical Execution & 4-Gate CI/CD)
    //   - mode = 'review_only': Runs Phases 1–3 only (Diagnostic Review, Tribunal, & 3-Wave Plan compilation)
    //   - mode = 'execute_plan': Executes pending transactions in the compiled 3-Wave Edit Plan through the 4-Gate CI/CD suite
    // ============================================================================
    const runAutonomousEditorialHarness = (opts: CtxArgs<typeof orchestrateRunAutonomousEditorialHarness>[0] = {}) => orchestrateRunAutonomousEditorialHarness(getPipelineCtx(), opts);
    const executeSingleHarnessTransaction = (transactionId: CtxArgs<typeof orchestrateExecuteSingleHarnessTransaction>[0]) => orchestrateExecuteSingleHarnessTransaction(getPipelineCtx(), transactionId);
    const revertHarnessTransaction = (transactionId: CtxArgs<typeof orchestrateRevertHarnessTransaction>[0]) => orchestrateRevertHarnessTransaction(getPipelineCtx(), transactionId);
    const revertAllHarnessTransactions = () => orchestrateRevertAllHarnessTransactions(getPipelineCtx());

    publishAppGlobal('runAutonomousEditorialHarness', runAutonomousEditorialHarness);
    publishAppGlobal('executeSingleHarnessTransaction', executeSingleHarnessTransaction);
    publishAppGlobal('revertHarnessTransaction', revertHarnessTransaction);
    publishAppGlobal('revertAllHarnessTransactions', revertAllHarnessTransactions);

    const runAgentWithEscalation = (params: CtxArgs<typeof orchestrateRunAgentWithEscalation>[0]) => orchestrateRunAgentWithEscalation(getPipelineCtx(), params);

    const initStory = (isAutopilotOrEvent: CtxArgs<typeof orchestrateInitStory>[0] = false, options: CtxArgs<typeof orchestrateInitStory>[1] = {}) => orchestrateInitStory(getPipelineCtx(), isAutopilotOrEvent, options);
    // Book series: creates the next book from the active story and builds its bible.
    const startNextBook = (input: CtxArgs<typeof orchestrateStartNextBook>[0]) => orchestrateStartNextBook(getPipelineCtx(), input);

    // ============================================================================
    // TIER 1.1: STORY ARC PLANNER & TIER 1.2: STORY ARC REVIEWER
    // Associated Prompts: PROMPTS.storyArc, PROMPTS.arcReview
    // ============================================================================
    const finishCreation = () => void orchestrateFinishCreation(getPipelineCtx());
    const generateStoryArc = (currentStory: CtxArgs<typeof orchestrateGenerateStoryArc>[0] = story, isAutopilot: CtxArgs<typeof orchestrateGenerateStoryArc>[1] = false) => orchestrateGenerateStoryArc(getPipelineCtx(), currentStory, isAutopilot);
    const fillEmptyScenes = () => orchestrateFillEmptyScenes(getPipelineCtx());
    const generateActsAndSequences = (currentStory: CtxArgs<typeof orchestrateGenerateActsAndSequences>[0] = story, isAutopilot: CtxArgs<typeof orchestrateGenerateActsAndSequences>[1] = false) => orchestrateGenerateActsAndSequences(getPipelineCtx(), currentStory, isAutopilot);

    const syncStoryCanon = async (targetStory: Story = storyRef.current || story, opts: { clearStory?: boolean; compilePrimer?: boolean; forcePrimerWhenEmpty?: boolean } = {}) => {
        const sid = String(targetStory?.id || '');
        const mem = targetStory?.memory as UnifiedStoryMemory | undefined;
        if (!sid || !mem || mem.version !== 1) return;
        const vec = vectorStore.current;
        const emb = embeddingService.current;
        if (opts.clearStory && vec) await vec.clearStory(sid);
        if (vec && emb?.isConfigured()) {
            setRagStatus('indexing');
            try {
                await syncCanonEmbeddings(sid, mem.canon_entries, mem.entities, emb, vec);
            } finally {
                setRagStatus('idle');
            }
        }
        if (opts.compilePrimer) {
            await ensureWorldPrimerCompiled(getPipelineCtx(), targetStory as never, {
                forceWhenEmpty: opts.forcePrimerWhenEmpty
            });
        }
    };
    const rebuildRagIndex = async () => {
        setIsRebuildingRag(true);
        try {
            await syncStoryCanon(storyRef.current || story, { clearStory: true, compilePrimer: true, forcePrimerWhenEmpty: true });
            showToast('The search covers every fact again', 'success');
        } catch (err) {
            showToast(`The search could not be rebuilt: ${problemInWords(err)}`, 'error');
        } finally {
            setIsRebuildingRag(false);
        }
    };
    useLocalEmbeddingReindex(() => void syncStoryCanon(storyRef.current || story), embeddingProvider === 'llamacpp');
    useSearchReindex(() => syncStoryCanon(storyRef.current || story));

    // Clear per-story ephemeral review/feedback/prefetch caches whenever switching active stories.
    useEffect(() => {
        setFailedReviewCritiques([]);
        setFeedbackLedger({});
        prefetchCacheRef.current?.clear();
    }, [activeStoryId, prefetchCacheRef, setFailedReviewCritiques, setFeedbackLedger]);

    // Stage reset and factory reset (Phase 6E-3).
    const { handleResetStoryStage, handleDeleteStory } = useStoryReset({
        story: storyFor<ResetStory>(story), storyRef: storyRefFor<ResetStory>(storyRef), setStory: setStoryFor<(next: ResetStory) => unknown>(setStory), setActiveStoryId, requestConfirm, showToast,
        clearStoryTtsArtifacts: handOff(clearStoryTtsArtifacts), setContinuousAutopilot, setReadingProgress, prefetchCacheRef,
        setLoadedImages: handOff(setLoadedImages), setFeedbackLedger: handOff(setFeedbackLedger),
        setFailedReviewCritiques,
        bumpRagIndexRevision: () => { ragIndexRevision.current += 1; return ragIndexRevision.current; },
        setSelectedAct, setSelectedSequence, setSelectedScene, setActiveActTab, setCollapsedActs,
        view, viewRef, setView,
        vectorStore, embeddingService,
        refreshLibrary, setLibraryStories, setLibraryCovers, clearSetupDraft
    });
    publishAppGlobal('handleResetStoryStage', handleResetStoryStage);

    // Export (JSON, audio-drama script, EPUB) and file import (Phase 6E-3).
    const { handleExport, handleExportAudioDramaTxt, handleExportEpub, handleExportMarkdown, handleExportPdf, handleImport } = useStoryTransfer({
        story, storyRef, setStory, setActiveStoryId, setLoadedImages, setPortraitReload, setView,
        refreshLibrary, refreshAvailableSceneAudio, showToast, requestConfirm: handOff(requestConfirm),
        dismissToast,
        enterReaderMode, playSceneAudio
    });
    publishAppGlobal('handleImport', handleImport);

    // ============================================================================
    // TIER 0.2: CHARACTER DEVELOPMENT AGENT - ON DEMAND
    // Associated Prompt: PROMPTS.characterDevelopment
    // ============================================================================
    const generateCharacterProfile = (...args: CtxArgs<typeof orchestrateGenerateCharacterProfile>) => orchestrateGenerateCharacterProfile(getPipelineCtx(), ...args);
    const handleCascadeSceneToProse = (seqIdx: CtxArgs<typeof orchestrateHandleCascadeSceneToProse>[0], sceneIdx: CtxArgs<typeof orchestrateHandleCascadeSceneToProse>[1], options: CtxArgs<typeof orchestrateHandleCascadeSceneToProse>[2] = {}) => orchestrateHandleCascadeSceneToProse(getPipelineCtx(), seqIdx, sceneIdx, options);
    publishAppGlobal('handleCascadeSceneToProse', handleCascadeSceneToProse);

    // ============================================================================
    // STORY SO FAR UPDATER
    // ============================================================================
    const rebuildStorySoFar = async (): Promise<void> => {
        await orchestrateRebuildStorySoFar(getPipelineCtx());
    };

    // ============================================================================
    // TIER 3.1 & 3.2: SEQUENCE AGENT (LARGE)
    // Associated Prompts: PROMPTS.sequenceAgent, PROMPTS.sequenceReview
    // ============================================================================
    const generateSequences = (currentStory: CtxArgs<typeof orchestrateGenerateSequences>[0] = story, isAutopilot: CtxArgs<typeof orchestrateGenerateSequences>[1] = false, options?: CtxArgs<typeof orchestrateGenerateSequences>[2]) => orchestrateGenerateSequences(getPipelineCtx(), currentStory, isAutopilot, options);

    const generateScenes = (sequenceIndex: CtxArgs<typeof orchestrateGenerateScenes>[0], currentStory: CtxArgs<typeof orchestrateGenerateScenes>[1] = story, isAutopilot: CtxArgs<typeof orchestrateGenerateScenes>[2] = false, isPrefetch: CtxArgs<typeof orchestrateGenerateScenes>[3] = false) => orchestrateGenerateScenes(getPipelineCtx(), sequenceIndex, currentStory, isAutopilot, isPrefetch);

    const runAudioDramaVoiceDirectorPass = (opts: CtxArgs<typeof orchestrateRunAudioDramaVoiceDirectorPass>[0] = {}) => orchestrateRunAudioDramaVoiceDirectorPass(getPipelineCtx(), opts);

    const writeSceneProse = (...args: CtxArgs<typeof orchestrateWriteSceneProse>) => orchestrateWriteSceneProse(getPipelineCtx(), ...args);

    publishAppGlobal('writeSceneProse', writeSceneProse);
    publishAppGlobal('runAudioDramaVoiceDirectorPass', runAudioDramaVoiceDirectorPass);
    publishAppGlobal('runAgentWithEscalation', runAgentWithEscalation);
    publishAppGlobal('generateStoryArc', generateStoryArc);
    publishAppGlobal('generateActsAndSequences', generateActsAndSequences);
    publishAppGlobal('generateCharacterProfile', generateCharacterProfile);
    publishAppGlobal('generateScenes', generateScenes);

    const handleAutopilot = (options: CtxArgs<typeof orchestrateHandleAutopilot>[0] = {}) => orchestrateHandleAutopilot(getPipelineCtx(), options);

    const runContinuousAutopilotStep = () => orchestrateRunContinuousAutopilotStep(getPipelineCtx());

    publishAppGlobal('runContinuousAutopilotStep', runContinuousAutopilotStep);
    publishAppGlobal('toggleContinuousAutopilot', toggleContinuousAutopilot);
    publishAppGlobal('handleAutopilot', handleAutopilot);

    // Keeps running pipeline steps while Continuous Autopilot is on (Phase 7).
    useAutopilotLoop({
        continuousAutopilot, setContinuousAutopilot, setLoading,
        continuousAutopilotRef, isAutopilotStepRunningRef, prefetchCacheRef,
        apiProvider, koboldUrl, showToast,
        runStep: runContinuousAutopilotStep,
        onRunEnded: (isFinished) => {
            if (!isAudioAutopilotQueuedRef.current) return;
            isAudioAutopilotQueuedRef.current = false;
            setIsAudioAutopilotQueued(false);
            if (isFinished) setIsAudioAutopilotRunning(true);
        }
    });

    const handleAutoGenerateScene = (seqIdx: CtxArgs<typeof orchestrateHandleAutoGenerateScene>[0], sceneIdx: CtxArgs<typeof orchestrateHandleAutoGenerateScene>[1], options: CtxArgs<typeof orchestrateHandleAutoGenerateScene>[2] = {}) => orchestrateHandleAutoGenerateScene(getPipelineCtx(), seqIdx, sceneIdx, options);
    const handleDirectSceneVoices = (seqIdx: CtxArgs<typeof orchestrateHandleDirectSceneVoices>[0] = selectedSequence, sceneIdx: CtxArgs<typeof orchestrateHandleDirectSceneVoices>[1] = selectedScene) => orchestrateHandleDirectSceneVoices(getPipelineCtx(), seqIdx, sceneIdx);
    const handleRearchiveSceneMemory = async (seqIdx: number = selectedSequence ?? 0, sceneIdx: number = selectedScene ?? 0) => {
        const live = storyRef.current || story;
        if (!live?.id) return;
        try {
            const updated = await runPostSceneMemoryUpdate(getPipelineCtx(), live as never, seqIdx, sceneIdx);
            setStory(updated as Story);
            showToast('The memory of this scene is up to date', 'success');
        } catch (err) {
            showToast(`The memory of this scene was not updated: ${problemInWords(err)}`, 'error');
        }
    };

    return {
        distillLore, retroactivelyInjectClue, handleFixDirectiveReview, handleRunManualSlopClean,
        handleRewritePassage, handleBuildWorld, executeDirectivePlan, revertDirectivePlan, runDirectivePlanner,
        runAutonomousEditorialHarness, executeSingleHarnessTransaction, revertHarnessTransaction,
        revertAllHarnessTransactions, runAgentWithEscalation, initStory, finishCreation, startNextBook,
        generateStoryArc, fillEmptyScenes, generateActsAndSequences,
        syncStoryCanon, rebuildRagIndex, handleResetStoryStage,
        handleDeleteStory, handleExport, handleExportAudioDramaTxt, handleExportEpub,
        handleExportMarkdown, handleExportPdf, handleImport, generateCharacterProfile,
        handleCascadeSceneToProse, rebuildStorySoFar, generateSequences, generateScenes,
        runAudioDramaVoiceDirectorPass, writeSceneProse, handleAutopilot, runContinuousAutopilotStep,
        handleAutoGenerateScene, handleDirectSceneVoices, handleRearchiveSceneMemory
    };
}

export type UseOrchestrationDomainResult = ReturnType<typeof useOrchestrationDomain>;