/**
 * @module pipeline/initStoryWorldAndMemory
 * TIER 1.1 Story Arc seeding and final Status Quo lore ingestion, RAG fingerprint
 * persistence, and final story commit.
 */

import { STORAGE_KEYS } from '@/config';
import { computeLoreFingerprint } from '@/domain/lore';
import { applySeriesAfterArc } from './seriesPipeline';
import { isSeriesStory, keepSeriesVaultEntries } from '@/domain/series';
import { formOf, formatLoreForPrompt, parseStoryArcXml } from '@/domain/story';
import { PROMPTS } from '@/prompts';
import type { CastMember, LoreItem, Story } from '@/types';
import { safeLocalStorageSet } from '@/utils';
import {
    asArray,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { buildStoryArcGeneratorPrompt, buildStoryArcReviewerPrompt } from './arcAndActs';
import { runAgentWithEscalation } from './escalation';
import { ingestLore } from './lorePipeline';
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

/** Ingests Status Quo lore, records the RAG fingerprint, commits final story state, and notifies user. */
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
        relationships
    } = args;
    const statusQuoItem: Partial<LoreItem> & Record<string, unknown> = {
        topic: 'Status Quo Setting',
        detail: statusQuo,
        valid_from_act: 1,
        valid_from_scene: 1
    };
    const currentStory = ctx.getStory();
    const isActiveStoryForRag = !currentStory?.id || currentStory.id === activeStoryId;
    const processedStatusQuo = isActiveStoryForRag
        ? await ingestLore(ctx, statusQuoItem)
        : statusQuoItem;
    const finalLore = [processedStatusQuo || statusQuoItem, ...uploadedLoreChunks, ...carriedSeriesLore];
    const embService = ctx.getEmbeddingService();
    if (isActiveStoryForRag && embService?.isConfigured()) {
        safeLocalStorageSet(
            STORAGE_KEYS.ragFingerprint,
            computeLoreFingerprint(
                activeStoryId,
                finalLore as LoreItem[],
                embService.getProviderLabel()
            )
        );
    }

    const finalStory =
        (await ctx.updateStoryById(activeStoryId, (prev) => ({
            ...prev,
            lore: finalLore,
            world_primer: primer || prev.world_primer || null,
            cast: asArray(prev.cast).length > 0 ? prev.cast : startingCast,
            relationships:
                Object.keys(asRecord(prev.relationships)).length > 0
                    ? prev.relationships
                    : relationships,
            continuity_ledger: Array.isArray(prev.continuity_ledger)
                ? prev.continuity_ledger
                : []
        }))) || initialStoryState;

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
