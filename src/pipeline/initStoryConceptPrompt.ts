/**
 * @module pipeline/initStoryConceptPrompt
 * World-lore distillation/upload ingestion and Tier 0.1 Conceptual Development
 * prompt + AI call (with returning-cast series lead validation retry).
 */

import { buildUploadLoreChunks } from '@/domain/lore';
import { formatSerialCastBlock } from '@/domain/serial';
import { formatSeriesConceptRules, formatSeriesContext } from '@/domain/series';
import { PROMPTS } from '@/prompts';
import type { LoreItem, Story } from '@/types';
import { decodeXmlEntities, extractTag, extractTagList } from '@/utils';
import {
    asArray,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { distillLore, ingestLoreBatch } from './lorePipeline';
import { buildConceptNameBankBlock } from './nameBank';
import { isSequelStory } from './storySetupBuilder';

/** Reads the lead's name out of raw Tier 0.1 output without running the full cast parse. */
function peekConceptLeadName(conceptOutput: string): string {
    const briefs = extractTagList(extractTag(conceptOutput, 'character_briefs') || conceptOutput, 'brief');
    const lead =
        briefs.find((b) => /MAIN_CHARACTER/i.test(extractTag(b, 'corner_role'))) || briefs[0] || '';
    return decodeXmlEntities(extractTag(lead, 'name') || '').trim();
}

export interface Tier01ConceptCallResult {
    conceptOutput: string;
    primer: string | null;
    indexedUploadedChunks: Array<Record<string, unknown>>;
    seriesReturningCast: Array<Record<string, unknown> & { name: string }>;
}

/** Distills uploaded lore if present, builds the Tier 0.1 prompt, and calls Conceptual Development. */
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
    // Both series blocks are empty strings for a standalone story.
    let finalPrompt = `${formatSeriesContext(baselineStory)}${formatSerialCastBlock(baselineStory as Partial<Story>)}${formatSeriesConceptRules(baselineStory)}<concept>${conceptToUse}</concept>`;
    const primer =
        loreTextToUse && loreTextToUse.trim().length > 0
            ? await distillLore(ctx, loreTextToUse, { storyId: newStoryId })
            : null;
    let indexedUploadedChunks: Array<Record<string, unknown>> = [];
    if (loreTextToUse && loreTextToUse.trim().length > 0) {
        const baselineLore = asArray<Record<string, unknown>>(baselineStory.lore);
        const rawChunks =
            baselineLore.length > 0 ? baselineLore : buildUploadLoreChunks(loreTextToUse);
        indexedUploadedChunks = await ingestLoreBatch(ctx, rawChunks, {
            clearExisting: true,
            storyId: newStoryId
        });
        if (!indexedUploadedChunks || indexedUploadedChunks.length === 0) {
            indexedUploadedChunks = rawChunks;
        }
        await ctx.updateStoryById(newStoryId, (prev) => ({
            ...prev,
            world_primer: primer || prev.world_primer || null,
            lore: indexedUploadedChunks
        }));
    }
    if (primer) {
        finalPrompt += `\n\n<world_primer>${primer}</world_primer>`;
        const relevantChunks = await ctx.retrieveContext(
            `Concept: ${conceptToUse} Themes and Tone`,
            0.6,
            null,
            indexedUploadedChunks as unknown as LoreItem[]
        );
        if (relevantChunks.length > 0) {
            finalPrompt += `\n\n<relevant_lore>${relevantChunks.map((c) => c.text).join('\n')}</relevant_lore>`;
        }
    } else if (loreTextToUse && loreTextToUse.trim().length > 0) {
        finalPrompt += `\n\n<author_lore_notes>${loreTextToUse}</author_lore_notes>`;
    } else if (isSequelStory(baselineStory) && asString(baselineStory.world_primer).trim()) {
        finalPrompt += `\n\n<world_primer>${asString(baselineStory.world_primer)}</world_primer>`;
    }

    // Real names for the story's time and place; empty when the name bank is off.
    const nameBankBlock = await buildConceptNameBankBlock(ctx, {
        story: baselineStory,
        setting: `${conceptToUse}\n${authorNoteToUse || ''}`,
        avoid: asArray<Record<string, unknown>>(baselineStory.cast).map((c) => asString(c.name))
    });
    if (nameBankBlock) finalPrompt += `\n\n${nameBankBlock}`;

    finalPrompt += `\n\n<output_format_description>
FORMATTING DIRECTIVE: Return your response strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

Output Schema:
<response>
  <genre_classification>
    Identify the primary narrative engine based on the user's concept.
    - CONTRADICTION SYNTHESIS: If the concept contains conflicting ideas or tones, DO NOT dilute them. Synthesize them into a highly specific, original sub-genre (e.g., if asked for a comedy and a gritty thriller, define exactly how the humor weaponizes the grit).
    - TROPES: Name one genre convention this story will play straight, and one it must ruthlessly subvert to defy reader expectations.
    - BOUNDARIES: Define the inviolable rules and hard constraints governing this story's universe. Structure as two clear categories:
      * INVIOLABLE RULES: Core truths the narrative must always honor (e.g., "Magic has a physical cost — every spell damages the caster's body", "The romance builds through quiet, mundane intimacy, never grand public gestures", "Death is permanent — no resurrection, no loopholes").
      * FORBIDDEN ELEMENTS: Specific elements, tones, or scenarios that would break this story's internal logic or genre contract (e.g., "No deus ex machina rescues", "No characters breaking the fourth wall", "No sanitized violence — if someone is hurt, it has real consequences").
      WARNING: Do NOT list positive themes, genre descriptions, plot goals, or story premises here. This field defines the load-bearing walls and hard limits — the structural rules that every agent writing this story must respect.
  </genre_classification>
  <tone_and_atmosphere>
    Define the psychological weight and atmospheric pressure of the world.
    - AUTHORIAL TRIANGULATION: Name 2 to 3 disparate, highly distinct published authors whose styles, when blended, perfectly capture this unique tone.
    - SENSORY DIRECTIVE AND PERFORMER'S LENS: Instruct the downstream writer on HOW to filter descriptions and embody the characters. Do not list static smells or sounds. Instead, dictate the lens: Does the narrative linger on worn, rain-slicked decay and sudden street hazards (Noir)? Does it obsess over the crushing weight of history and scale (Epic Fantasy)? Crucially, provide guidance on how the narrative lens shifts dynamically during different moments (action, reflection, dialogue) to prevent the prose from falling into a repetitive, monotone rhythm. Give the writer permission to breathe and vary their focus based on the context of the scene.
  </tone_and_atmosphere>
  <writing_style_description>
    Provide an evocative, clear stylistic guide for the prose generator. You must define:
    1. FOCALIZER BIAS: Dictate exactly how the protagonist's internal biases and flaws distort what the narrative camera notices.
    2. SYNTACTIC RHYTHM: Dictate the required sentence structure and cadence, mandating organic sentence variety (modulating between crisp action clauses and flowing, musical compound sentences). Explicitly prohibit telegraphic strings of ultra-short fragments (e.g., chains of <= 3-word sentences) or rigid binary whiplash between extremes.
    3. ANTI-PATTERNS: Name one specific stylistic habit or crutch this book must avoid at all costs.
  </writing_style_description>
  <heart_of_the_dilemma>A single, universal human dilemma (1-2 sentences in everyday language, calibrated to this genre) that all characters reflect from different angles.</heart_of_the_dilemma>
  <status_quo>Comprehensive, multi-paragraph detailing of the setting, rules, history, societal structures, and normal world status quo in its baseline equilibrium before the plot begins.</status_quo>
  <narrator_vocal_cadence>7-Component Voice Design profile for the Story Narrator (Gender + Age + Pitch + Pace + Emotion + Characteristics + Use case). Must be 15-40 words (2-3 natural sentences), objective physical vocal qualities, no names. Example: "A middle-aged male voice, early forties, deep baritone with a rich, magnetic tone and smooth resonance. Moderate, deliberate pace with a calm, composed delivery. Suitable for literary audiobook narration or documentary broadcast."</narrator_vocal_cadence>
  <character_briefs>
    <!-- FOUR-CORNER CHARACTER WEB MANDATE: C1 through C4 MUST reflect the 4 corners of <heart_of_the_dilemma>:
         C1: MAIN_CHARACTER (Protagonist with Safety Habit)
         C2: THE_CHALLENGER (The New Way / Foil who pushes C1 out of their shell)
         C3: THE_COMFORTER (The Safe Way / Warm validating ally who enables the Safety Habit)
         C4: THE_WARNING (The Cost / Opponent who took the Safety Habit too far)
         C5-C6 (Optional): Additional supporting cast if needed.
         <role> is ONLY a 1-3 word label (Protagonist, Ensemble Main, Antagonist, Love Interest, Mentor, Foil, Confidant, Supporting, Side, Minor). Never a sentence. The description of the character goes in <summary>. -->
    <brief>
      <id>C1</id>
      <name>Protagonist Name</name>
      <corner_role>MAIN_CHARACTER</corner_role>
      <role>Protagonist</role>
      <summary>Who they are: their place in the world, their ordinary life and their primary conflict (2-4 sentences).</summary>
      <core_flaw>Their Safety Habit (the believed lie or defense mechanism they rely on to protect themselves).</core_flaw>
      <why_it_makes_sense>Why this habit is understandable, sympathetic, and earned in their past or work.</why_it_makes_sense>
      <what_it_costs_them>The quiet toll, personal cost, or limitation this habit causes.</what_it_costs_them>
      <core_desire>The deep human hunger beneath their choices.</core_desire>
      <vocal_cadence>Bespoke 7-Component voice profile specific to C1 (Gender + Age + Pitch + Pace + Emotion + Characteristics + Use case; 15-40 words in 2-3 natural sentences; must contrast with C2-C4; no names).</vocal_cadence>
    </brief>
    <brief>
      <id>C2</id>
      <name>Challenger Name</name>
      <corner_role>THE_CHALLENGER</corner_role>
      <role>Foil, Love Interest, Mentor or another 1-3 word label</role>
      <summary>Who they are and how they pull the protagonist out of their comfort zone (2-4 sentences).</summary>
      <way_of_living>How they naturally live the opposite approach to C1's Safety Habit.</way_of_living>
      <why_it_is_appealing>Why their perspective is magnetic, refreshing, or challenging to C1.</why_it_is_appealing>
      <core_flaw>Their own distinct blind spot or personal struggle (never an infallible saint or therapist).</core_flaw>
      <core_desire>What they yearn for from life and their bond with C1.</core_desire>
      <vocal_cadence>Bespoke 7-Component voice profile specific to C2 (Gender + Age + Pitch + Pace + Emotion + Characteristics + Use case; 15-40 words in 2-3 natural sentences; must contrast with C1, C3, C4; no names).</vocal_cadence>
    </brief>
    <brief>
      <id>C3</id>
      <name>Comforter Name</name>
      <corner_role>THE_COMFORTER</corner_role>
      <role>Confidant, Mentor, Supporting or another 1-3 word label</role>
      <summary>Who they are and how they validate and comfort C1 while enabling their limitation (2-4 sentences).</summary>
      <shared_outlook>How they share, validate, or reinforce C1's Safety Habit.</shared_outlook>
      <why_they_are_tempting>The genuine warmth, loyalty, safety, or understanding they offer.</why_they_are_tempting>
      <the_hidden_trap>How their support quietly keeps C1 safe but trapped or stagnant.</the_hidden_trap>
      <core_flaw>Their protective avoidance or fear of disruption.</core_flaw>
      <core_desire>Their deep yearning for security, peace, or preserving the bond.</core_desire>
      <vocal_cadence>Bespoke 7-Component voice profile specific to C3 (Gender + Age + Pitch + Pace + Emotion + Characteristics + Use case; 15-40 words in 2-3 natural sentences; must contrast with C1, C2, C4; no names).</vocal_cadence>
    </brief>
    <brief>
      <id>C4</id>
      <name>Warning Name</name>
      <corner_role>THE_WARNING</corner_role>
      <role>Antagonist, Rival, Opponent or another 1-3 word label</role>
      <summary>Who they are and how they show what happens when the Safety Habit is taken too far (2-4 sentences).</summary>
      <how_they_ended_up>How years of following this defensive path or extreme version shaped their life.</how_they_ended_up>
      <human_sympathy>Why they are deeply human and understandable rather than an arbitrary villain.</human_sympathy>
      <the_wake_up_call>The mirror they hold up to C1's future.</the_wake_up_call>
      <core_flaw>Their hardened rigidity, obsession, or defensive isolation.</core_flaw>
      <core_desire>Their driving pursuit and why their path collides with C1.</core_desire>
      <vocal_cadence>Bespoke 7-Component voice profile specific to C4 (Gender + Age + Pitch + Pace + Emotion + Characteristics + Use case; 15-40 words in 2-3 natural sentences; must contrast with C1-C3; no names).</vocal_cadence>
    </brief>
  </character_briefs>
  <relationship_matrix>
    <relationship>
      <source_id>C1</source_id>
      <target_id>C2</target_id>
      <dynamic_summary>Summary of how they interact and feel.</dynamic_summary>
      <hidden_tension>The unspoken friction between what they want vs need.</hidden_tension>
      <trust_level>5</trust_level>
    </relationship>
    <relationship>
      <source_id>C1</source_id>
      <target_id>C3</target_id>
      <dynamic_summary>Summary of rivalry, pressure, or adversarial conflict.</dynamic_summary>
      <hidden_tension>The fundamental moral or personal opposition driving their clash.</hidden_tension>
      <trust_level>2</trust_level>
    </relationship>
  </relationship_matrix>
</response>
</output_format_description>

BEGIN DEVELOPING CONCEPTUAL FOUNDATION`;

    console.log('[initStory] Starting Tier 0.1: Conceptual Development...');
    ctx.setActivePipelineWork?.({
        mode: 'novel',
        phase: 1,
        elementType: 'story',
        title: titleToUse,
        subStep: 'Conceptual Development (Tier 0.1)',
        startedAt: Date.now()
    });
    ctx.setLoadingStep('Conceptual Development (Tier 0.1)...');
    let conceptOutput = await ctx.callAI(
        finalPrompt,
        PROMPTS.conceptualDevelopment,
        false,
        'Conceptual Development (0.1)',
        'dev'
    );
    const seriesReturningCast = isSequelStory(baselineStory)
        ? asArray<Record<string, unknown> & { name: string }>(asRecord(baselineStory.series).returning_cast)
        : [];
    if (seriesReturningCast.length > 0) {
        // A sequel's lead may change, but must be a character the series already knows.
        const leadName = peekConceptLeadName(conceptOutput);
        const leadKnown = seriesReturningCast.some(
            (r) => r.name.trim().toLowerCase() === leadName.trim().toLowerCase()
        );
        if (leadName && !leadKnown) {
            ctx.logPipelineValidation(
                'Series Lead Gate (Tier 0.1)',
                false,
                `The new lead "${leadName}" is not a returning character. Regenerating once.`,
                null,
                { tierName: 'Conceptual Development', type: 'structural_gate', actionTaken: 'Retrying Tier 0.1' }
            );
            conceptOutput = await ctx.callAI(
                `${finalPrompt}\n\n=== REVISION REQUESTED ===\nC1 (MAIN_CHARACTER) was "${leadName}", who is not in <returning_cast>. The lead of this book MUST be one of: ${seriesReturningCast.map((r) => r.name).join(', ')}. Use the exact name. New characters may fill other corners.`,
                PROMPTS.conceptualDevelopment,
                false,
                'Conceptual Development (0.1) - Series Lead Retry',
                'dev'
            );
        }
    }
    return { conceptOutput, primer, indexedUploadedChunks, seriesReturningCast };
}
