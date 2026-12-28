/**
 * @module config/premiseRules
 * Offline compatibility tables and format-lens constraints for Story Ideas.
 * Keeps premiseTaxonomy.ts and premiseFit.json keys untouched.
 */

import type { AuthorStance, AuthorTone } from './premiseAuthors';

export interface MoodRegister {
    tone: AuthorTone;
    stance: AuthorStance;
}

/** Maps every primary mood in PREMISE_MOODS onto register axes for author and theme matching. */
export const PREMISE_MOOD_REGISTER: Readonly<Record<string, MoodRegister>> = {
    Cozy: { tone: 'light', stance: 'earnest' },
    Suspenseful: { tone: 'balanced', stance: 'balanced' },
    Gritty: { tone: 'dark', stance: 'balanced' },
    Dark: { tone: 'dark', stance: 'balanced' },
    Eerie: { tone: 'dark', stance: 'earnest' },
    Whimsical: { tone: 'light', stance: 'wry' },
    Melancholic: { tone: 'balanced', stance: 'earnest' },
    Romantic: { tone: 'light', stance: 'earnest' },
    Steamy: { tone: 'balanced', stance: 'balanced' },
    Hopeful: { tone: 'light', stance: 'earnest' },
    Adventurous: { tone: 'balanced', stance: 'balanced' },
    Epic: { tone: 'balanced', stance: 'earnest' },
    Humorous: { tone: 'light', stance: 'wry' },
    Paranoid: { tone: 'dark', stance: 'balanced' },
    Mysterious: { tone: 'balanced', stance: 'balanced' },
    Gothic: { tone: 'dark', stance: 'earnest' },
    Visceral: { tone: 'dark', stance: 'earnest' },
    Contemplative: { tone: 'balanced', stance: 'earnest' },
    Tragic: { tone: 'dark', stance: 'earnest' },
    Surreal: { tone: 'balanced', stance: 'balanced' },
    Cynical: { tone: 'dark', stance: 'wry' },
    Chaotic: { tone: 'balanced', stance: 'wry' },
    Serene: { tone: 'light', stance: 'earnest' },
    Pulpy: { tone: 'balanced', stance: 'wry' },
    Dread: { tone: 'dark', stance: 'earnest' },
    Nostalgic: { tone: 'light', stance: 'earnest' },
    Tense: { tone: 'balanced', stance: 'balanced' },
    Lonely: { tone: 'balanced', stance: 'earnest' },
    Triumphant: { tone: 'light', stance: 'earnest' },
    'Sensory & lush': { tone: 'balanced', stance: 'earnest' },
    Clinical: { tone: 'balanced', stance: 'balanced' },
    Feverish: { tone: 'dark', stance: 'earnest' }
};

/** Moods that invite earnest seriousness; wry-only authors clash unless the sub-genre is comic. */
export const PREMISE_EARNEST_ONLY_MOODS: ReadonlySet<string> = new Set([
    'Tragic',
    'Dread'
]);

/** Sub-genres that deliberately blend darkness with humor or irony. */
export const PREMISE_COMEDIC_DARK_SUBGENRES: ReadonlySet<string> = new Set([
    'Comedic Horror',
    'Horror Comedy',
    'Crime Comedy',
    'Crime Caper Comedy',
    'Black Comedy',
    'Satire',
    'Parody',
    'Absurdist',
    'Absurdist Fiction',
    'Gross-Out',
    'Bureaucratic Absurdism',
    'Superhero Satire',
    'Comic Western',
    'Political Satire',
    'Social Satire',
    'Office Satire',
    'Academic Satire',
    'Corporate Satire',
    'Spy Spoof'
]);

/** Sub-genres whose form constrains allowed POV and/or tense choices. */
export interface SubGenreLensRule {
    pov?: readonly string[];
    tense?: readonly string[];
}

export const PREMISE_SUBGENRE_LENS_RULES: Readonly<Record<string, SubGenreLensRule>> = {
    'Epistolary Horror': { pov: ['First person', 'Multiple first-person narrators'] },
    'Epistolary Romance': { pov: ['First person', 'Multiple first-person narrators'] },
    'Epistolary Novel': { pov: ['First person', 'Multiple first-person narrators'] },
    'Found Footage': { pov: ['First person', 'Multiple first-person narrators'], tense: ['Present'] },
    Mockumentary: { pov: ['Multiple first-person narrators', 'First person'], tense: ['Present'] },
    'Stream of Consciousness': { pov: ['First person', 'Third-person limited'] },
    'Unreliable Narrator Thriller': {
        pov: ['First person', 'Third-person limited', 'Multiple first-person narrators']
    },
    'True-Crime Style': {
        pov: ['Third-person omniscient', 'First person', 'Third-person limited']
    },
    'Novel in Stories': {
        pov: ['Multiple third-person limited', 'Multiple first-person narrators', 'Third-person limited']
    },
    'Fragmentary Novel': {
        pov: ['Multiple third-person limited', 'Multiple first-person narrators', 'Third-person limited']
    }
};

/**
 * Sub-genres that jar when borrowed cross-genre via PREMISE_GUIDE[genre].rel:
 * rigid eras, contemporary-only institutions/sports, standalone literary forms, and niche setups.
 */
export const PREMISE_CROSS_GENRE_BLOCKED_SUBGENRES: ReadonlySet<string> = new Set([
    // Contemporary hyper-specific tropes, careers, and sports
    'Hockey Romance',
    'Sports Romance',
    'Sports Drama',
    'Sports Literary',
    'Office Rivals',
    'Office Erotica',
    'Office Satire',
    'Workplace Romance',
    'Workplace Novel',
    'Workplace Drama',
    'Workplace Comedy',
    'Medical Drama',
    'Hospital Drama',
    'Medical Romance',
    'Legal Drama',
    'School Drama',
    'Teen Drama',
    'Campus Novel',
    'Academic Satire',
    'Corporate Satire',
    'Music Industry Drama',
    'Hollywood Drama',
    'Sitcom-Style',
    'Stoner Comedy',
    'Mockumentary',
    'True-Crime Style',
    'Hotwife & Swinging',
    'Mail-Order Bride',
    'Billionaire Romance',
    'Billionaire Erotica',
    'Rock Star Romance',
    'Celebrity Romance',
    'Chef Romance',
    'Firefighter Romance',
    'Vacation Erotica',
    'Vacation Fling',
    'Vacation Gone Wrong',
    'Wedding Comedy',
    'Wedding Thriller',
    'Nanny Thriller',
    'Prepper Story',
    // Standalone literary forms / length labels
    'Novella',
    'Novel in Stories',
    'Fragmentary Novel',
    'Oulipo Constraint',
    'Epistolary Novel',
    'Autofiction',
    'Minimalism',
    'Maximalism',
    'Stream of Consciousness',
    // Rigid historical periods (fine inside Historical, jarring as random cross-genre tags)
    '1950s Americana',
    '1960s Counterculture',
    '1970s',
    '1980s',
    'Great Depression',
    'Roaring Twenties',
    'Civil Rights Era',
    'Weimar Berlin',
    'Partition',
    'Meiji Restoration',
    'Russian Revolution',
    'Spanish Civil War',
    'Salem & Witch Trials',
    'Highland Clearances',
    'Klondike Gold Rush',
    'Tang Dynasty',
    'Edo Period',
    'Biographical Fiction',
    // Young-cast / narrow school labels outside their primary genre
    'Child Soldiers',
    'Child-in-Peril Horror',
    'Kid Detective',
    'Powered Teens',
    'Sidekick Story',
    'Superhero Academy',
    'Academy Fantasy',
    'Supernatural Academy'
]);

/** Themes too bleak for Cozy/Whimsical/Serene moods or Cozy sub-genres. */
export const PREMISE_HEAVY_THEMES: ReadonlySet<string> = new Set([
    'Suicide & Its Aftermath',
    'Addiction',
    'Chronic Pain',
    'Generational Trauma',
    'Trauma & Healing',
    "Survivor's Guilt",
    "Grief That Won't Leave",
    'War & Its Cost',
    'Exploitation',
    'Oppression & Resistance',
    'Systemic Injustice',
    'Extinction',
    'Corruption of the Innocent',
    'Madness & Sanity',
    'Complicity',
    'Rule of Fear',
    'Tyranny of the Majority',
    'Poverty',
    'Death & Mortality',
    'Fear of Death',
    'Dying Well'
]);

/** Soft everyday themes that clash with Dread/Visceral/Dark/Gritty/Paranoid/Tragic moods. */
export const PREMISE_MUNDANE_LIGHT_THEMES: ReadonlySet<string> = new Set([
    'The Commute',
    'Hobbies & Passions',
    'Simple Pleasures',
    'Gardening & Growth',
    'Rest',
    'Community Theater',
    'Work-Life Balance',
    'Slice of Life',
    'Hospitality',
    'Holidays & Traditions',
    'Kindness',
    'Nostalgia'
]);

/** Themes that imply modern technology, mass media, or contemporary office/corporate life. */
export const PREMISE_MODERN_TECH_THEMES: ReadonlySet<string> = new Set([
    'Technology & Humanity',
    'Artificial Life',
    'Machines That Feel',
    'Surveillance',
    'Capitalism',
    'Gentrification',
    'Media & Spectacle',
    'Work-Life Balance',
    'The Commute',
    'Burnout',
    'First Contact with the Other'
]);

/** Historical sub-genres where modern/industrial/digital themes break plausibility. */
export const PREMISE_PRE_INDUSTRIAL_SUBGENRES: ReadonlySet<string> = new Set([
    'Ancient Egypt',
    'Ancient Greece',
    'Ancient Rome',
    'Mesopotamia',
    'Medieval',
    'Crusades',
    'Renaissance',
    'Tudor',
    'Elizabethan',
    'Stuart',
    'Georgian',
    'Regency',
    'Feudal Japan',
    'Edo Period',
    'Imperial China',
    'Tang Dynasty',
    'Mughal India',
    'Ottoman Empire',
    'Byzantine',
    'Viking Age',
    'Anglo-Saxon',
    'Biblical',
    'Colonial America',
    'American Revolution',
    'French Revolution',
    'Napoleonic',
    'Prehistoric',
    'Bronze Age',
    'Aztec Empire',
    'Maya',
    'Inca Empire',
    'Mali Empire',
    'Age of Sail',
    'Golden Age of Piracy',
    'Salem & Witch Trials',
    'Highland Clearances',
    'Medieval Islamic World',
    'Plague Years',
    'Medieval Warfare',
    'Ancient Warfare',
    'Napoleonic Warfare',
    'Sword & Sorcery',
    'High Fantasy',
    'Epic Fantasy',
    'Heroic Fantasy',
    'Arthurian',
    'Arthurian Legend',
    'Wuxia',
    'Xianxia',
    'Prehistoric Fantasy',
    'Celtic Fantasy',
    'Norse Fantasy',
    'Persian-Inspired Fantasy',
    'Slavic Fantasy',
    'Greek Myth Retelling',
    'Norse Myth Retelling',
    'Egyptian Myth',
    'Celtic Myth',
    'Slavic Folklore',
    'Japanese Folklore',
    'Chinese Mythology',
    'Korean Folklore',
    'Hindu Epic',
    'Mesoamerican Myth',
    'West African Folklore',
    'Caribbean Folklore',
    'Polynesian Myth',
    'Arabian Nights',
    'Persian Epic',
    'Robin Hood Legend',
    'Classic Western',
    'Outlaw Western',
    'Frontier Saga',
    'Lawman Western',
    'Cattle Drive',
    'Gold Rush',
    'Range War',
    'Stagecoach Western',
    'Bounty Hunter Western',
    'Gunslinger',
    'Pioneer Saga',
    'Ranch Saga',
    'Mountain Man',
    'Homesteader',
    'Trail Drive',
    'Cavalry Western'
]);

/** Symmetric pairs of genuinely contradictory themes that should never share one premise. */
export const PREMISE_THEME_CONFLICT_PAIRS: readonly (readonly [string, string])[] = [
    ['First Love', 'Divorce & Separation'],
    ['First Love', 'Love After Loss'],
    ['First Love', 'Second Chances'],
    ['Immortality', 'Aging'],
    ['Immortality', 'Midlife Crisis'],
    ['Coming of Age', 'Midlife Crisis'],
    ['Coming of Age', 'Retirement'],
    ['Coming of Age', 'Aging Parents'],
    ['Slice of Life', 'Extinction'],
    ['Slice of Life', 'Fate of the Universe'],
    ['Slice of Life', 'Siege Mentality'],
    ['Slice of Life', 'Last Stand'],
    ['Simple Pleasures', 'Extinction'],
    ['Simple Pleasures', 'War & Its Cost'],
    ['Orphanhood', 'Aging Parents'],
    ['Estrangement', 'Home as Refuge'],
    ['Rest', 'Race Against Time'],
    ['Rest', 'Last Stand']
];
