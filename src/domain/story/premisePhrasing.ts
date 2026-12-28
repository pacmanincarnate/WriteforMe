/**
 * @module domain/story/premisePhrasing
 * Natural-English phrasing, casing, mood/sub-genre formatting, varied logline
 * templates, and Author's Note assembly for Story Ideas.
 */

import {
    PREMISE_GENRE_LEAD_LABELS,
    PREMISE_HISTORICAL_ERA_FRAMES,
    PREMISE_MOOD_DISPLAY_OVERRIDES,
    PREMISE_PROPER_PHRASES,
    PREMISE_PROPER_TOKENS,
    PREMISE_SUBGENRE_PHRASES,
    type PremiseGenreName
} from '@/config';

export interface PremiseAuthorText {
    name: string;
    craft: string;
}

export interface ConceptTextInput {
    primaryMood: string;
    moodShade: string;
    subGenre: string;
    genre: PremiseGenreName;
    themes: readonly string[];
    hook: string;
    rng: () => number;
}

export interface AuthorNoteInput {
    primaryMood: string;
    moodShade: string;
    subGenre: string;
    pov: string | null;
    tense: string | null;
    authors: readonly PremiseAuthorText[];
}

export interface MoodDescriptor {
    /** Adjectival phrase safe inside a logline ("warm", "taut, suspenseful", "lush, sensory"). */
    inline: string;
    /** Label safe for card subtitles and Author's Note ("Warm, cozy", "Honeyed, lush and sensory"). */
    noteLabel: string;
}

const SILENT_H_START = /^(heir|honest|honor|hour)/i;
const CONSONANT_U_START = /^(uni([^n]|n[aeiou])|use|usu|utop|euro|one[-\s]|once)/i;
const VOWEL_ACRONYM_START = /^(ai|a\.i\.|sf|s\.f\.|fbi|mri|sos|ufo)\b/i;

const capitalize = (text: string): string =>
    text ? text.charAt(0).toUpperCase() + text.slice(1) : '';

const lowerFirst = (text: string): string =>
    text ? text.charAt(0).toLowerCase() + text.slice(1) : '';

/** Phonetic indefinite article ("An honest...", "A unique...", "An AI..."). */
export function articleFor(phrase: string): 'A' | 'An' {
    const clean = phrase.trim().replace(/^["'“‘]+/, '');
    if (!clean) return 'A';
    if (VOWEL_ACRONYM_START.test(clean)) {
        return /^u/i.test(clean) ? 'A' : 'An';
    }
    if (SILENT_H_START.test(clean)) return 'An';
    if (CONSONANT_U_START.test(clean)) return 'A';
    return /^[aeiou]/i.test(clean) ? 'An' : 'A';
}

const PROPER_PHRASE_REGEX = new RegExp(
    `\\b(${Object.keys(PREMISE_PROPER_PHRASES).join('|')})\\b`,
    'gi'
);

const preserveProperCase = (raw: string): string => {
    const text = raw.toLowerCase().replace(PROPER_PHRASE_REGEX, (match) => {
        return PREMISE_PROPER_PHRASES[match.toLowerCase()] ?? match;
    });
    return text.replace(/[A-Za-zÀ-ÖØ-öø-ÿ/]+(?:-[A-Za-zÀ-ÖØ-öø-ÿ]+)*/g, (token) => {
        if (token in PREMISE_PROPER_TOKENS) return PREMISE_PROPER_TOKENS[token];
        if (token.includes('-')) {
            return token
                .split('-')
                .map((part) => (part in PREMISE_PROPER_TOKENS ? PREMISE_PROPER_TOKENS[part] : part))
                .join('-');
        }
        return token;
    });
};

/** Lowercases Title-Cased themes mid-sentence while preserving proper nouns/acronyms like "I". */
export function formatThemePhrase(theme: string): string {
    return preserveProperCase(theme.trim());
}

/** Joins 1 or 2 themes cleanly without double-"and" or raw "& ... and ... &" collisions. */
export function joinThemes(themes: readonly string[]): string {
    const formatted = themes.map(formatThemePhrase).filter(Boolean);
    if (formatted.length === 0) return 'human resilience';
    if (formatted.length === 1) {
        return formatted[0].replace(/\s*&\s*/g, ' and ');
    }
    const [first, second] = formatted;
    const hasCompound = /[&]|\band\b|\bvs\b/i.test(first) || /[&]|\band\b|\bvs\b/i.test(second);
    if (hasCompound) {
        return `${first.replace(/\s*&\s*/g, ' and ')}, alongside ${second.replace(/\s*&\s*/g, ' and ')}`;
    }
    return `${first} and ${second}`;
}

const sharesMoodStem = (a: string, b: string): boolean => {
    const al = a.toLowerCase().replace(/[^a-z]/g, '');
    const bl = b.toLowerCase().replace(/[^a-z]/g, '');
    if (!al || !bl) return false;
    if (al === bl) return true;
    const stemLen = Math.min(4, al.length, bl.length);
    return stemLen >= 4 && al.slice(0, stemLen) === bl.slice(0, stemLen);
};

/**
 * Formats primaryMood + moodShade for inline prose and card/note labels without
 * echoing words already inside `subGenre` or using non-adjective labels like "sensory & lush".
 */
export function formatMoodDescriptor(
    primaryMood: string,
    moodShade: string,
    subGenre: string
): MoodDescriptor {
    const override = PREMISE_MOOD_DISPLAY_OVERRIDES[primaryMood];
    const shadeLower = moodShade.trim().toLowerCase();
    const primaryWords = (override?.adj ?? primaryMood).toLowerCase().split(/[\s,&]+/).filter(Boolean);
    const subLower = subGenre.toLowerCase();

    const subEchoesPrimary = primaryWords.every((w) => subLower.includes(w));
    const subEchoesShade = sharesMoodStem(shadeLower, subLower) || subLower.includes(shadeLower);
    const shadeEchoesPrimary = primaryWords.some((w) => sharesMoodStem(shadeLower, w));

    const adjBase = override
        ? shadeEchoesPrimary || /dread|doom/i.test(shadeLower)
            ? override.altAdj
            : override.adj
        : primaryMood.toLowerCase();

    let inline = shadeLower;
    if (!subEchoesPrimary && !shadeEchoesPrimary && adjBase) {
        inline = adjBase.includes(',') ? `${shadeLower} ${adjBase}` : `${shadeLower}, ${adjBase}`;
    } else if (subEchoesShade && !subEchoesPrimary && adjBase) {
        inline = adjBase;
    }

    const noteMood = override ? override.label.toLowerCase() : primaryMood.toLowerCase();
    const noteLabel =
        override && noteMood.includes(' and ')
            ? `${capitalize(shadeLower)}, ${noteMood}`
            : `${capitalize(shadeLower)}, ${noteMood}`;

    return { inline: inline.trim(), noteLabel };
}

/** Converts any of the 828 sub-genres into fluent mid-sentence English. */
export function formatGenrePhrase(subGenre: string, genre: PremiseGenreName): string {
    const historicalFrame = PREMISE_HISTORICAL_ERA_FRAMES[subGenre];
    if (historicalFrame) return historicalFrame;

    const explicit = PREMISE_SUBGENRE_PHRASES[subGenre];
    if (explicit) return explicit;

    const normalized = preserveProperCase(subGenre.trim()).replace(/\s*&\s*/g, ' and ');
    const genreLead = genre.split(/[ &]/)[0].toLowerCase();
    const lower = normalized.toLowerCase();

    if (
        lower.includes(genreLead) ||
        /\b(story|novel|drama|saga|thriller|mystery|horror|romance|erotica|comedy|western|fantasy|fiction|noir|procedural|fable|parable|caper|farce|parody|spoof|opera|adventure|melodrama|romantasy|bildungsroman|dystopia)\b/.test(
            lower
        )
    ) {
        return normalized;
    }

    const fallbackSuffix = PREMISE_GENRE_LEAD_LABELS[genre];
    const hyphenated = normalized.replace(/\s+and\s+/g, '-and-');
    return `${hyphenated} ${fallbackSuffix}`;
}

/** Cleans accidental spacing, repeated adjacent words, and stray article mismatches. */
function polishSentence(raw: string): string {
    let text = raw
        .replace(/\s+/g, ' ')
        .replace(/\s+([,.;:])/g, '$1')
        .replace(/\b(\w+)\s+\1\b/gi, '$1')
        .trim();
    text = text.replace(/\b(A|An|a|an)\s+([A-Za-z0-9'"-]+)/g, (match, art: string, next: string) => {
        if (next.length === 1 && !/^[ai]$/i.test(next)) return match;
        const expected = articleFor(next);
        return `${art[0] === 'A' ? expected : expected.toLowerCase()} ${next}`;
    });
    if (!/[.!?]$/.test(text)) text += '.';
    return text;
}

/** Builds a natural, varied back-cover logline from rolled premise components. */
export function buildConceptText(input: ConceptTextInput): string {
    const mood = formatMoodDescriptor(input.primaryMood, input.moodShade, input.subGenre);
    const genrePhrase = formatGenrePhrase(input.subGenre, input.genre);
    const themeClause = joinThemes(input.themes);
    const hook = input.hook.trim().replace(/\.+$/, '');
    const hookCap = capitalize(hook);
    const hookLead = `${mood.inline} ${genrePhrase}`;
    const artCap = articleFor(hookLead);
    const artLow = artCap.toLowerCase();

    const themeNoun = input.themes.length === 1 ? 'a theme of' : 'themes of';
    const frames: readonly string[] = [
        `${artCap} ${hookLead} about ${themeClause}, where ${hook}.`,
        `${hookCap}. ${artCap} ${hookLead} steeped in ${themeClause}.`,
        `${artCap} ${hookLead}: ${hook}, drawing out ${themeNoun} ${themeClause}.`,
        `Built around ${themeClause}, this ${hookLead} turns on a premise in which ${hook}.`,
        `${hookCap}. Framed as ${artLow} ${hookLead}, it explores ${themeClause}.`
    ];
    const index = Math.floor(input.rng() * frames.length);
    return polishSentence(frames[index] ?? frames[0]);
}

/** Builds clean, non-redundant Author's Note prose carrying both plot-free sentences per author. */
export function buildAuthorNoteText(input: AuthorNoteInput): string {
    const mood = formatMoodDescriptor(input.primaryMood, input.moodShade, input.subGenre);
    const parts = [`Tone & Mood: ${mood.noteLabel}.`];
    if (input.pov && input.tense) {
        parts.push(`Narrative Lens: ${input.pov}, ${input.tense.toLowerCase()} tense.`);
    }
    const [lead, second] = input.authors;
    if (lead && second) {
        parts.push(
            `Authorial Voice: Voice inspired by ${lead.name}, edged with ${second.name}. ${lead.craft} ${second.craft}`
        );
    } else if (lead) {
        parts.push(`Authorial Voice: Voice inspired by ${lead.name}. ${lead.craft}`);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/** Returns the first sentence of a multi-sentence craft note (used on compact picker cards). */
export function firstCraftSentence(text: string): string {
    const match = text.trim().match(/^[^.!?]+[.!?]/);
    return match ? match[0].trim() : text.trim();
}

export { lowerFirst };
