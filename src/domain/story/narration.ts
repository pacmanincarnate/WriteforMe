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

export interface InterviewNarrationGuidance {
    pov: string;
    tense: string;
    formatLabel: string;
    xmlBlock: string;
    instructionLine: string;
    schemaLine: string;
}

/**
 * Builds POV- and tense-matched interview guidance and examples so character interviews
 * reinforce the novel's narrative voice while keeping spoken answers in `"..."` quotes
 * for Audio Studio reference extraction.
 */
export function buildInterviewNarrationGuidance(style: unknown): InterviewNarrationGuidance {
    const { pov, tense } = storyNarration(style);
    const isFirst = /\bfirst\b/i.test(pov);
    const isPresent = /\bpresent\b/i.test(tense);
    const formatLabel = `${pov} · ${tense}`;

    let martinExample: string;
    let roxieExample: string;
    let grammarNote: string;

    if (isFirst && isPresent) {
        grammarNote =
            'Write the character’s action beats and self-narration in First Person Present ("I look", "I rub my knuckle") and keep every spoken answer inside double quotes ("...").';
        martinExample =
            `I don't look up from picking a burr out of the hem of my jeans, though my shoulders pull back a deliberate fraction of an inch. "Look, my brother tells people I was 'difficult' back then. That's Mark's favorite word—makes him sound like a fucking psychologist instead of a guy who sold our mother's silver to pay off a sportsbook." A dry, crooked smile flickers and drops. "I wasn't difficult; I was thirteen and the only person in that house who noticed the gas had been shut off until the showers went ice cold. So if I took the alternator out of his truck and hid it under the porch until he brought home groceries, that wasn't an anger management issue. That was keeping the lights on." I rub my thumb hard over my rough knuckle as I look down, thinking. "When you grow up waiting for someone else to step in, you learn real fast that nobody is coming."`;
        roxieExample =
            `I lean back against the counter, twirling a stirrer between two manicured fingers with effortless rhythm. "People always mistake high spirits for an invitation, which is adorable right up until they realize I set the terms." A bright, sharp grin surfaces, warm and completely unapologetic. "They think because I smile, because I remember names and laugh at their half-baked jokes, that I'm simple to figure out. But charm isn't surrender; charm is simply knowing how to get people to open the door for you with a smile of their own." I tap the rim of my glass, eyes bright. "If that makes people nervous in a town that expects everyone to stay quiet and predictable, well—I imagine they'll enjoy the shakeup."`;
    } else if (isFirst && !isPresent) {
        grammarNote =
            'Write the character’s action beats and self-narration in First Person Past ("I looked", "I rubbed my knuckle") and keep every spoken answer inside double quotes ("...").';
        martinExample =
            `I didn't look up from picking a burr out of the hem of my jeans, though my shoulders pulled back a deliberate fraction of an inch. "Look, my brother tells people I was 'difficult' back then. That's Mark's favorite word—makes him sound like a fucking psychologist instead of a guy who sold our mother's silver to pay off a sportsbook." A dry, crooked smile flickered and dropped. "I wasn't difficult; I was thirteen and the only person in that house who noticed the gas had been shut off until the showers went ice cold. So if I took the alternator out of his truck and hid it under the porch until he brought home groceries, that wasn't an anger management issue. That was keeping the lights on." I rubbed my thumb hard over my rough knuckle as I looked down, thinking. "When you grow up waiting for someone else to step in, you learn real fast that nobody is coming."`;
        roxieExample =
            `I leaned back against the counter, twirling a stirrer between two manicured fingers with effortless rhythm. "People always mistake high spirits for an invitation, which is adorable right up until they realize I set the terms." A bright, sharp grin surfaced, warm and completely unapologetic. "They think because I smile, because I remember names and laugh at their half-baked jokes, that I'm simple to figure out. But charm isn't surrender; charm is simply knowing how to get people to open the door for you with a smile of their own." I tapped the rim of my glass, eyes bright. "If that makes people nervous in a town that expects everyone to stay quiet and predictable, well—I imagine they'll enjoy the shakeup."`;
    } else if (!isFirst && isPresent) {
        grammarNote =
            'Write the character’s action beats in Third Person Present (using the character’s name/pronouns and present-tense verbs like "looks", "rubs") and keep every spoken answer inside double quotes ("...").';
        martinExample =
            `Martin doesn't look up from picking a burr out of the hem of his jeans, though his shoulders pull back a deliberate fraction of an inch. "Look, my brother tells people I was 'difficult' back then. That's Mark's favorite word—makes him sound like a fucking psychologist instead of a guy who sold our mother's silver to pay off a sportsbook." A dry, crooked smile flickers and drops. "I wasn't difficult; I was thirteen and the only person in that house who noticed the gas had been shut off until the showers went ice cold. So if I took the alternator out of his truck and hid it under the porch until he brought home groceries, that wasn't an anger management issue. That was keeping the lights on." He rubs his thumb hard over his rough knuckle as he looks down, thinking. "When you grow up waiting for someone else to step in, you learn real fast that nobody is coming."`;
        roxieExample =
            `Roxie leans back against the counter, twirling a stirrer between two manicured fingers with effortless rhythm. "People always mistake high spirits for an invitation, which is adorable right up until they realize I set the terms." A bright, sharp grin surfaces, warm and completely unapologetic. "They think because I smile, because I remember names and laugh at their half-baked jokes, that I'm simple to figure out. But charm isn't surrender; charm is simply knowing how to get people to open the door for you with a smile of their own." She taps the rim of her glass, eyes bright. "If that makes people nervous in a town that expects everyone to stay quiet and predictable, well—I imagine they'll enjoy the shakeup."`;
    } else {
        grammarNote =
            'Write the character’s action beats in Third Person Past (using the character’s name/pronouns and past-tense verbs like "looked", "rubbed") and keep every spoken answer inside double quotes ("...").';
        martinExample =
            `Martin didn't look up from picking a burr out of the hem of his jeans, though his shoulders pulled back a deliberate fraction of an inch. "Look, my brother tells people I was 'difficult' back then. That's Mark's favorite word—makes him sound like a fucking psychologist instead of a guy who sold our mother's silver to pay off a sportsbook." A dry, crooked smile flickered and dropped. "I wasn't difficult; I was thirteen and the only person in that house who noticed the gas had been shut off until the showers went ice cold. So if I took the alternator out of his truck and hid it under the porch until he brought home groceries, that wasn't an anger management issue. That was keeping the lights on." He rubbed his thumb hard over his rough knuckle as he looked down, thinking. "When you grow up waiting for someone else to step in, you learn real fast that nobody is coming."`;
        roxieExample =
            `Roxie leaned back against the counter, twirling a stirrer between two manicured fingers with effortless rhythm. "People always mistake high spirits for an invitation, which is adorable right up until they realize I set the terms." A bright, sharp grin surfaced, warm and completely unapologetic. "They think because I smile, because I remember names and laugh at their half-baked jokes, that I'm simple to figure out. But charm isn't surrender; charm is simply knowing how to get people to open the door for you with a smile of their own." She tapped the rim of her glass, eyes bright. "If that makes people nervous in a town that expects everyone to stay quiet and predictable, well—I imagine they'll enjoy the shakeup."`;
    }

    const xmlBlock = `<interview_voice_format>
Story Narration Format: ${formatLabel}
${grammarNote}

Example 1 (Guarded & Pragmatic):
${martinExample}

Example 2 (Lively, Charismatic & Confident):
${roxieExample}
</interview_voice_format>`;

    const instructionLine = `Using their unique voice, write out their full responses to every interview question in ${formatLabel} format, keeping all spoken answers inside double quotation marks ("...").`;
    const schemaLine = `The complete dramatized interview: ${formatLabel} prose responses to all interview questions (spoken answers enclosed in "..."), written in the character's unmistakable voice with behavioral subtext and self-rationalization throughout.`;

    return {
        pov,
        tense,
        formatLabel,
        xmlBlock,
        instructionLine,
        schemaLine
    };
}

/** The pick as the picker words it, for a one-line summary. */
export function narrationSummary(style: unknown): string {
    const { pov, tense } = storyNarration(style);
    const label = (options: ChoiceOption[], value: string) => options.find((o) => o.value === value)?.label ?? value;
    return `${label(NARRATION_POV_OPTIONS, pov)} · ${label(NARRATION_TENSE_OPTIONS, tense)}`;
}
