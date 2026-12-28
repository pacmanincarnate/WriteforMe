/**
 * @module domain/story/premiseGenerator
 * Pure guided story-premise generator combining genre-weighted taxonomy, plot-free
 * register-matched author voices, deterministic conflict checks, and natural phrasing.
 */

import {
    PREMISE_ADULT_GENRES,
    PREMISE_GUIDE,
    PREMISE_POV,
    PREMISE_TENSE,
    writingModeId,
    type PremiseGenreName
} from '@/config';
import { isSexualPremise } from './premiseAgeRules';
import { filterLensOptions } from './premiseCompatibility';
import { buildAuthorNoteText, buildConceptText, firstCraftSentence } from './premisePhrasing';
import {
    ALL_PREMISE_GENRES,
    pickAuthorPair,
    pickHook,
    pickMoodAndShade,
    pickRandom,
    pickSubGenre,
    pickThemes,
    pickWeighted,
    type PremiseAuthorInfluence
} from './premisePickers';
import { buildPremiseTitle } from './premiseTitles';

export type { PremiseAuthorInfluence } from './premisePickers';

export interface PremiseStyleSeed {
    pov?: string;
    tense?: string;
    authorial_triangulation?: string;
    mood?: string;
    /** Preserves multi-POV rotation guidance when mapped onto a base `NARRATION_POV_OPTIONS` choice. */
    pov_note?: string;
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
    styleSeed: PremiseStyleSeed;
}

export interface DealPremisesOptions {
    genre?: PremiseGenreName | '';
    writingMode?: string;
    contentPreset?: string;
    rng?: () => number;
}

/** Maps a Story Idea's narrative lens string onto `NARRATION_POV_OPTIONS` plus any multi-POV note. */
export function mapPremisePov(rawPov: string | null | undefined): { pov?: string; pov_note?: string } {
    const clean = String(rawPov || '').trim();
    if (!clean) return {};
    const lower = clean.toLowerCase();
    if (lower.includes('multiple') && lower.includes('first')) {
        return {
            pov: 'First Person',
            pov_note: 'Multiple first-person narrators: rotate "I" viewpoint across scenes between key cast members.'
        };
    }
    if (lower.includes('multiple') && lower.includes('third')) {
        return {
            pov: 'Third Person, Close',
            pov_note: 'Multiple third-person limited narrators: rotate close viewpoint across scenes between key cast members.'
        };
    }
    if (lower.includes('first')) return { pov: 'First Person' };
    if (lower.includes('omniscient')) return { pov: 'Third Person, Omniscient' };
    if (lower.includes('third') || lower.includes('limited')) return { pov: 'Third Person, Close' };
    return {};
}

/** Maps a Story Idea's tense label onto `NARRATION_TENSE_OPTIONS`. */
export function mapPremiseTense(rawTense: string | null | undefined): string | undefined {
    const lower = String(rawTense || '').trim().toLowerCase();
    if (lower.includes('past')) return 'Past Tense';
    if (lower.includes('present')) return 'Present Tense';
    return undefined;
}

/** Builds the structured `story.style` seed from a dealt Story Idea. */
export function styleSeedFromPremise(
    idea: Pick<StoryPremiseIdea, 'pov' | 'tense' | 'voiceSummary'>
): PremiseStyleSeed {
    const mappedPov = mapPremisePov(idea.pov);
    const mappedTense = mapPremiseTense(idea.tense);
    const voice = String(idea.voiceSummary || '').trim();
    return {
        ...(mappedPov.pov ? { pov: mappedPov.pov } : {}),
        ...(mappedPov.pov_note ? { pov_note: mappedPov.pov_note } : {}),
        ...(mappedTense ? { tense: mappedTense } : {}),
        ...(voice ? { authorial_triangulation: voice, mood: voice } : {})
    };
}

/** Returns primary genres available for the current Content Dial preset. */
export function availablePremiseGenres(contentPreset?: string): PremiseGenreName[] {
    if (contentPreset === 'restrained') {
        return ALL_PREMISE_GENRES.filter((g) => !PREMISE_ADULT_GENRES.has(g));
    }
    return [...ALL_PREMISE_GENRES];
}

function defaultRollGenrePool(contentPreset?: string): PremiseGenreName[] {
    if (contentPreset === 'unflinching') return [...ALL_PREMISE_GENRES];
    return ALL_PREMISE_GENRES.filter((g) => !PREMISE_ADULT_GENRES.has(g));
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
    const isFiltered = Boolean(explicitGenre);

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

        const { primaryMood, moodShade } = pickMoodAndShade(genre, subEntry.name, isRestrained, rng);
        const sexual = isSexualPremise({
            genre,
            subGenre: subEntry.name,
            subGenreParent: subEntry.parent,
            primaryMood,
            moodShade
        });
        const { theme1, theme2 } = pickThemes(genre, subEntry, primaryMood, sexual, rng);
        const hookEntry = pickHook(
            genre,
            subEntry,
            theme1.group,
            theme2?.group ?? null,
            usedHooks,
            sexual,
            isFiltered,
            rng
        );
        const [hook, , , anchor, motif] = hookEntry;
        usedHooks.add(hook);

        const title = buildPremiseTitle({ genre, moodShade, anchor, motif, usedTitles, rng });
        usedTitles.add(title);

        const guide = PREMISE_GUIDE[genre];
        const povOptions = filterLensOptions(PREMISE_POV, subEntry.name, 'pov');
        const tenseOptions = filterLensOptions(PREMISE_TENSE, subEntry.name, 'tense');
        const pov = isAudioDrama
            ? null
            : pickWeighted(
                  povOptions.map(([name, w]) => ({ item: name, weight: w * (guide.pov[name] ?? 1) })),
                  rng
              );
        const tense = isAudioDrama
            ? null
            : pickWeighted(
                  tenseOptions.map(([name, w]) => ({
                      item: name,
                      weight: w * (guide.tense[name] ?? 1)
                  })),
                  rng
              );

        const authors = pickAuthorPair(genre, subEntry, primaryMood, usedLeadAuthors, isRestrained, rng);
        usedLeadAuthors.add(authors[0].name);

        const themesList = theme2 ? [theme1.name, theme2.name] : [theme1.name];
        const conceptText = buildConceptText({
            primaryMood,
            moodShade,
            subGenre: subEntry.name,
            genre,
            themes: themesList,
            hook,
            rng
        });

        const voiceSummary =
            authors.length >= 2 ? `${authors[0].name} meets ${authors[1].name}` : authors[0].name;
        const craftHint = firstCraftSentence(authors[0].craft);
        const authorNoteText = buildAuthorNoteText({
            primaryMood,
            moodShade,
            subGenre: subEntry.name,
            pov,
            tense,
            authors
        });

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
            authorNoteText,
            styleSeed: styleSeedFromPremise({ pov, tense, voiceSummary })
        });
    }

    return ideas;
}
