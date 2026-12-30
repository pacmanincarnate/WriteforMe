/**
 * @module components/cards/readerText
 * How the character reader sets a text, on every tab the same.
 */

const SIZE = 'font-serif text-base leading-[1.7] text-ink-900 break-words';

/** A text of one or two sentences. */
export const READER_LINE = SIZE;

/** A longer one, with paragraphs and lists. The marks win over the size the app gives `.prose`. */
export const READER_PROSE = `prose max-w-none ${SIZE} [&_p]:!text-base [&_p]:!leading-[1.7] [&_li]:!leading-[1.7]`;

export const READER_HEADING = 'text-sm font-semibold text-ink-500';
