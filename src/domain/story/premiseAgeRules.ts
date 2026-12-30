/**
 * @module domain/story/premiseAgeRules
 * Keeps children, teenagers and pupils out of sexual story ideas. The generator rolls its
 * parts separately, so every roll that could join the two asks here first.
 */

import {
    PREMISE_ADULT_GENRES,
    PREMISE_ADULT_SUBGENRES,
    PREMISE_MOODS,
    PREMISE_YOUNG_CAST_EXCLUDED_MOODS,
    PREMISE_YOUNG_CAST_SUBGENRES,
    PREMISE_YOUTH_HOOK_MOTIFS,
    PREMISE_YOUTH_THEMES,
    type PremiseGenreName
} from '@/config';

const STEAMY_WORDS: ReadonlySet<string> = new Set([
    'Steamy',
    ...PREMISE_MOODS.filter(([name]) => name === 'Steamy').flatMap(([, shades]) => shades.split('|'))
]);

export interface PremiseTone {
    genre: PremiseGenreName;
    subGenre: string;
    subGenreParent: PremiseGenreName;
    primaryMood: string;
    moodShade: string;
}

export function isSexualPremise(tone: PremiseTone): boolean {
    return (
        PREMISE_ADULT_GENRES.has(tone.genre) ||
        PREMISE_ADULT_GENRES.has(tone.subGenreParent) ||
        PREMISE_ADULT_SUBGENRES.has(tone.subGenre) ||
        STEAMY_WORDS.has(tone.primaryMood) ||
        STEAMY_WORDS.has(tone.moodShade)
    );
}

export const subGenreSuitsGenreAge = (subGenre: string, genre: PremiseGenreName): boolean =>
    !(PREMISE_ADULT_GENRES.has(genre) && PREMISE_YOUNG_CAST_SUBGENRES.has(subGenre));

export const moodSuitsAge = (mood: string, subGenre: string): boolean =>
    !(PREMISE_YOUNG_CAST_SUBGENRES.has(subGenre) && PREMISE_YOUNG_CAST_EXCLUDED_MOODS.has(mood));

/** Some shades sit in several mood families, so the word is checked as well as the family. */
export const moodShadeSuitsAge = (shade: string, subGenre: string): boolean =>
    !(PREMISE_YOUNG_CAST_SUBGENRES.has(subGenre) && STEAMY_WORDS.has(shade));

export const themeSuitsAge = (theme: string, sexual: boolean): boolean =>
    !(sexual && PREMISE_YOUTH_THEMES.has(theme));

export const hookSuitsAge = (motif: string, sexual: boolean): boolean =>
    !(sexual && PREMISE_YOUTH_HOOK_MOTIFS.has(motif));
