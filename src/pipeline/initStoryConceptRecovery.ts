/**
 * @module pipeline/initStoryConceptRecovery
 * Focused Tier 0.1 fallback recovery calls when Conceptual Development omits or corrupts
 * `<character_briefs>` or `<status_quo>` even after in-round Pass 2/Pass 3 retries.
 */

import { PROMPTS } from '@/prompts';
import type { PipelineRuntimeContext } from './context';

/** Focused cast-recovery call when Tier 0.1 omitted `<character_briefs>`. */
export async function recoverTier01CharacterBriefs(args: {
    ctx: PipelineRuntimeContext;
    conceptToUse: string;
    authorNote?: string;
    heartOfTheDilemma: string;
    statusQuo: string;
    genre: string;
    toneAtmosphere: string;
    seriesReturningCast: Array<Record<string, unknown> & { name: string }>;
}): Promise<string> {
    const {
        ctx,
        conceptToUse,
        authorNote = '',
        heartOfTheDilemma,
        statusQuo,
        genre,
        toneAtmosphere,
        seriesReturningCast
    } = args;
    const trimmedAuthorNote = authorNote.trim();
    const authorNoteBlock = trimmedAuthorNote
        ? `\n<author_direction>\n<author_note>\n${trimmedAuthorNote}\n</author_note>\n</author_direction>`
        : '';
    const returningBlock =
        seriesReturningCast.length > 0
            ? `\n<returning_cast>\n${seriesReturningCast.map((r) => `- ${r.name}`).join('\n')}\n</returning_cast>`
            : '';
    const directionParts = [
        genre ? `<genre_classification>${genre}</genre_classification>` : '',
        toneAtmosphere ? `<tone_and_atmosphere>${toneAtmosphere}</tone_and_atmosphere>` : '',
        heartOfTheDilemma
            ? `<heart_of_the_dilemma>${heartOfTheDilemma}</heart_of_the_dilemma>`
            : ''
    ].filter(Boolean);
    const directionBlock = directionParts.length
        ? `\n<established_story_direction>\n${directionParts.join('\n')}\n</established_story_direction>`
        : '';
    const statusQuoBlock = statusQuo ? `\n<status_quo>${statusQuo}</status_quo>` : '';

    const recoveryPrompt = `<concept>${conceptToUse}</concept>${authorNoteBlock}${directionBlock}${statusQuoBlock}${returningBlock}

<recovery_directive>
Your previous Conceptual Development response omitted the core ensemble. Output ONLY <response><character_briefs>...</character_briefs><relationship_matrix>...</relationship_matrix></response> with 6 named characters (MAIN_CHARACTER C1, THE_CHALLENGER C2, THE_COMFORTER C3, THE_WARNING C4, and everyday supporting characters C5 and C6 grounded in the opening world; omit C5–C6 only for compact short stories or explicitly solitary-isolation premises). Every <name> must be a real character name from the story, never a genre label or place name.
</recovery_directive>

${PROMPTS.conceptEnsembleTask}`;

    return ctx.callAI(
        recoveryPrompt,
        PROMPTS.conceptualDevelopment,
        false,
        'Conceptual Development (0.1) - Cast Recovery',
        'dev'
    );
}

/** Focused status-quo recovery call when Tier 0.1 omitted or corrupted `<status_quo>`. */
export async function recoverTier01StatusQuo(args: {
    ctx: PipelineRuntimeContext;
    conceptToUse: string;
    authorNote?: string;
    heartOfTheDilemma: string;
    genre: string;
    toneAtmosphere: string;
    castSummary: string;
}): Promise<string> {
    const {
        ctx,
        conceptToUse,
        authorNote = '',
        heartOfTheDilemma,
        genre,
        toneAtmosphere,
        castSummary
    } = args;
    const trimmedAuthorNote = authorNote.trim();
    const authorNoteBlock = trimmedAuthorNote
        ? `\n<author_direction>\n<author_note>\n${trimmedAuthorNote}\n</author_note>\n</author_direction>`
        : '';
    const directionParts = [
        genre ? `<genre_classification>${genre}</genre_classification>` : '',
        toneAtmosphere ? `<tone_and_atmosphere>${toneAtmosphere}</tone_and_atmosphere>` : '',
        heartOfTheDilemma
            ? `<heart_of_the_dilemma>${heartOfTheDilemma}</heart_of_the_dilemma>`
            : ''
    ].filter(Boolean);
    const directionBlock = directionParts.length
        ? `\n<established_story_direction>\n${directionParts.join('\n')}\n</established_story_direction>`
        : '';
    const castBlock = castSummary ? `\n<cast_list>\n${castSummary}\n</cast_list>` : '';

    const recoveryPrompt = `<concept>${conceptToUse}</concept>${authorNoteBlock}${directionBlock}${castBlock}

<recovery_directive>
Your previous Conceptual Development response omitted a valid <status_quo> section. Output ONLY <response><status_quo>...</status_quo></response> containing 2–3 concrete paragraphs grounding the protagonist's lived-in normal world BEFORE the inciting incident disrupts it: include 3–5 named canonical anchor locations, active everyday routines and relationships featuring the cast in <cast_list> (including secondary support characters C5–C6), one subtle hairline crack showing why this equilibrium cannot hold, and ordinary details that prepare the coming turn without staging the inciting incident itself.
</recovery_directive>`;

    return ctx.callAI(
        recoveryPrompt,
        PROMPTS.conceptualDevelopment,
        false,
        'Conceptual Development (0.1) - Status Quo Recovery',
        'dev'
    );
}
