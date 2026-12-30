/**
 * @module domain/cast/castRecords
 * What a story keeps about a character outside the cast list goes by their name: states,
 * relationships, arcs, who is in a scene, who knows a secret. These carry a new name through all of
 * it, and take the records away with a character who is removed.
 */

import { normalizeEntityId } from '@/domain/continuity/castMemberMatching';

type Dict = Record<string, unknown>;
interface Member {
    id?: string;
    name?: string;
    aliases?: string[];
}

const isDict = (value: unknown): value is Dict =>
    Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const fold = (value: unknown): string =>
    String(value ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
const same = (a: unknown, b: unknown): boolean => fold(a) !== '' && fold(a) === fold(b);
const castOf = (story: Dict): Member[] => (Array.isArray(story.cast) ? (story.cast as Member[]) : []);
const PAIR = '->';
/** `cast:Ned Garrity:core_flaw`, or `cast.Ned Garrity.voice_seed` in older stories. */
const LOCK = /^(cast[:.])(.+)([:.][a-z_]+)$/;

/** The fields, wherever they are in the story, that hold the name of a character or a list of them. */
const NAMES_SOMEONE = new Set([
    ...['from', 'to', 'char_a', 'char_b', 'char_id', 'char_name', 'character', 'character_name'],
    ...['characters', 'characters_present', 'characters_in_focus', 'characters_involved', 'pov_character'],
    ...['known_by', 'known_by_characters', 'concealed_from_characters', 'holder', 'initiator', 'speaker']
]);
/** The records whose keys are names, or two of them: `Ned Garrity->Violet Morgan`. */
const KEYED_BY_NAME = new Set(['character_states', 'relationships', 'character_masks']);
/** Other uses of the same words: what is written, and who is in the cast. */
const NOT_A_RECORD = new Set(['cast', 'prose', 'user_edited']);

/** `value`, found under `field`, with a character's name in it changed. */
function renamed(value: unknown, field: string, from: string, to: string): unknown {
    if (typeof value === 'string') return NAMES_SOMEONE.has(field) && same(value, from) ? to : value;
    if (Array.isArray(value)) return value.map((one) => renamed(one, field, from, to));
    if (!isDict(value) || NOT_A_RECORD.has(field)) return value;
    const next = Object.entries(value).map(([key, one]) => [
        KEYED_BY_NAME.has(field)
            ? key
                  .split(PAIR)
                  .map((end) => (same(end, from) ? to : end))
                  .join(PAIR)
            : key,
        renamed(one, key, from, to)
    ]);
    return Object.fromEntries(next);
}

/** The records with one of them, `key`, called `to` where it was called `from`, and also known as `alias`. */
function withName(records: Dict, key: string, field: string, from: string, to: string, alias?: string): Dict {
    const record = records[key];
    if (!isDict(record) || !same(record[field], from)) return records;
    const known = Array.isArray(record.aliases) ? (record.aliases as string[]) : [];
    const aliases = alias && !known.some((one) => same(one, alias)) ? [...known, alias] : null;
    return { ...records, [key]: { ...record, [field]: to, ...(aliases && { aliases }) } };
}

/** The lock keys with a new name in them; `name` returning null drops the lock. */
function mapLocks(locks: unknown, name: (was: string) => string | null): Dict | undefined {
    if (!isDict(locks)) return undefined;
    return Object.fromEntries(
        Object.entries(locks).flatMap(([key, value]) => {
            const found = LOCK.exec(key);
            if (!found) return [[key, value]];
            const next = name(found[2]);
            return next === null ? [] : [[`${found[1]}${next}${found[3]}`, value]];
        })
    );
}

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

/** True when a word that the new name dropped is still somewhere in the story. */
function stillSaid(story: Dict, from: string, to: string): boolean {
    const kept = new Set(wordsOf(to));
    const dropped = wordsOf(from).filter((word) => word.length > 1 && !kept.has(word));
    if (dropped.length === 0) return false;
    return new RegExp(`(?<![\\p{L}\\p{N}])(?:${dropped.join('|')})(?![\\p{L}\\p{N}])`, 'iu').test(
        JSON.stringify(story)
    );
}

/** What a member goes by that nobody else in the cast is called. */
function ownNames(cast: Member[], index: number): string[] {
    const member = cast[index];
    const others = cast.filter((_, i) => i !== index).map((one) => one?.name);
    return [member?.name, member?.id, ...(member?.aliases || [])].filter(
        (name): name is string => Boolean(name) && !others.some((other) => same(other, name))
    );
}

/** The name of another character who already goes by `name`, or undefined. */
export function castNameTaken(story: object, index: number, name: string): string | undefined {
    return castOf(story as Dict).find(
        (one, i) => i !== index && [one?.name, ...(one?.aliases || [])].some((known) => same(known, name))
    )?.name;
}

/** Whether the written scenes use a word of `from` that `to` does not have. */
export const proseStillSays = (story: object, from: string, to: string): boolean =>
    stillSaid({ prose: (story as Dict).prose }, from, to);

/**
 * Gives a character another name everywhere the story files something under it. Texts are left as
 * they are; when one still has the old name, that name stays with the character under "Also called",
 * so that everything that reads the story knows who is meant. Nothing changes when the name is
 * already someone else's.
 */
export function renameCastMember<S extends object>(story: S, index: number, name: string): S {
    const cast = castOf(story as Dict);
    const from = String(cast[index]?.name || '').trim();
    const to = name.trim();
    if (!cast[index] || !to || from === to || castNameTaken(story, index, to)) return story;

    const member: Member = {
        ...cast[index],
        name: to,
        // What they know is filed under their id, which without one is made from their name.
        id: cast[index].id || from || undefined
    };
    const swapped = cast.map((one, i) => (i === index ? member : one));
    if (!from) return { ...story, cast: swapped };

    const next: Dict = { ...(renamed(story, '', from, to) as Dict), cast: swapped };
    const locks = mapLocks((story as Dict).user_edited, (was) => (same(was, from) ? to : was));
    if (locks) next.user_edited = locks;

    const entityId = normalizeEntityId(member.id);
    const nameEntity = (kept: boolean) => {
        const { memory, epistemic_graph: graph } = next;
        const update = (records: Dict, field: string) =>
            withName(records, entityId, field, kept ? to : from, to, kept ? from : undefined);
        if (isDict(memory) && isDict(memory.entities)) {
            next.memory = { ...memory, entities: update(memory.entities, 'canonical_name') };
        }
        if (isDict(graph) && isDict(graph.entities) && !kept) {
            next.epistemic_graph = { ...graph, entities: update(graph.entities, 'name') };
        }
    };
    if (isDict(next.character_states))
        next.character_states = withName(next.character_states, to, 'name', from, to);
    nameEntity(false);

    const others = (member.aliases || []).filter((alias) => !same(alias, to) && !same(alias, from));
    if (stillSaid({ ...next, user_edited: undefined }, from, to)) {
        member.aliases = [...others, from];
        nameEntity(true);
    } else if (member.aliases) {
        member.aliases = others;
    }
    return next as S;
}

/**
 * Takes a character out of the cast, with their state, their relationships, their arc and what they
 * know. Scenes and texts that have them are left as they are.
 */
export function removeCastMember<S extends object>(story: S, index: number): S {
    const cast = castOf(story as Dict);
    const member = cast[index];
    if (!member) return story;
    const { user_edited, character_states, relationships, character_arcs, secret_vault, epistemic_graph } =
        story as Dict;
    const names = ownNames(cast, index);
    const isThem = (value: unknown): boolean => names.some((name) => same(name, value));
    // Two names without a Latin letter can come to the same id: then nobody's beliefs are taken.
    const idOf = (one: Member) => normalizeEntityId(one.id || one.name);
    const entityId = cast.some((one, i) => i !== index && idOf(one) === idOf(member)) ? '' : idOf(member);
    const next: Dict = { ...story, cast: cast.filter((_, i) => i !== index) };

    // Older stories lock by place in the list, and everyone after them moves up one.
    const locks = mapLocks(user_edited, (was) => {
        if (/^\d+$/.test(was))
            return Number(was) === index ? null : String(Number(was) - (Number(was) > index ? 1 : 0));
        return isThem(was) ? null : was;
    });
    if (locks) next.user_edited = locks;
    if (isDict(character_states)) {
        next.character_states = Object.fromEntries(
            Object.entries(character_states).filter(([name]) => !isThem(name))
        );
    }
    if (isDict(relationships)) {
        next.relationships = Object.fromEntries(
            Object.entries(relationships).filter(([pair]) => !pair.split(PAIR).some(isThem))
        );
    }
    if (Array.isArray(character_arcs)) {
        next.character_arcs = (character_arcs as Dict[]).filter(
            (arc) => ![arc?.char_id, arc?.id, arc?.character_name].some(isThem)
        );
    }
    if (Array.isArray(secret_vault)) {
        const without = (list: unknown) => (Array.isArray(list) ? list.filter((one) => !isThem(one)) : list);
        next.secret_vault = (secret_vault as Dict[]).map((secret) => ({
            ...secret,
            ...(secret.known_by_characters !== undefined && {
                known_by_characters: without(secret.known_by_characters)
            }),
            ...(secret.concealed_from_characters !== undefined && {
                concealed_from_characters: without(secret.concealed_from_characters)
            })
        }));
    }
    if (isDict(epistemic_graph)) {
        const { holds_belief_edges, second_order_edges } = epistemic_graph;
        const without = (edges: unknown, ends: string[]) =>
            Array.isArray(edges)
                ? (edges as Dict[]).filter((edge) => !ends.some((end) => edge[end] === entityId))
                : edges;
        next.epistemic_graph = {
            ...epistemic_graph,
            holds_belief_edges: without(holds_belief_edges, ['holder_id']),
            second_order_edges: without(second_order_edges, ['observer_id', 'target_agent_id'])
        };
    }
    return next as S;
}

/** What `removeCastMember` changes, as it is in `story`, to be put back. */
export function castRecordsOf<S extends object>(story: S): Partial<S> {
    const touched = ['cast', 'user_edited', 'character_states', 'relationships', 'character_arcs'];
    return Object.fromEntries(
        [...touched, 'secret_vault', 'epistemic_graph'].map((key) => [key, (story as Dict)[key]])
    ) as Partial<S>;
}

/** How many scenes have the character in them, and how many of those are not written yet. */
export function scenesWithCastMember(story: object, index: number): { planned: number; written: number } {
    const { scenes, prose } = story as { scenes?: unknown; prose?: Dict };
    const names = ownNames(castOf(story as Dict), index);
    const count = { planned: 0, written: 0 };
    Object.entries(isDict(scenes) || Array.isArray(scenes) ? (scenes as Dict) : {}).forEach(
        ([sequence, list]) => {
            if (!Array.isArray(list)) return;
            (list as Dict[]).forEach((scene, at) => {
                const here = [scene?.characters_present, scene?.cast_ids, scene?.pov_character].flat();
                if (!here.some((one) => names.some((name) => same(name, one)))) return;
                count[prose?.[`${sequence}-${at}`] ? 'written' : 'planned'] += 1;
            });
        }
    );
    return count;
}
