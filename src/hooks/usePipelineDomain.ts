/**
 * @module hooks/usePipelineDomain
 * Phase 7 composer: the model/pipeline slice of the app shell.
 *
 * Owns the model catalog (providers, three-role models, catalogs, `callAI`),
 * the relationship-matrix selection, the Directive Agent workspace, the
 * autonomous Editorial Harness panel state, the local embedding model
 * availability and the RAG/graph singletons with their panel state.
 *
 * The image-provider state belongs to the story domain and arrives as a
 * typed slice; the catalog seeds and reads it.
 */

import { useRef } from 'react';
import type { MutableRefObject } from 'react';
import { handOff } from '@/compat/shellBoundary';
import { GraphManager } from '@/domain/lore';
import { VectorStore, type EmbeddingService } from '@/services/rag';
import { usePipelineStore, useUiStore } from '@/stores';
import type { Story } from '@/types';
import { useDirectiveWorkspaceState } from './useDirectiveWorkspaceState';
import { useEditorialHarnessState } from './useEditorialHarnessState';
import { useLocalEmbeddingModel } from './useLocalEmbedding';
import { useModelCatalog } from './useModelCatalog';
import { useRagPanelState } from './usePanelState';
import { useRelationshipMatrix } from './useRelationshipMatrix';
import type { UseStoryDomainResult } from './useStoryDomain';

export interface UsePipelineDomainParams {
    story: Story;
    storyRef: MutableRefObject<Story>;
    /** Image-provider state owned by the story domain; the catalog reads and seeds it. */
    imageState: Pick<UseStoryDomainResult,
        'imageProvider' | 'imageApiKey' | 'geminiImageModelsList' | 'setGeminiImageModelsList' |
        'openRouterImageModelsList' | 'setOpenRouterImageModelsList' | 'setIsFetchingImageModels' |
        'comfyUrl' | 'setComfyStatus' | 'setComfyOptions' | 'setComfyUnet' | 'setComfyClip' |
        'setComfyVae' | 'comfyRefreshId'>;
}

export function usePipelineDomain(params: UsePipelineDomainParams) {
    const { story, storyRef, imageState } = params;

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
        isRebuildingRagRef
    };
}

export type UsePipelineDomainResult = ReturnType<typeof usePipelineDomain>;