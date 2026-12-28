/**
 * @module domain/story/premiseTitles
 * Offline, grammar-checked title builder anchored to each hook's concrete noun and motif.
 */

import type { PremiseGenreName } from '@/config';
import { articleFor } from './premisePhrasing';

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
const SCIFI_TECH_ANCHORS: ReadonlySet<string> = new Set([
    'Signal',
    'Chamber',
    'Ark',
    'Beacon',
    'Relay',
    'Bulkhead',
    'Engram',
    'Hulk',
    'Outpost'
]);
const LEGAL_ANCHORS: ReadonlySet<string> = new Set([
    'Clause',
    'Contract',
    'Affidavit',
    'Warrant',
    'Bylaw',
    'Charter',
    'Treaty',
    'Armistice',
    'Covenant',
    'Edict'
]);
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

/** Shades that read naturally inside "The <Shade> <Anchor>" titles (skip visceral/hyphenated textures). */
const UNSUITABLE_TITLE_SHADES: ReadonlySet<string> = new Set([
    'sweaty',
    'grimy',
    'gory',
    'bloodshot',
    'sooty',
    'smoky',
    'bruised',
    'raw',
    'watchful',
    'jittery',
    'twitchy',
    'cagey',
    'wired',
    'frantic',
    'goofy',
    'zany',
    'dotty',
    'giggling',
    'snarky',
    'cheeky',
    'slapstick',
    'campy',
    'garish',
    'sweat-slick',
    'cigarette-dry',
    'gross-out',
    'unvarnished',
    'matter-of-fact',
    'observational',
    'procedural',
    'analytical',
    'neutral',
    'fluorescent',
    'chrome',
    'antiseptic',
    'wrong',
    'sickly',
    'rotting',
    'festering',
    'crawling',
    'gnawing',
    'suffocating',
    'bouncing',
    'sugared',
    'pillowy',
    'snug',
    'homey',
    'neighborly',
    'nestled',
    'taut',
    'clenched',
    'stand-off',
    'loaded',
    'bristling',
    'strained',
    'pressurized'
]);

const BANNED_TITLE_PREFIX = /^(Beneath|Beyond|Across|Mostly|After|Behind|In)\s+/i;

const pick = <T>(items: readonly T[], rng: () => number): T =>
    items[Math.floor(rng() * items.length)] ?? items[0];

const titleCaseShade = (shade: string): string =>
    shade
        .split('-')
        .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
        .join('-');

const cleanTitle = (raw: string): string =>
    raw
        .replace(/\s+/g, ' ')
        .replace(/\s+([,.;:])/g, '$1')
        .replace(/\b(\w+)\s+\1\b/gi, '$1')
        .trim();

const shadeFitsTitle = (shade: string): boolean => {
    const lower = shade.trim().toLowerCase();
    if (!lower || lower.includes('-')) return false;
    return !UNSUITABLE_TITLE_SHADES.has(lower);
};

const isCleanTitle = (title: string): boolean => {
    if (!title || title.length < 3) return false;
    if (BANNED_TITLE_PREFIX.test(title)) return false;
    if (/\b(\w+)\s+\1\b/i.test(title)) return false;
    if (/\bof\b.*\bof\b/i.test(title)) return false;
    if (/\bThe\s+The\b/i.test(title)) return false;
    return true;
};

function candidateFrames(
    genre: PremiseGenreName,
    anchor: string,
    motif: string,
    rawShade: string,
    rng: () => number
): string[] {
    const shade = titleCaseShade(rawShade);
    const element = pick(FANTASY_ELEMENTS, rng);
    const designation = pick(SCIFI_DESIGNATIONS, rng);
    const place = pick(ATMOSPHERIC_PLACES, rng);
    const westPlace = pick(WESTERN_PLACES, rng);
    const aAnchor = `${articleFor(anchor)} ${anchor}`;
    const allowShadeFrame = shadeFitsTitle(rawShade) && !motif.toLowerCase().includes(rawShade.toLowerCase());
    const shadeFrame = allowShadeFrame ? `The ${shade} ${anchor}` : '';
    const frames: string[] = [];

    const push = (...entries: string[]) => {
        for (const entry of entries) {
            if (entry) frames.push(entry);
        }
    };

    switch (genre) {
        case 'Fantasy':
            push(
                `${anchor} of ${element}`,
                `The ${anchor} of ${element}`,
                `${aAnchor} for ${motif}`,
                shadeFrame,
                `Songs of ${motif}`,
                motif
            );
            break;
        case 'Science Fiction':
            push(
                SCIFI_TECH_ANCHORS.has(anchor) ? `${anchor} ${designation}` : '',
                SCIFI_TECH_ANCHORS.has(anchor) ? `The ${anchor} Protocol` : '',
                shadeFrame,
                `Echoes of ${motif}`,
                `The Last ${anchor}`,
                motif
            );
            break;
        case 'Horror':
            push(
                `The ${anchor} at ${place}`,
                shadeFrame,
                `Shadows of ${motif}`,
                `The ${place} ${anchor}`,
                motif
            );
            break;
        case 'Mystery':
            push(
                `The ${place} ${anchor}`,
                `The Case of ${motif}`,
                `A Study in ${motif}`,
                shadeFrame,
                motif
            );
            break;
        case 'Thriller':
            push(
                LEGAL_ANCHORS.has(anchor) ? `The ${anchor}` : '',
                `The Price of ${motif}`,
                shadeFrame,
                `The ${place} ${anchor}`,
                motif
            );
            break;
        case 'Crime':
            push(
                `The ${place} ${anchor}`,
                `The Price of ${motif}`,
                `No Honor in ${motif}`,
                shadeFrame,
                motif
            );
            break;
        case 'Romance':
            push(
                `Terms of ${motif}`,
                `The Art of ${motif}`,
                `Promises of ${motif}`,
                shadeFrame,
                motif
            );
            break;
        case 'Erotica':
            push(
                `Terms of ${motif}`,
                `The Art of ${motif}`,
                `A Taste of ${motif}`,
                shadeFrame,
                motif
            );
            break;
        case 'Action & Adventure':
            push(
                `Race for the ${anchor}`,
                `The Last ${anchor}`,
                `The ${place} ${anchor}`,
                shadeFrame,
                motif
            );
            break;
        case 'Historical':
            push(
                `The ${anchor} of ${place}`,
                `A Season of ${motif}`,
                `The Last ${anchor}`,
                shadeFrame,
                motif
            );
            break;
        case 'Literary':
            push(
                `Notes on ${motif}`,
                `The Geography of ${motif}`,
                shadeFrame,
                `A History of ${motif}`,
                motif
            );
            break;
        case 'Comedy':
            push(
                `The ${anchor} Incident`,
                `A Guide to ${motif}`,
                `The ${place} ${anchor}`,
                shadeFrame,
                motif
            );
            break;
        case 'Western':
            push(
                `The ${westPlace} ${anchor}`,
                `Dust on the ${anchor}`,
                `The Last ${anchor}`,
                shadeFrame,
                motif
            );
            break;
        case 'War & Military':
            push(
                `The ${anchor} Line`,
                `Orders for ${motif}`,
                `The Last ${anchor}`,
                shadeFrame,
                motif
            );
            break;
    }

    return frames;
}

/** Builds a unique, grammar-checked, genre-appropriate title anchored to the hook's noun and motif. */
export function buildPremiseTitle(input: TitleSeedInput): string {
    const frames = candidateFrames(input.genre, input.anchor, input.motif, input.moodShade, input.rng);
    const shuffled = [...frames].sort(() => input.rng() - 0.5);
    for (const raw of shuffled) {
        const title = cleanTitle(raw);
        if (isCleanTitle(title) && !input.usedTitles.has(title)) return title;
    }
    const fallback = cleanTitle(input.motif);
    if (isCleanTitle(fallback) && !input.usedTitles.has(fallback)) return fallback;
    return cleanTitle(`${input.anchor}: ${input.motif}`);
}
