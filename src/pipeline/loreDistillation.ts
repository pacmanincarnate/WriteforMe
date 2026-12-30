/**
 * @module pipeline/loreDistillation
 * Scalable Map-Reduce World Bible distiller: fast-path single pass, sequential
 * section extraction, and recursive tree-reduction into a unified World Primer.
 */

import { RAG_LIMITS } from '@/config';
import { partitionLoreIntoSemanticSections } from '@/domain/lore';
import { PROMPTS } from '@/prompts';
import { storyStore } from '@/services/storage';
import { isModelStop, sleepUnlessStopped } from '@/services/llm';
import { asString, type PipelineRuntimeContext } from './context';
export interface DistillLoreOptions {
    storyId?: string | null;
    onProgress?: (msg: string) => void;
}

interface SectionBriefing {
    index: number;
    total?: number;
    title: string;
    text: string;
}

/**
 * Scalable Map-Reduce World Bible distiller supporting Fast-Path (<=28k chars),
 * sequential section extraction, and recursive tree-reduction into a unified World Primer.
 */
export async function distillLore(
    ctx: PipelineRuntimeContext,
    text: string,
    options: DistillLoreOptions = {}
): Promise<string | null> {
    if (!text || typeof text !== 'string' || !text.trim()) return null;
    const trimmedText = text.trim();
    const totalChars = trimmedText.length;
    const FAST_PATH_LIMIT = 28000;
    const targetStoryId = options?.storyId || null;
    const activeVersion = ctx.getLoreImportVersion();
    const isSuperseded = () => !targetStoryId && ctx.getLoreImportVersion() !== activeVersion;

    const applyPrimerToTarget = async (primerText: string): Promise<void> => {
        const currentStory = ctx.getStory();
        if (!targetStoryId || asString(currentStory.id) === targetStoryId) {
            ctx.setWorldPrimer(primerText);
        }
        if (targetStoryId) {
            await ctx.updateStoryById(targetStoryId, (prev) => ({
                ...prev,
                world_primer: primerText
            }));
            return;
        }
        const latestStory = ctx.getStory();
        if (latestStory && asString(latestStory.id)) {
            const updatedStory = ctx.setStory((prev) => ({
                ...prev,
                world_primer: primerText
            }));
            const updatedId = asString(updatedStory.id);
            if (updatedId) {
                storyStore.saveStory(updatedId, updatedStory).catch((err) => {
                    console.warn('[distillLore] Failed to persist primer to storyStore:', err);
                });
            }
        }
    };

    const updateProgress = async (msg: string): Promise<void> => {
        if (typeof options?.onProgress === 'function') {
            try {
                options.onProgress(msg);
            } catch (e) {
                console.warn('[distillLore] onProgress callback threw:', e);
            }
        }
        ctx.setLoadingStep(msg);
        await new Promise((r) => setTimeout(r, 10));
    };

    // TIER 1: FAST PATH FOR SMALL / MEDIUM DOCUMENTS (<= 28,000 characters)
    if (totalChars <= FAST_PATH_LIMIT) {
        await updateProgress('Distilling World Primer (Single-Pass)...');
        try {
            const primer = await ctx.callAI(
                `<world_bible_source_text>\n${trimmedText}\n</world_bible_source_text>`,
                PROMPTS.lorePrimerSynthesizer || PROMPTS.loreDistiller,
                false,
                'Lore Distiller (Fast Path)',
                'review'
            );
            if (primer && primer.trim()) {
                const cleanPrimer = primer.trim();
                await applyPrimerToTarget(cleanPrimer);
                return cleanPrimer;
            }
        } catch (e) {
            if (isModelStop(e)) throw e;
            console.error('[distillLore] Fast-path distillation failed:', e);
            ctx.showToast('The summary of the world was not written. Your notes stand in its place', 'warning');
            const fallback = `# WORLD PRIMER (Raw Fallback)\n\n${trimmedText.substring(0, RAG_LIMITS.distillRawFallbackChars)}`;
            await applyPrimerToTarget(fallback);
            return fallback;
        }
    }

    // TIER 2: MAP PHASE - PARTITION & EXTRACT SECTIONS SEQUENTIALLY
    const sections = partitionLoreIntoSemanticSections(trimmedText, 20000, 25000, 12000);
    console.log(
        `[distillLore] Document partitioned into ${sections.length} semantic sections (total ${totalChars} chars).`
    );

    const sectionBriefings: SectionBriefing[] = [];
    const effectiveConfig = ctx.getEffectiveModelConfig('review');
    const targetProvider = effectiveConfig?.provider || 'gemini';
    const hasAiOverride = Boolean(
        typeof window !== 'undefined' &&
            (window as unknown as { __callAIOverride?: unknown }).__callAIOverride
    );
    const pacingDelayMs = hasAiOverride ? 10 : targetProvider === 'gemini' ? 1200 : 400;

    for (let i = 0; i < sections.length; i++) {
        if (isSuperseded()) {
            console.warn('[distillLore] Distillation superseded or cancelled by user.');
            return null;
        }

        const sec = sections[i];
        await updateProgress(
            `Distilling World Primer (Section ${i + 1}/${sections.length}: ${sec.title})...`
        );

        const sectionPayload =
            `<section_distillation_request>\n` +
            `  <metadata>\n` +
            `    <section_number>${sec.index}</section_number>\n` +
            `    <total_sections>${sec.total}</total_sections>\n` +
            `    <section_heading>${sec.title}</section_heading>\n` +
            `    <character_count>${sec.charCount}</character_count>\n` +
            `  </metadata>\n` +
            `  <section_text>\n${sec.text}\n  </section_text>\n` +
            `</section_distillation_request>`;

        try {
            const briefing = await ctx.callAI(
                sectionPayload,
                PROMPTS.loreSectionDistiller,
                false,
                `Lore Section Distiller ${sec.index}/${sec.total}`,
                'review'
            );

            if (briefing && briefing.trim()) {
                sectionBriefings.push({
                    index: sec.index,
                    total: sec.total,
                    title: sec.title,
                    text: briefing.trim()
                });
            } else {
                throw new Error('Empty response from section distiller');
            }
        } catch (secErr) {
            if (isModelStop(secErr)) throw secErr;
            console.warn(
                `[distillLore] Section ${sec.index} distillation failed; applying heuristic extractive fallback:`,
                secErr
            );

            const lines = sec.text
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean);
            const keyLines = lines
                .filter(
                    (l) =>
                        l.startsWith('#') ||
                        l.startsWith('-') ||
                        l.startsWith('*') ||
                        l.includes(':')
                )
                .slice(0, 15);
            const fallbackText =
                keyLines.length > 0 ? keyLines.join('\n') : lines.slice(0, 5).join(' ');

            sectionBriefings.push({
                index: sec.index,
                total: sec.total,
                title: sec.title,
                text: `### Section Briefing (${sec.title} - Extractive Fallback)\n${fallbackText.substring(0, RAG_LIMITS.distillSectionFallbackChars)}`
            });
        }

        if (i < sections.length - 1) {
            await sleepUnlessStopped(pacingDelayMs);
        }
    }

    if (sectionBriefings.length === 0) {
        ctx.showToast('Nothing could be read from the notes', 'error');
        return null;
    }

    // TIER 3: REDUCE PHASE - SYNTHESIZE UNIFIED WORLD PRIMER
    let currentBriefings: SectionBriefing[] = [...sectionBriefings];
    let treeLevel = 1;

    while (
        currentBriefings.map((b) => b.text).join('\n\n---\n\n').length >
            RAG_LIMITS.distillMaxReduceInputChars &&
        currentBriefings.length > 3
    ) {
        if (isSuperseded()) return null;
        await updateProgress(`Synthesizing World Lore Clusters (Level ${treeLevel})...`);
        const clusterSize = 3;
        const nextLevelBriefings: SectionBriefing[] = [];

        for (let i = 0; i < currentBriefings.length; i += clusterSize) {
            const cluster = currentBriefings.slice(i, i + clusterSize);
            const clusterIndices = cluster.map((c) => c.index).join(', ');
            const clusterText = cluster
                .map((c) => `### ${c.title || `Section ${c.index}`}\n${c.text}`)
                .join('\n\n---\n\n');

            try {
                const clusterSummary = await ctx.callAI(
                    `<cluster_sections>${clusterIndices}</cluster_sections>\n\n<cluster_briefings>\n${clusterText}\n</cluster_briefings>`,
                    PROMPTS.loreGroupSynthesizer,
                    false,
                    `Lore Cluster Synthesizer L${treeLevel}.${Math.floor(i / clusterSize) + 1}`,
                    'review'
                );
                nextLevelBriefings.push({
                    index: Math.floor(i / clusterSize) + 1,
                    title: `Cluster (${clusterIndices})`,
                    text:
                        clusterSummary && clusterSummary.trim()
                            ? clusterSummary.trim()
                            : clusterText.substring(0, RAG_LIMITS.distillClusterFallbackChars)
                });
            } catch (clusterErr) {
                if (isModelStop(clusterErr)) throw clusterErr;
                console.warn(
                    `[distillLore] Cluster synthesis failed for sections [${clusterIndices}]:`,
                    clusterErr
                );
                nextLevelBriefings.push({
                    index: Math.floor(i / clusterSize) + 1,
                    title: `Cluster (${clusterIndices})`,
                    text: clusterText.substring(0, RAG_LIMITS.distillClusterFallbackChars)
                });
            }
            if (i + clusterSize < currentBriefings.length) {
                await sleepUnlessStopped(pacingDelayMs);
            }
        }

        currentBriefings = nextLevelBriefings;
        treeLevel++;
    }

    await updateProgress('Synthesizing Unified World Primer...');
    const finalInputText = currentBriefings
        .map((b) => `### ${b.title || `Section ${b.index}`}\n${b.text}`)
        .join('\n\n---\n\n');

    try {
        const finalPrimer = await ctx.callAI(
            `<source_briefings_count>${currentBriefings.length}</source_briefings_count>\n\n<section_briefings>\n${finalInputText}\n</section_briefings>`,
            PROMPTS.lorePrimerSynthesizer || PROMPTS.loreDistiller,
            false,
            'World Primer Synthesizer',
            'review'
        );

        const resolvedPrimer =
            finalPrimer && finalPrimer.trim()
                ? finalPrimer.trim()
                : `# WORLD PRIMER\n\n${finalInputText}`;
        await applyPrimerToTarget(resolvedPrimer);
        return resolvedPrimer;
    } catch (reduceErr) {
        if (isModelStop(reduceErr)) throw reduceErr;
        console.error(
            '[distillLore] Final primer synthesis failed, using consolidated section briefings:',
            reduceErr
        );
        ctx.showToast('The summary of the world was not written. The parts of it stand in its place', 'warning');
        const fallbackPrimer = `# WORLD PRIMER (Consolidated Sections)\n\n${finalInputText}`;
        await applyPrimerToTarget(fallbackPrimer);
        return fallbackPrimer;
    }
}
