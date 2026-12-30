/**
 * @module components/cards/characterReaderSections
 * What the character reader shows, in reading order. Each section is one tab; each part is one
 * field of the character, so the reader can offer to edit exactly that field.
 */

import { CORNER_ROLE_FIELDS } from '@/config/castPresets';
import { CHARACTER_LABELS } from '@/config/storyFieldLabels';
import { castTextToRead, knownCastFact } from '@/domain/cast/castText';
import type { CharacterCardCharacter } from './CharacterCard';

/** The tabs that hold a text of the character. */
export type ReaderTextId = 'profile' | 'history' | 'sheet' | 'interview';
export type ReaderSectionId = ReaderTextId | 'story' | 'voice';

export interface ReaderPart {
    /** The field path `onEdit` takes, e.g. `details.deep_profile`. */
    field: string;
    /** The field's name. Shown above the text only when a section has several parts. */
    label: string;
    /** Empty for a field that is there to be filled in. */
    text: string;
}

export interface ReaderSection {
    id: ReaderTextId;
    parts: ReaderPart[];
}

export const READER_SECTION_TITLES: Record<ReaderSectionId, string> = {
    profile: 'Profile',
    story: 'In the story',
    history: CHARACTER_LABELS.history,
    sheet: CHARACTER_LABELS.sheet,
    interview: CHARACTER_LABELS.deep_profile,
    voice: CHARACTER_LABELS.vocal_cadence
};

type Field = keyof typeof CHARACTER_LABELS;

const DILEMMA_FIELDS: readonly Field[] = Object.values(CORNER_ROLE_FIELDS).flat();
const WHO_THEY_ARE: readonly Field[] = ['summary', 'voice_sample', 'core_desire', 'core_flaw'];
const PROFILE_FIELDS: readonly Field[] = [...WHO_THEY_ARE, ...DILEMMA_FIELDS, 'appearance'];
/** What is asked about anyone. What their part in the dilemma asks for comes on top of it. */
const ASKED_OF_ALL: ReadonlySet<Field> = new Set(['summary', 'core_desire', 'core_flaw', 'appearance']);
const IN_DETAILS: ReadonlySet<Field> = new Set([
    'appearance',
    'history',
    'story_events',
    'sheet',
    'deep_profile'
]);

/** The parts that come before anything about their place in the story. */
export const isWhoTheyAre = (part: ReaderPart): boolean => WHO_THEY_ARE.some((field) => field === part.field);

export function characterPart(character: CharacterCardCharacter, field: Field): ReaderPart {
    const isDetail = IN_DETAILS.has(field);
    const value = isDetail
        ? character.details?.[field]
        : (character as unknown as Record<string, unknown>)[field];
    return {
        field: isDetail ? `details.${field}` : field,
        label: CHARACTER_LABELS[field],
        text: field === 'history' || field === 'story_events' ? castTextToRead(value) : knownCastFact(value)
    };
}

/**
 * The sections a character has something to read in. `withEmpty` adds the parts that can still be
 * filled in, for an author who may.
 */
export function characterReaderSections(
    character: CharacterCardCharacter | null,
    { withEmpty = false }: { withEmpty?: boolean } = {}
): ReaderSection[] {
    if (!character) return [];
    const asked = new Set<Field>([
        ...ASKED_OF_ALL,
        ...(CORNER_ROLE_FIELDS[character.corner_role as keyof typeof CORNER_ROLE_FIELDS] || [])
    ]);
    const single = (id: ReaderTextId, field: Field, isAsked = false): ReaderSection => ({
        id,
        parts: [characterPart(character, field)].filter((part) => part.text || (withEmpty && isAsked))
    });
    return [
        {
            id: 'profile' as const,
            parts: PROFILE_FIELDS.map((field) => ({ field, part: characterPart(character, field) }))
                .filter(({ field, part }) => part.text || (withEmpty && asked.has(field)))
                .map(({ part }) => part)
        },
        single('history', 'history', true),
        single('sheet', 'sheet'),
        single('interview', 'deep_profile')
    ].filter((section) => section.parts.length > 0);
}
