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
import { rollbackStoryFromCoord } from '@/domain/lifecycle';
import { formOf, normalizeSequences, storySequenceCount } from '@/domain/story';
import { deleteSceneMemoryVectorsFromCoord } from '@/services/rag';
import { restorePointStore, storyStore } from '@/services/storage';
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
        const currentStory = storyRef.current || story;
        const seqNum = Number(currentStory.sequences?.[sIdx]?.number || sIdx + 1) || sIdx + 1;
        const hasLaterContent =
            Object.entries(currentStory.scenes || {}).some(([k, list]) => {
                const idx = parseInt(k, 10);
                return Number.isFinite(idx) && idx > sIdx && Array.isArray(list) && list.length > 0;
            }) ||
            Object.keys(currentStory.prose || {}).some((k) => {
                const m = /^(\d+)(?:-0)?-\d+$/.exec(k);
                return Boolean(m && parseInt(m[1], 10) > sIdx);
            });

        if ((currentStory.scenes?.[`${sIdx}`]?.length ?? 0) > 0) {
            if (hasLaterContent) {
                requestConfirm({
                    title: `Re-weave Sequence ${seqNum}?`,
                    message: `Sequence ${seqNum} and later sequences already have scenes or prose.\n\n• Re-weave Sequence ${seqNum} Only: steps back to the end of Sequence ${Math.max(0, seqNum - 1)} to rebuild Sequence ${seqNum} in place while keeping later sequences.\n• Rewind From Sequence ${seqNum} Onward: deletes Sequence ${seqNum} and all later scenes/prose/memory so Autopilot can regenerate forward from here.`,
                    confirmLabel: `Re-weave Sequence ${seqNum} Only`,
                    secondaryLabel: `Rewind From Sequence ${seqNum} Onward`,
                    danger: true,
                    onConfirm: () => generateScenes(sIdx),
                    onSecondary: async () => {
                        const live = storyRef.current || story;
                        const cutoffCoord = `${seqNum}.1`;
                        if (live.id) {
                            await restorePointStore.add(
                                live.id,
                                live as Record<string, unknown>,
                                'before',
                                `Before rewinding story from Sequence ${seqNum}`
                            );
                        }
                        const rewound = rollbackStoryFromCoord(
                            live as unknown as Record<string, unknown>,
                            cutoffCoord,
                            { includeScenesFromCoord: true }
                        ) as typeof live;
                        storyRef.current = rewound;
                        setStory(rewound);
                        if (rewound.id) {
                            await deleteSceneMemoryVectorsFromCoord(rewound.id, cutoffCoord).catch(() => {});
                            await storyStore
                                .saveStory(rewound.id, rewound as Record<string, unknown>, {
                                    allowRegression: true
                                })
                                .catch((err) => console.warn('Failed saving rewound story:', err));
                        }
                        generateScenes(sIdx, rewound);
                    }
                });
                return;
            }
            requestConfirm({
                title: `Rerun Scene Weaver for Sequence ${seqNum}?`,
                message: `Rerunning the Scene Weaver will overwrite ALL existing scenes, beats, and drafted prose for Sequence ${seqNum}. This cannot be undone.`,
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