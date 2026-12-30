/**
 * @module pipeline/completeCreation
 * The creation of a story once its cast is there: form, interviews, series plan, story arc and the
 * first facts of the world. `initStory` goes through it at once. After a stop or an error,
 * `finishCreation` goes on from what the story already has. See `docs/STOPPED_CREATION.md`.
 */

import { isArcPlanned } from '@/domain/story';
import { isStatusQuoTopic } from '@/domain/memory';
import { isSeriesStory } from '@/domain/series';
import type { CastMember, UnfinishedCreation } from '@/types';
import { extractTag } from '@/utils';
import { asArray, asRecord, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import type { RelationshipEntry } from './initStoryConceptAudit';
import { runTier02Interviews } from './initStoryInterviews';
import { finalizeInitStoryWorld, runInitStoryArc } from './initStoryWorldAndMemory';
import { runSeriesArchitect } from './seriesPipeline';
import { reportStepFailure } from './stepNotices';
import { chooseStoryForm } from './storyFormChoice';

type Rows = Array<Record<string, unknown>>;

/** What the first answer gave that is not on the story in the same shape. */
export interface CreationParts {
    baselineStory: PipelineStory;
    startingCast: Array<CastMember & Record<string, unknown>>;
    indexedUploadedChunks: Rows;
    uploadedLoreChunks: Rows;
    carriedSeriesLore: Rows;
    relationships: Record<string, RelationshipEntry>;
}

const listOf = (raw: string | null | undefined, separator: RegExp): string[] =>
    String(raw || '')
        .split(separator)
        .map((part) => part.replace(/^[-*]\s+/, '').trim())
        .filter(Boolean);

/** The first facts of the world wait on the story until its memory is made, so a stop keeps them. */
export function readFirstFacts(conceptOutput: string): UnfinishedCreation {
    return {
        interviewed: [],
        tracking_slots: listOf(extractTag(conceptOutput, 'tracking_slots')?.toLowerCase(), /[,;\s]+/),
        season: extractTag(conceptOutput, 'initial_season')?.trim() || '',
        places: [...new Set(listOf(extractTag(conceptOutput, 'initial_places'), /[;\n]+/))].slice(0, 6)
    };
}

/** Shows the story as being made while `run` does it, and says why when it fails. */
export async function whileCreating(
    ctx: PipelineRuntimeContext,
    storyId: string,
    isAutopilot: boolean,
    run: () => Promise<PipelineStory>
): Promise<PipelineStory | undefined> {
    const making = ctx.getInitializingStoryIdRef?.();
    if (making) making.current = storyId;
    ctx.setLoading(true);
    ctx.setInitializingStoryId?.(storyId);
    try {
        return await run();
    } catch (err) {
        // Autopilot says why it stopped itself.
        if (isAutopilot) throw err;
        reportStepFailure(ctx, 'Cast and world not finished', err);
        return undefined;
    } finally {
        // Another story may have started its own creation meanwhile.
        if (!making || making.current === storyId) {
            if (making) making.current = null;
            ctx.setInitializingStoryId?.(null);
        }
        if (!isAutopilot) {
            ctx.setLoading(false);
            ctx.setLoadingStep('');
        }
    }
}

/** Everything after the cast. Works on the story it is given, whichever story is open meanwhile. */
export async function completeCreation(
    ctx: PipelineRuntimeContext,
    created: PipelineStory,
    isAutopilot: boolean,
    parts: CreationParts
): Promise<PipelineStory> {
    const storyId = asString(created.id);
    const { startingCast, indexedUploadedChunks } = parts;
    const facts = created.unfinished_creation as UnfinishedCreation | undefined;
    const style = asRecord(created.style);
    const shared = {
        ctx,
        activeStoryId: storyId,
        startingCast,
        indexedUploadedChunks,
        primer: asString(created.world_primer) || null,
        conceptToUse: asString(created.concept),
        heartOfTheDilemma: asString(created.heart_of_the_dilemma),
        statusQuo: asString(created.status_quo)
    };

    const form = await chooseStoryForm(ctx, { storyId, story: created });
    let story: PipelineStory = form ? { ...created, form } : created;
    story = await runTier02Interviews({
        ...shared,
        initialStoryState: story,
        baselineStory: parts.baselineStory,
        alreadyInterviewed: facts?.interviewed || [],
        genre: asString(style.genre_raw),
        toneAtmosphere: asString(style.tone_raw),
        slopConfig: ctx.getSlopConfig()
    });

    let hasArc = isArcPlanned(story);
    if (!hasArc) {
        // The place of this book in its series comes before the arc.
        if (isSeriesStory(story)) story = await runSeriesArchitect(ctx, storyId, story);
        const arc = await runInitStoryArc({
            ...shared,
            initialStoryState: story,
            isAutopilot,
            authorialPersona: asString(created.synthesized_authorial_persona),
            genreRules: asString(created.genre_pacing_and_dialogue_rules),
            strictAntiPatterns: asString(created.strict_anti_patterns)
        });
        story = arc.storyState;
        hasArc = arc.storyArcGenerated;
    }

    return finalizeInitStoryWorld({
        ctx,
        activeStoryId: storyId,
        initialStoryState: story,
        isAutopilot,
        storyArcGenerated: hasArc,
        statusQuo: shared.statusQuo,
        primer: shared.primer,
        uploadedLoreChunks: parts.uploadedLoreChunks,
        carriedSeriesLore: parts.carriedSeriesLore,
        startingCast,
        relationships: parts.relationships,
        trackingSlots: facts?.tracking_slots,
        initialSeason: facts?.season,
        initialPlaces: facts?.places
    });
}

/** Goes on with a creation that was stopped, or that an error ended, after the cast was there. */
export async function finishCreation(
    ctx: PipelineRuntimeContext,
    isAutopilot = false
): Promise<PipelineStory | undefined> {
    const story = ctx.getStory();
    if (!story.unfinished_creation) return undefined;
    return whileCreating(ctx, asString(story.id), isAutopilot, () => {
        const notes = (asArray(story.lore) as Rows).filter((note) => !isStatusQuoTopic(asString(note.topic)));
        return completeCreation(ctx, story, isAutopilot, {
            baselineStory: story,
            startingCast: JSON.parse(JSON.stringify(asArray(story.cast))),
            indexedUploadedChunks: notes,
            uploadedLoreChunks: notes,
            carriedSeriesLore: [],
            relationships: asRecord(story.relationships) as Record<string, RelationshipEntry>
        });
    });
}
