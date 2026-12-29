/**
 * @module pipeline/initStoryConceptRecovery
 * Focused Tier 0.1 recovery calls when Conceptual Development omits or corrupts
 * `<character_briefs>` or `<status_quo>`.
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
    const authorNoteBlock = trimmedAuthorNote ? `\n<author_note>\n${trimmedAuthorNote}\n</author_note>` : '';
    const returningBlock =
        seriesReturningCast.length > 0
            ? `\n<returning_cast>\n${seriesReturningCast.map((r) => `- ${r.name}`).join('\n')}\n</returning_cast>`
            : '';
    const recoveryPrompt = `<concept>${conceptToUse}</concept>${authorNoteBlock}
${genre ? `<genre>${genre}</genre>\n` : ''}${toneAtmosphere ? `<tone>${toneAtmosphere}</tone>\n` : ''}${heartOfTheDilemma ? `<heart_of_the_dilemma>${heartOfTheDilemma}</heart_of_the_dilemma>\n` : ''}${statusQuo ? `<status_quo>${statusQuo}</status_quo>\n` : ''}${returningBlock}

Your previous Conceptual Development response omitted the core ensemble. Output ONLY <response><character_briefs>...</character_briefs><relationship_matrix>...</relationship_matrix></response> with 6 named characters (MAIN_CHARACTER C1, THE_CHALLENGER C2, THE_COMFORTER C3, THE_WARNING C4, and secondary supporting characters C5 and C6 grounded in <status_quo>; omit C5–C6 only for compact short stories or solitary-isolation premises). Every <name> must be a real character name from the story, never a genre label or city name.`;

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
    const authorNoteBlock = trimmedAuthorNote ? `\n<author_note>\n${trimmedAuthorNote}\n</author_note>` : '';
    const recoveryPrompt = `<concept>${conceptToUse}</concept>${authorNoteBlock}
${genre ? `<genre>${genre}</genre>\n` : ''}${toneAtmosphere ? `<tone>${toneAtmosphere}</tone>\n` : ''}${heartOfTheDilemma ? `<heart_of_the_dilemma>${heartOfTheDilemma}</heart_of_the_dilemma>\n` : ''}${castSummary ? `<cast_list>\n${castSummary}\n</cast_list>\n` : ''}

Your previous Conceptual Development response omitted a valid <status_quo> section. Output ONLY <response><status_quo>...</status_quo></response> containing 2–3 concrete paragraphs grounding the protagonist's lived-in normal world BEFORE the inciting incident disrupts it: include 3–5 named canonical anchor locations, active everyday routines and relationships with the cast (including secondary support characters C5–C6), one subtle hairline crack showing why this equilibrium cannot hold, and ordinary details that prepare the coming turn without staging the inciting incident itself.`;

    return ctx.callAI(
        recoveryPrompt,
        PROMPTS.conceptualDevelopment,
        false,
        'Conceptual Development (0.1) - Status Quo Recovery',
        'dev'
    );
}
