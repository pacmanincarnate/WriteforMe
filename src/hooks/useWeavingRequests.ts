/**
 * @module hooks/useWeavingRequests
 * Phase 7b: the weaving + harness-inspector entry points, lifted verbatim out
 * of src/App.tsx. Documented 7a residue: these closures bind story state to
 * the weavers and the inspector tool catalog, so they stay App-side plumbing —
 * but out of the shell file. No store reads and no global publishes (the
 * window contract stays discoverable in App.tsx + the other hook files).
 */

import { storyFor } from '@/compat/shellBoundary';
import { compileNarrativeStateGraph, createHarnessInspectionTools, runFullManuscriptNlpTelemetry } from '@/domain/editorial';
import { formOf, normalizeSequences, storySequenceCount } from '@/domain/story';
import { storyStore } from '@/services/storage';
import type { UseOrchestrationDomainResult } from './useOrchestrationDomain';
import type { UsePipelineDomainResult } from './usePipelineDomain';
import type { UseShellDomainResult } from './useShellDomain';
import type { UseStoryDomainResult } from './useStoryDomain';

export interface UseWeavingRequestsParams {
    storyDomain: UseStoryDomainResult;
    pipelineDomain: UsePipelineDomainResult;
    shellDomain: UseShellDomainResult;
    orchestrationDomain: UseOrchestrationDomainResult;
}

export function useWeavingRequests(params: UseWeavingRequestsParams) {
    const { story, setStory, storyRef } = params.storyDomain;
    const { bannedPhrases, requestConfirm, selectedSequence, showToast, slopConfig } = params.shellDomain;
    const { editorialToolArgs, editorialToolName, setEditorialToolOutput } = params.pipelineDomain;
    const { generateActsAndSequences, generateScenes, generateSequences } = params.orchestrationDomain;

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

    return { handleRunHarnessInspectorTool, requestSceneWeaving, requestSequenceWeaving };
}