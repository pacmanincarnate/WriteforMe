import React from 'react';
import * as ReactDOMClient from 'react-dom/client';
// Explicit imports for names this file used to pick up from window globals (Phase 7).
import { hydrateAllStoresFromStorage, useUiStore } from '@/stores';
import { STORAGE_KEYS } from '@/config';
import { PROMPTS } from '@/prompts';
import { publishAppGlobal } from '@/compat/windowBridge';
import { handOff, setStoryFor, storyFor } from '@/compat/shellBoundary';
import { formOf, normalizeSequences, storySequenceCount } from '@/domain/story';
import { compileNarrativeStateGraph, createHarnessInspectionTools, runFullManuscriptNlpTelemetry } from '@/domain/editorial';




import {
    diskSettingsVault,
    storyStore,
} from '@/services/storage';

import { useGenerationStatus, useOrchestrationDomain, usePipelineDomain, useReaderDomain, useAudioDomain, useMcpBridge, useShellDomain, useStoryDomain, useStoryHydration } from '@/hooks';
import { ToastNotification, StudioSidebar, StudioHeader } from '@/components';
import { AppModalsHost } from '@/components/modals/AppModalsHost';
import { AppViewRouter } from '@/views/AppViewRouter';

        const { useRef } = React;


        // --- 1. API CONFIGURATION ---
        // API Key is now managed via UI/LocalStorage in the component


        function EllipsisProsef() {
            // Busy flag, autopilot switch and review feedback (Phase 7).
            const generation = useGenerationStatus();
            const {
                loading, setLoading,
                loadingStep, setLoadingStep,
                continuousAutopilot, setContinuousAutopilot,
                feedbackLedger,
                setWorldPrimer
            } = generation;

            // Story-domain composer (Phase 7a): open story, images, library, narrative modes,
            // ignore rules, lore import/browse, outline expansion and epistemic editors.
            const storyDomain = useStoryDomain({
                setLoading, setLoadingStep, setWorldPrimer,
                // Declared further down; read when a lore import runs.
                ingestLoreBatch: (lore, options) => ingestLoreBatch(handOff(lore), options),
                // Declared further down; read when a library story opens in the reader.
                enterReaderMode: () => enterReaderMode()
            });
            const {
                activeStoryId, setActiveStoryId,
                story, setStory, storyRef,
                hasHydratedStoryRef: hasHydratedStory,
                isInitialMountRef: isInitialMount,
                skipNextIdbHydrationIdRef,
                imageProvider,
                geminiImageModelsList, setGeminiImageModelsList,
                openRouterImageModelsList, setOpenRouterImageModelsList,
                setIsFetchingImageModels,
                imageApiKey,
                comfyUrl,
                setComfyUnet,
                setComfyClip,
                setComfyVae,
                setComfyStatus,
                setComfyOptions,
                comfyRefreshId,
                refreshLibrary,
                discardImportedLore,
                callAIRef, llmKeysRef, getLlmKeys,
            } = storyDomain;

            // Load the active story at startup and on story switches; remember the active id (Phase 6E-3).
            useStoryHydration({
                activeStoryId, setActiveStoryId, setStory: setStoryFor(setStory),
                isInitialMountRef: isInitialMount,
                hasHydratedStoryRef: hasHydratedStory,
                skipNextIdbHydrationIdRef,
                // Declared further down; read when the load runs.
                getLateDeps: () => ({ setWorldPrimer, vectorStore, embeddingService, ingestLoreBatch: handOff(ingestLoreBatch), refreshLibrary, setView, view })
            });

            // Pipeline-domain composer (Phase 7a): model catalog, relationship matrix,
            // Directive workspace, Editorial Harness, local embedding model and RAG/graph state.
            const pipelineDomain = usePipelineDomain({
                story, storyRef, setStory,
                imageState: {
                    imageProvider, imageApiKey, geminiImageModelsList, setGeminiImageModelsList,
                    openRouterImageModelsList, setOpenRouterImageModelsList, setIsFetchingImageModels,
                    comfyUrl, setComfyStatus, setComfyOptions, setComfyUnet, setComfyClip, setComfyVae,
                    comfyRefreshId
                }
            });
            const {
                apiProvider, setApiProvider,
                apiKey, setApiKey,
                geminiModel, setGeminiModel,
                openRouterKey, setOpenRouterKey,
                openRouterModel, setOpenRouterModel,
                nanoGptKey, setNanoGptKey,
                nanoGptModel, setNanoGptModel,
                anthropicKey, setAnthropicKey,
                anthropicModel, setAnthropicModel,
                koboldUrl, setKoboldUrl,
                koboldModel, setKoboldModel,
                codexUrl, setCodexUrl,
                codexModel, setCodexModel,
                claudeUrl, setClaudeUrl,
                claudeModel, setClaudeModel,
                devProvider, setDevProvider,
                devModel, setDevModel,
                reviewProvider, setReviewProvider,
                reviewModel, setReviewModel,
                proseProvider, setProseProvider,
                proseModel, setProseModel,
                getDefaultModelForProvider,
                callAI,
                isRunningEditorialHarness,
                editorialHarnessProgress,
                enableEditorialHarnessAutopilot,
                editorialToolName,
                editorialToolArgs,
                setEditorialToolOutput,
                vectorStore, embeddingService,
            } = pipelineDomain;
            callAIRef.current = callAI;
            llmKeysRef.current = { apiKey, openRouterKey };

            // Shell-domain composer (Phase 7a): UI/pipeline/settings store reads, app updates,
            // slop config, scene workspace, disclosures, outline collapse, autopilot bookkeeping,
            // setup draft, prompt-log hydration, pipeline view state, audio-follow state,
            // shared tts refs and the shell modals.
            const shellDomain = useShellDomain({
                story, activeStoryId,
                modelConfig: { reviewModel, proseModel, reviewProvider, proseProvider },
                generation: { loading, setLoading, continuousAutopilot, setContinuousAutopilot }
            });
            const {
                requestConfirm,
                toast, actionToasts, showToast, dismissToast,
                updateInfo,
                openModal: openUpdateModal,
                isChecking: isCheckingUpdates,
                hasAvailableUpdate,
                checkForUpdates,
                selectedSequence, setSelectedSequence, selectedScene, setSelectedScene,
                promptLog,
                view, setView, viewRef,
                bannedPhrases,
                slopConfig,
                theme, toggleTheme,
                isSidebarOpen, setIsSidebarOpen, isSidebarCollapsed, setIsSidebarCollapsed,
                collapsedActs,
                toggleAct,
                toggleContinuousAutopilot,
                inputTitle, setInputTitle,
                inputConcept, setInputConcept,
                setInputAuthorNote,
                inputWritingMode, setInputWritingMode,
                resetSetupDraftFields,
                setPipelineDisplayMode,
                activePipelineWork, setActivePipelineWork,
                audioAutopilotProgress, setAudioAutopilotProgress,
                ttsStatusRef, ttsPlayingSceneRef,
                setIsFollowingAudio, isFollowingAudioRef,
                setReturnToAudioNonce,
                openEditModalStable,
            } = shellDomain;

            const loreInputRef = useRef<HTMLInputElement>(null);
            const coverUploadInputRef = useRef<HTMLInputElement>(null);


            // Reader-domain composer (Phase 7a): useReaderController + scenesByAct lookup.
            const readerDomain = useReaderDomain({
                story, activeStoryId, theme,
                ttsStatusRef, ttsPlayingSceneRef,
                setIsFollowingAudio, isFollowingAudioRef, setReturnToAudioNonce
            });
            const {
                readerSettings, readerSettingsRef, updateReaderSetting,
                visibleScrollSceneRef,
                flatStoryScenesRef,
                jumpToReaderScene,
                enterReaderMode,
            } = readerDomain;

            // Audio-domain composer (Phase 7a): voice management, offline audio production,
            // live TTS playback, tts bridge refs, progress-sync effects and progress memos.
            const audioDomain = useAudioDomain({
                story, storyRef, setStory,
                getLlmKeys,
                setLoading, setLoadingStep,
                continuousAutopilot, loading,
                activeStoryId,
                openEditModalStable, viewRef,
                audioAutopilotProgress, setAudioAutopilotProgress,
                setActivePipelineWork, setPipelineDisplayMode,
                enableEditorialHarnessAutopilot, isRunningEditorialHarness, editorialHarnessProgress,
                ttsStatusRef, ttsPlayingSceneRef,
                setIsFollowingAudio, isFollowingAudioRef,
                readerSettings, readerSettingsRef, updateReaderSetting,
                flatStoryScenesRef, visibleScrollSceneRef,
                jumpToReaderScene, enterReaderMode
            });
            const {
                getSceneProseText,
                getSceneAudioStatus, storyAudioSummary,
                isAudioAutopilotRunning,
                isAudioAutopilotQueued,
                handleToggleAudioAutopilot,
                ttsIsMiniPlayerVisible,
                novelProgress, audioProgress
            } = audioDomain;


            const clearImportedLore = () => {
                // Ignore pending reads if the user clears the files or starts another story.
                discardImportedLore();
                setWorldPrimer(null);
                if (loreInputRef.current) loreInputRef.current.value = '';
            };

            const clearSetupDraft = () => {
                resetSetupDraftFields();
                // Clear imported lore files without wiping the newly created story's active worldPrimer
                discardImportedLore();
                if (loreInputRef.current) loreInputRef.current.value = '';
                try {
                    localStorage.removeItem(STORAGE_KEYS.draftLoreFiles);
                } catch {
                    // Storage unavailable; nothing to remove.
                }
            };

            // ============================================================================
            // Orchestration composer (Phase 7a): the runtime-context factory, every
            // @/pipeline delegate, harness entry points, reset/transfer, weaving
            // requests and the continuous-autopilot loop.
            // ============================================================================
            const orchestrationDomain = useOrchestrationDomain({
                storyDomain, pipelineDomain, shellDomain, readerDomain, audioDomain, generation,
                clearSetupDraft
            });
            const {
                initStory, generateStoryArc,
                generateActsAndSequences, ingestLoreBatch,
                generateSequences,
                generateScenes, writeSceneProse,
                handleAutopilot, runContinuousAutopilotStep,
            } = orchestrationDomain;


            const handleRunHarnessInspectorTool = () => {
                const currentStory = storyRef.current || story;
                const harness = (currentStory.editorial_harness || {}) as Partial<{
                    fullTelemetry: ReturnType<typeof runFullManuscriptNlpTelemetry>;
                    nsg: ReturnType<typeof compileNarrativeStateGraph>;
                    layer0Map: Parameters<typeof createHarnessInspectionTools>[3];
                }>;
                const fullTelemetry = harness.fullTelemetry || runFullManuscriptNlpTelemetry(storyFor(currentStory), bannedPhrases, slopConfig);
                const nsg = harness.nsg || compileNarrativeStateGraph(storyFor(currentStory), fullTelemetry);
                const layer0Map = harness.layer0Map || {};
                const tools = createHarnessInspectionTools(storyFor(currentStory), nsg, fullTelemetry, layer0Map);
                const fn = (tools as Record<string, ((args: unknown) => unknown) | undefined>)[editorialToolName];
                if (typeof fn !== 'function') {
                    setEditorialToolOutput({ error: `Unknown tool: ${editorialToolName}` });
                    return;
                }
                const result = fn(editorialToolArgs);
                setEditorialToolOutput(result);
            };

            const requestSequenceWeaving = () => {
                if (!story.acts || story.acts.length === 0) {
                    generateActsAndSequences();
                    return;
                }
                if (story.sequences && story.sequences.length > 0 && story.sequences.length < storySequenceCount(story)) {
                    const padded = normalizeSequences(story.sequences, formOf(story));
                    const updated = { ...story, sequences: padded };
                    setStory(updated);
                    storyRef.current = updated;
                    if (updated.id) {
                        storyStore.saveStory(updated.id, updated).catch(err => console.warn("Failed saving padded sequences:", err));
                    }
                    showToast("Restored all sequences without overwriting existing scenes!", "success");
                    return;
                }
                if (story.sequences && story.sequences.length >= storySequenceCount(story)) {
                    requestConfirm({
                        title: "Rerun Sequence Weaver?",
                        message: "Rerunning the Sequence Weaver will overwrite ALL sequences and subsequent scenes/beats. This cannot be undone.",
                        confirmLabel: "Rerun Weaver",
                        danger: true,
                        onConfirm: () => generateSequences()
                    });
                    return;
                }
                generateSequences();
            };

            const requestSceneWeaving = (seqIdx?: unknown) => {
                const sIdx = typeof seqIdx === 'number' ? seqIdx : (selectedSequence !== null ? selectedSequence : 0);
                if ((story.scenes?.[`${sIdx}`]?.length ?? 0) > 0) {
                    requestConfirm({
                        title: `Rerun Scene Weaver for Sequence ${sIdx + 1}?`,
                        message: `Rerunning the Scene Weaver will overwrite ALL existing scenes, beats, and drafted prose for Sequence ${sIdx + 1}. This cannot be undone.`,
                        confirmLabel: "Rerun Weaver",
                        danger: true,
                        onConfirm: () => generateScenes(sIdx)
                    });
                    return;
                }
                generateScenes(sIdx);
            };

            publishAppGlobal('PROMPTS', PROMPTS);
            publishAppGlobal('callAI', callAI);


            // ─────────────────────────────────────────────────────────────────────────────
            // Antigravity MCP Live Bridge
            // Connects to local MCP WebSocket relay on port 3002 (or custom port).
            // Enables bi-directional communication, state queries, model configuration,
            // new story initialization, and pipeline control from Antigravity.
            // ─────────────────────────────────────────────────────────────────────────────

            const mcpBridge = useMcpBridge({
                state: {
                    story: storyFor(story),
                    activeStoryId,
                    apiProvider,
                    devProvider,
                    devModel,
                    reviewProvider,
                    reviewModel,
                    proseProvider,
                    proseModel,
                    geminiModel,
                    openRouterModel,
                    nanoGptModel,
                    anthropicModel,
                    koboldModel,
                    codexModel,
                    claudeModel,
                    apiKey,
                    openRouterKey,
                    nanoGptKey,
                    anthropicKey,
                    koboldUrl,
                    codexUrl,
                    claudeUrl,
                    loading,
                    loadingStep,
                    continuousAutopilot,
                    view,
                    inputTitle,
                    inputConcept,
                    inputWritingMode,
                    promptLog,
                    feedbackLedger
                },
                actions: {
                    setApiProvider,
                    setDevProvider,
                    setDevModel,
                    setReviewProvider,
                    setReviewModel,
                    setProseProvider,
                    setProseModel,
                    setGeminiModel,
                    setOpenRouterModel,
                    setNanoGptModel,
                    setAnthropicModel,
                    setKoboldModel,
                    setCodexModel,
                    setClaudeModel,
                    setApiKey,
                    setOpenRouterKey,
                    setNanoGptKey,
                    setAnthropicKey,
                    setKoboldUrl,
                    setCodexUrl,
                    setClaudeUrl,
                    setInputTitle,
                    setInputConcept,
                    setInputAuthorNote,
                    setInputWritingMode: handOff(setInputWritingMode),
                    setActiveStoryId,
                    setStory: setStoryFor(setStory),
                    setView,
                    clearImportedLore,
                    showToast,
                    getDefaultModelForProvider,
                    initStory,
                    runContinuousAutopilotStep,
                    toggleContinuousAutopilot,
                    generateStoryArc,
                    generateActsAndSequences,
                    generateSequences,
                    generateScenes,
                    writeSceneProse
                },
                storyStore: handOff(storyStore)
            });
            const {
                isMcpConnected,
            } = mcpBridge;


            return (
                <div className={`flex h-screen overflow-hidden font-sans bg-void ${theme === 'dark' ? 'text-ink' : 'text-ink-900'}`}>
                    <StudioSidebar
                        view={view}
                        setView={setView}
                        story={story}
                        selectedSequence={selectedSequence}
                        setSelectedSequence={setSelectedSequence}
                        selectedScene={selectedScene}
                        setSelectedScene={setSelectedScene}
                        isSidebarOpen={isSidebarOpen}
                        setIsSidebarOpen={setIsSidebarOpen}
                        isSidebarCollapsed={isSidebarCollapsed}
                        setIsSidebarCollapsed={setIsSidebarCollapsed}
                        collapsedActs={collapsedActs}
                        toggleAct={toggleAct}
                        loading={loading}
                        continuousAutopilot={continuousAutopilot}
                        isAudioAutopilotRunning={isAudioAutopilotRunning}
                        isAudioAutopilotQueued={isAudioAutopilotQueued} storyAudioSummary={storyAudioSummary}
                        refreshLibrary={refreshLibrary}
                        handleAutopilot={handleAutopilot} handleToggleAudioAutopilot={handleToggleAudioAutopilot}
                        enterReaderMode={enterReaderMode}
                        getSceneProseText={getSceneProseText}
                        getSceneAudioStatus={handOff(getSceneAudioStatus)}
                        hasAvailableUpdate={hasAvailableUpdate}
                        availableUpdateVersion={updateInfo?.latestVersion ?? null}
                        isCheckingUpdates={isCheckingUpdates}
                        onCheckForUpdates={() => { void checkForUpdates({ manual: true }); }}
                        onOpenUpdateModal={openUpdateModal}
                    />

                    {/* MAIN CONTENT WORKSPACE */}
                    <div className={`studio-main-workspace flex-1 flex flex-col h-full relative w-full min-w-0 max-w-full transition-all duration-300 ${view === 'reader' ? 'md:ml-0' : isSidebarCollapsed ? 'md:ml-16' : 'md:ml-72'} bg-void`}>
                        <StudioHeader
                            view={view}
                            setView={setView}
                            story={story}
                            theme={theme}
                            toggleTheme={toggleTheme}
                            setIsSidebarOpen={setIsSidebarOpen}
                            refreshLibrary={refreshLibrary}
                            loading={loading}
                            loadingStep={loadingStep}
                            continuousAutopilot={continuousAutopilot}
                            setContinuousAutopilot={setContinuousAutopilot}
                            handleAutopilot={handleAutopilot}
                            isAudioAutopilotRunning={isAudioAutopilotRunning}
                            isMcpConnected={isMcpConnected}
                            activePipelineWork={handOff(activePipelineWork)}
                            novelProgress={novelProgress}
                            audioAutopilotProgress={handOff(audioAutopilotProgress)}
                            audioProgress={audioProgress}
                            setPipelineDisplayMode={setPipelineDisplayMode}
                        />

                    <AppViewRouter
                        storyDomain={storyDomain}
                        pipelineDomain={pipelineDomain}
                        shellDomain={shellDomain}
                        readerDomain={readerDomain}
                        audioDomain={audioDomain}
                        orchestrationDomain={orchestrationDomain}
                        generation={generation}
                        mcpBridge={mcpBridge}
                        coverUploadInputRef={coverUploadInputRef}
                        clearImportedLore={clearImportedLore}
                        handleRunHarnessInspectorTool={handleRunHarnessInspectorTool}
                        loreInputRef={loreInputRef}
                        requestSceneWeaving={requestSceneWeaving}
                        requestSequenceWeaving={requestSequenceWeaving}
                    />
                        {/* TOAST NOTIFICATION */}
                        <ToastNotification toast={handOff(toast)} actionToasts={view === 'reader' ? [] : actionToasts} onOpenAction={useUiStore.getState().openActionToast} onDismissAction={useUiStore.getState().dismissActionToast} theme={theme} position={view === 'reader' && ttsIsMiniPlayerVisible && !toast?.bookCard ? 'top' : 'bottom'} onDismiss={dismissToast} />
                    </div >
                    <AppModalsHost
                        shellDomain={shellDomain}
                        storyDomain={storyDomain}
                        generation={generation}
                    />
                </div>
            );
        }

        (async () => {
            try {
                await diskSettingsVault.hydrateBeforeMount();
            } catch (err) {
                console.warn('[DiskSettingsVault] Pre-mount hydration failed:', err);
            }
            if (typeof hydrateAllStoresFromStorage === 'function') {
                hydrateAllStoresFromStorage();
            }
            const container = document.getElementById('root');
            if (!container) throw new Error('EllipsisProse: #root element is missing from index.html');
            // Kept on window so a hot reload reuses the root instead of mounting a second one.
            const host = window as Window & { reactRoot?: ReactDOMClient.Root };
            if (!host.reactRoot) {
                host.reactRoot = ReactDOMClient.createRoot(container);
            }
            host.reactRoot.render(<EllipsisProsef />);
        })();
