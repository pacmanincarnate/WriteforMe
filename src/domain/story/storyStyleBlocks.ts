/**
 * @module domain/story/storyStyleBlocks
 * Genre, tone, and style extractors plus XML prompt block formatters for lore and author notes.
 */

import type { Story } from '@/types';
import { decodeXmlEntities, extractTag, extractTagList, stripXmlTags } from '@/utils';
import { contentDialXml } from './contentDial';
import { narrationSpecLines } from './narration';

export interface StructuredGenre {
    primaryEngine: string;
    playedStraight: string;
    ruthlesslySubverted: string;
    boundaries: string;
    raw: string;
}

export interface StructuredTone {
    authorialTriangulation: string;
    sensoryDirective: string;
    raw: string;
}

export interface StructuredStyle {
    focalizerBias: string;
    thematicLexicon: string;
    syntacticRhythm: string;
    antiPatterns: string;
    raw: string;
}

/** Structured extractor for Genre Classification (Tier 0.1). */
export function parseStructuredGenre(
    rawGenre: unknown,
    fallbackObj: Record<string, unknown> = {}
): StructuredGenre {
    if (!rawGenre && !fallbackObj) {
        return { primaryEngine: '', playedStraight: '', ruthlesslySubverted: '', boundaries: '', raw: '' };
    }
    const obj = (
        typeof rawGenre === 'object' && rawGenre !== null
            ? rawGenre
            : typeof fallbackObj === 'object' && fallbackObj !== null
              ? fallbackObj
              : {}
    ) as Record<string, unknown>;
    const text =
        typeof rawGenre === 'string'
            ? rawGenre
            : String(obj.genre_raw || obj.genre || '');

    const primaryEngine = String(
        obj.primary_engine ||
            obj.primaryEngine ||
            extractTag(text, 'primary_engine') ||
            extractTag(text, 'contradiction_synthesis') ||
            extractTag(text, 'sub_genre') ||
            extractTag(text, 'engine') ||
            ''
    );
    const tropesBlock = extractTag(text, 'tropes') || text;
    const playedStraight = String(
        obj.tropes_played_straight ||
            obj.played_straight ||
            obj.playedStraight ||
            extractTag(tropesBlock, 'played_straight') ||
            ''
    );
    const ruthlesslySubverted = String(
        obj.tropes_subverted ||
            obj.ruthlessly_subverted ||
            obj.ruthlesslySubverted ||
            extractTag(tropesBlock, 'ruthlessly_subverted') ||
            extractTag(tropesBlock, 'subverted') ||
            ''
    );
    const boundaries = String(obj.boundaries || extractTag(text, 'boundaries') || '');

    const cleanFallback =
        !primaryEngine && !playedStraight && !ruthlesslySubverted && !boundaries && text
            ? stripXmlTags(text)
            : '';

    return {
        primaryEngine: primaryEngine ? decodeXmlEntities(primaryEngine).trim() : cleanFallback,
        playedStraight: playedStraight ? decodeXmlEntities(playedStraight).trim() : '',
        ruthlesslySubverted: ruthlesslySubverted ? decodeXmlEntities(ruthlesslySubverted).trim() : '',
        boundaries: boundaries ? decodeXmlEntities(boundaries).trim() : '',
        raw: text
    };
}

/** Structured extractor for Tone & Atmosphere (Tier 0.1). */
export function parseStructuredTone(
    rawTone: unknown,
    fallbackObj: Record<string, unknown> = {}
): StructuredTone {
    if (!rawTone && !fallbackObj) {
        return { authorialTriangulation: '', sensoryDirective: '', raw: '' };
    }
    const obj = (
        typeof rawTone === 'object' && rawTone !== null
            ? rawTone
            : typeof fallbackObj === 'object' && fallbackObj !== null
              ? fallbackObj
              : {}
    ) as Record<string, unknown>;
    const text =
        typeof rawTone === 'string'
            ? rawTone
            : String(obj.tone_raw || obj.mood || '');

    const authorialTriangulation = String(
        obj.authorial_triangulation ||
            obj.authorialTriangulation ||
            extractTag(text, 'authorial_triangulation') ||
            extractTag(text, 'author_triangulation') ||
            ''
    );
    const sensoryDirective = String(
        obj.sensory_directive ||
            obj.sensoryDirective ||
            extractTag(text, 'sensory_directive') ||
            extractTag(text, 'sensory_lens') ||
            ''
    );

    const cleanFallback = !authorialTriangulation && !sensoryDirective && text ? stripXmlTags(text) : '';

    return {
        authorialTriangulation: authorialTriangulation
            ? decodeXmlEntities(authorialTriangulation).trim()
            : cleanFallback,
        sensoryDirective: sensoryDirective ? decodeXmlEntities(sensoryDirective).trim() : '',
        raw: text
    };
}

/** Structured extractor for Writing Style Description (Tier 0.1). */
export function parseStructuredStyle(
    rawStyle: unknown,
    fallbackObj: Record<string, unknown> = {}
): StructuredStyle {
    if (!rawStyle && !fallbackObj) {
        return { focalizerBias: '', thematicLexicon: '', syntacticRhythm: '', antiPatterns: '', raw: '' };
    }
    const obj = (
        typeof rawStyle === 'object' && rawStyle !== null
            ? rawStyle
            : typeof fallbackObj === 'object' && fallbackObj !== null
              ? fallbackObj
              : {}
    ) as Record<string, unknown>;
    const text =
        typeof rawStyle === 'string'
            ? rawStyle
            : String(obj.style_raw || obj.writing_guide || '');

    const focalizerBias = String(
        obj.focalizer_bias ||
            obj.focalizerBias ||
            extractTag(text, 'focalizer_bias') ||
            extractTag(text, 'bias') ||
            ''
    );
    const thematicLexicon = String(
        obj.thematic_lexicon ||
            obj.thematicLexicon ||
            extractTag(text, 'thematic_lexicon') ||
            ''
    );
    const syntacticRhythm = String(
        obj.syntactic_rhythm ||
            obj.syntacticRhythm ||
            extractTag(text, 'syntactic_rhythm') ||
            extractTag(text, 'rhythm') ||
            ''
    );

    const antiPatternTags = extractTagList(text, 'anti_patterns');
    let antiPatterns: string;
    if (obj.anti_patterns || obj.antiPatterns) {
        antiPatterns = String(obj.anti_patterns || obj.antiPatterns);
    } else if (antiPatternTags && antiPatternTags.length > 0) {
        antiPatterns = antiPatternTags.map((ap) => decodeXmlEntities(ap).trim()).join('\n\n');
    } else {
        antiPatterns = extractTag(text, 'anti_patterns') || extractTag(text, 'anti_pattern');
    }

    const cleanFallback =
        !focalizerBias && !thematicLexicon && !syntacticRhythm && !antiPatterns && text
            ? stripXmlTags(text)
            : '';

    return {
        focalizerBias: focalizerBias ? decodeXmlEntities(focalizerBias).trim() : cleanFallback,
        thematicLexicon: thematicLexicon ? decodeXmlEntities(thematicLexicon).trim() : '',
        syntacticRhythm: syntacticRhythm ? decodeXmlEntities(syntacticRhythm).trim() : '',
        antiPatterns: antiPatterns ? decodeXmlEntities(antiPatterns).trim() : '',
        raw: text
    };
}

/** Builds standardized `<genre_classification>`, `<tone_and_atmosphere>`, and `<writing_style_description>` blocks. */
export function buildGenreToneStyleBlocks(
    styleObj: Record<string, unknown> = {},
    { includeTechnicalSpecs = false }: { includeTechnicalSpecs?: boolean } = {}
): string {
    const style = ((styleObj?.style as Record<string, unknown> | undefined) || styleObj || {}) as Record<
        string,
        unknown
    >;
    const parsedGenre = parseStructuredGenre(style.genre_raw || style.genre, style);
    const parsedTone = parseStructuredTone(style.tone_raw || style.mood, style);
    const parsedStyle = parseStructuredStyle(style.style_raw || style.writing_guide, style);

    const primaryEngine = parsedGenre.primaryEngine || (style.genre ? stripXmlTags(style.genre) : 'Fiction');
    const playedStraight = parsedGenre.playedStraight || 'Standard genre conventions';
    const ruthlesslySubverted = parsedGenre.ruthlesslySubverted || 'Subvert predictable clichés';
    const boundaries = parsedGenre.boundaries || 'No arbitrary immersion breaks';

    const authorialTriangulation =
        parsedTone.authorialTriangulation || (style.mood ? stripXmlTags(style.mood) : 'Evocative and grounded');
    const sensoryDirective =
        parsedTone.sensoryDirective ||
        "Filter physical details through the focalizer character's emotional state and worldview";

    const focalizerBias =
        parsedStyle.focalizerBias || "Distort descriptions through the protagonist's biases and psychological blind spots";
    const thematicLexicon = parsedStyle.thematicLexicon ? `\n  <thematic_lexicon>${parsedStyle.thematicLexicon}</thematic_lexicon>` : '';
    const syntacticRhythm = parsedStyle.syntacticRhythm || 'Dynamic sentence cadence matching scene pacing and tension';
    const antiPatterns =
        parsedStyle.antiPatterns || 'Avoid melodrama, purple prose, empty exposition, and redundant adverbs';

    const genreBlock = `<genre_classification>
  <primary_engine>${primaryEngine}</primary_engine>
  <played_straight>${playedStraight}</played_straight>
  <ruthlessly_subverted>${ruthlesslySubverted}</ruthlessly_subverted>
  <boundaries>${boundaries}</boundaries>
</genre_classification>`;

    const toneBlock = `<tone_and_atmosphere>
  <authorial_triangulation>${authorialTriangulation}</authorial_triangulation>
  <sensory_directive>${sensoryDirective}</sensory_directive>
</tone_and_atmosphere>`;

    let techLines = '';
    if (includeTechnicalSpecs) {
        techLines = narrationSpecLines(style);
    }

    const styleBlock = `<writing_style_description>
  <focalizer_bias>${focalizerBias}</focalizer_bias>${thematicLexicon}
  <syntactic_rhythm>${syntacticRhythm}</syntactic_rhythm>
  <anti_patterns>${antiPatterns}</anti_patterns>${techLines}
</writing_style_description>`;

    return `${genreBlock}\n\n${toneBlock}\n\n${styleBlock}`;
}

/** Builds standardized `<genre_classification>` and `<tone_and_atmosphere>` blocks without writing style block. */
export function buildGenreToneBlocks(styleObj: Record<string, unknown> = {}): string {
    const style = ((styleObj?.style as Record<string, unknown> | undefined) || styleObj || {}) as Record<
        string,
        unknown
    >;
    const parsedGenre = parseStructuredGenre(style.genre_raw || style.genre, style);
    const parsedTone = parseStructuredTone(style.tone_raw || style.mood, style);

    const primaryEngine = parsedGenre.primaryEngine || (style.genre ? stripXmlTags(style.genre) : 'Fiction');
    const playedStraight = parsedGenre.playedStraight || 'Standard genre conventions';
    const ruthlesslySubverted = parsedGenre.ruthlesslySubverted || 'Subvert predictable clichés';
    const boundaries = parsedGenre.boundaries || 'No arbitrary immersion breaks';

    const authorialTriangulation =
        parsedTone.authorialTriangulation || (style.mood ? stripXmlTags(style.mood) : 'Evocative and grounded');
    const sensoryDirective =
        parsedTone.sensoryDirective ||
        "Filter physical details through the focalizer character's emotional state and worldview";

    const genreBlock = `<genre_classification>
  <primary_engine>${primaryEngine}</primary_engine>
  <played_straight>${playedStraight}</played_straight>
  <ruthlessly_subverted>${ruthlesslySubverted}</ruthlessly_subverted>
  <boundaries>${boundaries}</boundaries>
</genre_classification>`;

    const toneBlock = `<tone_and_atmosphere>
  <authorial_triangulation>${authorialTriangulation}</authorial_triangulation>
  <sensory_directive>${sensoryDirective}</sensory_directive>
</tone_and_atmosphere>`;

    return `${genreBlock}\n\n${toneBlock}`;
}

/** Formats `<world_primer>` and `<relevant_lore>` XML blocks for prompt insertion. */
export function formatLoreForPrompt(
    worldPrimer: string | null | undefined,
    relevantLore: unknown
): string {
    const parts: string[] = [];
    if (worldPrimer && typeof worldPrimer === 'string' && worldPrimer.trim()) {
        parts.push(`<world_primer>${worldPrimer.trim()}</world_primer>`);
    }
    if (relevantLore) {
        let loreText = '';
        if (Array.isArray(relevantLore)) {
            loreText = relevantLore
                .map((rawItem) => {
                    if (!rawItem) return '';
                    if (typeof rawItem === 'string') return rawItem.trim();
                    if (typeof rawItem !== 'object') return String(rawItem);
                    const item = rawItem as Record<string, unknown>;
                    if (typeof item.text === 'string' && item.text) return item.text.trim();
                    if (item.topic) {
                        const heading = `### ${item.topic}`;
                        const body = String(item.detail || item.content || item.description || '');
                        return body ? `${heading}\n${body}`.trim() : heading;
                    }
                    if (item.title) {
                        const heading = `### ${item.title}`;
                        const body = String(item.content || item.detail || item.description || '');
                        return body ? `${heading}\n${body}`.trim() : heading;
                    }
                    if (item.content) return String(item.content).trim();
                    if (item.detail) return String(item.detail).trim();
                    return JSON.stringify(item);
                })
                .filter(Boolean)
                .join('\n\n');
        } else if (typeof relevantLore === 'string' && relevantLore.trim()) {
            loreText = relevantLore.trim();
        }
        if (loreText) {
            parts.push(`<relevant_lore>\n${loreText}\n</relevant_lore>`);
        }
    }
    return parts.join('\n\n');
}

/**
 * Wraps `story.author_note` into `<author_note>...</author_note>` if present, followed by the
 * story's content dial as `<content_limits>` when it has one. Both are the author's standing
 * direction, so every prompt that carries one carries the other.
 */
export function getAuthorNoteXml(story: (Partial<Story> & Record<string, unknown>) | null | undefined): string {
    if (!story) return '';
    const note =
        story.author_note && String(story.author_note).trim()
            ? `\n<author_note>\n${String(story.author_note).trim()}\n</author_note>\n`
            : '';
    return note + contentDialXml(story.content_dial);
}
