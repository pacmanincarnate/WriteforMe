/**
 * @module pipeline/actsAndSequencesGenerator
 * TIER 2.1–3.2: Act Architect + Sequence Weaver orchestrator.
 */

import { isModelStop } from '@/services/llm';
import {
    buildSequencePromptContext,
    createEmptyStoryMemory,
    type ContinuityStoryState
} from '@/domain/continuity';
import {
    computePacingRanges,
    formActCount,
    formOf,
    normalizeSequences,
    storySequenceCount
} from '@/domain/story';
import { formatSeriesSequenceHints } from '@/domain/series';
import { storyStore } from '@/services/storage';
import type { CastMember, LoreItem, Story } from '@/types';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { bookendsWanted, clearBookends, planDestination, planSpine } from './bookendPipeline';
import { runActPlannerTier } from './actPlannerTier';
import { planFormSequences } from './sequencePlanning';
import { chooseStoryForm } from './storyFormChoice';

interface RelationshipHistoryEntry {
    chapter: string;
    change: string;
}

interface RelationshipMapEntry {
    current: string;
    history: RelationshipHistoryEntry[];
    [key: string]: unknown;
}

/** TIER 2.1–3.2: Act Architect + Sequence Weaver orchestrator. */
export async function generateActsAndSequences(
    ctx: PipelineRuntimeContext,
    currentStory?: PipelineStory | null,
    isAutopilot = false
): Promise<PipelineStory> {
    let storyToUse = currentStory || ctx.getStory();
    ctx.setLoading(true);
    ctx.setLoadingStep('Structuring Acts & Sequences (Tier 2.1, 2.2, 3.1, 3.2)...');

    try {
        // A story that left its form to the outline gets one before anything reads its shape.
        if (await chooseStoryForm(ctx)) storyToUse = ctx.getStory();
        const form = formOf(storyToUse);
        // Bookends: the ends of the story are fixed before the acts are planned.
        if (bookendsWanted()) await planDestination(ctx);
        else await clearBookends(ctx);

        console.log('[generateActsAndSequences] Starting Tier 2.1: Act Planner...');
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 3,
            elementType: 'act',
            title: `${formActCount(form)}-Act Narrative Structure`,
            subStep: 'Act Planner (Tier 2.1)',
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Act Planner (Tier 2.1)...');

        const actLoreDocs = await ctx.retrieveContext(
            `Act Structure Milestones: ${asString(storyToUse.concept)} ${asString(storyToUse.core_thematic_argument)}`,
            0.6,
            null,
            asArray<LoreItem>(storyToUse.lore)
        );
        const { formatLoreForPrompt } = await import('@/domain/story');
        const actLoreBlocks = formatLoreForPrompt(
            asString(storyToUse.world_primer) || null,
            actLoreDocs
        );
        const threads = asArray<Record<string, unknown>>(storyToUse.threads);
        const cast = asArray<CastMember & Record<string, unknown>>(storyToUse.cast);

        const actResult = await runActPlannerTier(ctx, storyToUse, actLoreBlocks, threads, cast, isAutopilot);

        console.log('[generateActsAndSequences] Tier 2.1 Act Planner complete.');

        const rawRels = asRecord(storyToUse.relationships);
        const nextRels: Record<string, RelationshipMapEntry> = {};
        for (const [rk, rv] of Object.entries(rawRels)) {
            const rvRec = asRecord(rv);
            nextRels[rk] = {
                ...rvRec,
                current: asString(rvRec.current),
                history: [...asArray<RelationshipHistoryEntry>(rvRec.history)]
            };
        }

        if (actResult.parsedData.relationship_shifts) {
            actResult.parsedData.relationship_shifts.forEach((shift) => {
                const key = `${shift.from}->${shift.to}`;
                if (!nextRels[key]) {
                    nextRels[key] = { current: '', history: [] };
                } else {
                    nextRels[key] = {
                        ...nextRels[key],
                        history: [...(nextRels[key].history || [])]
                    };
                }
                nextRels[key].current = shift.new_feeling;
                nextRels[key].history.push({
                    chapter: 'Act Structure planning',
                    change: `${shift.new_feeling} (Structured shift)`
                });
            });
        }

        const actsData = actResult.parsedData.acts;

        const intermediateStoryWithActs = ctx.setStory((prev) => {
            const prevRels = asRecord(prev.relationships);
            const mergedRels: Record<string, RelationshipMapEntry> = { ...nextRels };
            for (const [rk, rv] of Object.entries(prevRels)) {
                const rvRec = asRecord(rv);
                mergedRels[rk] = {
                    ...rvRec,
                    current: asString(rvRec.current),
                    history: [...asArray<RelationshipHistoryEntry>(rvRec.history)]
                };
            }
            if (actResult.parsedData.relationship_shifts) {
                actResult.parsedData.relationship_shifts.forEach((shift) => {
                    const key = `${shift.from}->${shift.to}`;
                    if (!mergedRels[key]) {
                        mergedRels[key] = { current: '', history: [] };
                    } else {
                        mergedRels[key] = {
                            ...mergedRels[key],
                            history: [...(mergedRels[key].history || [])]
                        };
                    }
                    mergedRels[key].current = shift.new_feeling;
                    const shiftLabel = `${shift.new_feeling} (Structured shift)`;
                    if (
                        !mergedRels[key].history.some(
                            (h) => h.chapter === 'Act Structure planning' && h.change === shiftLabel
                        )
                    ) {
                        mergedRels[key].history.push({
                            chapter: 'Act Structure planning',
                            change: shiftLabel
                        });
                    }
                });
            }
            return {
                ...prev,
                acts: actsData,
                relationships: mergedRels,
                thread_statuses:
                    actResult.parsedData.thread_statuses || prev.thread_statuses || []
            };
        });

        if (!isAutopilot || !ctx.isAutopilotProtectedView?.()) {
            ctx.setView?.('structure');
            ctx.setActiveActTab?.(0);
        }
        const interId = asString(intermediateStoryWithActs.id);
        if (interId) {
            await storyStore.saveStory(interId, intermediateStoryWithActs);
        }

        // TIER 3.1 & 3.2: SEQUENCE PLANNER & REVIEWER
        console.log('[generateActsAndSequences] Starting Tier 3.1: Sequence Planner...');
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 3,
            elementType: 'sequence',
            title: `${storySequenceCount(ctx.getStory())}-Sequence Framework`,
            subStep: 'Weaving Sequences (Tier 3.1)',
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Weaving Sequences across novel (Tier 3.1)...');

        await planSpine(ctx);
        ctx.setLoadingStep('Weaving Sequences across novel (Tier 3.1)...');

        const liveForSeq = ctx.getStory() || intermediateStoryWithActs;
        const seqLoreDocs = await ctx.retrieveContext(
            `Sequence Architecture Objectives: ${asString(liveForSeq.concept)} ${asString(liveForSeq.core_thematic_argument)}`,
            0.6,
            null,
            asArray<LoreItem>(liveForSeq.lore)
        );
        const getSequenceContext = () => {
            const currentLive = ctx.getStory() || intermediateStoryWithActs;
            const seriesHints = formatSeriesSequenceHints(currentLive);
            return `${buildSequencePromptContext(
                currentLive as Partial<Story> & ContinuityStoryState,
                (currentLive.relationships || nextRels) as Record<string, Record<string, unknown>>,
                asArray<Record<string, unknown>>(currentLive.acts).length > 0
                    ? asArray<Record<string, unknown>>(currentLive.acts)
                    : (actsData as unknown as Array<Record<string, unknown>>),
                1,
                seqLoreDocs
            )}${seriesHints ? `\n\n${seriesHints}` : ''}`;
        };

        const plannedSequences = await planFormSequences(ctx, {
            context: intermediateStoryWithActs,
            isAutopilot,
            getSequenceContext
        });

        console.log('[generateActsAndSequences] Tier 2.2 Sequence Agent complete.');

        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 2,
            elementType: 'lore',
            title: 'World Bible Vector Memory',
            subStep: 'Archiving World Lore',
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Archiving world lore...');

        const worldBibleEntry = {
            topic: 'Status Quo Setting',
            detail: asString(storyToUse.status_quo),
            valid_from_act: 1,
            valid_from_scene: 1
        };
        const existingWorldBible = asArray<Record<string, unknown>>(storyToUse.lore).find(
            (l) => l && (l.topic === 'Status Quo Setting' || l.topic === 'World Bible Setting')
        );
        let persistedWorldBible: Record<string, unknown> | null = existingWorldBible || null;

        if (
            worldBibleEntry.detail &&
            (!existingWorldBible || existingWorldBible.detail !== worldBibleEntry.detail)
        ) {
            try {
                ctx.setRagStatus('indexing_batch');
                const wbText = `${worldBibleEntry.topic}: ${worldBibleEntry.detail}`;
                const embService = ctx.getEmbeddingService();
                const vecStore = ctx.getVectorStore();
                const emb = embService ? await embService.getEmbedding(wbText) : null;
                if (emb && vecStore) {
                    await vecStore.add('lore_world_bible_setting', wbText, emb, {
                        topic: worldBibleEntry.topic,
                        valid_from_act: 1,
                        valid_from_scene: 1,
                        category: 'General',
                        detail: worldBibleEntry.detail
                    });
                    persistedWorldBible = worldBibleEntry;
                } else if (!existingWorldBible) {
                    persistedWorldBible = worldBibleEntry;
                }
            } catch (e) {
                console.warn(
                    '[generateActsAndSequences] World Bible vector archival failed; will retry on next regeneration:',
                    e
                );
                if (!existingWorldBible) persistedWorldBible = worldBibleEntry;
            } finally {
                ctx.setRagStatus('ready');
            }
        }

        const currentForPacing = ctx.getStory() || storyToUse;
        const parsedPacing = computePacingRanges(
            Number(currentForPacing.target_word_count || 80000)
        );
        const normalizedSequences = normalizeSequences(plannedSequences, formOf(ctx.getStory()));

        const finalStory = ctx.setStory((prev) => {
            const hasDraftedProseInStory = Object.values(asRecord(prev.prose)).some((p) => {
                if (!p) return false;
                const pRec = asOptionalRecord(p);
                const txt =
                    typeof p === 'string'
                        ? p
                        : asString(pRec?.final || pRec?.text || pRec?.draft || pRec?.prose);
                return typeof txt === 'string' && txt.trim().length > 0;
            });
            const userEditedStorySoFar =
                prev.story_so_far && prev.story_so_far !== storyToUse.story_so_far;
            const prevLore = asArray<Record<string, unknown>>(prev.lore);
            return {
                ...prev,
                acts: asArray(prev.acts).length > 0 ? prev.acts : actsData,
                sequences: normalizedSequences,
                relationships: prev.relationships || nextRels,
                lore:
                    persistedWorldBible && persistedWorldBible.detail
                        ? [
                              ...prevLore.filter(
                                  (l) =>
                                      l &&
                                      l.topic !== 'Status Quo Setting' &&
                                      l.topic !== 'World Bible Setting'
                              ),
                              persistedWorldBible
                          ]
                        : prevLore,
                thread_statuses:
                    asArray(prev.thread_statuses).length > 0
                        ? prev.thread_statuses
                        : actResult.parsedData.thread_statuses || [],
                generation_ranges: parsedPacing,
                continuity_ledger: Array.isArray(prev.continuity_ledger)
                    ? prev.continuity_ledger
                    : [],
                story_so_far:
                    hasDraftedProseInStory || userEditedStorySoFar
                        ? asString(prev.story_so_far)
                        : '',
                story_memory:
                    hasDraftedProseInStory || userEditedStorySoFar
                        ? prev.story_memory || createEmptyStoryMemory()
                        : createEmptyStoryMemory()
            };
        });

        const finalId = asString(finalStory.id);
        if (finalId) {
            await storyStore.saveStory(finalId, finalStory);
        }
        if (!isAutopilot || !ctx.isAutopilotProtectedView?.()) {
            ctx.setView?.('structure');
        }
        ctx.showToast('Acts & Sequences structured successfully!', 'success');
        return finalStory;
    } catch (e) {
        // A Stop press is not a failure: leave quietly.
        if (isModelStop(e)) throw e;
        const msg = extractErrorMessage(e);
        console.error('Failed to generate Acts and Sequences:', e);
        ctx.showToast(`Generation failed: ${msg}`, 'error');
        if (!isAutopilot) {
            if (ctx.notifyAlert) ctx.notifyAlert(`Generation failed: ${msg}`);
            else if (typeof window !== 'undefined' && typeof window.alert === 'function') {
                window.alert(`Generation failed: ${msg}`);
            }
        }
        throw e;
    } finally {
        if (!isAutopilot) ctx.setLoading(false);
    }
}
