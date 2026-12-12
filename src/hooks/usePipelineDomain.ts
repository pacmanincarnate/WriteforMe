/**
 * @module hooks/usePipelineDomain
 * Phase 7 composer: the model/pipeline slice of the app shell.
 *
 * Owns the model catalog (providers, three-role models, catalogs, `callAI`),
 * the relationship-matrix selection, the Directive Agent workspace with its
 * plan editors, the autonomous Editorial Harness panel state, the local
 * embedding model availability, the RAG/graph singletons with their panel
 * state, the retrieval engine and the embedding-service lifecycle effect.
 *
 * The image-provider state and the story writer belong to the story domain
 * and arrive as typed params; the catalog and plan editors read/write them.
 */

import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { handOff } from '@/compat/shellBoundary';
import { publishAppGlobal } from '@/compat/windowBridge';
import { clearDirectivePlanResults } from '@/domain/story';
import { GraphManager } from '@/domain/lore';
import { EmbeddingService, VectorStore, retrieveLoreContext } from '@/services/rag';
import { usePipelineStore, useUiStore } from '@/stores';
import type { Story } from '@/types';
import { useDirectivePlanEditors } from './useDirectivePlanEditors';
import { useDirectiveWorkspaceState } from './useDirectiveWorkspaceState';
import { useEditorialHarnessState } from './useEditorialHarnessState';
import { useLocalEmbeddingModel } from './useLocalEmbedding';
import { useModelCatalog } from './useModelCatalog';
import { useRagPanelState } from './usePanelState';
import { useRelationshipMatrix } from './useRelationshipMatrix';
import type { UseStoryDomainResult } from './useStoryDomain';

type RetrieveArgs = Parameters<typeof retrieveLoreContext>;

export interface UsePipelineDomainParams {
    story: Story;
    storyRef: MutableRefObject<Story>;
    /** Open-story writer owned by the story domain; the directive plan editors write through it. */
    setStory: UseStoryDomainResult['setStory'];
    /** Image-provider state owned by the story domain; the catalog reads and seeds it. */
    imageState: Pick<UseStoryDomainResult,
        'imageProvider' | 'imageApiKey' | 'geminiImageModelsList' | 'setGeminiImageModelsList' |
        'openRouterImageModelsList' | 'setOpenRouterImageModelsList' | 'setIsFetchingImageModels' |
        'comfyUrl' | 'setComfyStatus' | 'setComfyOptions' | 'setComfyUnet' | 'setComfyClip' |
        'setComfyVae' | 'comfyRefreshId'>;
}

export function usePipelineDomain(params: UsePipelineDomainParams) {
    const { story, storyRef, setStory, imageState } = params;

    const view = useUiStore(s => s.view);
    const showToast = useUiStore(s => s.showToast);
    const matrixView = useUiStore(s => s.matrixView);
    const setMatrixView = useUiStore(s => s.setMatrixView);
    const setCurrentPipelineStep = usePipelineStore(s => s.setCurrentPipelineStep);
    const setPromptLog = usePipelineStore(s => s.setPromptLog);
    const logPipelineDelay = usePipelineStore(s => s.logPipelineDelay);

    const catalog = useModelCatalog({
        view,
        story,
        storyRef,
        setCurrentPipelineStep,
        setPromptLog: handOff(setPromptLog),
        showToast,
        logPipelineDelay,
        imageProvider: imageState.imageProvider,
        imageApiKey: imageState.imageApiKey,
        geminiImageModelsList: imageState.geminiImageModelsList,
        setGeminiImageModelsList: imageState.setGeminiImageModelsList,
        openRouterImageModelsList: imageState.openRouterImageModelsList,
        setOpenRouterImageModelsList: imageState.setOpenRouterImageModelsList,
        setIsFetchingImageModels: imageState.setIsFetchingImageModels,
        comfyUrl: imageState.comfyUrl,
        setComfyStatus: imageState.setComfyStatus,
        setComfyOptions: imageState.setComfyOptions,
        setComfyUnet: imageState.setComfyUnet,
        setComfyClip: imageState.setComfyClip,
        setComfyVae: imageState.setComfyVae,
        comfyRefreshId: imageState.comfyRefreshId
    });

    // Relationship editor selection and grid scroll edges (Phase 7).
    const matrix = useRelationshipMatrix({
        relationships: story.relationships, view, matrixView,
        storyId: story?.id, castCount: story?.cast?.length
    });

    // Directive Agent workspace state (Phase 7).
    const directive = useDirectiveWorkspaceState();

    // Autonomous Editorial Harness (Tier 6.0 Literary CI/CD) panel state (Phase 7).
    const editorial = useEditorialHarnessState();

    const localEmbeddingModel = useLocalEmbeddingModel();

    // RAG & Graph State
    // useRef's initial-value argument is evaluated on EVERY render - useRef(new VectorStore())
    // constructed (and discarded) a fresh instance, including an IndexedDB open, per render.
    const vectorStore = useRef<VectorStore | null>(null);
    if (!vectorStore.current) vectorStore.current = new VectorStore();
    const graphManager = useRef<GraphManager | null>(null);
    if (!graphManager.current) graphManager.current = new GraphManager();
    const embeddingService = useRef<EmbeddingService | null>(null);
    const ragIndexRevision = useRef(0);

    // RAG index status and RAG inspector test query (Phase 7).
    const rag = useRagPanelState();
    const ragStatusRef = useRef(rag.ragStatus);
    ragStatusRef.current = rag.ragStatus;
    const isRebuildingRagRef = useRef(rag.isRebuildingRag);
    isRebuildingRagRef.current = rag.isRebuildingRag;

    const { ragTestQuery, setRagTestLoading, setRagTestResults } = rag;

    // Build Graph on Load/Change
    useEffect(() => {
        if (story.lore) {
            graphManager.current?.buildGraph(story.lore);
        }
    }, [story.lore]);

    // Instantiate/Update Embedding Service
    const { apiKey, openRouterKey, nanoGptKey, koboldUrl, basaltUrl, codexUrl, embeddingProvider } = catalog;
    useEffect(() => {
        let key = "";
        if (embeddingProvider === 'gemini') key = apiKey;
        else if (embeddingProvider === 'openrouter') key = openRouterKey;
        else if (embeddingProvider === 'nanogpt') key = nanoGptKey;
        else if (
            embeddingProvider === 'koboldcpp' ||
            embeddingProvider === 'basalt' ||
            embeddingProvider === 'codex'
        ) {
            key = "";
        }

        embeddingService.current = new EmbeddingService(
            key,
            embeddingProvider,
            koboldUrl,
            codexUrl,
            localEmbeddingModel,
            basaltUrl
        );
    }, [apiKey, openRouterKey, nanoGptKey, koboldUrl, basaltUrl, codexUrl, embeddingProvider, localEmbeddingModel]);

    // RAG Retrieval Engine with BM25 Lexical Fallback & Knowledge Graph Traversal (delegated to src/services/rag)
    const retrieveContext = (query: RetrieveArgs[0], threshold: RetrieveArgs[2] = 0.5, filterFn: RetrieveArgs[3] = null, loreList: RetrieveArgs[4] = null) =>
        retrieveLoreContext(
            query,
            {
                embeddingService: embeddingService.current,
                vectorStore: vectorStore.current,
                graphManager: graphManager.current,
                fallbackLoreList: (story && story.lore) || []
            },
            threshold,
            filterFn,
            loreList
        );
    publishAppGlobal('retrieveContext', retrieveContext);

    // RAG Inspector Handler
    const handleRagTest = async () => {
        if (!ragTestQuery.trim()) return;
        setRagTestLoading(true);
        try {
            // Test retrieval NO FILTER
            const results = await retrieveContext(ragTestQuery, 0.0); // 0.0 threshold to see everything
            setRagTestResults(results);
        } catch (e) {
            alert("RAG Test Failed: " + (e as Error).message);
        } finally {
            setRagTestLoading(false);
        }
    };

    // Manual edits to the directive plan (Phase 6E-3).
    const {
        directivePlan, setDirectivePlan, setExpandedDirectiveActions,
        isPlanningDirective, isExecutingDirective, directivePlanHistory,
        setDirectivePlanHistory, setDirectiveRefinement, setDirectiveExecutionLogs,
        setDirectiveProgress, setDirectiveUndoSnapshot
    } = directive;

    const restorePreviousDirectivePlan = () => {
        if (isPlanningDirective || isExecutingDirective || !directivePlanHistory.length) return;
        const restored = clearDirectivePlanResults(directivePlanHistory[directivePlanHistory.length - 1]);
        setDirectivePlan(restored);
        setExpandedDirectiveActions(restored?.actions?.length === 1 ? { 0: true } : {});
        setDirectivePlanHistory(prev => prev.slice(0, -1));
        setDirectiveRefinement('');
        setDirectiveExecutionLogs([]);
        setDirectiveProgress(0);
        setDirectiveUndoSnapshot(null);
    };

    const {
        handleUpdateActionField,
        handleUpdateActionDetail,
        handleUpdateAppliedEdit,
        handleToggleDirectiveActionSkip,
        handleRemoveDirectiveAction,
        handleAddManualDirectiveAction,
        handleUndoSurgicalEdit
    } = useDirectivePlanEditors({
        story, setStory, directivePlan, setDirectivePlan, setExpandedDirectiveActions,
        isPlanningDirective, isExecutingDirective
    });

    return {
        ...catalog,
        ...matrix,
        ...directive,
        ...editorial,
        ...rag,
        matrixView,
        setMatrixView,
        localEmbeddingModel,
        vectorStore,
        graphManager,
        embeddingService,
        ragIndexRevision,
        ragStatusRef,
        isRebuildingRagRef,
        retrieveContext,
        handleRagTest,
        restorePreviousDirectivePlan,
        handleUpdateActionField,
        handleUpdateActionDetail,
        handleUpdateAppliedEdit,
        handleToggleDirectiveActionSkip,
        handleRemoveDirectiveAction,
        handleAddManualDirectiveAction,
        handleUndoSurgicalEdit
    };
}

export type UsePipelineDomainResult = ReturnType<typeof usePipelineDomain>;