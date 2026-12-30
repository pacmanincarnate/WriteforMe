/**
 * @module services/llm/savedModels
 * Saved model chips belong to the service they were saved under, which is kept in the entry as
 * `service::model`. Entries saved before that are placed by what their id looks like.
 */

const MARK = '::';

const LOOKS_LIKE: Record<string, RegExp> = {
    gemini: /^(gemini|gemma)[^/]*$/i,
    anthropic: /^claude-[^/]*$/i,
    openrouter: /^[^/]+\/.+/
};

export interface SavedModel {
    /** As it is stored, to delete it by. */
    entry: string;
    model: string;
}

export function savedModelEntry(service: string, model: string): string {
    return `${service}${MARK}${model.trim()}`;
}

function serviceOf(entry: string): string | undefined {
    const mark = entry.indexOf(MARK);
    if (mark > 0) return entry.slice(0, mark);
    return Object.keys(LOOKS_LIKE).find((service) => LOOKS_LIKE[service].test(entry));
}

/** The saved models of one service. An old entry that looks like no service shows under each. */
export function savedModelsOf(service: string, entries: readonly string[]): SavedModel[] {
    return entries
        .filter((entry) => (serviceOf(entry) ?? service) === service)
        .map((entry) => ({ entry, model: entry.includes(MARK) ? entry.slice(entry.indexOf(MARK) + MARK.length) : entry }));
}
