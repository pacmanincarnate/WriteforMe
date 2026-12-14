/**
 * @module domain/story/premiseGenerator
 * Pure guided story-premise generator combining genre-weighted taxonomy, authorial
 * triangulation, and genre-gated, theme-weighted dramatic situation hooks.
 */

import {
    PREMISE_ADULT_GENRES,
    PREMISE_AUTHOR_GENRE_CODES,
    PREMISE_AUTHORS,
    PREMISE_EXTREME_SUBGENRES,
    PREMISE_GENRES,
    PREMISE_GUIDE,
    PREMISE_HOOKS,
    PREMISE_MOODS,
    PREMISE_POV,
    PREMISE_RESTRAINED_EXCLUDED_MOODS,
    PREMISE_TENSE,
    PREMISE_THEMES,
    writingModeId,
    type PremiseGenreName,
    type PremiseHookTuple,
    type PremiseThemeGroup
} from '@/config';
import { buildPremiseTitle } from './premiseTitles';

export interface PremiseAuthorInfluence {
    name: string;
    craft: string;
    genres: PremiseGenreName[];
}

export interface StoryPremiseIdea {
    id: string;
    title: string;
    genre: PremiseGenreName;
    subGenre: string;
    subGenreParent: PremiseGenreName;
    isCrossGenre: boolean;
    themes: string[];
    primaryMood: string;
    moodShade: string;
    hook: string;
    pov: string | null;
    tense: string | null;
    authors: PremiseAuthorInfluence[];
    voiceSummary: string;
    craftHint: string;
    conceptText: string;
    authorNoteText: string;
}

export interface DealPremisesOptions {
    genre?: PremiseGenreName | '';
    writingMode?: string;
    contentPreset?: string;
    rng?: () => number;
}

interface SubGenreEntry {
    name: string;
    parent: PremiseGenreName;
}

interface ThemeEntry {
    name: string;
    group: PremiseThemeGroup;
}

interface MoodEntry {
    name: string;
    shades: string[];
}

const ALL_GENRES: PremiseGenreName[] = PREMISE_GENRES.map(([name]) => name);

const SUB_GENRES: SubGenreEntry[] = PREMISE_GENRES.flatMap(([parent, raw]) =>
    raw.split('|').map((name) => ({ name, parent }))
);

const THEMES: ThemeEntry[] = PREMISE_THEMES.flatMap(([group, raw]) =>
    raw.split('|').map((name) => ({ name, group }))
);

const MOODS: MoodEntry[] = PREMISE_MOODS.map(([name, raw]) => ({
    name,
    shades: raw.split('|')
}));

const AUTHORS: PremiseAuthorInfluence[] = PREMISE_AUTHORS.map(([name, codes, craft]) => ({
    name,
    craft,
    genres: [
        ...new Set(
            codes
                .split('|')
                .map((code) => PREMISE_AUTHOR_GENRE_CODES[code])
                .filter((g): g is PremiseGenreName => Boolean(g))
        )
    ]
}));

const pickRandom = <T>(items: readonly T[], rng: () => number): T =>
    items[Math.floor(rng() * items.length)] ?? items[0];

const pickWeighted = <T extends string>(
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

const capitalize = (text: string): string =>
    text ? text.charAt(0).toUpperCase() + text.slice(1) : '';

const lowerFirst = (text: string): string =>
    text ? text.charAt(0).toLowerCase() + text.slice(1) : '';

const articleFor = (phrase: string): 'A' | 'An' =>
    /^[aeiou]/i.test(phrase.trim()) ? 'An' : 'A';

const firstSentence = (text: string): string => {
    const match = text.trim().match(/^[^.!?]+[.!?]/);
    return match ? match[0].trim() : text.trim();
};

const formatGenrePhrase = (subGenre: string, genre: PremiseGenreName): string => {
    const leadToken = genre.split(/[ &]/)[0].toLowerCase();
    if (subGenre.toLowerCase().includes(leadToken)) return subGenre;
    const genreLabel = genre === 'Science Fiction' ? 'science fiction' : genre.toLowerCase();
    return `${subGenre} ${genreLabel}`;
};

/** Returns primary genres available for the current Content Dial preset. */
export function availablePremiseGenres(contentPreset?: string): PremiseGenreName[] {
    if (contentPreset === 'restrained') {
        return ALL_GENRES.filter((g) => !PREMISE_ADULT_GENRES.has(g));
    }
    return [...ALL_GENRES];
}

function defaultRollGenrePool(contentPreset?: string): PremiseGenreName[] {
    if (contentPreset === 'unflinching') return [...ALL_GENRES];
    return ALL_GENRES.filter((g) => !PREMISE_ADULT_GENRES.has(g));
}

function isAllowedSubGenre(
    entry: SubGenreEntry,
    isRestrained: boolean,
    isUnflinching: boolean
): boolean {
    if (isRestrained && PREMISE_ADULT_GENRES.has(entry.parent)) return false;
    if (!isUnflinching && PREMISE_EXTREME_SUBGENRES.has(entry.name)) return false;
    return true;
}

function pickSubGenre(
    genre: PremiseGenreName,
    usedSubGenres: Set<string>,
    isRestrained: boolean,
    isUnflinching: boolean,
    rng: () => number
): SubGenreEntry {
    const guide = PREMISE_GUIDE[genre];
    const allowedRel = new Set(
        guide.rel.filter((rel) => isUnflinching || !PREMISE_ADULT_GENRES.has(rel))
    );
    const wantsCross = rng() < 0.1 && allowedRel.size > 0;
    const basePool = SUB_GENRES.filter((s) =>
        wantsCross
            ? s.parent !== genre && allowedRel.has(s.parent) && isAllowedSubGenre(s, isRestrained, isUnflinching)
            : s.parent === genre && isAllowedSubGenre(s, isRestrained, isUnflinching)
    );
    const fallbackPool = basePool.length
        ? basePool
        : SUB_GENRES.filter((s) => s.parent === genre);
    const freshPool = fallbackPool.filter((s) => !usedSubGenres.has(s.name));
    return pickRandom(freshPool.length ? freshPool : fallbackPool, rng);
}

function pickThemes(
    genre: PremiseGenreName,
    rng: () => number
): { theme1: ThemeEntry; theme2: ThemeEntry | null } {
    const guide = PREMISE_GUIDE[genre];
    const weighted = THEMES.map((t) => ({
        value: t,
        weight: guide.t.includes(t.group) ? 2.5 : 1
    }));
    const theme1 = pickWeightedValue(weighted, rng);
    if (rng() >= 0.65) return { theme1, theme2: null };
    const remaining = weighted.filter((entry) => entry.value.name !== theme1.name);
    return { theme1, theme2: pickWeightedValue(remaining, rng) };
}

function pickMoodAndShade(
    genre: PremiseGenreName,
    isRestrained: boolean,
    rng: () => number
): { primaryMood: string; moodShade: string } {
    const guide = PREMISE_GUIDE[genre];
    const allowedMoods = MOODS.filter(
        (m) => !(isRestrained && PREMISE_RESTRAINED_EXCLUDED_MOODS.has(m.name))
    );
    const primaryMood = pickWeighted(
        allowedMoods.map((m) => ({
            item: m.name,
            weight: guide.m.includes(m.name) ? 4 : guide.x.includes(m.name) ? 0.12 : 1
        })),
        rng
    );
    const family = allowedMoods.find((m) => m.name === primaryMood) ?? allowedMoods[0];
    const shadePool =
        rng() < 0.92 ? family.shades : pickRandom(allowedMoods, rng).shades;
    return { primaryMood, moodShade: pickRandom(shadePool, rng) };
}

function pickHook(
    genre: PremiseGenreName,
    subGenreParent: PremiseGenreName,
    theme1Group: PremiseThemeGroup,
    theme2Group: PremiseThemeGroup | null,
    usedHooks: Set<string>,
    rng: () => number
): PremiseHookTuple {
    const validGenres = new Set<PremiseGenreName>([genre, subGenreParent]);
    const genreMatched = PREMISE_HOOKS.filter(([, genres]) =>
        genres.some((g) => validGenres.has(g))
    );
    const pool = genreMatched.length ? genreMatched : PREMISE_HOOKS;
    const fresh = pool.filter(([text]) => !usedHooks.has(text));
    const candidates = fresh.length ? fresh : pool;
    const weighted = candidates.map((entry) => ({
        value: entry,
        weight:
            1 +
            (entry[2].includes(theme1Group) ? 3 : 0) +
            (theme2Group && entry[2].includes(theme2Group) ? 2 : 0)
    }));
    return pickWeightedValue(weighted, rng);
}

function pickAuthorPair(
    genre: PremiseGenreName,
    subGenreParent: PremiseGenreName,
    usedLeadAuthors: Set<string>,
    isRestrained: boolean,
    rng: () => number
): PremiseAuthorInfluence[] {
    const guide = PREMISE_GUIDE[genre];
    const matchGenres = new Set<PremiseGenreName>([genre, subGenreParent]);
    const relGenres = new Set<PremiseGenreName>(guide.rel);
    const eligible = AUTHORS.filter(
        (a) => !(isRestrained && a.genres.length === 1 && PREMISE_ADULT_GENRES.has(a.genres[0]))
    );

    const pickOne = (excludeNames: Set<string>, preferUnusedLead: boolean): PremiseAuthorInfluence => {
        const available = eligible.filter((a) => !excludeNames.has(a.name));
        const direct = available.filter((a) => a.genres.some((g) => matchGenres.has(g)));
        const related = available.filter((a) => a.genres.some((g) => relGenres.has(g)));
        let pool = direct.length && rng() < 0.85 ? direct : related.length ? related : direct;
        if (!pool.length) pool = available.length ? available : AUTHORS;
        if (preferUnusedLead) {
            const unused = pool.filter((a) => !usedLeadAuthors.has(a.name));
            if (unused.length) pool = unused;
        }
        return pickRandom(pool, rng);
    };

    const lead = pickOne(new Set(), true);
    const second = pickOne(new Set([lead.name]), false);
    return [lead, second];
}

/** Deals a batch of distinct, genre-coherent story premise ideas. */
export function dealStoryPremises(
    count = 6,
    options: DealPremisesOptions = {}
): StoryPremiseIdea[] {
    const rng = options.rng ?? Math.random;
    const isRestrained = options.contentPreset === 'restrained';
    const isUnflinching = options.contentPreset === 'unflinching';
    const isAudioDrama = writingModeId(options.writingMode) === 'audio_drama';
    const explicitGenre = options.genre || '';

    const defaultPool = defaultRollGenrePool(options.contentPreset);
    const shuffledGenres = [...defaultPool].sort(() => rng() - 0.5);
    const usedSubGenres = new Set<string>();
    const usedHooks = new Set<string>();
    const usedLeadAuthors = new Set<string>();
    const usedTitles = new Set<string>();
    const ideas: StoryPremiseIdea[] = [];

    for (let i = 0; i < count; i++) {
        const genre: PremiseGenreName = explicitGenre
            ? explicitGenre
            : shuffledGenres[i % shuffledGenres.length] ?? pickRandom(defaultPool, rng);

        const subEntry = pickSubGenre(genre, usedSubGenres, isRestrained, isUnflinching, rng);
        usedSubGenres.add(subEntry.name);

        const { theme1, theme2 } = pickThemes(genre, rng);
        const { primaryMood, moodShade } = pickMoodAndShade(genre, isRestrained, rng);
        const hookEntry = pickHook(
            genre,
            subEntry.parent,
            theme1.group,
            theme2?.group ?? null,
            usedHooks,
            rng
        );
        const [hook, , , anchor, motif] = hookEntry;
        usedHooks.add(hook);

        const title = buildPremiseTitle({
            genre,
            moodShade,
            anchor,
            motif,
            usedTitles,
            rng
        });
        usedTitles.add(title);

        const guide = PREMISE_GUIDE[genre];
        const pov = isAudioDrama
            ? null
            : pickWeighted(
                  PREMISE_POV.map(([name, w]) => ({ item: name, weight: w * (guide.pov[name] ?? 1) })),
                  rng
              );
        const tense = isAudioDrama
            ? null
            : pickWeighted(
                  PREMISE_TENSE.map(([name, w]) => ({
                      item: name,
                      weight: w * (guide.tense[name] ?? 1)
                  })),
                  rng
              );

        const authors = pickAuthorPair(genre, subEntry.parent, usedLeadAuthors, isRestrained, rng);
        usedLeadAuthors.add(authors[0].name);

        const primaryMoodLower = lowerFirst(primaryMood);
        const themesList = theme2 ? [theme1.name, theme2.name] : [theme1.name];
        const themesPhrase = themesList.map(lowerFirst).join(' and ');
        const genrePhrase = formatGenrePhrase(subEntry.name, genre);
        const conceptText = `${articleFor(moodShade)} ${moodShade}, ${primaryMoodLower} ${genrePhrase} exploring ${themesPhrase}, where ${hook}.`;

        const voiceSummary =
            authors.length >= 2 ? `${authors[0].name} meets ${authors[1].name}` : authors[0].name;
        const craftHint = firstSentence(authors[0].craft);
        const noteParts = [`Tone & Mood: ${capitalize(moodShade)}, ${primaryMoodLower}.`];
        if (pov && tense) {
            noteParts.push(`Narrative Lens: ${pov}, ${tense.toLowerCase()} tense.`);
        }
        const craftNotes = authors.map((a) => firstSentence(a.craft)).join(' ');
        noteParts.push(`Authorial Voice: ${voiceSummary}. ${craftNotes}`);

        ideas.push({
            id: `idea_${i}_${subEntry.name}`,
            title,
            genre,
            subGenre: subEntry.name,
            subGenreParent: subEntry.parent,
            isCrossGenre: subEntry.parent !== genre,
            themes: themesList,
            primaryMood,
            moodShade,
            hook,
            pov,
            tense,
            authors,
            voiceSummary,
            craftHint,
            conceptText,
            authorNoteText: noteParts.join(' ')
        });
    }

    return ideas;
}
