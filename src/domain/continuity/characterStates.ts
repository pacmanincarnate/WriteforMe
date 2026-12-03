/**
 * @module domain/continuity/characterStates
 * One name per character in the living character states. A scene lists who is present as free
 * text ("Lauren Kaminski (by text)"), as a nickname, or as a cast id ("C1"); each of those has to
 * land on the cast member it means, or the same person gets several state cards.
 */

import { findCastMember, type CastEntityLike } from './entityIds';

export interface StateCastLike extends CastEntityLike {
    aliases?: unknown;
    details?: object | null;
    core_flaw?: unknown;
}

export type CharacterStateRecord = Record<string, unknown>;

/** A cast id the model echoed back ("C1", "char_3") that names nobody in this story. */
const BARE_ID = /^(?:c|char|character)[\s_-]?\d+$/i;
const TRAILING_NOTE = /\s*[([][^()[\]]*[)\]]\s*$/;

const fold = (value: unknown): string =>
    String(value ?? '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

function aliasesOf(member: StateCastLike): string[] {
    const list = Array.isArray(member.aliases)
        ? member.aliases
        : (member.details as { aliases?: unknown } | null | undefined)?.aliases;
    if (!Array.isArray(list)) return [];
    return (list as unknown[]).map(fold).filter(Boolean);
}

/** "Lauren Kaminski (by text)" without the note. */
function withoutNote(raw: string): string {
    let out = raw.trim();
    while (TRAILING_NOTE.test(out)) out = out.replace(TRAILING_NOTE, '');
    return out.trim();
}

/**
 * Finds the cast member a scene's character entry means: by id, name, name plus a note, alias,
 * or a single name ("Lo") that fits exactly one member.
 */
export function findStateCastMember<T extends StateCastLike>(
    rawName: unknown,
    cast: readonly T[] | null | undefined
): T | undefined {
    const raw = String(rawName ?? '').trim();
    if (!raw || !Array.isArray(cast)) return undefined;
    const members = cast.filter((c): c is T => Boolean(c && (c.id || c.name)));

    for (const candidate of new Set([raw, withoutNote(raw)])) {
        if (!candidate) continue;
        const byName = findCastMember(candidate, members);
        if (byName) return byName;

        const folded = fold(candidate);
        if (!folded) continue;
        const byAlias = members.filter((c) => aliasesOf(c).includes(folded));
        if (byAlias.length === 1) return byAlias[0];

        if (!folded.includes(' ')) {
            const byPart = members.filter((c) => fold(c.name).split(' ').includes(folded));
            if (byPart.length === 1) return byPart[0];
        }
    }
    return undefined;
}

/**
 * The name a character's state is filed under: the cast member's own name when the entry means
 * one, the entry itself for a walk-on, and '' for an id that names nobody.
 */
export function resolveStateName(
    rawName: unknown,
    cast: readonly StateCastLike[] | null | undefined
): string {
    const raw = String(rawName ?? '').trim();
    if (!raw) return '';
    const member = findStateCastMember(raw, cast);
    if (member?.name) return String(member.name).trim();
    return BARE_ID.test(withoutNote(raw)) ? '' : raw;
}

/** The distinct characters behind a list of raw scene entries, in first-seen order. */
export function uniqueStateNames(
    rawNames: readonly unknown[],
    cast: readonly StateCastLike[] | null | undefined
): string[] {
    const names: string[] = [];
    rawNames.forEach((raw) => {
        if (typeof raw !== 'string') return;
        const name = resolveStateName(raw, cast);
        if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
    });
    return names;
}

function sceneOrder(entry: CharacterStateRecord): number {
    const match = /(\d+)(?:\D+(\d+))?/.exec(String(entry.last_updated_scene ?? ''));
    return match ? Number(match[1]) * 1000 + Number(match[2] || 0) : -1;
}

const isBlank = (value: unknown) => value === undefined || value === null || value === '';

/**
 * Files every stored state under the character it belongs to: entries an earlier build keyed by
 * a nickname, a note or a cast id are folded into the cast member's own entry (the writer's own
 * edits first, then the most recent scene, win field by field), and ids that name nobody are
 * dropped. Returns the same object when nothing needed moving.
 */
export function repairCharacterStates<T extends CharacterStateRecord>(
    states: Record<string, T> | null | undefined,
    cast: readonly StateCastLike[] | null | undefined
): Record<string, T> {
    if (!states || typeof states !== 'object') return {};
    const groups = new Map<string, Array<{ key: string; entry: T }>>();
    let changed = false;

    Object.entries(states).forEach(([key, entry]) => {
        if (!entry || typeof entry !== 'object') {
            changed = true;
            return;
        }
        const name = resolveStateName(key, cast);
        if (!name) {
            changed = true;
            return;
        }
        if (name !== key) changed = true;
        const group = groups.get(name) || [];
        group.push({ key, entry });
        groups.set(name, group);
    });
    if (!changed) return states;

    const repaired: Record<string, T> = {};
    groups.forEach((group, name) => {
        const rank = (item: { key: string; entry: T }) =>
            (item.entry.user_edited ? 1e9 : 0) + sceneOrder(item.entry) + (item.key === name ? 0.5 : 0);
        const ordered = [...group].sort((a, b) => rank(b) - rank(a));
        const merged: CharacterStateRecord = {};
        ordered.forEach(({ entry }) => {
            Object.entries(entry).forEach(([field, value]) => {
                if (isBlank(merged[field]) && !isBlank(value)) merged[field] = value;
            });
        });
        merged.name = name;
        if ('character' in merged) merged.character = name;
        repaired[name] = merged as T;
    });
    return repaired;
}

/** The state card for each character in a scene, one per character. */
export function buildSceneCharacterStates<T extends CharacterStateRecord>(
    rawNames: readonly unknown[],
    states: Record<string, T> | null | undefined,
    cast: readonly StateCastLike[] | null | undefined,
    sceneSetting: unknown
): Array<{ name: string; state: T | CharacterStateRecord }> {
    const filed = repairCharacterStates(states, cast);
    return uniqueStateNames(rawNames, cast).map((name) => {
        const stored =
            filed[name] ||
            Object.entries(filed).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
        if (stored) return { name, state: stored };
        const flaw = String(findStateCastMember(name, cast)?.core_flaw || '');
        return {
            name,
            state: {
                name,
                location: String(sceneSetting || ''),
                emotional_state: flaw,
                unresolved_tension: flaw,
                physical_state: ''
            }
        };
    });
}
