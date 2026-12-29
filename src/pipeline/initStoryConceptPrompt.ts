/**
 * @module pipeline/initStoryConceptPrompt
 * World-lore distillation/upload ingestion and Tier 0.1 Conceptual Development
 * prompt + AI call (with returning-cast series lead validation retry).
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { buildUploadLoreChunks } from '@/domain/lore';
import {
    createEmptyUnifiedMemory,
    listAvailableSlotSummariesForInit,
    migrateLegacyStoryToUnifiedMemory,
    type LegacyMigratableStory
} from '@/domain/memory';
import { formatSerialCastBlock } from '@/domain/serial';
import { formatSeriesConceptRules, formatSeriesContext } from '@/domain/series';
import {
    formatAudioDramaPlanningBlock,
    formatBookTypeLabel,
    formatMacroContentLimitsXml,
    formatStoryFormXml,
    formatWritingModeLabel,
    isAudioDramaStory,
    isStoryForm,
    storyNarration
} from '@/domain/story';
import { PROMPTS } from '@/prompts';
import { syncCanonEmbeddings } from '@/services/rag';
import type { CanonEntry, Story, UnifiedStoryMemory } from '@/types';
import { decodeXmlEntities, extractTag, extractTagList } from '@/utils';
import {
    asArray,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { distillLore } from './loreDistillation';
import { retrievePlannerCanon } from './sceneMemoryAssembly';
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
    const wordTarget = Number(baselineStory.target_word_count) || 80000;
    const bookTypeLabel = formatBookTypeLabel(baselineStory.book_type);
    const writingMode = asString(baselineStory.writing_mode) || 'novel';
    const isAudioDrama = isAudioDramaStory(baselineStory);
    const modeLabel = formatWritingModeLabel(writingMode);
    const baseStyle = asRecord(baselineStory.style);
    const { pov: lockedPov, tense: lockedTense } = storyNarration(baseStyle);
    const lockedPovNote = asString(baseStyle.pov_note).trim();
    const lockedAuthors = asString(baseStyle.authorial_triangulation).trim();
    const storyScaleBlock = `<story_scale>Target length: ~${wordTarget.toLocaleString()} words (${bookTypeLabel}). Format: ${modeLabel}.</story_scale>`;
    const narrationLockBlock = `<narration_lock>POV: ${lockedPov} | Tense: ${lockedTense}${lockedPovNote ? ` | ${lockedPovNote}` : ''}</narration_lock>`;
    const toneLockBlock = lockedAuthors
        ? `\n<tone_lock>Authorial influences: ${lockedAuthors}. Keep these exact authors in <tone_and_atmosphere><authorial_triangulation> and harmonize persona, mood, sensory directive, pacing, and prose style with them.</tone_lock>`
        : '';
    const audioDramaBlock = formatAudioDramaPlanningBlock(baselineStory, 'concept');

    const trimmedAuthorNote = (authorNoteToUse || '').trim();
    const macroLimits = formatMacroContentLimitsXml(baselineStory.content_dial);
    const authorDirParts = [
        trimmedAuthorNote ? `<author_note>\n${trimmedAuthorNote}\n</author_note>` : '',
        macroLimits
    ].filter(Boolean);
    const authorDirBlock = authorDirParts.length
        ? `\n\n<author_direction>\n${authorDirParts.join('\n')}\n</author_direction>`
        : '';

    const writerPickedFormBlock = isStoryForm(baselineStory.form)
        ? `\n\n${formatStoryFormXml(baselineStory.form)}`
        : '';

    // Series blocks are empty strings for a standalone story; never include story.title.
    let finalPrompt = `${storyScaleBlock}\n${narrationLockBlock}${toneLockBlock}${audioDramaBlock ? `\n\n${audioDramaBlock}` : ''}\n\n${formatSeriesContext(baselineStory)}${formatSerialCastBlock(baselineStory as Partial<Story>)}${formatSeriesConceptRules(baselineStory)}<concept>${conceptToUse}</concept>${authorDirBlock}${writerPickedFormBlock}`;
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
            baseMem.canon_entries.map((c) => `${(c.topic || '').toLowerCase()}::${c.statement.toLowerCase()}`)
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
                ...(typeof chunk.docTitle === 'string' && chunk.docTitle ? { doc_title: chunk.docTitle } : {}),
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
    if (primer) {
        finalPrompt += `\n\n<world_primer>${primer}</world_primer>`;
        const relevantChunks = await retrievePlannerCanon(
            ctx,
            { id: newStoryId, memory: uploadedMemory, lore: indexedUploadedChunks },
            `Concept: ${conceptToUse} Themes and Tone`,
            { limit: 4 }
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

    const initGenreHint = asString(asRecord(baselineStory.style).genre || baselineStory.genre || conceptToUse);
    const slotCatalog = listAvailableSlotSummariesForInit(initGenreHint);
    if (slotCatalog) {
        finalPrompt += `\n\n<available_tracking_slots>\n${slotCatalog}\n</available_tracking_slots>`;
    }

    finalPrompt += `\n\n<output_format_description>
FORMATTING DIRECTIVE: Return your response strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

Output Schema:
<response>
  <synthesized_authorial_persona>${
      isAudioDrama
          ? 'Bespoke audio dramatist and showrunner persona suited to this exact story’s genre, warmth, grit, or wit.'
          : 'Bespoke bestselling novelist persona suited to this exact book’s genre, warmth, grit, or wit.'
  }</synthesized_authorial_persona>
  <genre_pacing_and_dialogue_rules>${
      isAudioDrama
          ? '3–5 practical acoustic-theater rules covering spoken-dialogue propulsion (75%–90% dialogue), concise Narrator staging, 2–4 voice scenes, tonal rhythm, and emotional stakes. Harmonize strictly with <author_note> when present.'
          : '3–5 practical editorial rules for dialogue balance, forward momentum, tonal rhythm (balancing brisk propulsion with earned moments of wonder, warmth, humor, or breathing room native to the genre without stalling in aimless filler), and emotional stakes. Harmonize strictly with <author_note> when present.'
  }</genre_pacing_and_dialogue_rules>
  <strict_anti_patterns>5–8 concrete behavioral/craft guardrails paired with affirmative alternatives protecting human agency, full-spectrum emotional physicality (not panic-body clichés), and genre tone. Do not hardcode future scene timestamps, street addresses, or per-chapter tic quotas.</strict_anti_patterns>
  <genre_classification>
    <primary_engine>Primary narrative engine and synthesized sub-genre (without diluting contrasting tones).</primary_engine>
    <played_straight>One genre convention this story will honor faithfully.</played_straight>
    <ruthlessly_subverted>One predictable cliché this story will overturn.</ruthlessly_subverted>
    <boundaries>Load-bearing universe rules (INVIOLABLE RULES) and forbidden immersion breaks (FORBIDDEN ELEMENTS).</boundaries>
  </genre_classification>
  <tone_and_atmosphere>
    <authorial_triangulation>2–3 distinct published authors whose styles blend to capture this book's tone.</authorial_triangulation>
    <sensory_directive>${
        isAudioDrama
            ? 'How the acoustic lens captures ambient soundscapes, vocal proximity, and audible physical movement across action, quiet beats, and dialogue.'
            : 'How the narrative lens filters physical detail and shifts across action, reflection, and dialogue, strictly obeying <narration_lock>.'
    }</sensory_directive>
  </tone_and_atmosphere>
  <writing_style_description>
    <focalizer_bias>How the protagonist's assumptions and blind spots color what the narrative camera notices.</focalizer_bias>
    <thematic_lexicon>Sensory domains, register, and lived-in world vocabulary categories native to this setting (not a repetitive checklist of specific props).</thematic_lexicon>
    <syntactic_rhythm>${
        isAudioDrama
            ? 'Natural spoken breath-units and contrasting speaker cadences so listeners distinguish every voice by ear.'
            : 'Sentence cadence moving naturally between brisk action beats and fuller, reflective phrasing rather than choppy fragments.'
    }</syntactic_rhythm>
    <anti_patterns>One specific stylistic crutch this book must avoid, paired with the stronger craft habit to use instead.</anti_patterns>
  </writing_style_description>
  <premise_pillars>3–5 concise bullet points naming the inviolable core facts of the premise (roles, true vs. bluffed stakes, central relationship or comic engine, and core world rules) that downstream outlines and twists must preserve intact.</premise_pillars>
  <heart_of_the_dilemma>A single, open human dilemma (1-2 sentences in everyday language, calibrated to this story's actual genre and emotional register) that all characters reflect from different angles.</heart_of_the_dilemma>
  <status_quo>Multi-paragraph grounding of the opening world in motion strictly BEFORE the inciting event breaks loose: include 3–5 named canonical anchor locations scaled to the premise's real footprint, active relationships and everyday dynamics already underway, an active unaddressed tension, unmet longing, or hairline crack giving the world forward pull, and concrete ordinary details that set up the coming turn without staging it early.</status_quo>
  <character_briefs>
    <!-- CORE ENSEMBLE MANDATE: Preserve every character name given in <concept> or <author_note> verbatim (borrow only an omitted surname from <name_bank> if full names fit the setting).
         ROMANCE & PAIRING FIDELITY: When <concept> or <author_note> calls for romance or courtship, keep the romantic leads relationally available for that courtship (unless an existing marriage/entanglement is explicitly in <concept>), and give any Love Interest human relational friction (pride, guardedness, stubbornness, competing loyalties, impulsive curiosity) rather than clinical cruelty or dehumanization.
         C1 through C4 reflect the 4 perspectives on <heart_of_the_dilemma>, interpreted faithfully through the premise's actual relationships (never forcing bitter villainy onto allies or co-conspirators):
         C1: MAIN_CHARACTER (Protagonist with Default Habit / Blind Spot)
         C2: THE_CHALLENGER (The New Way / Foil who pulls C1 out of their comfort zone)
         C3: THE_COMFORTER (The Familiar Way / Warm ally or loyal presence connected to C1's Default Habit)
         C4: THE_WARNING (The Extreme / Mirror character reflecting the boundary or unfiltered edge of the dilemma—antagonist in conflict genres, or bold/reckless contrast in allied-group/romance/quiet genres)
         C5 & C6 (MANDATORY Secondary Support Characters): Cast TWO grounded secondary supporting characters (<corner_role>SUPPORTING</corner_role>, <role>Supporting</role>) who anchor the protagonist's everyday <status_quo> community, workplace, or family so Sequence 1 plays out through live human dynamics. Omit C5–C6 ONLY for compact short stories or explicitly solitary-isolation premises.
         <role> is ONLY a 1-3 word label (Protagonist, Ensemble Main, Antagonist, Love Interest, Mentor, Foil, Confidant, Supporting, Side, Minor). -->
    <brief>
      <id>C1</id>
      <name>Protagonist Name</name>
      <corner_role>MAIN_CHARACTER</corner_role>
      <role>Protagonist</role>
      <summary>Who they are: their place in the world, their ordinary life, and their primary pursuit or conflict (2-4 sentences).</summary>
      <core_flaw>Their Default Habit or Blind Spot (the go-to strategy, pride, or protective assumption they rely on).</core_flaw>
      <why_it_makes_sense>Why this habit is understandable, practical, and earned in their past or work.</why_it_makes_sense>
      <what_it_costs_them>What this habit complicates, misses, or quietly costs them in daily life.</what_it_costs_them>
      <core_desire>The deep human yearning or aspiration beneath their choices.</core_desire>
    </brief>
    <brief>
      <id>C2</id>
      <name>Challenger Name</name>
      <corner_role>THE_CHALLENGER</corner_role>
      <role>Foil, Love Interest, Mentor or another 1-3 word label</role>
      <summary>Who they are and how they pull the protagonist out of their comfort zone (2-4 sentences).</summary>
      <way_of_living>How they naturally live the opposite approach to C1's Default Habit.</way_of_living>
      <why_it_is_appealing>Why their energy, warmth, wit, or perspective is magnetic or refreshing to C1.</why_it_is_appealing>
      <core_flaw>Their own distinct human blind spot or personal friction (never an infallible saint, detached clinician, or cruel manipulator unless the premise calls for a villain).</core_flaw>
      <core_desire>What they yearn for from life and their bond with C1.</core_desire>
    </brief>
    <brief>
      <id>C3</id>
      <name>Comforter Name</name>
      <corner_role>THE_COMFORTER</corner_role>
      <role>Confidant, Mentor, Supporting or another 1-3 word label</role>
      <summary>Who they are and how they share, validate, or ease C1's familiar way of living (2-4 sentences).</summary>
      <shared_outlook>How they share, validate, or reinforce C1's Default Habit.</shared_outlook>
      <why_they_are_tempting>The genuine warmth, loyalty, camaraderie, or understanding they offer.</why_they_are_tempting>
      <the_hidden_trap>How their loyalty or shared comfort makes staying in the familiar lane tempting while complicating growth.</the_hidden_trap>
      <core_flaw>Their blind spot, over-loyalty, or preference for familiar ground.</core_flaw>
      <core_desire>Their yearning for stability, shared peace, or preserving the bond.</core_desire>
    </brief>
    <brief>
      <id>C4</id>
      <name>Warning Name</name>
      <corner_role>THE_WARNING</corner_role>
      <role>Antagonist, Rival, Foil, Love Interest or another 1-3 word label matching the premise</role>
      <summary>Who they are and how they embody the unfiltered extreme or cautionary edge of the central dilemma (2-4 sentences).</summary>
      <how_they_ended_up>How following this extreme path or impulse shaped their outlook and life.</how_they_ended_up>
      <human_sympathy>Why they are deeply human, charismatic, or understandable rather than a caricature.</human_sympathy>
      <the_wake_up_call>The mirror or temptation they hold up to C1's future.</the_wake_up_call>
      <core_flaw>Their blind spot, rigidity, recklessness, or compulsion (calibrated to the premise).</core_flaw>
      <core_desire>Their driving pursuit and how their path intersects or collides with C1.</core_desire>
    </brief>
    <brief>
      <id>C5</id>
      <name>Secondary Support Name 1</name>
      <corner_role>SUPPORTING</corner_role>
      <role>Supporting</role>
      <summary>A grounded everyday figure in C1's <status_quo> world (coworker, neighbor, family member, trader, or peer) whose routines and stakes make the opening world feel alive (2-3 sentences).</summary>
      <core_flaw>Their everyday blind spot, loyalty, or self-interest.</core_flaw>
      <core_desire>Their concrete everyday goal or stake in this community.</core_desire>
    </brief>
    <brief>
      <id>C6</id>
      <name>Secondary Support Name 2</name>
      <corner_role>SUPPORTING</corner_role>
      <role>Supporting</role>
      <summary>A second grounded everyday figure in the <status_quo> world (local rival, boss, friend, informant, or fixture) who brings social friction or texture to Sequence 1 and recurring scenes (2-3 sentences).</summary>
      <core_flaw>Their practical limitation, bias, or stubborn habit.</core_flaw>
      <core_desire>What they protect, trade, or push for in their daily life.</core_desire>
    </brief>
  </character_briefs>
  <relationship_matrix>
    <!-- Calibrate every dynamic and <trust_level> (1-10) to the real starting bonds in <concept>, including C1's and supporting ties with C5 and C6. -->
    <relationship>
      <source_id>C1</source_id>
      <target_id>C2</target_id>
      <dynamic_summary>Spark, attraction, or productive friction with the Challenger.</dynamic_summary>
      <hidden_tension>Unspoken pull or clash between what C1 protects and what C2 provokes.</hidden_tension>
      <trust_level>5</trust_level>
    </relationship>
    <relationship>
      <source_id>C1</source_id>
      <target_id>C3</target_id>
      <dynamic_summary>Warm solidarity, comfort, or validating pull with the Comforter.</dynamic_summary>
      <hidden_tension>Unspoken complication or quiet cost beneath their ease together.</hidden_tension>
      <trust_level>8</trust_level>
    </relationship>
    <relationship>
      <source_id>C1</source_id>
      <target_id>C4</target_id>
      <dynamic_summary>Premise-true tension, rivalry, intrigue, or uneasy recognition with the Warning.</dynamic_summary>
      <hidden_tension>What C1 resists admitting about C4 or their shared pull.</hidden_tension>
      <trust_level>4</trust_level>
    </relationship>
    <relationship>
      <source_id>C2</source_id>
      <target_id>C1</target_id>
      <dynamic_summary>C2's own asymmetrical view of C1.</dynamic_summary>
      <hidden_tension>What C2 misreads or wants from C1.</hidden_tension>
      <trust_level>5</trust_level>
    </relationship>
    <relationship>
      <source_id>C2</source_id>
      <target_id>C4</target_id>
      <dynamic_summary>Premise-true alliance, friendship, or cross-corner friction between Challenger and Warning.</dynamic_summary>
      <hidden_tension>Shared history, competing style, or unspoken stake that fuels subplots.</hidden_tension>
      <trust_level>6</trust_level>
    </relationship>
    <relationship>
      <source_id>C1</source_id>
      <target_id>C5</target_id>
      <dynamic_summary>Everyday working, family, or community bond grounding C1's <status_quo> routine.</dynamic_summary>
      <hidden_tension>Small practical obligation, expectation, or unspoken friction before the main plot hits.</hidden_tension>
      <trust_level>6</trust_level>
    </relationship>
    <relationship>
      <source_id>C1</source_id>
      <target_id>C6</target_id>
      <dynamic_summary>Everyday social friction, trade tie, or neighborhood dynamic that complicates C1's normal life.</dynamic_summary>
      <hidden_tension>Practical leverage, envy, or conflicting interest in the opening world.</hidden_tension>
      <trust_level>4</trust_level>
    </relationship>
  </relationship_matrix>
  <tracking_slots><!-- Optional: comma-separated slot keys from <available_tracking_slots> to track for this story (omit to use genre defaults). --></tracking_slots>
  <initial_season><!-- Optional: spring | summer | autumn | winter (omit if unspecified). --></initial_season>
  <initial_places><!-- Optional: semicolon-separated primary canonical anchor locations from <status_quo> (up to 6, e.g. 14 Kestrel Court; Building and Permits Office). --></initial_places>
</response>
</output_format_description>

BEGIN DEVELOPING CONCEPTUAL FOUNDATION`;

    console.log('[initStory] Starting Tier 0.1: Conceptual Development...');
    ctx.setActivePipelineWork?.({
        mode: 'novel',
        phase: 1,
        elementType: 'story',
        title: titleToUse,
        startedAt: Date.now()
    });
    ctx.setLoadingStep('Creating the cast and world');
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
                'Series Lead Check',
                false,
                `The lead, ${leadName}, is not in the earlier books.`,
                null,
                { tierName: 'Conceptual Development', actionTaken: 'It was asked for again, led by someone who is.' }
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

export { recoverTier01CharacterBriefs, recoverTier01StatusQuo } from './initStoryConceptRecovery';
