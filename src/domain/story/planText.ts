/**
 * @module domain/story/planText
 * Planned text as a writer reads it. The planners name threads by code ("T1") and head an act's
 * description with five fixed headings in capitals; here a thread goes by its name and a heading
 * says what stands under it.
 */

export interface NamedThread {
    id: string;
    name: string;
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Codes alone, such as "T1, T3" or "[T2]". */
const ONLY_CODES =
    /^[\s[\]()]*[A-Za-z]+[\w-]*\d[\s[\]()]*(?:(?:,|&|\+|\/|and)[\s[\]()]*[A-Za-z]+[\w-]*\d[\s[\]()]*)*$/;

/** The threads a text names, by code or by name, in the order it names them. */
export function threadIdsIn(text: unknown, threads: NamedThread[]): string[] {
    const words = typeof text === 'string' ? text : '';
    const found = threads
        .map(({ id, name }) => {
            const code = words.search(new RegExp(`(?<![\\w-])${escaped(id)}(?![\\w-])`));
            return { id, at: code === -1 ? words.indexOf(name) : code };
        })
        .filter(({ at }) => at !== -1)
        .sort((a, b) => a.at - b.at);
    return found.map(({ id }) => id);
}

/** What a stored list of threads names, in order, with the codes of threads that were deleted. */
export function threadRefs(stored: unknown, threads: NamedThread[]): string[] {
    const text = typeof stored === 'string' ? stored.trim() : '';
    if (ONLY_CODES.test(text)) return [...new Set(text.match(/[A-Za-z][\w-]*\d/g))];
    const known = threadIdsIn(text, threads);
    return known.length || !text ? known : [text];
}

/** What a stored reference names: threads by name, also the deleted ones, and any text around them. */
export function namedThreads(text: string, threads: NamedThread[], joiner = ', '): string {
    if (!text) return '';
    if (ONLY_CODES.test(text)) {
        const nameOf = (code: string) => threads.find(({ id }) => id === code)?.name || 'a deleted thread';
        const names = threadRefs(text, threads).map(nameOf).join(joiner);
        return names.charAt(0).toUpperCase() + names.slice(1);
    }
    return withThreadNames(text, threads);
}

/** Written text with every thread's code replaced by its name. */
export function withThreadNames(text: string, threads: NamedThread[]): string {
    return threads.reduce((line, { id, name }) => {
        const code = `(?<![\\w-])\\[?${escaped(id)}\\]?(?![\\w-])`;
        const told = `\\s*\\(?\\s*["“']?${escaped(name)}["”']?\\s*\\)?`;
        return line
            .replace(new RegExp(`${code}(?:\\s*[:–—-])?${told}`, 'g'), () => name)
            .replace(new RegExp(code, 'g'), () => name);
    }, text);
}

export const threadChoices = (threads: NamedThread[]): Array<{ value: string; label: string }> =>
    threads.map(({ id, name }) => ({ value: id, label: name }));

/** The five headings the act planner must write, and what each one tells the writer. */
const ACT_HEADINGS: ReadonlyArray<readonly [RegExp, string]> = [
    [/THEMATIC\s*(?:&amp;|&|AND)\s*STRUCTURAL\s*FUNCTION/gi, 'What it is for'],
    [/DRAMATIC\s*ARC\s*(?:&amp;|&|AND)\s*PACING\s*CURVES/gi, 'How it builds'],
    [/THREAD\s*PROGRESSION\s*(?:&amp;|&|AND)\s*CONVERGENCE/gi, 'Threads'],
    [/CHARACTER\s*(?:&amp;|&|AND)\s*PSYCHOLOGICAL\s*JOURNEY/gi, 'Characters'],
    [/ANTICIPATED\s*ISSUES\s*(?:&amp;|&|AND)\s*CRITICAL\s*CONSTRAINTS/gi, 'What to watch for']
];

/** One heading by what it tells the writer, or in ordinary letters when it is none of the five. */
export function planHeading(heading: string): string {
    const plain = readablePlan(heading, []);
    return plain === heading ? heading.charAt(0) + heading.slice(1).toLowerCase() : plain;
}

/** An act's description, or a sequence's, with plain headings and named threads. */
export function readablePlan(text: unknown, threads: NamedThread[]): string {
    const words = typeof text === 'string' ? text : '';
    const headed = ACT_HEADINGS.reduce((all, [heading, plain]) => all.replace(heading, plain), words);
    return withThreadNames(headed, threads);
}
