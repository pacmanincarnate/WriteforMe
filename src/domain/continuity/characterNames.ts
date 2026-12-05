/**
 * @module domain/continuity/characterNames
 * Reads a scene's list of who is present. Models write notes inside the list ("Dana (glimpsed,
 * at her window)"), and a plain split on commas turns the note into a second "character". The
 * list is split outside brackets only, and what is left of a broken note is cut away.
 */

import { isSerializationPlaceholder } from '@/utils/json';

const OPEN = '([{';
const CLOSE = ')]}';

/** A note that lost its other half, such as "at her window)" or "seen" from "(seen, at her window)". */
const NOTE_START =
    /^(?:at|in|on|by|with|from|near|via|over|through|inside|outside|behind|beside|seen|heard|glimpsed|mentioned|unseen|offstage|off-?screen|only|briefly|later)\b/;

/** Splits on commas, semicolons, new lines and the word "and", but never inside brackets. */
export function splitCharacterList(raw: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let current = '';
    const text = String(raw || '');
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (OPEN.includes(ch)) depth++;
        else if (CLOSE.includes(ch)) depth = Math.max(0, depth - 1);
        if (depth === 0) {
            if (ch === ',' || ch === ';' || ch === '\n') {
                parts.push(current);
                current = '';
                continue;
            }
            const and = /^\s+and\s+/i.exec(text.slice(i));
            if (and && current.trim()) {
                parts.push(current);
                current = '';
                i += and[0].length - 1;
                continue;
            }
        }
        current += ch;
    }
    parts.push(current);
    return parts.map((part) => part.trim().replace(/^-\s*/, '')).filter(Boolean);
}

/** Cuts a half note off a name: "Dana (glimpsed" is Dana, "at her window)" is nothing. */
function withoutBrokenNote(token: string): string {
    let text = token.trim();
    const stack: number[] = [];
    let cutBefore = 0;
    for (let i = 0; i < text.length; i++) {
        if (OPEN.includes(text[i])) stack.push(i);
        else if (CLOSE.includes(text[i])) {
            if (stack.length > 0) stack.pop();
            else cutBefore = i + 1;
        }
    }
    if (stack.length > 0) text = text.slice(0, stack[0]);
    return text.slice(Math.min(cutBefore, text.length)).trim();
}

/** The name in one list entry, or '' when the entry is not a name. */
export function characterNameFrom(token: unknown): string {
    const raw =
        typeof token === 'string'
            ? token
            : String((token as { name?: unknown } | null)?.name || token || '');
    if (isSerializationPlaceholder(raw)) return '';
    const name = withoutBrokenNote(raw.replace(/^-\s*/, ''))
        .replace(/^["'‘’“”`]+|["'‘’“”`]+$/g, '')
        .trim();
    // A whole entry in brackets is a note with no one in front of it.
    if (!/\p{L}/u.test(name) || OPEN.includes(name[0])) return '';
    if (NOTE_START.test(name)) return '';
    return name;
}

/** Who is present, from a stored list or the text a model wrote. No entry twice. */
export function cleanCharacterNames(raw: unknown): string[] {
    const tokens = Array.isArray(raw) ? raw : typeof raw === 'string' ? splitCharacterList(raw) : [];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const token of tokens) {
        const name = characterNameFrom(token);
        const key = name.toLowerCase();
        if (!name || seen.has(key)) continue;
        seen.add(key);
        names.push(name);
    }
    return names;
}
