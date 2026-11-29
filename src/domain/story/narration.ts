/**
 * @module domain/story/narration
 * Reads a story's point of view and tense, and remembers the last pick so the next new story
 * starts with it.
 */

import {
    NARRATION_FALLBACK,
    NARRATION_POV_DIRECTIVES,
    NARRATION_POV_OPTIONS,
    NARRATION_TENSE_OPTIONS,
    STORAGE_KEYS,
    type ChoiceOption
} from '@/config';

export interface Narration {
    pov: string;
    tense: string;
}

function pick(raw: unknown, options: { value: string }[]): string | null {
    const wanted = String(raw || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    if (!wanted) return null;
    const exact = options.find((o) => o.value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === wanted);
    if (exact) return exact.value;
    // Older stories and hand-edited files: "Third-Person Limited", "past", "1st person".
    if (/\bpast\b/.test(wanted)) return 'Past Tense';
    if (/\bpresent\b/.test(wanted)) return 'Present Tense';
    if (/\bfirst\b|\b1st\b/.test(wanted)) return 'First Person';
    if (/omniscient/.test(wanted)) return 'Third Person, Omniscient';
    if (/third|3rd|limited|close/.test(wanted)) return 'Third Person, Close';
    return null;
}

/** The story's point of view and tense as one of the offered choices each. */
export function storyNarration(style: unknown): Narration {
    const s = (style && typeof style === 'object' ? style : {}) as Record<string, unknown>;
    return {
        pov: pick(s.pov, NARRATION_POV_OPTIONS) || NARRATION_FALLBACK.pov,
        tense: pick(s.tense, NARRATION_TENSE_OPTIONS) || NARRATION_FALLBACK.tense
    };
}

/** The two lines the Writer and the reviewer are sent inside `<writing_style_description>`. */
export function narrationSpecLines(style: unknown): string {
    const { pov, tense } = storyNarration(style);
    return `\n  <narrative_pov>${NARRATION_POV_DIRECTIVES[pov] || pov}</narrative_pov>\n  <narrative_tense>${tense}</narrative_tense>`;
}

/** The last point of view and tense picked on any story, or nothing if none was. */
export function readRememberedNarration(): Partial<Narration> {
    try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.narrationDefaults) || 'null') as unknown;
        if (!raw || typeof raw !== 'object') return {};
        const s = raw as Record<string, unknown>;
        const pov = pick(s.pov, NARRATION_POV_OPTIONS);
        const tense = pick(s.tense, NARRATION_TENSE_OPTIONS);
        return { ...(pov ? { pov } : {}), ...(tense ? { tense } : {}) };
    } catch {
        return {};
    }
}

/** Remembers a pick so the next new story starts with it. */
export function rememberNarration(change: Partial<Narration>): void {
    try {
        localStorage.setItem(
            STORAGE_KEYS.narrationDefaults,
            JSON.stringify({ ...readRememberedNarration(), ...change })
        );
    } catch {
        // Storage is full or blocked: the story itself still holds the pick.
    }
}

/** The pick as the picker words it, for a one-line summary. */
export function narrationSummary(style: unknown): string {
    const { pov, tense } = storyNarration(style);
    const label = (options: ChoiceOption[], value: string) => options.find((o) => o.value === value)?.label ?? value;
    return `${label(NARRATION_POV_OPTIONS, pov)} · ${label(NARRATION_TENSE_OPTIONS, tense)}`;
}
