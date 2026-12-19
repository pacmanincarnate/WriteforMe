/**
 * @module domain/story/premiseTitles
 * Offline, genre-framed title builder anchored to each hook's concrete noun and motif.
 */

import type { PremiseGenreName } from '@/config';

export interface TitleSeedInput {
    genre: PremiseGenreName;
    moodShade: string;
    anchor: string;
    motif: string;
    usedTitles: ReadonlySet<string>;
    rng: () => number;
}

const FANTASY_ELEMENTS = ['Ash', 'Salt', 'Glass', 'Ember', 'Thorn', 'Silver', 'Bone', 'Starlight'];
const SCIFI_DESIGNATIONS = ['Nine', 'Zero', 'Seven', 'Prime', 'Four', 'Delta', 'Six', 'Twelve'];
const ATMOSPHERIC_PLACES = [
    'Blackmarsh',
    'Redwater',
    'Winter House',
    'Harbor Street',
    'Briarwood',
    'Saint-Clair',
    'Marrow Point',
    'Alder Creek'
];
const WESTERN_PLACES = ['Laredo', 'Red Mesa', 'Copper Ridge', 'Dry Creek', 'Cinder Flats', 'Iron Basin'];

const pick = <T>(items: readonly T[], rng: () => number): T =>
    items[Math.floor(rng() * items.length)] ?? items[0];

const titleCaseShade = (shade: string): string =>
    shade
        .split('-')
        .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
        .join('-');

const articleCap = (nextWord: string): 'A' | 'An' =>
    /^[aeiou]/i.test(nextWord.trim()) ? 'An' : 'A';

const cleanTitle = (raw: string): string =>
    raw
        .replace(/\s+/g, ' ')
        .replace(/\b(\w+)\s+\1\b/gi, '$1')
        .trim();

function candidateFrames(
    genre: PremiseGenreName,
    anchor: string,
    motif: string,
    shade: string,
    rng: () => number
): string[] {
    const element = pick(FANTASY_ELEMENTS, rng);
    const designation = pick(SCIFI_DESIGNATIONS, rng);
    const place = pick(ATMOSPHERIC_PLACES, rng);
    const westPlace = pick(WESTERN_PLACES, rng);
    const aAnchor = `${articleCap(anchor)} ${anchor}`;

    switch (genre) {
        case 'Fantasy':
            return [
                `The ${shade} ${anchor}`,
                `${anchor} of ${motif}`,
                `The ${anchor} of ${element}`,
                `${aAnchor} of ${motif}`,
                `Beneath ${motif}`
            ];
        case 'Science Fiction':
            return [
                `${anchor} ${designation}`,
                `The ${shade} ${anchor}`,
                `${anchor} of ${motif}`,
                `The ${anchor} Protocol`,
                `Beyond ${motif}`
            ];
        case 'Horror':
            return [
                `The ${anchor} at ${place}`,
                `Beneath the ${anchor}`,
                `The ${shade} ${anchor}`,
                `House of ${motif}`,
                motif
            ];
        case 'Mystery':
            return [
                `The ${place} ${anchor}`,
                `The ${shade} ${anchor}`,
                `The Case of ${motif}`,
                `A Study in ${motif}`,
                `${anchor} of ${motif}`
            ];
        case 'Thriller':
            return [
                `The ${shade} ${anchor}`,
                `The ${anchor} Clause`,
                `After ${motif}`,
                `The Price of ${motif}`,
                motif
            ];
        case 'Crime':
            return [
                `The ${place} ${anchor}`,
                `The ${shade} ${anchor}`,
                `The Price of ${motif}`,
                `No Honor in ${motif}`,
                motif
            ];
        case 'Romance':
            return [
                `Terms of ${motif}`,
                `The ${shade} ${anchor}`,
                `The Art of ${motif}`,
                `Between ${motif}`,
                `The ${anchor} Clause`
            ];
        case 'Erotica':
            return [
                `Behind ${motif}`,
                `The ${shade} ${anchor}`,
                `Rules of the ${anchor}`,
                `In ${motif}`,
                motif
            ];
        case 'Action & Adventure':
            return [
                `The ${shade} ${anchor}`,
                `Race for the ${anchor}`,
                `${anchor} of ${motif}`,
                `Across ${motif}`,
                `The Last ${anchor}`
            ];
        case 'Historical':
            return [
                `The ${anchor} of ${place}`,
                `The ${shade} ${anchor}`,
                `A Season of ${motif}`,
                `The Last ${anchor}`,
                `${anchor} of ${motif}`
            ];
        case 'Literary':
            return [
                `The ${shade} ${anchor}`,
                `Notes on ${motif}`,
                `The Geography of ${motif}`,
                `${aAnchor} of ${motif}`,
                motif
            ];
        case 'Comedy':
            return [
                `The ${shade} ${anchor}`,
                `A Guide to ${motif}`,
                `The ${anchor} Incident`,
                `Mostly ${motif}`,
                motif
            ];
        case 'Western':
            return [
                `The ${westPlace} ${anchor}`,
                `Dust on the ${anchor}`,
                `${anchor} of ${motif}`,
                `The ${shade} ${anchor}`,
                `Across ${motif}`
            ];
        case 'War & Military':
            return [
                `The ${anchor} Line`,
                `Orders for ${motif}`,
                `The ${shade} ${anchor}`,
                `After ${motif}`,
                `The Last ${anchor}`
            ];
    }
}

/** Builds a unique, genre-appropriate title anchored to the hook's noun and motif. */
export function buildPremiseTitle(input: TitleSeedInput): string {
    const shade = titleCaseShade(input.moodShade);
    const frames = candidateFrames(input.genre, input.anchor, input.motif, shade, input.rng);
    const shuffled = [...frames].sort(() => input.rng() - 0.5);
    for (const raw of shuffled) {
        const title = cleanTitle(raw);
        if (title && !input.usedTitles.has(title)) return title;
    }
    return cleanTitle(`${input.anchor}: ${input.motif}`);
}
