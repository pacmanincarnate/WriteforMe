/**
 * @module pipeline/storySetupBuilder
 * Setup-to-Story entity creation, story activation, and initStory baseline resolution.
 */

import { DEFAULT_STORY_FORM, DEFAULT_STORY_FORM_ID } from '@/config';
import { createDefaultStoryTemplate } from '@/domain/lifecycle';
import { buildUploadLoreChunks } from '@/domain/lore';
import { createSerialInfo } from '@/domain/serial';
import { createSeriesOpener, isSeriesStory } from '@/domain/series';
import {
    computePacingRanges,
    CONTENT_PRESETS,
    contentDialFromPreset,
    LENGTH_CONTROL,
    STORY_FORM_AUTO,
    type ContentPreset
} from '@/domain/story';
import { logStore, storyFormById, storyStore } from '@/services/storage';
import { usePipelineStore } from '@/stores';
import type { UnifiedStoryMemory } from '@/types';
import {
    asArray,
    asNumber,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';

/** True for Book 2 onward of a series: a story seeded from a finished book. */
export function isSequelStory(story: PipelineStory | null | undefined): boolean {
    return isSeriesStory(story) && asNumber(asRecord(story?.series).book_number, 1) > 1;
}

export interface CreateStoryFromSetupOptions {
    navigateToOverview?: boolean;
}

export interface CreatedStoryResult {
    storyId: string;
    story: PipelineStory;
    loreText: string;
}

export interface InitStoryOptions {
    existingStory?: PipelineStory | null;
    fromSetup?: boolean;
}

export interface ResolvedInitBaseline {
    newStoryId: string;
    baselineStory: PipelineStory;
    loreTextToUse: string;
    conceptToUse: string;
    titleToUse: string;
    authorNoteToUse: string;
    writingModeToUse: string;
    bookTypeToUse: string;
    customWordsToUse: string | number;
}

/** Saves a freshly built story document and makes it the active story. */
export async function activateCreatedStory(
    ctx: PipelineRuntimeContext,
    newStoryId: string,
    createdStory: PipelineStory
): Promise<void> {
    await storyStore.saveStory(newStoryId, createdStory);
    await logStore.saveLogs(newStoryId, []);

    const skipRef = ctx.getSkipNextIdbHydrationIdRef?.();
    if (skipRef) skipRef.current = newStoryId;
    const initMountRef = ctx.getIsInitialMountRef?.();
    if (initMountRef) initMountRef.current = false;

    ctx.setSelectedAct?.(null);
    ctx.setSelectedSequence?.(null);
    ctx.setSelectedScene?.(null);
    const logHydratedRef = ctx.getIsLogHydratedRef?.();
    if (logHydratedRef) logHydratedRef.current = false;
    usePipelineStore.getState().hydratePromptLog(newStoryId, []);
    ctx.setWorldPrimer(null);

    const snapshotsMap = ctx.getStorySnapshotsByIdMap?.();
    if (snapshotsMap) snapshotsMap[newStoryId] = createdStory;
    ctx.setStory(createdStory);
    const hydratedRef = ctx.getHasHydratedStoryRef?.();
    if (hydratedRef) hydratedRef.current = true;
    ctx.setActiveStoryId?.(newStoryId);
}

/** The length asked for on New Story, in words. */
export function setupTargetWords(draft: {
    inputBookType?: string;
    inputCustomWords?: string | number;
}): number {
    const asked =
        draft.inputBookType === 'custom'
            ? parseInt(String(draft.inputCustomWords || ''), 10)
            : LENGTH_CONTROL.BOOK_TYPES[draft.inputBookType || 'popular']?.words;
    return asked || LENGTH_CONTROL.DEFAULT_TARGET_WORDS;
}

/** Creates and persists a new Story document from the current Setup Wizard draft. */
export async function createStoryEntityFromSetup(
    ctx: PipelineRuntimeContext,
    { navigateToOverview = true }: CreateStoryFromSetupOptions = {}
): Promise<CreatedStoryResult | null> {
    const setupDraft = ctx.getSetupDraft?.() || {};
    const conceptToUse = (setupDraft.inputConcept || '').trim();
    if (!conceptToUse) return null;

    const capturedTitle = (setupDraft.inputTitle || '').trim() || 'My New Story';
    const capturedAuthorNote = setupDraft.inputAuthorNote || '';
    const capturedWritingMode = setupDraft.inputWritingMode || 'novel';
    const capturedContentPreset =
        setupDraft.inputContentPreset && setupDraft.inputContentPreset in CONTENT_PRESETS
            ? (setupDraft.inputContentPreset as ContentPreset)
            : null;
    const rawFormId = (setupDraft.inputStoryForm || '').trim();
    const wantsAutoForm = !rawFormId || rawFormId === STORY_FORM_AUTO;
    const capturedForm = wantsAutoForm
        ? null
        : rawFormId === DEFAULT_STORY_FORM_ID
          ? DEFAULT_STORY_FORM
          : storyFormById(rawFormId);
    const capturedBookType = setupDraft.inputBookType || 'popular';
    const capturedLoreText = setupDraft.importedLoreText || '';
    const capturedSeriesOpener = Boolean(setupDraft.inputSeriesOpener);
    const capturedSeriesTitle = (setupDraft.inputSeriesTitle || '').trim();
    // A serial is always a series: each arc is one book of it.
    const capturedSerial = Boolean(setupDraft.inputSerial);
    const capturedSerialRotation = setupDraft.inputSerialRotation === 'ensemble' ? 'ensemble' : 'anchored';

    const newStoryId = `story_${Date.now()}`;
    const resolvedTargetWords = setupTargetWords(setupDraft);
    const baselineRanges = computePacingRanges(resolvedTargetWords, 0);
    const baselineSeqRanges = asRecord(baselineRanges.scenes_per_sequence);
    const rawUploadChunks =
        capturedLoreText && capturedLoreText.trim().length > 0
            ? buildUploadLoreChunks(capturedLoreText)
            : [];

    const baseTemplate = createDefaultStoryTemplate(newStoryId) as unknown as PipelineStory;
    const styleSeed = setupDraft.inputStyleSeed;
    const isAudioDramaMode = capturedWritingMode === 'audio_drama';
    const seededStyle =
        styleSeed &&
        ((!isAudioDramaMode && (styleSeed.pov || styleSeed.tense || styleSeed.pov_note)) ||
            styleSeed.authorial_triangulation ||
            styleSeed.mood)
            ? {
                  ...asRecord(baseTemplate.style),
                  ...(!isAudioDramaMode && styleSeed.pov ? { pov: styleSeed.pov } : {}),
                  ...(!isAudioDramaMode && styleSeed.tense ? { tense: styleSeed.tense } : {}),
                  ...(!isAudioDramaMode && styleSeed.pov_note ? { pov_note: styleSeed.pov_note } : {}),
                  ...(styleSeed.authorial_triangulation
                      ? { authorial_triangulation: styleSeed.authorial_triangulation }
                      : {}),
                  ...(styleSeed.mood ? { mood: styleSeed.mood } : {})
              }
            : null;

    const createdStory: PipelineStory = {
        ...baseTemplate,
        id: newStoryId,
        title: capturedTitle,
        writing_mode: capturedWritingMode,
        book_type: capturedBookType,
        target_word_count: resolvedTargetWords,
        concept: conceptToUse,
        author_note: capturedAuthorNote,
        ...(seededStyle ? { style: seededStyle } : {}),
        ...(capturedContentPreset ? { content_dial: contentDialFromPreset(capturedContentPreset) } : {}),
        // The story keeps its own copy of the form, so a later change to the bank does not reshape it.
        ...(capturedForm
            ? { form: { ...structuredClone(capturedForm), chosen_by: 'writer' as const } }
            : {}),
        ...(wantsAutoForm ? { form_choice: STORY_FORM_AUTO } : {}),
        lore: rawUploadChunks,
        threads: [
            {
                id: 'T1',
                name: 'Main Plot Thread (A-Story)',
                description:
                    'The central external conflict and physical stakes driving the plot forward.'
            },
            {
                id: 'T2',
                name: 'Relationship / Thematic Mirror (B-Story)',
                description:
                    'Relationship dynamics and personal vulnerability testing the core thematic argument.'
            },
            {
                id: 'T3',
                name: 'Internal Arc (C-Story)',
                description:
                    "The protagonist's internal psychological evolution from their core flaw/lie to hard-won truth."
            }
        ],
        generation_ranges: {
            scenes_per_sequence: {
                min: baselineSeqRanges.min,
                max: baselineSeqRanges.max,
                justification: baselineSeqRanges.justification
            }
        },
        ...(capturedSeriesOpener || capturedSerial
            ? { series: createSeriesOpener(capturedSeriesTitle, capturedTitle), open_threads: [] }
            : {}),
        ...(capturedSerial ? { serial: createSerialInfo({ rotation: capturedSerialRotation }) } : {})
    };

    const pendingSetupLore = ctx.getPendingSetupLoreMap?.();
    if (pendingSetupLore && capturedLoreText && capturedLoreText.trim().length > 0) {
        pendingSetupLore[newStoryId] = capturedLoreText;
    }

    try {
        const existingDefault = (await storyStore.loadStory('story_default')) as PipelineStory | null;
        if (
            existingDefault &&
            !existingDefault.concept &&
            !existingDefault.status_quo &&
            (!existingDefault.cast || asArray(existingDefault.cast).length === 0) &&
            (!existingDefault.acts || asArray(existingDefault.acts).length === 0) &&
            (!existingDefault.sequences || asArray(existingDefault.sequences).length === 0) &&
            Object.keys(asRecord(existingDefault.prose)).length === 0 &&
            (!existingDefault.title || existingDefault.title === 'Untitled Story')
        ) {
            await storyStore.deleteStory('story_default');
        }
    } catch {
        // Ignore cleanup errors for untouched default placeholder
    }

    await activateCreatedStory(ctx, newStoryId, createdStory);

    ctx.clearSetupDraft?.();

    if (navigateToOverview) {
        ctx.setView?.('dashboard');
    }
    ctx.refreshLibrary?.().catch((err) => {
        console.warn('Failed refreshing library after story creation:', err);
    });

    return {
        storyId: newStoryId,
        story: createdStory,
        loreText: capturedLoreText
    };
}

/** Resolves the target story, concept, and uploaded lore from options, setup draft, or active story. */
export async function resolveInitBaseline(
    ctx: PipelineRuntimeContext,
    isAutopilot: boolean,
    opts: InitStoryOptions
): Promise<ResolvedInitBaseline | null> {
    let newStoryId: string | null;
    let baselineStory: PipelineStory;
    let loreTextToUse: string;
    let conceptToUse: string;
    let titleToUse: string;
    let authorNoteToUse: string;
    let writingModeToUse: string;
    let bookTypeToUse: string;
    let customWordsToUse: string | number;

    const setupDraft = ctx.getSetupDraft?.() || {};
    const pendingSetupLore = ctx.getPendingSetupLoreMap?.() || {};
    const snapshotsMap = ctx.getStorySnapshotsByIdMap?.() || {};

    if (opts.existingStory && opts.existingStory.id) {
        baselineStory = opts.existingStory;
        newStoryId = asString(baselineStory.id);
        conceptToUse = asString(baselineStory.concept).trim();
        if (!conceptToUse) return null;
        titleToUse = asString(baselineStory.title) || 'My New Story';
        authorNoteToUse = asString(baselineStory.author_note);
        writingModeToUse = asString(baselineStory.writing_mode) || 'novel';
        bookTypeToUse = asString(baselineStory.book_type) || 'popular';
        customWordsToUse = Number(baselineStory.target_word_count || 80000);
        const memForLore = baselineStory.memory as UnifiedStoryMemory | undefined;
        const existingLoreText =
            memForLore?.version === 1 && memForLore.canon_entries.length > 0
                ? memForLore.canon_entries
                      .filter((c) => c.status === 'active')
                      .map((c) => c.statement)
                      .filter(Boolean)
                      .join('\n\n')
                : asArray<Record<string, unknown>>(baselineStory.lore)
                      .map((c) => asString(c.detail))
                      .filter(Boolean)
                      .join('\n\n');
        loreTextToUse = pendingSetupLore[newStoryId] || existingLoreText;
        delete pendingSetupLore[newStoryId];
        // A sequel's lore was carried over already organised; it is not distilled again.
        if (isSequelStory(baselineStory)) loreTextToUse = '';
        snapshotsMap[newStoryId] = baselineStory;
        if (!isAutopilot) ctx.setView?.('dashboard');
    } else if (
        opts.fromSetup ||
        ctx.getView?.() === 'setup' ||
        (setupDraft.inputConcept && setupDraft.inputConcept.trim())
    ) {
        const created = await createStoryEntityFromSetup(ctx, {
            navigateToOverview: !isAutopilot || ctx.getView?.() === 'setup'
        });
        if (!created) return null;
        newStoryId = created.storyId;
        baselineStory = created.story;
        conceptToUse = asString(baselineStory.concept);
        titleToUse = asString(baselineStory.title) || 'My New Story';
        authorNoteToUse = asString(baselineStory.author_note);
        writingModeToUse = asString(baselineStory.writing_mode) || 'novel';
        bookTypeToUse = asString(baselineStory.book_type) || 'popular';
        customWordsToUse = Number(baselineStory.target_word_count || 80000);
        loreTextToUse = created.loreText || '';
        delete pendingSetupLore[newStoryId];
    } else {
        const existing = ctx.getStory();
        conceptToUse = asString(existing?.concept).trim();
        if (!conceptToUse) return null;
        const existingId = asString(existing?.id);
        newStoryId =
            existingId && existingId !== 'story_default' ? existingId : `story_${Date.now()}`;
        baselineStory = {
            ...(createDefaultStoryTemplate(newStoryId) as unknown as PipelineStory),
            ...(existing || {}),
            id: newStoryId
        };
        titleToUse = asString(baselineStory.title) || 'My New Story';
        authorNoteToUse = asString(baselineStory.author_note);
        writingModeToUse = asString(baselineStory.writing_mode) || 'novel';
        bookTypeToUse = asString(baselineStory.book_type) || 'popular';
        customWordsToUse = Number(baselineStory.target_word_count || 80000);
        const memForLore = baselineStory.memory as UnifiedStoryMemory | undefined;
        loreTextToUse =
            memForLore?.version === 1 && memForLore.canon_entries.length > 0
                ? memForLore.canon_entries
                      .filter((c) => c.status === 'active')
                      .map((c) => c.statement)
                      .filter(Boolean)
                      .join('\n\n')
                : asArray<Record<string, unknown>>(baselineStory.lore)
                      .map((c) => asString(c.detail))
                      .filter(Boolean)
                      .join('\n\n');
        await storyStore.saveStory(newStoryId, baselineStory);
        await logStore.saveLogs(newStoryId, []);
        const skipRef = ctx.getSkipNextIdbHydrationIdRef?.();
        if (skipRef) skipRef.current = newStoryId;
        const initMountRef = ctx.getIsInitialMountRef?.();
        if (initMountRef) initMountRef.current = false;
        snapshotsMap[newStoryId] = baselineStory;
        ctx.setStory(baselineStory);
        const hydratedRef = ctx.getHasHydratedStoryRef?.();
        if (hydratedRef) hydratedRef.current = true;
        const logHydratedRef = ctx.getIsLogHydratedRef?.();
        if (logHydratedRef) logHydratedRef.current = false;
        usePipelineStore.getState().hydratePromptLog(newStoryId, []);
        ctx.setActiveStoryId?.(newStoryId);
        if (!isAutopilot) ctx.setView?.('dashboard');
        ctx.refreshLibrary?.().catch(() => {});
    }
    return {
        newStoryId,
        baselineStory,
        loreTextToUse,
        conceptToUse,
        titleToUse,
        authorNoteToUse,
        writingModeToUse,
        bookTypeToUse,
        customWordsToUse
    };
}
