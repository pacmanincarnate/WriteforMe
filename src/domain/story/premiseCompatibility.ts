/**
 * @module domain/story/premiseCompatibility
 * Pure offline compatibility predicates for Story Ideas: cross-genre gating,
 * theme polarity/era/mutual checks, format-subgenre lens constraints, and
 * author voice register matching.
 */

import {
    PREMISE_COMEDIC_DARK_SUBGENRES,
    PREMISE_CROSS_GENRE_BLOCKED_SUBGENRES,
    PREMISE_EARNEST_ONLY_MOODS,
    PREMISE_HEAVY_THEMES,
    PREMISE_MODERN_TECH_THEMES,
    PREMISE_MOOD_REGISTER,
    PREMISE_MUNDANE_LIGHT_THEMES,
    PREMISE_PRE_INDUSTRIAL_SUBGENRES,
    PREMISE_SUBGENRE_LENS_RULES,
    PREMISE_THEME_CONFLICT_PAIRS,
    type AuthorDensity,
    type AuthorStance,
    type AuthorTone,
    type PremiseGenreName
} from '@/config';

export interface AuthorRegister {
    tone: AuthorTone;
    density: AuthorDensity;
    stance: AuthorStance;
}

const LIGHT_MOODS: ReadonlySet<string> = new Set(['Cozy', 'Whimsical', 'Serene']);
const DARK_INTENSE_MOODS: ReadonlySet<string> = new Set([
    'Dread',
    'Visceral',
    'Dark',
    'Gritty',
    'Paranoid',
    'Tragic'
]);

const CONFLICT_MAP: ReadonlyMap<string, ReadonlySet<string>> = (() => {
    const map = new Map<string, Set<string>>();
    const link = (a: string, b: string) => {
        if (!map.has(a)) map.set(a, new Set());
        map.get(a)!.add(b);
    };
    for (const [a, b] of PREMISE_THEME_CONFLICT_PAIRS) {
        link(a, b);
        link(b, a);
    }
    return map;
})();

const isCozySubGenre = (subGenre: string): boolean => /\bcozy\b/i.test(subGenre);

const isLightComedySubGenre = (subGenre: string, parent: PremiseGenreName): boolean =>
    parent === 'Comedy' && !PREMISE_COMEDIC_DARK_SUBGENRES.has(subGenre);

/** Guards 10% cross-genre blends against era, contemporary-career, and format-only sub-genres. */
export function isCrossGenreSubGenreAllowed(
    subGenre: string,
    subGenreParent: PremiseGenreName,
    targetGenre: PremiseGenreName
): boolean {
    if (subGenreParent === targetGenre) return true;
    if (PREMISE_CROSS_GENRE_BLOCKED_SUBGENRES.has(subGenre)) return false;
    // Historical eras only blend cleanly into Historical-adjacent genres (Romance, Mystery, War, Action, Literary).
    if (
        subGenreParent === 'Historical' &&
        !['Historical', 'Romance', 'Mystery', 'War & Military', 'Action & Adventure', 'Literary'].includes(
            targetGenre
        )
    ) {
        return false;
    }
    return true;
}

/** Keeps bleak themes out of light moods/cozy books and mundane cozy themes out of dark/dread moods. */
export function themeFitsMood(theme: string, mood: string, subGenre: string): boolean {
    if (PREMISE_HEAVY_THEMES.has(theme)) {
        if (LIGHT_MOODS.has(mood) || isCozySubGenre(subGenre)) return false;
    }
    if (PREMISE_MUNDANE_LIGHT_THEMES.has(theme)) {
        if (DARK_INTENSE_MOODS.has(mood) && !PREMISE_COMEDIC_DARK_SUBGENRES.has(subGenre)) {
            return false;
        }
    }
    return true;
}

/** Blocks modern-tech/corporate themes in pre-industrial historical, western, or classic fantasy worlds. */
export function themeFitsSubGenre(
    theme: string,
    subGenre: string,
    subGenreParent: PremiseGenreName
): boolean {
    if (PREMISE_MODERN_TECH_THEMES.has(theme) && PREMISE_PRE_INDUSTRIAL_SUBGENRES.has(subGenre)) {
        return false;
    }
    if (PREMISE_HEAVY_THEMES.has(theme) && (isCozySubGenre(subGenre) || isLightComedySubGenre(subGenre, subGenreParent))) {
        return false;
    }
    return true;
}

/** Symmetric mutual-exclusion check for two themes rolled on the same premise. */
export function themesCompatible(themeA: string, themeB: string): boolean {
    if (themeA === themeB) return false;
    return !CONFLICT_MAP.get(themeA)?.has(themeB);
}

/** Filters weighted POV or tense options to honor format-constraining sub-genres (e.g. Epistolary, Found Footage). */
export function filterLensOptions(
    items: readonly (readonly [string, number])[],
    subGenre: string,
    kind: 'pov' | 'tense'
): readonly (readonly [string, number])[] {
    const allowed = PREMISE_SUBGENRE_LENS_RULES[subGenre]?.[kind];
    if (!allowed?.length) return items;
    const filtered = items.filter(([name]) => allowed.includes(name));
    return filtered.length ? filtered : items;
}

/** Checks whether an author's voice register matches the premise's rolled mood and sub-genre. */
export function authorFitsMood(
    author: AuthorRegister,
    mood: string,
    subGenre: string
): boolean {
    const moodReg = PREMISE_MOOD_REGISTER[mood];
    if (!moodReg) return true;
    const allowsDarkHumor = PREMISE_COMEDIC_DARK_SUBGENRES.has(subGenre);
    if (!allowsDarkHumor) {
        if (moodReg.tone === 'dark' && author.tone === 'light') return false;
        if (moodReg.tone === 'light' && author.tone === 'dark') return false;
        if (PREMISE_EARNEST_ONLY_MOODS.has(mood) && author.stance === 'wry') return false;
    }
    return true;
}

/** Blocks jarring voice collisions (dark vs light tone, spare vs ornate density) inside a two-author blend. */
export function authorsCompatible(lead: AuthorRegister, second: AuthorRegister): boolean {
    if (
        (lead.tone === 'dark' && second.tone === 'light') ||
        (lead.tone === 'light' && second.tone === 'dark')
    ) {
        return false;
    }
    if (
        (lead.density === 'spare' && second.density === 'ornate') ||
        (lead.density === 'ornate' && second.density === 'spare')
    ) {
        return false;
    }
    return true;
}
