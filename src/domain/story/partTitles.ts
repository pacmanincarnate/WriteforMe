/**
 * @module domain/story/partTitles
 * How an act and a sequence are named on screen. Models often repeat the number inside the title
 * ("Act I: Salt & Ink"), so it is taken off before the app puts its own number in front.
 */

const WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
const MARK = '[:.,\\u2013\\u2014-]';

// "Act 2 The Flood" is a number and a title. "Act Six Sense" is not, so a number in letters
// only counts when a mark or nothing follows it.
const withoutNumber = (title: unknown, part: 'Act' | 'Sequence'): string =>
    String(title || '')
        .replace(new RegExp(`^\\s*${part}\\s+(?:[0-9]+\\b|(?:[IVXLC]+|${WORDS})(?=\\s*(?:${MARK}|$)))\\s*${MARK}*`, 'i'), '')
        .trim();

/** "Act 1: Salt & Ink", or "Act 1" when it has no title of its own. */
export function actHeading(number: number | string, title?: unknown): string {
    const own = withoutNumber(title, 'Act');
    return own ? `Act ${number}: ${own}` : `Act ${number}`;
}

/** The title of a sequence without its number, or '' when the number is all it has. */
export const sequenceTitle = (title: unknown): string => withoutNumber(title, 'Sequence');

/** "Sequence 3: Tide", or "Sequence 3" when it has no title of its own. */
export function sequenceHeading(number: number | string, title?: unknown): string {
    const own = sequenceTitle(title);
    return own ? `Sequence ${number}: ${own}` : `Sequence ${number}`;
}

/** "Seq 3: Tide 3" for a narrow place, or "Seq 3" when it has no title of its own. */
export function shortSequenceName(number: number, title: unknown): string {
    const own = sequenceTitle(title);
    return own ? `Seq ${number}: ${own}` : `Seq ${number}`;
}

/** "Chapter 3: Tide", or "Chapter 3" when it has no title of its own. */
export function chapterHeading(number: number | string, title: unknown): string {
    const own = sequenceTitle(title);
    return own ? `Chapter ${number}: ${own}` : `Chapter ${number}`;
}
