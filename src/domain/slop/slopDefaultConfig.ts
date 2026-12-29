/**
 * @module domain/slop/slopDefaultConfig
 * Canonical AI slop pack assembly, exclusion/stop-word sets, default config, fallback grounded names, and string/clone helpers.
 */

import type { SlopConfig, SlopPack } from '@/types';
import { SLOP_NAME_AND_PLACE_CATEGORIES } from './slopNameLists';
import { SLOP_PROSE_STYLE_CATEGORIES } from './slopPhraseRegistry';

export const AI_SLOP_REGISTRY: SlopPack = {
    name: "AI slop audit list",
    version: "2026-11-03",
    author: "Wren Halloway",
    how_to_use: "hard = a defect, fix every hit. flag = look at the line; keep it only if earned. Names match whole words and prefix derivatives (Kael catches Kaelen). Phrases and words match case-insensitively on word boundaries.",
    categories: [
        ...SLOP_NAME_AND_PLACE_CATEGORIES,
        ...SLOP_PROSE_STYLE_CATEGORIES
    ],
    patterns: [
        {
            id: "em_dash",
            title: "Em dash",
            severity: "flag",
            note: "Governed by Em-Dash Policy (default: density cap of 3 per 1,000 words, excluding Audio Drama dialogue interruptions)."
        },
        {
            id: "not_x_but_y",
            title: "“Not X, but Y” or “It wasn’t X, it was Y”",
            severity: "flag"
        },
        {
            id: "triad",
            title: "Threes: “It was X, it was Y, it was Z”",
            severity: "flag"
        },
        {
            id: "place_suffix",
            title: "Invented place built from a stock suffix",
            severity: "flag"
        },
        {
            id: "synth_quantum",
            title: "Names with Synth- or Quantum-",
            severity: "hard"
        },
        {
            id: "smart_quotes",
            title: "Smart quotes in plain text",
            severity: "off",
            note: "Only matters where plain ASCII text is required."
        },
        {
            id: "wiki_here_is",
            title: "Chatbot opening left at the top: “Here is the scene”",
            severity: "hard",
            regex: "^\\s*(?:Here is|Here's|Here are) (?:a|an|the|your) (?:[\\w-]+ ){0,3}(?:scene|chapter|story|draft|rewrite|revision|prose|passage|text|version|continuation|script|outline)\\b",
            flags: "i"
        },
        {
            id: "wiki_placeholder",
            title: "Unfilled placeholder in brackets",
            severity: "hard",
            regex: "\\[(?:insert|describe|add|enter|character|name|your|placeholder|todo|tbd|x{2,})\\b[^\\]\\n]{0,80}\\]",
            flags: "i"
        },
        {
            id: "wiki_ing_tail",
            title: "A tail that explains: “, underscoring …”",
            severity: "flag",
            regex: ",\\s+(?:underscoring|reflecting|symbolizing|ensuring|contributing to|cementing|solidifying|demonstrating|illustrating|signaling|signalling|embodying)\\b",
            flags: "i"
        },
        {
            id: "wiki_not_just",
            title: "“Not just X, but also Y”",
            severity: "flag",
            regex: "\\bnot (?:just|only|merely|simply)\\b[^.!?;\\n]{1,80}?\\bbut\\b",
            flags: "i"
        },
        {
            id: "wiki_no_no_just",
            title: "“No X, no Y, just Z”",
            severity: "flag",
            regex: "\\bno [^,.!?;\\n]{1,30}, no [^,.!?;\\n]{1,30},? (?:just|only)\\b",
            flags: "i"
        }
    ],
    density: [
        {
            id: "echo_chamber",
            title: "Same word 3+ times within 200 words",
            severity: "flag",
            window: 200,
            count: 3
        },
        {
            id: "punctuation_collapse",
            title: "500 words with no semicolon, colon, ellipsis or question mark",
            severity: "flag",
            window: 500
        },
        {
            id: "question_free_dialogue",
            title: "Scene with dialogue but no question mark",
            severity: "flag"
        },
        {
            id: "dialogue_ping_pong",
            title: "6+ short spoken lines in a row",
            severity: "flag",
            window: 30,
            count: 6
        },
        {
            id: "dialogue_echo",
            title: "3+ replies that echo the other speaker",
            severity: "flag",
            count: 3
        },
        {
            id: "repeated_phrase",
            title: "Same phrase (3 to 8 words) 3+ times in a scene",
            severity: "flag",
            count: 3
        }
    ]
};

export const AMBIGUOUS_SENTENCE_START_NAMES = new Set<string>([
    "Aria", "Grace", "Iris", "Hazel", "Luna", "Stella", "Hunter", "Archer",
    "Cole", "Tate", "Crew", "Graves", "Vale", "Sterling", "Nightingale",
    "Wolfe", "Stone", "Frost", "Steele", "Cross", "Hale", "Locke", "Drake",
    "Knight", "Meridian", "Nexus", "Aether", "Helix", "Axiom", "Zenith",
    "Apex", "Obsidian", "Rune", "Onyx", "Kestrel", "Jinx", "Cipher", "Sol",
    "Quill", "Lumen", "Reverie", "Solace", "Haven", "Sentinel", "Vanguard",
    "Aegis", "Elysium", "Veridian", "Viridian", "Lumina"
]);

export const ASSISTANT_NARRATION_ONLY_ITEMS = new Set<string>([
    "of course!", "absolutely!", "certainly!", "remember,", "ultimately,",
    "moreover,", "furthermore,", "additionally,", "importantly,", "notably,",
    "here's the thing", "feel free to", "dive into",
    // People do say these to each other; only narration saying them is the model talking.
    "you're absolutely right", "you are absolutely right", "would you like me to",
    "is there anything else i can"
]);

export const PLACE_SUFFIX_EXCLUSIONS = new Set<string>([
    "threshold", "household", "foothold", "stronghold", "uphold", "withhold",
    "behold", "freehold", "leasehold", "rainfall", "waterfall", "snowfall",
    "nightfall", "downfall", "windfall", "landfall", "pitfall", "footfall",
    "outfall", "shortfall", "firewood", "driftwood", "hardwood", "softwood",
    "plywood", "redwood", "deadwood", "rosewood", "sandalwood", "hollywood",
    "inspire", "respire", "conspire", "perspire", "expire", "aspire",
    "transpire", "yorkshire", "lancashire", "berkshire", "hampshire",
    "cheshire", "wiltshire", "shropshire", "devonshire", "staffordshire",
    "overhold", "outspire", "woodfall", "moorland"
]);

export const NO_DERIVATIVE_NAME_CATS = new Set<string>([
    "names_word", "names_overdrawn", "surnames_overdrawn", "places_overdrawn"
]);

/** Lists of people's names; their ordinary words also name streets and things. */
export const PERSON_NAME_CATS = new Set<string>([
    "names_feminine", "names_masculine", "names_romance_hero", "names_unisex", "names_word",
    "names_overdrawn", "surnames", "surnames_overdrawn"
]);

export const PREFIX_DERIVATIVE_NAME_CATS = new Set<string>([
    "names_feminine", "names_masculine", "names_romance_hero", "names_unisex",
    "surnames", "places"
]);

export const STOP_WORDS_SLOP = new Set<string>((
    "a an the and or but if of to in on at by for with from as is was were be been being are it its it's he she " +
    "they them his her their him i you we me my your our this that these those there here not no so do did does had has " +
    "have what which who whom whose when where why how all any some into onto out up down over under then than too very just " +
    "like more most back away through against toward towards beneath below above across around behind beside between beyond " +
    "before after during inside outside without within until while still even ever never always again every " +
    "something nothing anything everything someone anyone everyone another other others " +
    "could would should might must shall also because though although whether " +
    "himself herself itself themselves ourselves yourself"
).split(/\s+/));

export const DEFAULT_SLOP_CONFIG: SlopConfig = {
    schemaVersion: 1,
    enableSlopAudit: true,
    enableUpstreamNameAudit: true,
    enableNameBank: true,
    emDashMode: "density",
    emDashMaxPer1k: 3,
    categorySeverities: {
        smart_quotes: "off",
        custom_user: "flag"
    },
    customItemsByCategory: {
        custom_user: []
    },
    removedDefaultItems: {},
    importedPack: null,
    importedPackMeta: null
};

export const FALLBACK_GROUNDED_NAMES: string[] = [
    "Hannah Mercer", "Thomas Callahan", "Nadia Okafor", "David Kowalski",
    "Miriam Delgado", "Samuel Lindqvist", "Priya Nair", "Daniel Morales",
    "Claire Donovan", "Owen Gallagher", "Tessa Vance-Hollis", "Peter Sato",
    "Rachel Goldstein", "Benito Navarro", "Laura MacLeod", "Victor Alvarez",
    "Rebecca Kim", "Martin Brooks", "Angela Castellano", "Simon Adeyemi"
].filter((n) => n.indexOf("Vance") === -1);
FALLBACK_GROUNDED_NAMES[10] = "Tessa Hollis";

export const FALLBACK_GROUNDED_PLACES: string[] = [
    "Alder Street", "St. Jude Annex", "Harborview Foundry", "Eastgate Station",
    "Miller's Wharf", "Redfern Clinic", "Barton Quarry", "Northside Dispatch",
    "Caldwell Hall", "Kestrel-Free Basin", "Copperline Yard", "Mercy Ward"
].map((p) => (p === "Kestrel-Free Basin" ? "South Quay Basin" : p));

export function cloneJsonSafe<T>(value: T): T | null {
    try {
        return JSON.parse(JSON.stringify(value)) as T;
    } catch {
        return null;
    }
}

export function escapeRx(rawText: string): string {
    return String(rawText || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isAsciiLetter(letter: string): boolean {
    if (!letter) return false;
    const c = letter.charCodeAt(0);
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

export function isAsciiAlnum(letter: string): boolean {
    if (!letter) return false;
    const c = letter.charCodeAt(0);
    return isAsciiLetter(letter) || (c >= 48 && c <= 57);
}

export function getAllDefaultItemLowerSet(): Set<string> {
    const s = new Set<string>();
    for (let i = 0; i < AI_SLOP_REGISTRY.categories.length; i++) {
        const items = AI_SLOP_REGISTRY.categories[i].items || [];
        for (let j = 0; j < items.length; j++) {
            s.add(String(items[j]).trim().toLowerCase());
        }
    }
    return s;
}
