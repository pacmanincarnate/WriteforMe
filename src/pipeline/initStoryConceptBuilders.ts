/**
 * @module pipeline/initStoryConceptBuilders
 * Pure prompt builders, upstream handoff distillers, completeness probes, and
 * tag-scoped output merger for the 3-round Tier 0.1 Conceptual Development pipeline.
 *
 * Cache layout across rounds:
 *   System Prompt : PROMPTS.conceptualDevelopment (identical across Passes 1, 2, 3 & retries)
 *   Frozen Prefix : story_scale..world_primer/lore + CACHE_POINT (byte-identical across all rounds)
 *   Pass 1 tail   : conceptDirectionTask (+ optional audio-drama schema adaptation)
 *   Pass 2 tail   : <established_story_direction> + optional <name_bank> + conceptEnsembleTask
 *   Pass 3 tail   : <established_story_direction> + <established_ensemble> + optional <available_tracking_slots> + conceptWorldAndWebTask
 */

import { CACHE_POINT } from '@/domain/prompt/cacheLayout';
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
import type { Story } from '@/types';
import { decodeXmlEntities, extractAllTags, extractTag, extractTagList } from '@/utils';
import { asRecord, asString, type PipelineStory } from './context';
import { isSequelStory } from './storySetupBuilder';

export interface ConceptFrozenPrefixInput {
    baselineStory: PipelineStory;
    conceptToUse: string;
    authorNoteToUse: string;
    loreTextToUse: string;
    primer: string | null;
    relevantLoreTexts?: string[];
}

export interface ConceptFrozenPrefixResult {
    frozenPrefix: string;
    isAudioDrama: boolean;
    lockedAuthors: string;
}

/** Builds the byte-identical frozen story prefix shared across all 3 Concept Development passes. */
export function buildConceptFrozenPrefix(
    input: ConceptFrozenPrefixInput
): ConceptFrozenPrefixResult {
    const {
        baselineStory,
        conceptToUse,
        authorNoteToUse,
        loreTextToUse,
        primer,
        relevantLoreTexts = []
    } = input;

    const wordTarget = Number(baselineStory.target_word_count) || 80000;
    const bookTypeLabel = formatBookTypeLabel(baselineStory.book_type);
    const writingMode = asString(baselineStory.writing_mode) || 'novel';
    const isAudioDrama = isAudioDramaStory(baselineStory);
    const modeLabel = formatWritingModeLabel(writingMode);
    const baseStyle = asRecord(baselineStory.style);
    const { pov: lockedPov, tense: lockedTense } = storyNarration(baseStyle);
    const lockedPovNote = asString(baseStyle.pov_note).trim();
    const lockedAuthors = asString(baseStyle.authorial_triangulation).trim();

    const headerLines = [
        `<story_scale>Target length: ~${wordTarget.toLocaleString()} words (${bookTypeLabel}). Format: ${modeLabel}.</story_scale>`,
        `<narration_lock>POV: ${lockedPov} | Tense: ${lockedTense}${lockedPovNote ? ` | ${lockedPovNote}` : ''}</narration_lock>`,
        ...(lockedAuthors
            ? [
                  `<tone_lock>Authorial influences: ${lockedAuthors}. Keep these exact authors in <tone_and_atmosphere><authorial_triangulation> and harmonize persona, mood, sensory directive, pacing, and prose style with them.</tone_lock>`
              ]
            : [])
    ];

    const blocks: string[] = [headerLines.join('\n')];

    const audioDramaBlock = formatAudioDramaPlanningBlock(baselineStory, 'concept').trim();
    if (audioDramaBlock) blocks.push(audioDramaBlock);

    // Series blocks are empty strings for standalone stories; never include story.title.
    const seriesContext = formatSeriesContext(baselineStory).trim();
    if (seriesContext) blocks.push(seriesContext);
    const serialCast = formatSerialCastBlock(baselineStory as Partial<Story>).trim();
    if (serialCast) blocks.push(serialCast);
    const seriesRules = formatSeriesConceptRules(baselineStory).trim();
    if (seriesRules) blocks.push(seriesRules);

    blocks.push(`<concept>${conceptToUse}</concept>`);

    const trimmedAuthorNote = (authorNoteToUse || '').trim();
    const macroLimits = formatMacroContentLimitsXml(baselineStory.content_dial);
    const authorDirParts = [
        trimmedAuthorNote ? `<author_note>\n${trimmedAuthorNote}\n</author_note>` : '',
        macroLimits
    ].filter(Boolean);
    if (authorDirParts.length > 0) {
        blocks.push(`<author_direction>\n${authorDirParts.join('\n')}\n</author_direction>`);
    }

    if (isStoryForm(baselineStory.form)) {
        blocks.push(formatStoryFormXml(baselineStory.form).trim());
    }

    if (primer) {
        blocks.push(`<world_primer>${primer}</world_primer>`);
        if (relevantLoreTexts.length > 0) {
            blocks.push(`<relevant_lore>${relevantLoreTexts.join('\n')}</relevant_lore>`);
        }
    } else if (loreTextToUse && loreTextToUse.trim().length > 0) {
        blocks.push(`<author_lore_notes>${loreTextToUse}</author_lore_notes>`);
    } else if (isSequelStory(baselineStory) && asString(baselineStory.world_primer).trim()) {
        blocks.push(`<world_primer>${asString(baselineStory.world_primer)}</world_primer>`);
    }

    return {
        frozenPrefix: blocks.join('\n\n'),
        isAudioDrama,
        lockedAuthors
    };
}

/** True when Pass 1 produced at least one core directional foundation tag. */
export function hasConceptDirectionSignal(directionRaw: string): boolean {
    if (!directionRaw || !directionRaw.trim()) return false;
    return Boolean(
        extractTag(directionRaw, 'genre_classification').trim() ||
            extractTag(directionRaw, 'tone_and_atmosphere').trim() ||
            extractTag(directionRaw, 'heart_of_the_dilemma').trim() ||
            extractTag(directionRaw, 'synthesized_authorial_persona').trim() ||
            extractTag(directionRaw, 'premise_pillars').trim()
    );
}

/**
 * Distills Pass 1's binding directional outputs into a compact, clean handoff block
 * shared identically by Passes 2 and 3 right after CACHE_POINT.
 */
export function extractEstablishedDirectionBlock(
    directionRaw: string,
    lockedAuthors = ''
): string {
    const genre = extractTag(directionRaw, 'genre_classification').trim();
    let tone = extractTag(directionRaw, 'tone_and_atmosphere').trim();
    const trimmedAuthors = lockedAuthors.trim();
    if (trimmedAuthors) {
        if (tone) {
            tone = /<authorial_triangulation>[\s\S]*?<\/authorial_triangulation>/i.test(tone)
                ? tone.replace(
                      /<authorial_triangulation>[\s\S]*?<\/authorial_triangulation>/i,
                      `<authorial_triangulation>${trimmedAuthors}</authorial_triangulation>`
                  )
                : `<authorial_triangulation>${trimmedAuthors}</authorial_triangulation>\n${tone}`;
        } else {
            tone = `<authorial_triangulation>${trimmedAuthors}</authorial_triangulation>`;
        }
    }
    const premisePillars = extractTag(directionRaw, 'premise_pillars').trim();
    const heartOfTheDilemma = extractTag(directionRaw, 'heart_of_the_dilemma').trim();

    const parts = [
        genre ? `<genre_classification>\n${genre}\n</genre_classification>` : '',
        tone ? `<tone_and_atmosphere>\n${tone}\n</tone_and_atmosphere>` : '',
        premisePillars ? `<premise_pillars>\n${premisePillars}\n</premise_pillars>` : '',
        heartOfTheDilemma
            ? `<heart_of_the_dilemma>${heartOfTheDilemma}</heart_of_the_dilemma>`
            : ''
    ].filter(Boolean);

    if (parts.length === 0) return '';
    return `<established_story_direction>\n${parts.join('\n')}\n</established_story_direction>`;
}

const CAST_CONTAINER_TAGS = [
    'character_briefs',
    'starting_cast',
    'cast_list',
    'characters',
    'cast'
] as const;
const CAST_ITEM_TAGS = ['brief', 'character', 'character_brief', 'char'] as const;

/** Extracts the inner XML of `<character_briefs>` (with resilient container/item fallbacks). */
export function extractCharacterBriefsInner(ensembleRaw: string): string {
    if (!ensembleRaw || !ensembleRaw.trim()) return '';
    for (const containerTag of CAST_CONTAINER_TAGS) {
        const container = extractTag(ensembleRaw, containerTag).trim();
        if (!container) continue;
        for (const itemTag of CAST_ITEM_TAGS) {
            if (extractTagList(container, itemTag).length > 0) {
                return container;
            }
        }
    }
    for (const itemTag of CAST_ITEM_TAGS) {
        const items = extractTagList(ensembleRaw, itemTag);
        if (items.length > 0) {
            return items.map((inner) => `<${itemTag}>\n${inner.trim()}\n</${itemTag}>`).join('\n');
        }
    }
    const legacyBlocks = extractAllTags(ensembleRaw, 'character_briefs');
    if (legacyBlocks.length > 0 && legacyBlocks[0].includes('<char_id>')) {
        return legacyBlocks.map((b) => `<brief>\n${b.trim()}\n</brief>`).join('\n');
    }
    return '';
}

/** Counts parsed character briefs in Pass 2 output without running the full cast parser. */
export function countConceptBriefs(ensembleRaw: string): number {
    if (!ensembleRaw || !ensembleRaw.trim()) return 0;
    const containers = [
        ...CAST_CONTAINER_TAGS.map((tag) => extractTag(ensembleRaw, tag)),
        ensembleRaw
    ];
    for (const container of containers) {
        if (!container) continue;
        for (const itemTag of CAST_ITEM_TAGS) {
            const items = extractTagList(container, itemTag);
            if (items.length > 0) return items.length;
        }
    }
    const legacyBlocks = extractAllTags(ensembleRaw, 'character_briefs');
    if (legacyBlocks.length > 0 && legacyBlocks[0].includes('<char_id>')) {
        return legacyBlocks.length;
    }
    return 0;
}

/** Reads the lead's name out of Pass 2 output without running the full cast parse. */
export function peekConceptLeadName(ensembleRaw: string): string {
    const briefs = extractTagList(
        extractTag(ensembleRaw, 'character_briefs') || ensembleRaw,
        'brief'
    );
    const lead =
        briefs.find((b) => /MAIN_CHARACTER/i.test(extractTag(b, 'corner_role'))) || briefs[0] || '';
    return decodeXmlEntities(extractTag(lead, 'name') || '').trim();
}

/** Wraps Pass 2's extracted `<character_briefs>` into `<established_ensemble>` for Pass 3. */
export function extractEstablishedEnsembleBlock(ensembleRaw: string): string {
    const inner = extractCharacterBriefsInner(ensembleRaw);
    if (!inner) return '';
    return `<established_ensemble>\n<character_briefs>\n${inner}\n</character_briefs>\n</established_ensemble>`;
}

/** True when Pass 3 returned a usable `<status_quo>` or `<relationship_matrix>`. */
export function hasConceptWorldSignal(worldRaw: string): boolean {
    if (!worldRaw || !worldRaw.trim()) return false;
    const sq = (extractTag(worldRaw, 'status_quo') || extractTag(worldRaw, 'world_bible')).trim();
    const rels = extractTag(worldRaw, 'relationship_matrix').trim();
    return sq.length >= 10 || rels.length > 0;
}

function buildAudioDramaDirectionAdaptation(): string {
    return `<format_schema_adaptation>
Apply these acoustic-theater adaptations to the Pass 1 schema fields:
- <synthesized_authorial_persona>: Bespoke dramatist and showrunner persona suited to this exact story's genre, warmth, grit, or wit.
- <genre_pacing_and_dialogue_rules>: 3–5 practical acoustic-theater rules covering spoken-dialogue propulsion (75%–90% dialogue), concise Narrator staging, 2–4 voice scenes, tonal rhythm, and emotional stakes, harmonized strictly with the author note when present.
- <sensory_directive>: How the acoustic lens captures ambient soundscapes, vocal proximity, and audible physical movement across action, quiet beats, and dialogue.
- <syntactic_rhythm>: Natural spoken breath-units and contrasting speaker cadences so listeners distinguish every voice by ear.
</format_schema_adaptation>`;
}

/** Builds the Pass 1 prompt (Voice, Genre, Style, Premise Pillars & Central Human Dilemma). */
export function buildConceptPass1Prompt(
    frozenPrefix: string,
    options: { isAudioDrama?: boolean } = {}
): string {
    const tailParts = [
        PROMPTS.conceptDirectionTask,
        ...(options.isAudioDrama ? [buildAudioDramaDirectionAdaptation()] : []),
        'BEGIN PASS 1: VOICE, GENRE & PREMISE'
    ];
    return `${frozenPrefix}\n\n${CACHE_POINT}${tailParts.join('\n\n')}`;
}

/** Builds the Pass 2 prompt (Core Ensemble C1–C6), sharing `frozenPrefix` via CACHE_POINT. */
export function buildConceptPass2Prompt(
    frozenPrefix: string,
    directionBlock: string,
    options: { nameBankBlock?: string } = {}
): string {
    const tailParts = [
        ...(directionBlock ? [directionBlock] : []),
        ...(options.nameBankBlock ? [options.nameBankBlock.trim()] : []),
        PROMPTS.conceptEnsembleTask,
        'BEGIN PASS 2: CORE ENSEMBLE'
    ];
    return `${frozenPrefix}\n\n${CACHE_POINT}${tailParts.join('\n\n')}`;
}

/**
 * Builds the Pass 3 prompt (Opening Status Quo, Relationship Matrix & World Memory Seeds).
 * Places `directionBlock` immediately after CACHE_POINT so Pass 2 -> Pass 3 shares
 * `frozenPrefix + directionBlock` verbatim for local KV-cache and automatic cloud prefix reuse.
 */
export function buildConceptPass3Prompt(
    frozenPrefix: string,
    directionBlock: string,
    ensembleBlock: string,
    options: { slotCatalog?: string } = {}
): string {
    const slotBlock = options.slotCatalog?.trim()
        ? `<available_tracking_slots>\n${options.slotCatalog.trim()}\n</available_tracking_slots>`
        : '';
    const tailParts = [
        ...(directionBlock ? [directionBlock] : []),
        ...(ensembleBlock ? [ensembleBlock] : []),
        ...(slotBlock ? [slotBlock] : []),
        PROMPTS.conceptWorldAndWebTask,
        'BEGIN PASS 3: OPENING WORLD & RELATIONSHIP WEB'
    ];
    return `${frozenPrefix}\n\n${CACHE_POINT}${tailParts.join('\n\n')}`;
}

const PASS1_OWNED_TAGS = [
    'synthesized_authorial_persona',
    'genre_pacing_and_dialogue_rules',
    'strict_anti_patterns',
    'genre_classification',
    'tone_and_atmosphere',
    'writing_style_description',
    'premise_pillars',
    'heart_of_the_dilemma',
    'narrator_vocal_cadence'
] as const;

const PASS3_OWNED_TAGS = [
    'relationship_matrix',
    'tracking_slots',
    'initial_season',
    'initial_places'
] as const;

/**
 * Merges the three pass outputs using strict tag ownership so no pass can overwrite
 * another pass's tags, emitting a single canonical `<response>...</response>` payload.
 */
export function mergeConceptPassOutputs(passes: {
    direction: string;
    ensemble: string;
    worldAndWeb: string;
}): string {
    const sections: string[] = [];

    for (const tag of PASS1_OWNED_TAGS) {
        const val = extractTag(passes.direction, tag).trim();
        if (val) sections.push(`  <${tag}>${val}</${tag}>`);
    }

    const statusQuo = (
        extractTag(passes.worldAndWeb, 'status_quo') ||
        extractTag(passes.worldAndWeb, 'world_bible')
    ).trim();
    if (statusQuo) {
        sections.push(`  <status_quo>${statusQuo}</status_quo>`);
    }

    const briefsInner = extractCharacterBriefsInner(passes.ensemble);
    if (briefsInner) {
        sections.push(`  <character_briefs>\n${briefsInner}\n  </character_briefs>`);
    }

    for (const tag of PASS3_OWNED_TAGS) {
        const val = extractTag(passes.worldAndWeb, tag).trim();
        if (val) sections.push(`  <${tag}>${val}</${tag}>`);
    }

    return `<response>\n${sections.join('\n')}\n</response>`;
}
