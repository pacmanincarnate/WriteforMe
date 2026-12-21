/**
 * @module pipeline/actsAndSequencesGenerator
 * TIER 2.1–3.2: Act Architect + Sequence Weaver orchestrator.
 */

import { isModelStop } from '@/services/llm';
import { createEmptyStoryMemory } from '@/domain/continuity';
import {
    computePacingRanges,
    formActCount,
    formOf,
    normalizeSequences,
    storySequenceCount
} from '@/domain/story';
import { syncCanonEmbeddings } from '@/services/rag';
import { storyStore } from '@/services/storage';
import type { CastMember, UnifiedStoryMemory } from '@/types';
import {
    isStatusQuoTopic,
    linkTextToEntityIds,
    resolveCanonSubjectAndFacet,
    splitStatusQuoChunksWithTopics
} from '@/domain/memory';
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
import { getStoryMemoryForRead, retrievePlannerCanon } from './sceneMemoryAssembly';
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

        const threads = asArray<Record<string, unknown>>(storyToUse.threads);
        const cast = asArray<CastMember & Record<string, unknown>>(storyToUse.cast);
        const threadSummary = threads.map((t) => asString(t.name)).filter(Boolean).join(' ');
        const actLoreQuery = `Act Structure Milestones: ${asString(storyToUse.concept)} ${asString(storyToUse.heart_of_the_dilemma)} ${asString(storyToUse.core_thematic_argument)} ${threadSummary}`.trim();
        const actLoreDocs = await retrievePlannerCanon(ctx, storyToUse, actLoreQuery, {
            excludeGlobalStatusQuo: true
        });
        const { formatLoreForPrompt } = await import('@/domain/story');
        const actLoreBlocks = formatLoreForPrompt(
            asString(storyToUse.world_primer) || null,
            actLoreDocs
        );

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

        const actsData = actResult.parsedData.acts;

        const intermediateStoryWithActs = ctx.setStory((prev) => ({
            ...prev,
            acts: actsData,
            thread_statuses:
                asArray(actResult.parsedData.thread_statuses).length > 0
                    ? actResult.parsedData.thread_statuses
                    : prev.thread_statuses || []
        }));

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
        const actWorldDevs = asArray<Record<string, unknown>>(liveForSeq.acts || actsData)
            .map((a) => asString(a.world_building_developments))
            .filter(Boolean)
            .join(' ');
        const seqLoreQuery = `Sequence Architecture Objectives: ${asString(liveForSeq.concept)} ${asString(liveForSeq.heart_of_the_dilemma)} ${asString(liveForSeq.core_thematic_argument)} ${threadSummary} ${actWorldDevs}`.trim();
        const seqLoreDocs = await retrievePlannerCanon(ctx, liveForSeq, seqLoreQuery, {
            excludeGlobalStatusQuo: true
        });
        const seqLoreBlocks = formatLoreForPrompt(
            asString(liveForSeq.world_primer) || null,
            seqLoreDocs
        );

        const plannedSequences = await planFormSequences(ctx, {
            context: intermediateStoryWithActs,
            isAutopilot,
            loreBlocks: seqLoreBlocks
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

        const statusQuoText = asString(storyToUse.status_quo);
        const updatedMemory: UnifiedStoryMemory = {
            ...getStoryMemoryForRead(ctx.getStory() || storyToUse),
            canon_entries: [...getStoryMemoryForRead(ctx.getStory() || storyToUse).canon_entries]
        };
        if (statusQuoText) {
            const isSqEntry = (c: UnifiedStoryMemory['canon_entries'][number]) =>
                c.authority === 'user_canon' && isStatusQuoTopic(c.topic);
            const existingSq = updatedMemory.canon_entries.filter(isSqEntry);
            const normText = (s: string) => s.replace(/\s+/g, ' ').trim();
            const joinedExisting = existingSq.map((c) => c.statement).join('\n\n');
            const alreadyMatches =
                existingSq.length > 0 && normText(joinedExisting) === normText(statusQuoText);

            const entriesToSync = alreadyMatches
                ? existingSq
                : (() => {
                      const chunks = splitStatusQuoChunksWithTopics(statusQuoText);
                      const baseId = existingSq[0]?.id
                          ? existingSq[0].id.replace(/_p\d+$/, '')
                          : 'canon_status_quo';
                      const rebuilt = chunks.map(({ topic: chunkTopic, statement: chunkStmt, facet: chunkFacet }, chunkIdx) => {
                          const entityIds = linkTextToEntityIds(
                              updatedMemory,
                              `${chunkTopic} ${chunkStmt}`
                          );
                          const { primaryEntityId, facet, canonKey } = resolveCanonSubjectAndFacet(updatedMemory, {
                              entity_ids: entityIds,
                              facet: chunkFacet,
                              category: 'world_rule',
                              topic: chunkTopic,
                              statement: chunkStmt
                          });
                          return {
                              id: chunks.length > 1 ? `${baseId}_p${chunkIdx}` : baseId,
                              topic: chunkTopic,
                              statement: chunkStmt,
                              entity_ids: entityIds,
                              primary_entity_id: primaryEntityId,
                              facet,
                              canon_key: canonKey,
                              category: 'world_rule',
                              scope: 'global' as const,
                              authority: 'user_canon' as const,
                              salience: 0.95,
                              created_coord: '0.0',
                              valid_from_coord: '0.0',
                              parent_canon_id: null,
                              status: 'active' as const
                          };
                      });
                      const firstIdx = updatedMemory.canon_entries.findIndex(isSqEntry);
                      const withoutOld = updatedMemory.canon_entries.filter((c) => !isSqEntry(c));
                      const insertAt = firstIdx >= 0 ? Math.min(firstIdx, withoutOld.length) : 0;
                      withoutOld.splice(insertAt, 0, ...rebuilt);
                      updatedMemory.canon_entries = withoutOld;
                      return rebuilt;
                  })();

            try {
                ctx.setRagStatus('indexing_batch');
                await syncCanonEmbeddings(
                    asString(storyToUse.id),
                    entriesToSync,
                    updatedMemory.entities,
                    ctx.getEmbeddingService?.() ?? null,
                    ctx.getVectorStore?.() ?? null
                );
            } catch (e) {
                console.warn('[generateActsAndSequences] Status quo canon embedding skipped:', e);
            } finally {
                ctx.setRagStatus('ready');
            }
        }
        const persistedWorldBible: Record<string, unknown> | null = statusQuoText
            ? { topic: 'Status Quo Setting', detail: statusQuoText, valid_from_act: 1, valid_from_scene: 1 }
            : null;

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
                memory: updatedMemory,
                relationships: prev.relationships || nextRels,
                lore:
                    persistedWorldBible && persistedWorldBible.detail
                        ? [
                              ...prevLore.filter(
                                  (l) => l && !isStatusQuoTopic(String(l.topic || ''))
                              ),
                              persistedWorldBible
                          ]
                        : prevLore,
                thread_statuses:
                    asArray(prev.thread_statuses).length > 0
                        ? prev.thread_statuses
                        : actResult.parsedData.thread_statuses || [],
                generation_ranges: parsedPacing,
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
