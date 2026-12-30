/**
 * @module pipeline/sceneMemoryAssembly
 * Stages 1–5 zero-LLM pre-draft memory context assembler + planner-mode canon search helper.
 * Compiles scrubbed subsections placed inside existing Tier 3 `<story_state>` and `<relevant_lore>`.
 */

import { MEMORY_LIMITS } from '@/config/entityRegistry';
import { scrubSecretFromText } from '@/domain/continuity';
import {
    assembleContextPacket,
    collectBlueprintTextBlob,
    computeEffectiveStoryDay,
    extractSceneTransitionText,
    getStoryDayAtCoord,
    inferEmptyTransitionContinuity,
    isStatusQuoTopic,
    migrateLegacyStoryToUnifiedMemory,
    parseTransition,
    resolveBlueprintEntities,
    runDeterministicPull,
    validateTransitionClock,
    type DeterministicPullResult,
    type LegacyMigratableStory,
    type ResolvedSceneEntities
} from '@/domain/memory';
import {
    extractAutomaticFactCues,
    hybridSearchCanon,
    resolveFactRequests,
    runKeywordFallbackSweep,
    searchCanonForPlanner,
    syncCanonEmbeddings
} from '@/services/rag';
import type { CanonEntry, CastMember, FactRequest, SceneBlueprint, UnifiedStoryMemory } from '@/types';
import { asArray, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { unrevealedSecretsAt } from './proseCastSanitization';

export interface AssembledSceneMemory {
    storyStateMemoryBlock: string;
    relevantLoreContent: string;
    resolvedEntities: ResolvedSceneEntities;
    pull: DeterministicPullResult;
    effectiveStoryDay: number;
    isContinuous: boolean;
    injectedCanonIds: string[];
    verifyViaToolHints: string[];
}

/** Ensures a read-only `UnifiedStoryMemory` snapshot without mutating unexpected legacy fixtures. */
export function getStoryMemoryForRead(story: PipelineStory | Record<string, unknown>): UnifiedStoryMemory {
    const existing = (story as { memory?: UnifiedStoryMemory }).memory;
    if (existing && existing.version === 1) return existing;
    const copy = { ...(story as Record<string, unknown>) } as LegacyMigratableStory;
    return migrateLegacyStoryToUnifiedMemory(copy);
}

function scrubWithSecrets(
    text: string,
    secrets: ReadonlyArray<{ truth?: string; title?: string }>,
    castNames: readonly string[]
): string {
    if (!text || secrets.length === 0) return text;
    let out = text;
    for (const sec of secrets) {
        out = scrubSecretFromText(out, sec, {
            placeholder: '[Withheld until reveal]',
            ignoreWords: castNames
        });
    }
    return out;
}

/** Orchestrates Stages 1 -> 5 pre-draft context assembly for scene drafting. */
export async function assembleSceneMemoryContext(args: {
    ctx: PipelineRuntimeContext;
    story: PipelineStory;
    scene: SceneBlueprint & Record<string, unknown>;
    sequenceData: Record<string, unknown>;
    previousScene?: (SceneBlueprint & Record<string, unknown>) | null;
    seqIdx: number;
    sceneIdx: number;
}): Promise<AssembledSceneMemory> {
    const { ctx, story, scene, sequenceData, previousScene, seqIdx, sceneIdx } = args;
    const memory = getStoryMemoryForRead(story);
    const storyId = asString(story.id);
    const seqNum = Number(sequenceData?.number || seqIdx + 1 || 1);
    const targetCoord = `${seqNum}.${sceneIdx + 1}`;
    const prevCoord =
        previousScene && typeof previousScene.number === 'string' && previousScene.number.includes('.')
            ? previousScene.number
            : null;
    const cast = asArray<CastMember>(story.cast);
    const castNames = cast.map((c) => asString(c.name)).filter(Boolean);

    // Stage 1: Deterministic transition clock & continuous handoff flag
    const rawTransitionText = extractSceneTransitionText(scene);
    const parsedTransition = parseTransition(rawTransitionText);
    const hasExplicitPrevTransition =
        typeof scene.transition_from_prev === 'string' && scene.transition_from_prev.trim().length > 0;
    const transition =
        (!rawTransitionText ||
            (!hasExplicitPrevTransition &&
                parsedTransition.dayDelta === 0 &&
                !parsedTransition.isContinuous &&
                parsedTransition.timelineMode === 'linear')) &&
        (Boolean(scene.is_bridge_scene) ||
            (previousScene ? inferEmptyTransitionContinuity(scene, previousScene) : false))
            ? { ...parsedTransition, isContinuous: true }
            : parsedTransition;
    const priorStoryDay = getStoryDayAtCoord(memory, targetCoord, story as never);
    const { effectiveStoryDay: computedStoryDay, timelineMode } = computeEffectiveStoryDay(
        priorStoryDay,
        transition,
        scene.timeline_mode
    );
    const clockFallbackText = [
        asString(scene.atmospheric_overview),
        asString(scene.entrance_conditions)
    ]
        .filter(Boolean)
        .join(' ');
    const clockCheck = validateTransitionClock({
        prevClock: {
            ...(memory.world_clock || { story_day: 0, last_coord: '0.0' }),
            story_day: priorStoryDay
        },
        nextDay: computedStoryDay,
        transitionText: rawTransitionText,
        settingText: asString(scene.setting || scene.location),
        fallbackText: clockFallbackText,
        timelineMode
    });
    const effectiveStoryDay = clockCheck.effectiveStoryDay;

    // Stage 2: Deterministic graph pull
    const prevResolved = previousScene
        ? resolveBlueprintEntities(memory, cast, previousScene)
        : null;
    const resolvedEntities = resolveBlueprintEntities(memory, cast, scene, prevResolved?.settingId);
    const pull = runDeterministicPull(memory, resolvedEntities, {
        targetCoord,
        effectiveStoryDay,
        isContinuous: transition.isContinuous,
        timelineMode,
        prevCoord,
        storyState: story as never,
        sceneTextBlob: collectBlueprintTextBlob(scene),
        strictBefore: true
    });

    const embedder = ctx.getEmbeddingService?.() ?? null;
    const vectorStore = ctx.getVectorStore?.() ?? null;

    if (storyId && embedder?.isConfigured() && vectorStore && memory.canon_entries.length > 0) {
        try {
            await syncCanonEmbeddings(storyId, memory.canon_entries, memory.entities, embedder, vectorStore, {
                maxBatch: 16
            });
        } catch (err) {
            console.warn('[sceneMemoryAssembly] Lazy canon embedding sync skipped:', err);
        }
    }

    // Stage 3: Explicit blueprint `fact_requests` (with Safe Miss Guard) + silent hit-only auto cues
    const explicitFactRequests = asArray<FactRequest>(scene.fact_requests);
    const stage3 =
        explicitFactRequests.length > 0
            ? await resolveFactRequests({
                  storyId,
                  requests: explicitFactRequests,
                  entries: memory.canon_entries,
                  entityMap: memory.entities,
                  embedder,
                  vectorStore,
                  targetCoord,
                  strictBefore: true,
                  storyState: story as never,
                  excludeIds: pull.seenCanonIds
              })
            : { requestedHits: [] as CanonEntry[], verifyViaToolHints: [] as string[], unestablishedSafeToInvent: [] as string[] };

    const seenAfterExplicit = new Set<string>([
        ...pull.seenCanonIds,
        ...stage3.requestedHits.map((c) => c.id)
    ]);
    // Status Quo chunks stay searchable on demand via explicit <fact_requests> and lookup_world_bible,
    // but are excluded from passive auto-cues and fallback sweeps so every scene is not forced to carry them.
    const nonStatusQuoCanon = memory.canon_entries.filter((c) => !isStatusQuoTopic(c.topic));
    const remainingAutoBudget = Math.max(0, MEMORY_LIMITS.maxFactRequestsPerScene - explicitFactRequests.length);
    if (remainingAutoBudget > 0 && nonStatusQuoCanon.length > 0) {
        const seenCueQueries = new Set(explicitFactRequests.map((r) => String(r?.query || '').trim().toLowerCase()));
        const autoCues = extractAutomaticFactCues(scene, memory.entities, remainingAutoBudget).filter(
            (c) => !seenCueQueries.has(c.query.trim().toLowerCase())
        );
        if (autoCues.length > 0) {
            // Auto-cues only surface actual canon hits; never emit speculative verify/invent hints.
            const autoRes = await resolveFactRequests({
                storyId,
                requests: autoCues,
                entries: nonStatusQuoCanon,
                entityMap: memory.entities,
                embedder,
                vectorStore,
                targetCoord,
                strictBefore: true,
                storyState: story as never,
                excludeIds: seenAfterExplicit
            });
            for (const hit of autoRes.requestedHits) {
                if (!seenAfterExplicit.has(hit.id)) {
                    seenAfterExplicit.add(hit.id);
                    stage3.requestedHits.push(hit);
                }
            }
        }
    }

    const afterStage3Seen = seenAfterExplicit;

    // Stage 4: Strict deduplicated keyword/entity fallback sweep
    const beatText = [
        asString(scene.title),
        asString(scene.objective || scene.goal),
        asString(scene.scene_events),
        asString(scene.setting),
        asString(scene.staging_and_atmosphere || scene.atmospheric_overview),
        asString(scene.immediate_friction),
        asString(scene.turning_point || scene.the_hinge_moment)
    ]
        .filter(Boolean)
        .join(' ');

    const fallbackSweepHits =
        nonStatusQuoCanon.length > 0
            ? await runKeywordFallbackSweep({
                  storyId,
                  beatText,
                  entries: nonStatusQuoCanon,
                  entityMap: memory.entities,
                  embedder,
                  vectorStore,
                  targetCoord,
                  strictBefore: true,
                  storyState: story as never,
                  excludeIds: afterStage3Seen,
                  demoteStatusQuo: true
              })
            : [];

    // Stage 5: Priority-ordered packing + secret scrubbing
    const packet = assembleContextPacket({
        memory,
        pull,
        requestedHits: stage3.requestedHits,
        verifyViaToolHints: stage3.verifyViaToolHints,
        unestablishedSafeToInvent: stage3.unestablishedSafeToInvent,
        fallbackSweepHits
    });

    const unrevealed = unrevealedSecretsAt(story as never, seqNum, targetCoord);
    return {
        storyStateMemoryBlock: scrubWithSecrets(packet.storyStateBlock, unrevealed, castNames),
        relevantLoreContent: scrubWithSecrets(packet.relevantLoreBlock, unrevealed, castNames),
        resolvedEntities,
        pull,
        effectiveStoryDay,
        isContinuous: transition.isContinuous,
        injectedCanonIds: packet.includedCanonIds,
        verifyViaToolHints: stage3.verifyViaToolHints
    };
}

/** Planner-mode unified canon retrieval helper used across Concept, Arc, Act, Sequence, Scene, and Spawn steps. */
export async function retrievePlannerCanon(
    ctx: PipelineRuntimeContext,
    story: PipelineStory | Record<string, unknown>,
    query: string,
    options: {
        targetCoord?: string;
        strictBefore?: boolean;
        limit?: number;
        excludeGlobalStatusQuo?: boolean;
        extraFallbackEntries?: CanonEntry[];
    } = {}
): Promise<Array<{ id: string; topic: string; detail: string; text: string; authority: string }>> {
    const memory = getStoryMemoryForRead(story);
    const entries = options.extraFallbackEntries
        ? [...memory.canon_entries, ...options.extraFallbackEntries]
        : memory.canon_entries;
    const storyId = asString((story as { id?: unknown }).id);
    const embedder = ctx.getEmbeddingService?.() ?? null;
    const vectorStore = ctx.getVectorStore?.() ?? null;

    if (entries.length === 0) return [];

    if (storyId && embedder?.isConfigured() && vectorStore) {
        try {
            await syncCanonEmbeddings(storyId, entries, memory.entities, embedder, vectorStore, {
                maxBatch: 16
            });
        } catch {
            // Fall through to BM25-only planner search
        }
    }

    return searchCanonForPlanner({
        storyId,
        query,
        entries,
        entityMap: memory.entities,
        embedder,
        vectorStore,
        targetCoord: options.targetCoord,
        strictBefore: options.strictBefore,
        storyState: story as never,
        limit: options.limit ?? 6,
        excludeGlobalStatusQuo: options.excludeGlobalStatusQuo
    });
}

/** Helper used by Author's Desk `lookup_world_bible` tool backed by `hybridSearchCanon`. */
export async function searchCanonForTool(
    ctx: PipelineRuntimeContext,
    story: PipelineStory | Record<string, unknown>,
    query: string,
    maxResults = 4,
    options: { targetCoord?: string; strictBefore?: boolean } = {}
): Promise<Array<{ topic: string; detail: string; authority: string }>> {
    const memory = getStoryMemoryForRead(story);
    const storyId = asString((story as { id?: unknown }).id);
    const res = await hybridSearchCanon({
        storyId,
        query,
        entries: memory.canon_entries,
        entityMap: memory.entities,
        embedder: ctx.getEmbeddingService?.() ?? null,
        vectorStore: ctx.getVectorStore?.() ?? null,
        targetCoord: options.targetCoord,
        strictBefore: options.strictBefore,
        storyState: story as never,
        minDenseScore: 0.55,
        minBm25Score: 1.0,
        limit: maxResults
    });
    return res.hits.map((h) => ({
        topic: h.entry.topic || h.entry.category,
        detail: h.entry.statement,
        authority: h.entry.authority
    }));
}
