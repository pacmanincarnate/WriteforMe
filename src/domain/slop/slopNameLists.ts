/**
 * @module domain/slop/slopNameLists
 * Built-in AI-cliché character name, surname, and place/organization categories.
 */

import type { SlopCategory } from '@/types';

export const SLOP_NAME_AND_PLACE_CATEGORIES: SlopCategory[] = [
        {
            id: "names_feminine",
            group: "names_places",
            title: "Feminine given names",
            severity: "hard",
            match: "name",
            note: "Hard ban. Matches the name and obvious derivatives (prefix match).",
            items: [
                "Elara", "Lyra", "Seraphina", "Aria", "Elowen", "Isolde", "Aurelia",
                "Liora", "Lirael", "Seren", "Thalia", "Selene", "Celeste", "Astra",
                "Elysia", "Calista", "Evangeline", "Marlowe", "Aeris", "Lyanna",
                "Aelin", "Vesper", "Odette", "Kaia", "Ayla", "Sylvie", "Mirabel", "Rosalind"
            ]
        },
        {
            id: "names_masculine",
            group: "names_places",
            title: "Masculine given names",
            severity: "hard",
            match: "name",
            note: "Hard ban. Prefix match covers Kaelen, Kaelith, Dravenor.",
            items: [
                "Kael", "Cael", "Caspian", "Lysander", "Cassian", "Evander", "Alaric",
                "Soren", "Dorian", "Orion", "Zephyr", "Corvin", "Torin", "Riven",
                "Draven", "Theron", "Lucian", "Aldric", "Darian", "Bastian", "Lorcan",
                "Valen", "Aric", "Varian"
            ]
        },
        {
            id: "names_romance_hero",
            group: "names_places",
            title: "Romance-hero stock",
            severity: "hard",
            match: "name",
            note: "",
            items: [
                "Jax", "Kade", "Ryder", "Knox", "Colt", "Stryker", "Ransom", "Ace",
                "Maddox", "Ryker", "Gage", "Bodhi", "Hawke"
            ]
        },
        {
            id: "names_unisex",
            group: "names_places",
            title: "Unisex and abstract names",
            severity: "hard",
            match: "name",
            note: "",
            items: [
                "Vox", "Vex", "Nyx", "Rune", "Onyx", "Kestrel", "Jinx", "Cipher",
                "Sol", "Quill", "Lumen", "Reverie"
            ]
        },
        {
            id: "names_word",
            group: "names_places",
            title: "Ordinary words used as names",
            severity: "hard",
            match: "name",
            note: "Hard ban as names. Matched only when capitalized mid-sentence, so ordinary use of the word passes.",
            items: [
                "Ash", "Storm", "Shadow", "Rain", "Sky", "Ever", "Haven", "Indigo",
                "Zen", "Arden", "Echo", "Sage", "Phoenix", "Rook", "Raven", "Willow",
                "Ember", "Briar", "Lark", "Sable", "Juniper", "Nova", "Wren"
            ]
        },
        {
            id: "names_overdrawn",
            group: "names_places",
            title: "Real but overdrawn names",
            severity: "flag",
            match: "name",
            note: "Allowed for one minor character per story, if the birth year fits.",
            items: [
                "Elias", "Silas", "Ezra", "Julian", "Theo", "Leo", "Finn", "Rowan",
                "Nora", "Mira", "Kira", "Maya", "Elena", "Marcus", "Aiden", "Liam",
                "Jasper", "Cole", "Clara", "Iris", "Hazel", "Eleanor", "Amelia",
                "Grace", "Ethan", "Jonah", "Caleb", "Gabriel", "Freya", "Ivy", "Luna",
                "Stella", "Zara", "Anya", "Saoirse", "Niamh", "Ophelia", "Rhiannon",
                "Talia", "Eira", "Rhys", "Declan", "Killian", "Tristan", "Gideon",
                "Atticus", "Ronan", "Damon", "Kieran", "Cyrus", "Malachi", "Zane",
                "Rafe", "Lucius", "Eamon", "Hunter", "Archer", "Tate", "Kane", "Crew",
                "Easton", "Rhett"
            ]
        },
        {
            id: "names_stock_full",
            group: "names_places",
            title: "Stock full names",
            severity: "hard",
            match: "phrase",
            note: "",
            items: [
                "Sarah Chen", "Marcus Chen", "Elena Rodriguez", "Elena Vasquez",
                "Maya Patel", "Aris Thorne", "Elias Thorne", "Elias Vance",
                "Elara Voss", "Kael Thorne", "Lyra Blackwood", "Seraphina Vale",
                "Marcus Reed", "Jack Reacher", "Evelyn Carter", "Lena Park",
                "Kai Chen", "Dr. Aris", "Dr. Elena", "Professor Thorne"
            ]
        },
        {
            id: "surnames",
            group: "names_places",
            title: "Surnames",
            severity: "hard",
            match: "name",
            note: "",
            items: [
                "Voss", "Vance", "Vale", "Thorne", "Blackwood", "Ashford",
                "Ashworth", "Hawthorne", "Holloway", "Halloway", "Calloway",
                "Sterling", "Ravenscroft", "Winterbourne", "Nightingale", "Graves",
                "Blackthorn", "Nightshade", "Darkmore", "Whitmore", "Fairchild", "Ashcroft"
            ]
        },
        {
            id: "surnames_overdrawn",
            group: "names_places",
            title: "Overdrawn surnames",
            severity: "flag",
            match: "name",
            note: "Real surnames a model leans on for brooding leads. One per story at most.",
            items: [
                "Wolfe", "Stone", "Frost", "Steele", "Cross", "Hale", "Locke",
                "Rhodes", "Drake", "Knight", "Sinclair", "Montgomery", "Kingsley"
            ]
        },
        {
            id: "places",
            group: "names_places",
            title: "Places, businesses, organizations",
            severity: "hard",
            match: "name",
            note: "Names ending -brook, -haven, -wood, -vale, -crest, -fall are also flagged by the suffix rule.",
            items: [
                "Meridian", "Nexus", "Aether", "Veridian", "Viridian", "Lumina",
                "Helix", "Axiom", "Zenith", "Apex", "Elysium", "Obsidian", "Eldoria",
                "Aetheria", "Valdoria", "Lumeria", "Ironhold", "Stormhaven",
                "Silvermoon", "Shadowfen", "Starfall", "Oakhaven", "Willowbrook",
                "Havenbrook", "Ravenwood", "Silverbrook", "Ashwood", "Thornvale",
                "Brightwater", "The Rusty Anchor", "The Crooked Spoon",
                "The Gilded Lily", "The Copper Kettle", "The Prancing Stag",
                "The Drunken Dragon", "The Salty Dog", "The Golden Goose",
                "Blackwood Academy", "Nexus Corp", "Helix Labs", "Obsidian Order",
                "Silver Hand", "Iron Circle"
            ]
        },
        {
            id: "places_overdrawn",
            group: "names_places",
            title: "Overdrawn place and group names",
            severity: "flag",
            match: "name",
            note: "Real words or real places; flag when used as an invented name.",
            items: [
                "Solace", "Haven", "Arcadia", "Sentinel", "Vanguard", "Aegis"
            ]
        }
];
