/**
 * @module pipeline/proseVoiceBlocks
 * Shared builder for `<author_voice>`, `<genre_and_pacing>`, and `<story_boundaries>`
 * reused by both `buildProseContext` and Phase 4B Style & Sensory Polish.
 */

import { NARRATION_POV_DIRECTIVES } from '@/config';
import {
    contentDialXml,
    parseStructuredGenre,
    parseStructuredStyle,
    parseStructuredTone,
    storyNarration
} from '@/domain/story';
import { stripXmlTags } from '@/utils';
import type { ProseContextStoryInput } from './proseContextTypes';

export interface StoryVoiceBlocks {
    authorVoiceXml: string;
    genreAndPacingXml: string;
    storyBoundariesXml: string;
    povMode: 'first' | 'close_third' | 'omniscient';
    povLabel: string;
    tenseLabel: string;
    voiceSummary: string;
    syntacticRhythm: string;
}

/**
 * Strips explicit grammatical-tense base declarations from Tier 0.1 directives when they
 * contradict the story's locked tense so `<genre_and_pacing>` never fights `<author_voice>`.
 */
export function sanitizeConflictingTenseInDirective(text: string, lockedTense: string): string {
    const raw = String(text || '').trim();
    if (!raw || !lockedTense) return raw;
    const isPresent = /\bpresent\b/i.test(lockedTense);
    const isPast = !isPresent && /\bpast\b/i.test(lockedTense);
    if (!isPresent && !isPast) return raw;

    const conflicting = isPresent ? 'past' : 'present';
    const re = new RegExp(
        `(?:,\\s*|\\s+and\\s+|\\b(?:in|written\\s+in|using)\\s+)?\\b${conflicting}[\\s-]+tense\\b(?:\\s+narration)?`,
        'gi'
    );
    return raw
        .replace(re, '')
        .replace(/\s{2,}/g, ' ')
        .replace(/\s+([,.;:—–-])/g, '$1')
        .replace(/([,.;:])\s*([,.;:])/g, '$1')
        .trim();
}

/**
 * Shared builder for `<author_voice>`, `<genre_and_pacing>`, and `<story_boundaries>`
 * reused by both `buildProseContext` and Phase 4B Style Polish so voice & boundaries stay aligned.
 */
export function buildStoryVoiceBlocks(storyToUse: ProseContextStoryInput = {}): StoryVoiceBlocks {
    const styleObj = (storyToUse.style || {}) as Record<string, unknown>;
    const { pov, tense } = storyNarration(styleObj);
    const povMode: 'first' | 'close_third' | 'omniscient' = /\bfirst\b/i.test(pov)
        ? 'first'
        : /omniscient/i.test(pov)
          ? 'omniscient'
          : 'close_third';

    const parsedGenre = parseStructuredGenre(styleObj.genre_raw || styleObj.genre, styleObj);
    const parsedTone = parseStructuredTone(styleObj.tone_raw || styleObj.mood, styleObj);
    const parsedStyle = parseStructuredStyle(styleObj.style_raw || styleObj.writing_guide, styleObj);

    const persona = String(
        storyToUse.synthesized_authorial_persona ||
            styleObj.synthesized_authorial_persona ||
            'Write with grounded, character-driven clarity, concrete sensory detail, and natural rhythms.'
    ).trim();
    const focalizerBias =
        parsedStyle.focalizerBias ||
        "Let descriptions reflect the focal character's attention, habits, and blind spots.";
    const syntacticRhythm = sanitizeConflictingTenseInDirective(
        parsedStyle.syntacticRhythm || 'Vary sentence cadence to match the scene’s natural tension.',
        tense
    );
    const thematicLexicon = parsedStyle.thematicLexicon ? `\nVocabulary & Imagery: ${parsedStyle.thematicLexicon}` : '';
    const antiPatterns =
        parsedStyle.antiPatterns ||
        'Avoid melodrama, empty exposition, and repetitive stock phrasing.';

    const povDirective = NARRATION_POV_DIRECTIVES[pov] || pov;
    const povNote = typeof styleObj.pov_note === 'string' ? styleObj.pov_note.trim() : '';
    const authorVoiceXml = `<author_voice>
POV: ${povDirective}${povNote ? ` (${povNote})` : ''}
Tense: ${tense}
Voice: ${persona}
Perspective & Rhythm: ${focalizerBias} ${syntacticRhythm}${thematicLexicon}
</author_voice>`;

    const primaryEngine =
        parsedGenre.primaryEngine || (styleObj.genre ? stripXmlTags(styleObj.genre) : 'Fiction');
    const genreRules = String(
        storyToUse.genre_pacing_and_dialogue_rules ||
            styleObj.genre_pacing_and_dialogue_rules ||
            'Maintain active dramatic tension, organic dialogue rhythms, and grounded physical consequences.'
    ).trim();
    const toneLine =
        parsedTone.authorialTriangulation ||
        (styleObj.mood ? stripXmlTags(styleObj.mood) : 'Evocative and grounded');
    const sensoryLine = sanitizeConflictingTenseInDirective(
        parsedTone.sensoryDirective || 'Anchor the scene in concrete, lived-in sensory details.',
        tense
    );

    const genreExtra = [
        parsedGenre.playedStraight ? `Conventions honored: ${parsedGenre.playedStraight}` : '',
        parsedGenre.ruthlesslySubverted ? `Clichés subverted: ${parsedGenre.ruthlesslySubverted}` : '',
        parsedGenre.boundaries ? `World/Genre limits: ${parsedGenre.boundaries}` : ''
    ]
        .filter(Boolean)
        .join('\n');

    const genreAndPacingXml = `<genre_and_pacing>
Genre: ${primaryEngine}
Tone & Sensory Lens: ${toneLine} — ${sensoryLine}
Pacing & Craft: ${genreRules}${genreExtra ? `\n${genreExtra}` : ''}
</genre_and_pacing>`;

    const strictAvoid = String(
        storyToUse.strict_anti_patterns || styleObj.strict_anti_patterns || ''
    ).trim();
    const avoidCombined = [strictAvoid, antiPatterns].filter(Boolean).join(' ');
    const authorNoteText = storyToUse.author_note ? String(storyToUse.author_note).trim() : '';
    const dialXml = contentDialXml(storyToUse.content_dial).trim();

    const boundaryParts: string[] = [];
    if (authorNoteText) boundaryParts.push(`<author_note>\n${authorNoteText}\n</author_note>`);
    if (dialXml) boundaryParts.push(dialXml);
    if (avoidCombined) boundaryParts.push(`<avoid>\n${avoidCombined}\n</avoid>`);

    const storyBoundariesXml =
        boundaryParts.length > 0 ? `<story_boundaries>\n${boundaryParts.join('\n')}\n</story_boundaries>` : '';

    return {
        authorVoiceXml,
        genreAndPacingXml,
        storyBoundariesXml,
        povMode,
        povLabel: pov,
        tenseLabel: tense,
        voiceSummary: `${primaryEngine}; ${toneLine}`,
        syntacticRhythm
    };
}
