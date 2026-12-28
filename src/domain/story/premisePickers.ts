/**
 * @module domain/story/premisePickers
 * Pre-indexed selection helpers for Story Ideas: sub-genre, mood/shade,
 * compatible themes, theme-matched hooks, and register-matched author pairs.
 */

import {
    PREMISE_ADULT_GENRES,
    PREMISE_AUTHOR_GENRE_CODES,
    PREMISE_AUTHOR_SUBTAG_CODES,
    PREMISE_AUTHORS,
    PREMISE_EXTREME_SUBGENRES,
    PREMISE_GENRES,
    PREMISE_GUIDE,
    PREMISE_HOOKS,
    PREMISE_MOODS,
    PREMISE_RESTRAINED_EXCLUDED_MOODS,
    PREMISE_THEMES,
    type AuthorDensity,
    type AuthorStance,
    type AuthorTone,
    type PremiseGenreName,
    type PremiseHookTuple,
    type PremiseThemeGroup
} from '@/config';
import {
    hookSuitsAge,
    moodShadeSuitsAge,
    moodSuitsAge,
    subGenreSuitsGenreAge,
    themeSuitsAge
} from './premiseAgeRules';
import {
    authorFitsMood,
    authorsCompatible,
    isCrossGenreSubGenreAllowed,
    themeFitsMood,
    themeFitsSubGenre,
    themesCompatible
} from './premiseCompatibility';
import { hookFitsSubGenre, moodFitsSubGenre } from './premiseFit';

export interface PremiseAuthorInfluence {
    name: string;
    craft: string;
    genres: PremiseGenreName[];
    subTags: string[];
    tone: AuthorTone;
    density: AuthorDensity;
    stance: AuthorStance;
}

export interface SubGenreEntry {
    name: string;
    parent: PremiseGenreName;
}

export interface ThemeEntry {
    name: string;
    group: PremiseThemeGroup;
}

interface MoodEntry {
    name: string;
    shades: string[];
}

export const ALL_PREMISE_GENRES: PremiseGenreName[] = PREMISE_GENRES.map(([name]) => name);
const SUB_GENRES: SubGenreEntry[] = PREMISE_GENRES.flatMap(([parent, raw]) =>
    raw.split('|').map((name) => ({ name, parent }))
);
const SUB_GENRES_BY_PARENT = new Map<PremiseGenreName, SubGenreEntry[]>(
    ALL_PREMISE_GENRES.map((genre) => [genre, SUB_GENRES.filter((s) => s.parent === genre)])
);
const THEMES: ThemeEntry[] = PREMISE_THEMES.flatMap(([group, raw]) =>
    raw.split('|').map((name) => ({ name, group }))
);
const MOODS: MoodEntry[] = PREMISE_MOODS.map(([name, raw]) => ({
    name,
    shades: raw.split('|')
}));
const AUTHORS: PremiseAuthorInfluence[] = PREMISE_AUTHORS.map(
    ([name, codes, tone, density, stance, craft]) => {
        const parts = codes.split('|');
        return {
            name,
            craft,
            tone,
            density,
            stance,
            genres: [
                ...new Set(
                    parts
                        .map((code) => PREMISE_AUTHOR_GENRE_CODES[code])
                        .filter((g): g is PremiseGenreName => Boolean(g))
                )
            ],
            subTags: [
                ...new Set(
                    parts
                        .map((code) => PREMISE_AUTHOR_SUBTAG_CODES[code])
                        .filter((tag): tag is string => Boolean(tag))
                )
            ]
        };
    }
);
const HOOKS_BY_GENRE = new Map<PremiseGenreName, PremiseHookTuple[]>(
    ALL_PREMISE_GENRES.map((genre) => [
        genre,
        PREMISE_HOOKS.filter(([, genres]) => genres.includes(genre))
    ])
);
const AUTHORS_BY_GENRE = new Map<PremiseGenreName, PremiseAuthorInfluence[]>(
    ALL_PREMISE_GENRES.map((genre) => [
        genre,
        AUTHORS.filter((a) => a.genres.includes(genre))
    ])
);

export const pickRandom = <T>(items: readonly T[], rng: () => number): T =>
    items[Math.floor(rng() * items.length)] ?? items[0];

export const pickWeighted = <T extends string>(
    items: readonly { item: T; weight: number }[],
    rng: () => number
): T => {
    const total = items.reduce((sum, entry) => sum + Math.max(0, entry.weight), 0);
    if (total <= 0) return items[0].item;
    let roll = rng() * total;
    for (const entry of items) {
        roll -= Math.max(0, entry.weight);
        if (roll < 0) return entry.item;
    }
    return items[items.length - 1].item;
};

const pickWeightedValue = <T>(items: readonly { value: T; weight: number }[], rng: () => number): T => {
    const total = items.reduce((sum, entry) => sum + Math.max(0, entry.weight), 0);
    if (total <= 0) return items[0].value;
    let roll = rng() * total;
    for (const entry of items) {
        roll -= Math.max(0, entry.weight);
        if (roll < 0) return entry.value;
    }
    return items[items.length - 1].value;
};

function isAllowedSubGenre(
    entry: SubGenreEntry,
    isRestrained: boolean,
    isUnflinching: boolean
): boolean {
    if (isRestrained && PREMISE_ADULT_GENRES.has(entry.parent)) return false;
    if (!isUnflinching && PREMISE_EXTREME_SUBGENRES.has(entry.name)) return false;
    return true;
}

export function pickSubGenre(
    genre: PremiseGenreName,
    usedSubGenres: Set<string>,
    isRestrained: boolean,
    isUnflinching: boolean,
    rng: () => number
): SubGenreEntry {
    const guide = PREMISE_GUIDE[genre];
    const allowedRel = guide.rel.filter((rel) => isUnflinching || !PREMISE_ADULT_GENRES.has(rel));
    const wantsCross = rng() < 0.1 && allowedRel.length > 0;
    const rawPool = wantsCross
        ? allowedRel.flatMap((rel) => SUB_GENRES_BY_PARENT.get(rel) ?? [])
        : SUB_GENRES_BY_PARENT.get(genre) ?? [];
    const basePool = rawPool.filter(
        (s) =>
            subGenreSuitsGenreAge(s.name, genre) &&
            isAllowedSubGenre(s, isRestrained, isUnflinching) &&
            (!wantsCross || isCrossGenreSubGenreAllowed(s.name, s.parent, genre))
    );
    const ownAllowed = (SUB_GENRES_BY_PARENT.get(genre) ?? []).filter((s) =>
        isAllowedSubGenre(s, isRestrained, isUnflinching)
    );
    const fallbackPool = basePool.length ? basePool : ownAllowed.length ? ownAllowed : SUB_GENRES_BY_PARENT.get(genre) ?? SUB_GENRES;
    const freshPool = fallbackPool.filter((s) => !usedSubGenres.has(s.name));
    return pickRandom(freshPool.length ? freshPool : fallbackPool, rng);
}

export function pickMoodAndShade(
    genre: PremiseGenreName,
    subGenre: string,
    isRestrained: boolean,
    rng: () => number
): { primaryMood: string; moodShade: string } {
    const guide = PREMISE_GUIDE[genre];
    const baseAllowed = MOODS.filter(
        (m) =>
            !(isRestrained && PREMISE_RESTRAINED_EXCLUDED_MOODS.has(m.name)) &&
            moodSuitsAge(m.name, subGenre) &&
            moodFitsSubGenre(m.name, subGenre)
    );
    const withoutExcluded = baseAllowed.filter((m) => !guide.x.includes(m.name));
    const allowedMoods = withoutExcluded.length ? withoutExcluded : baseAllowed;

    const primaryMood = pickWeighted(
        allowedMoods.map((m) => ({
            item: m.name,
            weight: guide.m.includes(m.name) ? 4 : 1
        })),
        rng
    );
    const family = allowedMoods.find((m) => m.name === primaryMood) ?? allowedMoods[0];
    // Draw strictly from the chosen mood family (no cross-bleed from unrelated moods).
    const ageSafeShades = family.shades.filter((shade) => moodShadeSuitsAge(shade, subGenre));
    const subLower = subGenre.toLowerCase();
    const nonEchoing = ageSafeShades.filter((shade) => !subLower.includes(shade.toLowerCase()));
    const pool = nonEchoing.length ? nonEchoing : ageSafeShades;
    return { primaryMood, moodShade: pickRandom(pool.length ? pool : family.shades, rng) };
}

export function pickThemes(
    genre: PremiseGenreName,
    subGenre: SubGenreEntry,
    primaryMood: string,
    sexual: boolean,
    rng: () => number
): { theme1: ThemeEntry; theme2: ThemeEntry | null } {
    const guide = PREMISE_GUIDE[genre];
    const ageSafe = THEMES.filter((t) => themeSuitsAge(t.name, sexual));
    const compatible = ageSafe.filter(
        (t) =>
            themeFitsMood(t.name, primaryMood, subGenre.name) &&
            themeFitsSubGenre(t.name, subGenre.name, subGenre.parent)
    );
    const pool = compatible.length ? compatible : ageSafe;
    const weighted = pool.map((t) => ({
        value: t,
        weight: guide.t.includes(t.group) ? 2.5 : 1
    }));
    const theme1 = pickWeightedValue(weighted, rng);
    if (rng() >= 0.65) return { theme1, theme2: null };
    const remaining = weighted.filter((entry) => themesCompatible(theme1.name, entry.value.name));
    if (!remaining.length) return { theme1, theme2: null };
    return { theme1, theme2: pickWeightedValue(remaining, rng) };
}

export function pickHook(
    genre: PremiseGenreName,
    subGenre: SubGenreEntry,
    theme1Group: PremiseThemeGroup,
    theme2Group: PremiseThemeGroup | null,
    usedHooks: Set<string>,
    sexual: boolean,
    isFiltered: boolean,
    rng: () => number
): PremiseHookTuple {
    const primaryHooks = HOOKS_BY_GENRE.get(genre) ?? PREMISE_HOOKS;
    const parentHooks = subGenre.parent !== genre ? (HOOKS_BY_GENRE.get(subGenre.parent) ?? []) : [];
    const collect = (list: readonly PremiseHookTuple[]) =>
        list.filter(([, , , , motif]) => hookSuitsAge(motif, sexual));

    let genreMatched = collect(primaryHooks);
    if (!isFiltered && parentHooks.length) {
        const seen = new Set(genreMatched.map(([text]) => text));
        for (const entry of collect(parentHooks)) {
            if (!seen.has(entry[0])) genreMatched.push(entry);
        }
    }
    if (!genreMatched.length && isFiltered && parentHooks.length) {
        genreMatched = collect(parentHooks);
    }

    const pool = genreMatched.length ? genreMatched : PREMISE_HOOKS;
    const fresh = pool.filter(([text]) => !usedHooks.has(text));
    const fitting = fresh.filter(([, , , , motif]) => hookFitsSubGenre(motif, subGenre.name));
    const themeMatched = fitting.filter(
        ([, , groups]) =>
            groups.includes(theme1Group) || Boolean(theme2Group && groups.includes(theme2Group))
    );
    // Prioritize theme-coherent fitting fresh hooks, relaxing one constraint at a time only if empty.
    const candidates = [themeMatched, fitting, fresh].find((hooks) => hooks.length) ?? pool;
    const weighted = candidates.map((entry) => ({
        value: entry,
        weight:
            1 +
            (entry[2].includes(theme1Group) ? 3 : 0) +
            (theme2Group && entry[2].includes(theme2Group) ? 2 : 0)
    }));
    return pickWeightedValue(weighted, rng);
}

const subTagMatchesSubGenre = (author: PremiseAuthorInfluence, subGenre: string): boolean => {
    if (!author.subTags.length) return false;
    const lower = subGenre.toLowerCase();
    return author.subTags.some((tag) => lower.includes(tag.toLowerCase()));
};

const uniqueAuthors = (groups: readonly (readonly PremiseAuthorInfluence[])[]): PremiseAuthorInfluence[] => {
    const seen = new Set<string>();
    const out: PremiseAuthorInfluence[] = [];
    for (const group of groups) {
        for (const author of group) {
            if (!seen.has(author.name)) {
                seen.add(author.name);
                out.push(author);
            }
        }
    }
    return out;
};

export function pickAuthorPair(
    genre: PremiseGenreName,
    subGenre: SubGenreEntry,
    primaryMood: string,
    usedLeadAuthors: Set<string>,
    isRestrained: boolean,
    rng: () => number
): PremiseAuthorInfluence[] {
    const guide = PREMISE_GUIDE[genre];
    const isEligible = (a: PremiseAuthorInfluence) =>
        !(isRestrained && a.genres.length === 1 && PREMISE_ADULT_GENRES.has(a.genres[0]));

    const directPool = uniqueAuthors([
        AUTHORS_BY_GENRE.get(genre) ?? [],
        subGenre.parent !== genre ? (AUTHORS_BY_GENRE.get(subGenre.parent) ?? []) : []
    ]).filter(isEligible);
    const relatedPool = uniqueAuthors(
        guide.rel.map((rel) => AUTHORS_BY_GENRE.get(rel) ?? [])
    ).filter(isEligible);
    const allPool = AUTHORS.filter(isEligible);

    const pickWeightedAuthor = (pool: readonly PremiseAuthorInfluence[]): PremiseAuthorInfluence =>
        pickWeightedValue(
            pool.map((author) => ({
                value: author,
                weight: subTagMatchesSubGenre(author, subGenre.name) ? 2.5 : 1
            })),
            rng
        );

    const selectFrom = (
        preferUnusedLead: boolean,
        excludeName?: string,
        compatFilter?: (a: PremiseAuthorInfluence) => boolean
    ): PremiseAuthorInfluence => {
        const tiers = [directPool, relatedPool, allPool].map((tier) =>
            excludeName ? tier.filter((a) => a.name !== excludeName) : tier
        );
        // Check tiers for an unused matching lead before ever reusing a lead inside one deal.
        if (preferUnusedLead) {
            for (const tier of tiers) {
                const moodOk = tier.filter((a) => authorFitsMood(a, primaryMood, subGenre.name));
                const matched = compatFilter ? moodOk.filter(compatFilter) : moodOk;
                const unused = matched.filter((a) => !usedLeadAuthors.has(a.name));
                if (unused.length) return pickWeightedAuthor(unused);
            }
        }
        for (const tier of tiers) {
            const moodOk = tier.filter((a) => authorFitsMood(a, primaryMood, subGenre.name));
            const matched = compatFilter ? moodOk.filter(compatFilter) : moodOk;
            if (matched.length) return pickWeightedAuthor(matched);
        }
        // Fallback relaxes register matching only if no candidate matches tone/stance.
        const fallback = tiers.find((t) => t.length) ?? allPool;
        const compatFallback = compatFilter ? fallback.filter(compatFilter) : fallback;
        const pool = compatFallback.length ? compatFallback : fallback;
        const finalPool = preferUnusedLead ? pool.filter((a) => !usedLeadAuthors.has(a.name)) : pool;
        return pickWeightedAuthor(finalPool.length ? finalPool : pool);
    };

    const lead = selectFrom(true);
    const second = selectFrom(false, lead.name, (a) => authorsCompatible(lead, a));
    return [lead, second];
}
