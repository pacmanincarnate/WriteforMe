/**
 * @module domain/cast/guessGenre
 * Guesses which cast board template fits a story, from the words of its genre and concept. No
 * model is asked: each template has a few telling words, and the one with the most hits wins.
 */

import { CAST_GENRE_TEMPLATES, type CastGenreTemplate } from './templateData';

/** Words that point at a template. A word in the genre line counts three times one in the concept. */
const TELLS: Record<string, RegExp> = {
    'adventure-fantasy': /\b(quest|adventur\w*|sword|dragons?|epic fantasy|high fantasy|fantasy|treasure|dungeon)\b/gi,
    'political-fantasy': /\b(politic\w*|court|thrones?|intrigue|kingdoms?|empires?|dynast\w*|succession|grimdark|regent|crown)\b/gi,
    heist: /\b(heist|caper|con artists?|robber\w*|thie(?:f|ves)|crime|gangs?|mob|cartel|smuggl\w*)\b/gi,
    thriller: /\b(thriller|sp(?:y|ies)|espionage|conspirac\w*|assassin\w*|techno-?thriller|suspense)\b/gi,
    war: /\b(war|military|soldiers?|battle\w*|front line|regiment|platoon|siege)\b/gi,
    'space-opera': /\b(space opera|sci-?fi|science fiction|space|starships?|galax\w*|interstellar|cyberpunk|aliens?|colony)\b/gi,
    western: /\b(western|frontier|outlaws?|cowboys?|gunslingers?|sheriff|homestead\w*)\b/gi,
    horror: /\b(horror|haunt\w*|ghosts?|supernatural|slasher|gothic|monsters?|possess\w*|dread)\b/gi,
    mystery: /\b(myster\w*|whodunn?it|detectives?|murder\w*|sleuth|cozy|investigat\w*|vanish\w*|disappear\w*)\b/gi,
    noir: /\b(noir|hard-?boiled|femme fatale|private eye|neo-?noir)\b/gi,
    'family-drama': /\b(family|domestic|siblings?|inheritance|household|marriage|generations?|saga)\b/gi,
    romance: /\b(romance|romantic|love stor\w*|rom-?com|lovers?|courtship|enemies to lovers)\b/gi,
    'coming-of-age': /\b(coming[- ]of[- ]age|young adult|ya|teen\w*|adolescen\w*|bildungsroman|boarding school|school)\b/gi,
    'sports-workplace': /\b(sports?|team|workplace|office|startup|restaurant|kitchen|league|season|corporate)\b/gi,
    superhero: /\b(superhero\w*|super-?powers?|capes?|vigilantes?|mutants?)\b/gi,
    'ensemble-comedy': /\b(comed\w*|sitcom|farce|satir\w*|humou?r\w*|screwball)\b/gi,
    procedural: /\b(procedural|legal|court-?room|lawyers?|medical|hospital|forensic\w*|police|precinct)\b/gi
};

const hits = (text: string, pattern: RegExp): number => (text.match(pattern) || []).length;

export interface GenreGuessStory {
    style?: { genre?: unknown } | null;
    genre?: unknown;
    concept?: unknown;
    logline?: unknown;
    [key: string]: unknown;
}

const asText = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The genre as the Overview shows it: the style's genre line, else the story's own. */
function genreLine(story: GenreGuessStory): string {
    const styleGenre = story.style?.genre;
    if (styleGenre && typeof styleGenre === 'object') {
        const fields = styleGenre as Record<string, unknown>;
        const line = [fields.primary_engine, fields.primaryEngine, fields.genre_raw, fields.genre].map(asText).join(' ');
        if (line.trim()) return line;
    }
    return asText(styleGenre) || asText(story.genre);
}

/** The template that best fits the story, or null when nothing in it points at one. */
export function guessCastGenre(story: GenreGuessStory | null | undefined): CastGenreTemplate | null {
    if (!story) return null;
    const genre = genreLine(story);
    const rest = `${asText(story.concept)} ${asText(story.logline)}`;
    let best: CastGenreTemplate | null = null;
    let bestScore = 0;
    for (const template of CAST_GENRE_TEMPLATES) {
        const pattern = TELLS[template.id];
        if (!pattern) continue;
        const score = hits(genre, pattern) * 3 + hits(rest, pattern);
        if (score > bestScore) {
            best = template;
            bestScore = score;
        }
    }
    return best;
}
