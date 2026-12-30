/**
 * @module pipeline/storySoFarCompression
 * Telescoping Pyramid compression primitives: drafted-scene delta backfill plus the
 * Sequence and Act Compressor Agent passes that summarize completed story levels.
 */

import {
    buildFallbackSceneDelta,
    ensureStoryMemory,
    extractProseText,
    formatStoryRegisterXml,
    resolveSequenceParentAct,
    sanitizeScenePlotDelta
} from '@/domain/continuity';
import { formatSeriesThreadStatus } from '@/domain/series';
import { formOf, parseActNumber } from '@/domain/story';
import { PROMPTS } from '@/prompts';
import type { Story, StoryMemory } from '@/types';
import { countWords, decodeXmlEntities, extractTag } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { runAgentWithEscalation } from './escalation';
export function getScenesListForSeq(story: PipelineStory, seqIdx: number): Record<string, unknown>[] {
    const scenesMap = asRecord(story?.scenes);
    const raw =
        scenesMap[`${seqIdx}`] ||
        scenesMap[`${seqIdx}-0`] ||
        scenesMap[`0-${seqIdx}`];
    return asArray<Record<string, unknown>>(raw);
}

function formatThreadsXml(story: PipelineStory): string {
    const threads = asArray<Record<string, unknown>>(story?.threads);
    if (threads.length === 0) return 'None explicitly defined.';
    return threads
        .map((t) => `- [${asString(t.id || t.thread_id) || 'T'}] ${asString(t.name)}: ${asString(t.description)}`)
        .join('\n');
}

/**
 * Ensures every scene with drafted prose in `story.prose` has a corresponding causal scene delta
 * inside `memory.scenes`. Preserves existing Archivist synopses and falls back to `scene.summary`
 * or deterministic blueprint summaries for legacy/unindexed scenes.
 */
export function backfillDraftedSceneDeltas(
    story: PipelineStory,
    memoryInput: unknown
): StoryMemory {
    let memory = ensureStoryMemory(memoryInput);
    const sequences = asArray<Record<string, unknown>>(story?.sequences);
    const proseMap = asRecord(story?.prose);
    const scenesMap = asRecord(story?.scenes);

    const seqIndices = new Set<number>();
    sequences.forEach((_, idx) => seqIndices.add(idx));
    Object.keys(scenesMap).forEach((k) => {
        const parsed = parseInt(k, 10);
        if (Number.isFinite(parsed) && parsed >= 0) seqIndices.add(parsed);
    });

    for (const seqIdx of Array.from(seqIndices).sort((a, b) => a - b)) {
        const seqObj = sequences[seqIdx];
        const parentAct = resolveSequenceParentAct(seqObj, seqIdx, formOf(story));
        const seqScenes = getScenesListForSeq(story, seqIdx);

        seqScenes.forEach((sc, sceneIdx) => {
            const key = `${seqIdx}-${sceneIdx}`;
            const proseEntry = proseMap[key] || proseMap[`${seqIdx}-0-${sceneIdx}`];
            const proseText = extractProseText(proseEntry);
            if (!proseText) return;
            if (memory.scenes[key]?.synopsis) return;

            const sceneNumber =
                asString(sc.number) || `${Number(seqObj?.number || seqIdx + 1)}.${sceneIdx + 1}`;
            const sceneSummary = sanitizeScenePlotDelta(asString(sc.summary));
            const synopsis =
                sceneSummary.length >= 25
                    ? sceneSummary
                    : buildFallbackSceneDelta(sc, seqIdx, sceneIdx, proseText);

            memory = {
                ...memory,
                scenes: {
                    ...memory.scenes,
                    [key]: {
                        key,
                        seqIdx,
                        sceneIdx,
                        sceneNumber,
                        title: asString(sc.title) || `Scene ${sceneNumber}`,
                        synopsis,
                        updatedAt: Date.now()
                    }
                }
            };
            // Ensure parentAct is referenced deterministically if needed later
            void parentAct;
        });
    }

    return memory;
}

/**
 * Compresses all drafted scene deltas of a completed sequence into a ~110–160 word narrative summary.
 */
export async function compressCompletedSequence(
    ctx: PipelineRuntimeContext,
    currentStory: PipelineStory,
    sequenceIndex: number,
    isAutopilot = false
): Promise<string | null> {
    const sequences = asArray<Record<string, unknown>>(currentStory?.sequences);
    const seqObj = sequences[sequenceIndex] || { number: sequenceIndex + 1 };
    const seqNumber = Number(seqObj.number) || sequenceIndex + 1;
    const seqTitle = asString(seqObj.title) || `Sequence ${seqNumber}`;
    const parentAct = resolveSequenceParentAct(seqObj, sequenceIndex, formOf(currentStory));

    const memory = backfillDraftedSceneDeltas(currentStory, currentStory.story_memory);
    const seqScenes = getScenesListForSeq(currentStory, sequenceIndex);
    const sceneEventLines = seqScenes
        .map((sc, sIdx) => {
            const key = `${sequenceIndex}-${sIdx}`;
            const entry = memory.scenes[key];
            if (!entry?.synopsis) return null;
            return `- Scene ${entry.sceneNumber || `${seqNumber}.${sIdx + 1}`} (${entry.title || asString(sc.title)}): ${entry.synopsis}`;
        })
        .filter((line): line is string => Boolean(line));

    if (sceneEventLines.length === 0) return null;

    ctx.setLoadingStep?.(`Summing up Sequence ${seqNumber}`);

    const threadsAdvanced = asArray(seqObj.threads_advanced)
        .map((t) => (typeof t === 'string' ? t : asString(asOptionalRecord(t)?.id || t)))
        .filter(Boolean)
        .join(', ');

    const storyRegisterXml = formatStoryRegisterXml(currentStory);
    const promptBody = `
<concept>${asString(currentStory.concept)}</concept>
${storyRegisterXml ? `\n${storyRegisterXml}\n` : ''}
<narrative_threads>
${formatThreadsXml(currentStory)}
</narrative_threads>

<sequence_metadata>
- Sequence: ${seqNumber} (Parent Act: ${parentAct}) — "${seqTitle}"
- Structural Function: ${asString(seqObj.sequence_function || seqObj.function) || 'Dramatic Sequence'}
- Dramatic Question: ${asString(seqObj.dramatic_question || seqObj.tactical_question) || 'Unspecified'}
- Sequence Objective: ${asString(seqObj.sequence_objective || seqObj.description) || 'Unspecified'}
- Threads Advanced: ${threadsAdvanced || 'See narrative threads'}
- Planned Ending Hook: ${asString(seqObj.ending_hook || seqObj.sequence_climax) || 'Direct continuation'}
</sequence_metadata>

<sequence_scene_events>
${sceneEventLines.join('\n')}
</sequence_scene_events>
${formatSeriesThreadStatus(currentStory as Partial<Story>).trimEnd()}

<output_format_description>
FORMATTING DIRECTIVE: Return strictly as XML tags. Do not use markdown code blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

Output Schema:
<response>
  <compressed_sequence_summary>A concise 110-160 word narrative summary synthesizing how this sequence's dramatic question, active plot threads, and character dynamics progressed across its drafted scenes and propelled the story into the next sequence.</compressed_sequence_summary>
</response>
</output_format_description>
`;

    try {
        const res = await runAgentWithEscalation<{ summary: string }>(ctx, {
            tierName: 'Sequence Compressor Agent',
            isAutopilot,
            generatorPromptFn: () => promptBody,
            systemPrompt: PROMPTS.sequenceCompressorAgent,
            parserFn: (raw) => {
                if (!raw) return { summary: '' };
                const rawStr = String(raw);
                const tagged =
                    extractTag(rawStr, 'compressed_sequence_summary') ||
                    extractTag(rawStr, 'compressed_summary') ||
                    extractTag(rawStr, 'story_so_far');
                const cleaned = sanitizeScenePlotDelta(
                    decodeXmlEntities(tagged || rawStr)
                );
                return { summary: cleaned };
            },
            validateFn: (data) => {
                if (!data.summary || data.summary.length < 25) {
                    return {
                        valid: false,
                        errors: ['Compressed sequence summary is too short or missing.']
                    };
                }
                if (countWords(data.summary) > 350) {
                    return {
                        valid: false,
                        errors: ['Compressed sequence summary exceeded 350-word ceiling; tighten to 110-160 words.']
                    };
                }
                return { valid: true };
            },
            modelSize: 'review',
            spawningContext: `Sequence ${seqNumber} Compression`
        });

        return res?.parsedData?.summary || null;
    } catch (err) {
        console.warn(`[compressCompletedSequence] Failed compressing Sequence ${seqNumber}:`, err);
        return null;
    }
}

/**
 * Compresses all sequence summaries of a completed Act into a ~180–250 word macro-act summary.
 */
export async function compressCompletedAct(
    ctx: PipelineRuntimeContext,
    currentStory: PipelineStory,
    actNumber: number,
    isAutopilot = false
): Promise<string | null> {
    const acts = asArray<Record<string, unknown>>(currentStory?.acts);
    const actObj =
        acts.find((a, idx) => parseActNumber(a?.number != null ? a.number : idx + 1, idx + 1) === actNumber) ||
        null;
    const actTitle = asString(actObj?.title) || `Act ${actNumber}`;
    const actMandate = asString(actObj?.act_mandate || actObj?.description) || 'Macro Act Progression';

    const memory = ensureStoryMemory(currentStory.story_memory);
    const sequences = asArray<Record<string, unknown>>(currentStory?.sequences);
    const actSeqSummaries: string[] = [];

    sequences.forEach((seq, seqIdx) => {
        if (resolveSequenceParentAct(seq, seqIdx, formOf(currentStory)) !== actNumber) return;
        const seqSummary = memory.sequences[String(seqIdx)];
        if (seqSummary?.summary) {
            const seqNum = Number(seq?.number) || seqSummary.seqNumber || seqIdx + 1;
            const seqTitle = asString(seq?.title) || seqSummary.title || `Sequence ${seqNum}`;
            actSeqSummaries.push(`[Sequence ${seqNum} — ${seqTitle}]:\n${seqSummary.summary}`);
        }
    });

    if (actSeqSummaries.length === 0) return null;

    ctx.setLoadingStep?.(`Summing up Act ${actNumber}`);

    const storyRegisterXml = formatStoryRegisterXml(currentStory);
    const promptBody = `
<concept>${asString(currentStory.concept)}</concept>
${storyRegisterXml ? `\n${storyRegisterXml}\n` : ''}
<core_thematic_argument>${asString(currentStory.core_thematic_argument)}</core_thematic_argument>

<act_mandate>
Act ${actNumber}: ${actTitle}
${actMandate}
</act_mandate>

<narrative_threads>
${formatThreadsXml(currentStory)}
</narrative_threads>

<completed_act_sequences>
${actSeqSummaries.join('\n\n')}
</completed_act_sequences>
${formatSeriesThreadStatus(currentStory as Partial<Story>).trimEnd()}

<output_format_description>
FORMATTING DIRECTIVE: Return strictly as XML tags. Do not use markdown code blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

Output Schema:
<response>
  <compressed_summary>A concise 180-250 word act summary capturing major plot turns, A/B/C narrative thread progressions and intersections, character arc shifts, and unresolved dramatic tensions entering the next act.</compressed_summary>
</response>
</output_format_description>
`;

    try {
        const res = await runAgentWithEscalation<{ summary: string }>(ctx, {
            tierName: 'Act Compressor Agent',
            isAutopilot,
            generatorPromptFn: () => promptBody,
            systemPrompt: PROMPTS.actCompressorAgent,
            parserFn: (raw) => {
                if (!raw) return { summary: '' };
                const rawStr = String(raw);
                const tagged =
                    extractTag(rawStr, 'compressed_summary') ||
                    extractTag(rawStr, 'story_so_far');
                const cleaned = sanitizeScenePlotDelta(
                    decodeXmlEntities(tagged || rawStr)
                );
                return { summary: cleaned };
            },
            validateFn: (data) => {
                if (!data.summary || data.summary.length < 25) {
                    return {
                        valid: false,
                        errors: ['Act compressed summary is too short or missing.']
                    };
                }
                if (countWords(data.summary) > 450) {
                    return {
                        valid: false,
                        errors: ['Act compressed summary exceeded 450-word ceiling; tighten to 180-250 words.']
                    };
                }
                return { valid: true };
            },
            modelSize: 'review',
            spawningContext: `Act ${actNumber} Compression`
        });

        return res?.parsedData?.summary || null;
    } catch (err) {
        console.warn(`[compressCompletedAct] Failed compressing Act ${actNumber}:`, err);
        return null;
    }
}
