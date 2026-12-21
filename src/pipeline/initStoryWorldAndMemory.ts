/**
 * @module pipeline/initStoryWorldAndMemory
 * TIER 1.1 Story Arc seeding, final Status Quo canon commitment, per-story
 * canon embedding sync, and final story commit.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import {
    addParentheticalAliases,
    commitSlotUpdate,
    inferInitialPlaceParents,
    isStatusQuoTopic,
    migrateLegacyStoryToUnifiedMemory,
    relinkWorldOnlyCanonEntries,
    resolveCanonSubjectAndFacet,
    resolveOrCreateEntity,
    sanitizeSelectedSlotKeys,
    splitStatusQuoChunksWithTopics,
    type LegacyMigratableStory
} from '@/domain/memory';
import { applySeriesAfterArc } from './seriesPipeline';
import { isSeriesStory, keepSeriesVaultEntries } from '@/domain/series';
import { formOf, formatLoreForPrompt, parseStoryArcXml } from '@/domain/story';
import { PROMPTS } from '@/prompts';
import { syncCanonEmbeddings } from '@/services/rag';
import type { CanonEntry, CastMember, LoreItem, Story, UnifiedStoryMemory } from '@/types';
import {
    asArray,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { buildStoryArcGeneratorPrompt, buildStoryArcReviewerPrompt } from './arcAndActs';
import { runAgentWithEscalation } from './escalation';
import { retrievePlannerCanon } from './sceneMemoryAssembly';
import type { RelationshipEntry } from './initStoryConceptAudit';

/** Runs Tier 1.1 Story Arc Planner and persists arc/threads/vault (preserving series layers). */
export async function runInitStoryArc(args: {
    ctx: PipelineRuntimeContext;
    activeStoryId: string;
    initialStoryState: PipelineStory;
    isAutopilot: boolean;
    conceptToUse: string;
    heartOfTheDilemma: string;
    statusQuo: string;
    authorialPersona: string;
    genreRules: string;
    strictAntiPatterns: string;
    primer: string | null;
    indexedUploadedChunks: Array<Record<string, unknown>>;
    startingCast: Array<CastMember & Record<string, unknown>>;
}): Promise<{ storyState: PipelineStory; storyArcGenerated: boolean }> {
    const {
        ctx,
        activeStoryId,
        isAutopilot,
        conceptToUse,
        heartOfTheDilemma,
        statusQuo,
        authorialPersona,
        genreRules,
        strictAntiPatterns,
        primer,
        indexedUploadedChunks,
        startingCast
    } = args;
    let initialStoryState = args.initialStoryState;
    ctx.setActivePipelineWork?.({
        mode: 'novel',
        phase: 1,
        elementType: 'arc',
        title: 'Story Arc & Thematic Thesis',
        subStep: 'Story Arc Planner (Tier 1.1)',
        startedAt: Date.now()
    });
    ctx.setLoadingStep('Story Arc Planner (Tier 1.1)...');

    let storyArcGenerated = false;
    try {
        const pillarsBlock = `${authorialPersona ? `<synthesized_authorial_persona>\n${authorialPersona}\n</synthesized_authorial_persona>\n\n` : ''}${genreRules ? `<genre_pacing_and_dialogue_rules>\n${genreRules}\n</genre_pacing_and_dialogue_rules>\n\n` : ''}${strictAntiPatterns ? `<strict_anti_patterns>\n${strictAntiPatterns}\n</strict_anti_patterns>\n\n` : ''}`;

        const arcLoreDocs = await retrievePlannerCanon(
            ctx,
            { ...initialStoryState, lore: indexedUploadedChunks },
            `Story Arc Conflict Themes: ${conceptToUse}`,
            { limit: 6 }
        );
        const arcLoreBlocks = formatLoreForPrompt(primer, arcLoreDocs);

        const initStyle = asRecord(initialStoryState.style);
        const initCastList = startingCast as Array<CastMember & Record<string, unknown>>;

        const arcResult = await runAgentWithEscalation(ctx, {
            tierName: 'Story Arc Agent',
            isAutopilot,
            context: initialStoryState,
            generatorPromptFn: () =>
                buildStoryArcGeneratorPrompt({
                    concept: conceptToUse,
                    heartOfTheDilemma,
                    arcLoreBlocks,
                    pillarsBlock,
                    style: initStyle,
                    statusQuo,
                    castList: initCastList,
                    authorNoteStory: initialStoryState as Partial<Story> & Record<string, unknown>
                }),
            systemPrompt: PROMPTS.storyArc,
            reviewerSystemPrompt: PROMPTS.arcReview,
            reviewerPromptFn: (genOutput) =>
                buildStoryArcReviewerPrompt({
                    concept: conceptToUse,
                    heartOfTheDilemma,
                    arcLoreBlocks,
                    pillarsBlock,
                    style: initStyle,
                    statusQuo,
                    castList: initCastList,
                    authorNoteStory: initialStoryState as Partial<Story> & Record<string, unknown>,
                    genOutput
                }),
            parserFn: (text) =>
                parseStoryArcXml(text, formOf(initialStoryState)) as unknown as Record<
                    string,
                    unknown
                >,
            modelSize: 'dev',
            spawningContext: 'Story Arc planning'
        });

        const parsedArc = asRecord(arcResult.parsedData);
        const parsedVault = asArray(parsedArc.secret_vault);
        const parsedThreads = asArray(parsedArc.threads);
        const arcPatch: PipelineStory = {
            starting_value_state: asString(parsedArc.starting_value_state),
            ending_value_state: asString(parsedArc.ending_value_state),
            core_thematic_argument: asString(parsedArc.core_thematic_argument),
            major_surprises_and_twists: asString(parsedArc.major_surprises_and_twists),
            character_arcs: asArray(parsedArc.character_arcs),
            inciting_incident: asString(parsedArc.inciting_incident),
            ...(asString(parsedArc.counterforce_engine)
                ? { counterforce_engine: asString(parsedArc.counterforce_engine) }
                : {}),
            ...(asString(parsedArc.foundational_payoffs)
                ? { foundational_payoffs: asString(parsedArc.foundational_payoffs) }
                : {}),
            ...(parsedVault.length > 0 ? { secret_vault: parsedVault } : {}),
            ...(parsedThreads.length > 0 ? { threads: parsedThreads } : {})
        };
        initialStoryState =
            (await ctx.updateStoryById(activeStoryId, (prev) => ({
                ...prev,
                ...arcPatch,
                ...(isSeriesStory(prev) && arcPatch.secret_vault
                    ? { secret_vault: keepSeriesVaultEntries(prev.secret_vault, arcPatch.secret_vault) }
                    : {})
            }))) || { ...initialStoryState, ...arcPatch };
        if (isSeriesStory(initialStoryState)) {
            // The arc step rewrites threads and the vault; put the series layer back on top.
            initialStoryState =
                (await ctx.updateStoryById(activeStoryId, (prev) => applySeriesAfterArc(prev))) ||
                applySeriesAfterArc(initialStoryState);
        }
        storyArcGenerated = true;
    } catch (arcErr) {
        console.warn(
            '[initStory] Story Arc Agent failed, but Story Bible was preserved:',
            arcErr
        );
        ctx.showToast(
            'Story Bible initialized, but the Story Arc failed to generate.',
            'warning',
            { goTo: 'dashboard' }
        );
    }
    return { storyState: initialStoryState, storyArcGenerated };
}

/** Commits Status Quo and carried canon entries into `story.memory`, syncs per-story embeddings, and notifies user. */
export async function finalizeInitStoryWorld(args: {
    ctx: PipelineRuntimeContext;
    activeStoryId: string;
    initialStoryState: PipelineStory;
    isAutopilot: boolean;
    storyArcGenerated: boolean;
    statusQuo: string;
    primer: string | null;
    uploadedLoreChunks: Array<Record<string, unknown>>;
    carriedSeriesLore: Array<Record<string, unknown>>;
    startingCast: Array<CastMember & Record<string, unknown>>;
    relationships: Record<string, RelationshipEntry>;
    trackingSlots?: string[];
    initialSeason?: string;
    initialPlaces?: string[];
}): Promise<PipelineStory> {
    const {
        ctx,
        activeStoryId,
        initialStoryState,
        isAutopilot,
        storyArcGenerated,
        statusQuo,
        primer,
        uploadedLoreChunks,
        carriedSeriesLore,
        startingCast,
        relationships,
        trackingSlots,
        initialSeason,
        initialPlaces
    } = args;
    const statusQuoItem: Partial<LoreItem> & Record<string, unknown> = {
        topic: 'Status Quo Setting',
        detail: statusQuo,
        valid_from_act: 1,
        valid_from_scene: 1
    };
    const currentStory = ctx.getStory();
    const isActiveStoryForRag = !currentStory?.id || currentStory.id === activeStoryId;
    const finalLore = [statusQuoItem, ...uploadedLoreChunks, ...carriedSeriesLore];

    const finalStory =
        (await ctx.updateStoryById(activeStoryId, (prev) => {
            const prevMem =
                (prev.memory as UnifiedStoryMemory | undefined)?.version === 1
                    ? (JSON.parse(JSON.stringify(prev.memory)) as UnifiedStoryMemory)
                    : migrateLegacyStoryToUnifiedMemory({ ...prev } as LegacyMigratableStory);
            const seen = new Set(
                prevMem.canon_entries.map(
                    (c) => `${(c.topic || '').trim().toLowerCase()}::${c.statement.trim().toLowerCase()}`
                )
            );
            finalLore.forEach((raw, idx) => {
                if (!raw || typeof raw !== 'object') return;
                const item = raw as Record<string, unknown>;
                const topic = String(item.topic || item.title || '').trim();
                const statement = String(item.detail || item.content || item.text || '').trim();
                if (!topic && !statement) return;
                const key = `${topic.toLowerCase()}::${(statement || topic).toLowerCase()}`;
                if (seen.has(key)) return;
                seen.add(key);
                const isStatusQuo = isStatusQuoTopic(topic);
                const baseId =
                    typeof item.id === 'string' && item.id.trim()
                        ? item.id.trim()
                        : `canon_init_${Date.now().toString(36)}_${idx}`;
                const fullStatement = statement || topic;
                const chunks = isStatusQuo
                    ? splitStatusQuoChunksWithTopics(fullStatement)
                    : [{ topic, statement: fullStatement, facet: undefined }];
                chunks.forEach(({ topic: chunkTopic, statement: chunkStmt, facet: chunkFacet }, chunkIdx) => {
                    const category = isStatusQuo ? 'world_rule' : String(item.category || 'general');
                    const { primaryEntityId, facet, canonKey } = resolveCanonSubjectAndFacet(prevMem, {
                        entity_ids: [WORLD_SINGLETON_ID],
                        facet: chunkFacet,
                        category,
                        topic: chunkTopic,
                        statement: chunkStmt
                    });
                    const entry: CanonEntry = {
                        id: chunks.length > 1 ? `${baseId}_p${chunkIdx}` : baseId,
                        ...(chunkTopic ? { topic: chunkTopic } : {}),
                        statement: chunkStmt,
                        entity_ids: [WORLD_SINGLETON_ID],
                        primary_entity_id: primaryEntityId,
                        facet,
                        canon_key: canonKey,
                        category,
                        scope: 'global',
                        authority: 'user_canon',
                        salience: isStatusQuo ? 0.95 : 0.8,
                        created_coord: '0.0',
                        valid_from_coord: '0.0',
                        parent_canon_id: null,
                        status: 'active'
                    };
                    prevMem.canon_entries.push(entry);
                });
            });
            const cleanedSlots = trackingSlots ? sanitizeSelectedSlotKeys(trackingSlots) : [];
            if (cleanedSlots.length > 0) {
                prevMem.selected_slot_keys = cleanedSlots;
            }
            const seasonClean = String(initialSeason || '').trim().toLowerCase();
            if (['spring', 'summer', 'autumn', 'winter'].includes(seasonClean)) {
                commitSlotUpdate(
                    prevMem,
                    { entity_id: WORLD_SINGLETON_ID, slot_key: 'season', value: seasonClean },
                    '0.0',
                    0
                );
            }
            let seededPlaces = 0;
            const seededPlaceIds: string[] = [];
            for (const placeName of (initialPlaces || []).slice(0, 6)) {
                const cleanName = String(placeName || '').trim();
                if (!cleanName) continue;
                const res = resolveOrCreateEntity(
                    prevMem,
                    { primitive: 'place', subtype: 'site', canonical_name: cleanName },
                    '0.0',
                    { createdThisScene: seededPlaces, maxCreations: 6 }
                );
                if (res.created) seededPlaces++;
                if (res.id) seededPlaceIds.push(res.id);
            }
            addParentheticalAliases(prevMem, seededPlaceIds);
            inferInitialPlaceParents(prevMem, seededPlaceIds);
            relinkWorldOnlyCanonEntries(prevMem);
            return {
                ...prev,
                lore: finalLore,
                memory: prevMem,
                world_primer: primer || prev.world_primer || null,
                cast: asArray(prev.cast).length > 0 ? prev.cast : startingCast,
                relationships:
                    Object.keys(asRecord(prev.relationships)).length > 0
                        ? prev.relationships
                        : relationships
            };
        })) || initialStoryState;

    const embService = ctx.getEmbeddingService();
    const vecStore = ctx.getVectorStore();
    const finalMem = finalStory?.memory as UnifiedStoryMemory | undefined;
    if (isActiveStoryForRag && embService?.isConfigured() && vecStore && finalMem?.version === 1) {
        await syncCanonEmbeddings(
            activeStoryId,
            finalMem.canon_entries,
            finalMem.entities,
            embService,
            vecStore
        ).catch((err) => console.warn('[RAG] init canon sync warning:', err));
    }

    if (finalStory?.world_primer && (!currentStory?.id || currentStory.id === activeStoryId)) {
        ctx.setWorldPrimer(asString(finalStory.world_primer));
    }
    ctx.refreshLibrary?.().catch(() => {});
    if (storyArcGenerated) {
        ctx.showToast(
            'Story Bible & Arcs initialized! Acts and sequences come next.',
            'success',
            isAutopilot ? undefined : { goTo: 'structure' }
        );
    } else {
        ctx.showToast(
            'Story Bible initialized! The Story Arc comes next.',
            'info',
            isAutopilot ? undefined : { goTo: 'dashboard' }
        );
    }
    return finalStory;
}
