/**
 * @module pipeline/initStoryConceptPrompt
 * World-lore distillation/upload ingestion and 3-round Tier 0.1 Conceptual Development
 * orchestrator (Voice & Premise -> Core Ensemble -> Opening World & Ties) sharing an
 * immutable system prompt and byte-identical frozen story prefix for cache reuse.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { buildUploadLoreChunks } from '@/domain/lore';
import {
    createEmptyUnifiedMemory,
    listAvailableSlotSummariesForInit,
    migrateLegacyStoryToUnifiedMemory,
    type LegacyMigratableStory
} from '@/domain/memory';
import { PROMPTS } from '@/prompts';
import { syncCanonEmbeddings } from '@/services/rag';
import type { CanonEntry, UnifiedStoryMemory } from '@/types';
import {
    asArray,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import {
    buildConceptFrozenPrefix,
    buildConceptPass1Prompt,
    buildConceptPass2Prompt,
    buildConceptPass3Prompt,
    countConceptBriefs,
    extractEstablishedDirectionBlock,
    extractEstablishedEnsembleBlock,
    hasConceptDirectionSignal,
    hasConceptWorldSignal,
    mergeConceptPassOutputs,
    peekConceptLeadName
} from './initStoryConceptBuilders';
import { distillLore } from './loreDistillation';
import { buildConceptNameBankBlock } from './nameBank';
import { retrievePlannerCanon } from './sceneMemoryAssembly';
import { isSequelStory } from './storySetupBuilder';

export interface Tier01ConceptCallResult {
    conceptOutput: string;
    primer: string | null;
    indexedUploadedChunks: Array<Record<string, unknown>>;
    seriesReturningCast: Array<Record<string, unknown> & { name: string }>;
    /** Individual raw pass responses for diagnostics and tests. */
    passOutputs?: {
        direction: string;
        ensemble: string;
        worldAndWeb: string;
    };
}

/** Distills uploaded lore if present and runs the 3-round Tier 0.1 Conceptual Development pipeline. */
export async function runTier01ConceptCall(args: {
    ctx: PipelineRuntimeContext;
    newStoryId: string;
    baselineStory: PipelineStory;
    titleToUse: string;
    conceptToUse: string;
    authorNoteToUse: string;
    loreTextToUse: string;
}): Promise<Tier01ConceptCallResult> {
    const {
        ctx,
        newStoryId,
        baselineStory,
        titleToUse,
        conceptToUse,
        authorNoteToUse,
        loreTextToUse
    } = args;

    const primer =
        loreTextToUse && loreTextToUse.trim().length > 0
            ? await distillLore(ctx, loreTextToUse, { storyId: newStoryId })
            : null;
    let indexedUploadedChunks: Array<Record<string, unknown>> = [];
    let uploadedMemory: UnifiedStoryMemory | undefined;
    if (loreTextToUse && loreTextToUse.trim().length > 0) {
        const baseMem =
            (baselineStory.memory as UnifiedStoryMemory | undefined)?.version === 1
                ? (JSON.parse(JSON.stringify(baselineStory.memory)) as UnifiedStoryMemory)
                : createEmptyUnifiedMemory();
        const baselineCanonChunks =
            baseMem.canon_entries.length > 0
                ? baseMem.canon_entries
                      .filter((c) => c.status === 'active')
                      .map((c) => ({
                          id: c.id,
                          topic: c.topic || '',
                          detail: c.statement,
                          category: c.category,
                          ...(c.doc_title ? { docTitle: c.doc_title } : {}),
                          ...(c.section_title ? { sectionTitle: c.section_title } : {})
                      }))
                : asArray<Record<string, unknown>>(baselineStory.lore);
        const rawChunks =
            baselineCanonChunks.length > 0
                ? baselineCanonChunks
                : buildUploadLoreChunks(loreTextToUse);
        indexedUploadedChunks = rawChunks;
        const existingKeys = new Set(
            baseMem.canon_entries.map(
                (c) => `${(c.topic || '').toLowerCase()}::${c.statement.toLowerCase()}`
            )
        );
        rawChunks.forEach((chunk, idx) => {
            const topic = String(chunk.topic || chunk.title || '').trim();
            const statement = String(chunk.detail || chunk.content || chunk.text || '').trim();
            if (!statement && !topic) return;
            const key = `${topic.toLowerCase()}::${(statement || topic).toLowerCase()}`;
            if (existingKeys.has(key)) return;
            existingKeys.add(key);
            const entry: CanonEntry = {
                id:
                    typeof chunk.id === 'string' && chunk.id.trim()
                        ? chunk.id.trim()
                        : `canon_up_${Date.now().toString(36)}_${idx}`,
                ...(topic ? { topic } : {}),
                statement: statement || topic,
                entity_ids: [WORLD_SINGLETON_ID],
                category: String(chunk.category || 'general'),
                scope: 'global',
                authority: 'user_canon',
                salience: 0.8,
                created_coord: '0.0',
                valid_from_coord: '0.0',
                parent_canon_id: null,
                status: 'active',
                ...(typeof chunk.docTitle === 'string' && chunk.docTitle
                    ? { doc_title: chunk.docTitle }
                    : {}),
                ...(typeof chunk.sectionTitle === 'string' && chunk.sectionTitle
                    ? { section_title: chunk.sectionTitle }
                    : {})
            };
            baseMem.canon_entries.push(entry);
        });
        uploadedMemory = baseMem;
        const embService = ctx.getEmbeddingService();
        const vecStore = ctx.getVectorStore();
        if (embService?.isConfigured() && vecStore) {
            await syncCanonEmbeddings(
                newStoryId,
                baseMem.canon_entries,
                baseMem.entities,
                embService,
                vecStore
            ).catch((err) => console.warn('[RAG] upload canon sync warning:', err));
        }
        await ctx.updateStoryById(newStoryId, (prev) => {
            const prevMem =
                (prev.memory as UnifiedStoryMemory | undefined)?.version === 1
                    ? (prev.memory as UnifiedStoryMemory)
                    : migrateLegacyStoryToUnifiedMemory({ ...prev } as LegacyMigratableStory);
            const mergedIds = new Set(prevMem.canon_entries.map((c) => c.id));
            const nextEntries = [...prevMem.canon_entries];
            for (const c of baseMem.canon_entries) {
                if (!mergedIds.has(c.id)) nextEntries.push(c);
            }
            return {
                ...prev,
                world_primer: primer || prev.world_primer || null,
                lore: indexedUploadedChunks,
                memory: { ...prevMem, canon_entries: nextEntries }
            };
        });
    }

    let relevantLoreTexts: string[] = [];
    if (primer) {
        const relevantChunks = await retrievePlannerCanon(
            ctx,
            { id: newStoryId, memory: uploadedMemory, lore: indexedUploadedChunks },
            `Concept: ${conceptToUse} Themes and Tone`,
            { limit: 4 }
        );
        relevantLoreTexts = relevantChunks.map((c) => c.text).filter(Boolean);
    }

    const { frozenPrefix, isAudioDrama, lockedAuthors } = buildConceptFrozenPrefix({
        baselineStory,
        conceptToUse,
        authorNoteToUse,
        loreTextToUse,
        primer,
        relevantLoreTexts
    });

    // Pass-2-only candidate names and Pass-3-only state slot catalog stay outside the frozen prefix
    // so neither resource clutters unrelated passes.
    const nameBankBlock = await buildConceptNameBankBlock(ctx, {
        story: baselineStory,
        setting: `${conceptToUse}\n${authorNoteToUse || ''}`,
        avoid: asArray<Record<string, unknown>>(baselineStory.cast).map((c) => asString(c.name))
    });
    const initGenreHint = asString(
        asRecord(baselineStory.style).genre || baselineStory.genre || conceptToUse
    );
    const slotCatalog = listAvailableSlotSummariesForInit(initGenreHint);

    const seriesReturningCast = isSequelStory(baselineStory)
        ? asArray<Record<string, unknown> & { name: string }>(
              asRecord(baselineStory.series).returning_cast
          )
        : [];

    console.log('[initStory] Starting 3-round Tier 0.1: Conceptual Development...');
    ctx.setActivePipelineWork?.({
        mode: 'novel',
        phase: 1,
        elementType: 'story',
        title: titleToUse,
        startedAt: Date.now()
    });

    // Pass 1 of 3 — Authorial Voice, Genre Engine, Prose Style, Premise Pillars & Dilemma
    ctx.setLoadingStep('Setting the voice and premise');
    const pass1Prompt = buildConceptPass1Prompt(frozenPrefix, { isAudioDrama });
    let directionOutput = await ctx.callAI(
        pass1Prompt,
        PROMPTS.conceptualDevelopment,
        false,
        'Conceptual Development (1/3 - Voice & Premise)',
        'dev'
    );
    if (!hasConceptDirectionSignal(directionOutput)) {
        ctx.logPipelineValidation(
            'Conceptual Development Direction',
            false,
            'Voice, genre, and central dilemma were missing.',
            null,
            { tierName: 'Conceptual Development', actionTaken: 'Pass 1 was asked for again.' }
        );
        const directionRetry = await ctx.callAI(
            `${pass1Prompt}\n\n<revision_directive>\nYour previous Pass 1 reply omitted the required XML foundation tags. Return strictly <response> containing <synthesized_authorial_persona>, <genre_pacing_and_dialogue_rules>, <strict_anti_patterns>, <genre_classification>, <tone_and_atmosphere>, <writing_style_description>, <premise_pillars>, and <heart_of_the_dilemma>.\n</revision_directive>`,
            PROMPTS.conceptualDevelopment,
            false,
            'Conceptual Development (1/3 - Direction Retry)',
            'dev'
        );
        if (hasConceptDirectionSignal(directionRetry)) {
            directionOutput = directionRetry;
        }
    }
    const directionBlock = extractEstablishedDirectionBlock(directionOutput, lockedAuthors);

    // Pass 2 of 3 — Core Ensemble (C1–C6)
    ctx.setLoadingStep('Creating the cast');
    const pass2Prompt = buildConceptPass2Prompt(frozenPrefix, directionBlock, { nameBankBlock });
    let ensembleOutput = await ctx.callAI(
        pass2Prompt,
        PROMPTS.conceptualDevelopment,
        false,
        'Conceptual Development (2/3 - Core Ensemble)',
        'dev'
    );

    if (seriesReturningCast.length > 0) {
        // A sequel's lead may change, but must be a character the series already knows.
        const leadName = peekConceptLeadName(ensembleOutput);
        const leadKnown = seriesReturningCast.some(
            (r) => r.name.trim().toLowerCase() === leadName.trim().toLowerCase()
        );
        if (leadName && !leadKnown) {
            ctx.logPipelineValidation(
                'Series Lead Check',
                false,
                `The lead, ${leadName}, is not in the earlier books.`,
                null,
                {
                    tierName: 'Conceptual Development',
                    actionTaken: 'It was asked for again, led by someone who is.'
                }
            );
            ensembleOutput = await ctx.callAI(
                `${pass2Prompt}\n\n<revision_directive>\nC1 (MAIN_CHARACTER) was "${leadName}", who is not in <returning_cast>. The lead of this book MUST be one of: ${seriesReturningCast.map((r) => r.name).join(', ')}. Use the exact name. New characters may fill other corners. Return the complete <response><character_briefs>...</character_briefs></response>.\n</revision_directive>`,
                PROMPTS.conceptualDevelopment,
                false,
                'Conceptual Development (2/3 - Series Lead Retry)',
                'dev'
            );
        }
    }

    const briefCount = countConceptBriefs(ensembleOutput);
    if (briefCount < 2 && seriesReturningCast.length < 2) {
        ctx.logPipelineValidation(
            'Conceptual Development Cast',
            false,
            briefCount === 1 ? 'Only one character came back.' : 'No characters came back.',
            null,
            { tierName: 'Conceptual Development', actionTaken: 'The cast was asked for again.' }
        );
        const castRetry = await ctx.callAI(
            `${pass2Prompt}\n\n<revision_directive>\nYour previous Pass 2 reply omitted the core ensemble. Output ONLY <response><character_briefs>...</character_briefs></response> with 6 named characters (MAIN_CHARACTER C1, THE_CHALLENGER C2, THE_COMFORTER C3, THE_WARNING C4, and everyday supporting characters C5 and C6; omit C5–C6 only for compact short stories or explicitly solitary-isolation premises). Every <name> must be a real character name from the story, never a genre label or place name.\n</revision_directive>`,
            PROMPTS.conceptualDevelopment,
            false,
            'Conceptual Development (2/3 - Cast Recovery)',
            'dev'
        );
        if (countConceptBriefs(castRetry) > briefCount) {
            ensembleOutput = castRetry;
        }
    }
    const ensembleBlock = extractEstablishedEnsembleBlock(ensembleOutput);

    // Pass 3 of 3 — Opening Status Quo, Relationship Matrix & World Memory Seeds
    ctx.setLoadingStep('Grounding the world and ties');
    const pass3Prompt = buildConceptPass3Prompt(frozenPrefix, directionBlock, ensembleBlock, {
        slotCatalog
    });
    let worldOutput = await ctx.callAI(
        pass3Prompt,
        PROMPTS.conceptualDevelopment,
        false,
        'Conceptual Development (3/3 - World & Ties)',
        'dev'
    );
    if (!hasConceptWorldSignal(worldOutput)) {
        ctx.logPipelineValidation(
            'Conceptual Development World',
            false,
            'The opening status quo and relationship matrix were missing.',
            null,
            { tierName: 'Conceptual Development', actionTaken: 'Pass 3 was asked for again.' }
        );
        const worldRetry = await ctx.callAI(
            `${pass3Prompt}\n\n<revision_directive>\nYour previous Pass 3 reply omitted both <status_quo> and <relationship_matrix>. Return strictly <response> containing a 2–3 paragraph <status_quo> featuring the finalized cast and 3–5 named canonical anchor locations, a complete <relationship_matrix> using their exact IDs, plus <tracking_slots>, <initial_season>, and <initial_places>.\n</revision_directive>`,
            PROMPTS.conceptualDevelopment,
            false,
            'Conceptual Development (3/3 - World Retry)',
            'dev'
        );
        if (hasConceptWorldSignal(worldRetry)) {
            worldOutput = worldRetry;
        }
    }

    const conceptOutput = mergeConceptPassOutputs({
        direction: directionOutput,
        ensemble: ensembleOutput,
        worldAndWeb: worldOutput
    });

    return {
        conceptOutput,
        primer,
        indexedUploadedChunks,
        seriesReturningCast,
        passOutputs: {
            direction: directionOutput,
            ensemble: ensembleOutput,
            worldAndWeb: worldOutput
        }
    };
}

export { recoverTier01CharacterBriefs, recoverTier01StatusQuo } from './initStoryConceptRecovery';
