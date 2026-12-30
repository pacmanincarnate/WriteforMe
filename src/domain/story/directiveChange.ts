/**
 * @module domain/story/directiveChange
 * One step of a requested change as the author reads it: what it does, what stands there now
 * and what will stand there afterwards, in full, and what is lost with it.
 */

import { cleanCharacterNames } from '@/domain/continuity/characterNames';
import { resolveEntityId } from '@/domain/continuity/castMemberMatching';
import type { EpistemicBeliefEdge, EpistemicProposition } from '@/domain/continuity/epistemicGraphTypes';
import type { CastMember, Story } from '@/types';
import { countWords } from '@/utils/text';
import { DIRECTIVE_ACTION_META, type DirectiveActionInput } from './directiveActionCatalog';
import { DIRECTIVE_FIELDS, directiveFieldsFor, type DirectiveField } from './directiveFields';
import { resolveCharacter } from './entities';
import { actHeading, sequenceHeading } from './partTitles';
import { parseValueShiftInput } from './sceneLegacyFormat';

export type ChangeStory = Partial<Story> & Record<string, unknown>;
type Rec = Record<string, unknown>;

export interface DirectiveChangeRow {
    /** Unique within the change. */
    id: string;
    field: DirectiveField;
    /** Empty when nothing stood there. */
    before: string;
    /** Empty when it is taken out. */
    after: string;
}

const rec = (value: unknown): Rec =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : {};
const list = (value: unknown): Rec[] => (Array.isArray(value) ? (value as Rec[]) : []);
const str = (value: unknown): string => String(value ?? '').trim();
const lower = (value: unknown): string => str(value).toLowerCase();
const index = (value: unknown): number => parseInt(String(value ?? 0), 10) || 0;

const actIdxOf = (action: DirectiveActionInput): number => index(action.target_act_idx);
const seqIdxOf = (action: DirectiveActionInput): number =>
    index(action.target_sequence_idx ?? action.target_seq_idx);
const sceneIdxOf = (action: DirectiveActionInput): number => index(action.target_scene_idx);

const castOf = (story: ChangeStory): CastMember[] => (Array.isArray(story.cast) ? story.cast : []);
const scenesOf = (story: ChangeStory, seqIdx: number): Rec[] => list(rec(story.scenes)[String(seqIdx)]);

const writtenWords = (story: ChangeStory, seqIdx: number, sceneIdx: number): number => {
    const entry = rec(story.prose)[`${seqIdx}-${sceneIdx}`];
    return countWords(typeof entry === 'string' ? entry : str(rec(entry).final));
};

const characterName = (story: ChangeStory, ...given: unknown[]): string => {
    const named = given.map(str).find(Boolean) || '';
    return str(resolveCharacter(named, castOf(story))?.name) || named || 'a character';
};

/** Who feels something, and about whom. Empty where the change does not say. */
function relationshipNames(action: DirectiveActionInput, story: ChangeStory): [string, string] {
    const d = rec(action.details);
    const given = d.relationship_key ? str(d.relationship_key).split('->') : [d.from_name, d.to_name];
    const [from = '', to = ''] = given.map((name) => (str(name) ? characterName(story, name) : ''));
    return [from, to];
}

/** Where a note for later is kept: with its sequence, its act, or in the Author's Note. */
export function mandatePlace(action: DirectiveActionInput, story: ChangeStory): 'sequence' | 'act' | 'story' {
    const wanted = lower(rec(action.details).target_scope) || 'auto';
    if ((wanted === 'sequence' || wanted === 'auto') && list(story.sequences)[seqIdxOf(action)]) return 'sequence';
    if ((wanted === 'act' || wanted === 'auto') && list(story.acts)[actIdxOf(action)]) return 'act';
    return 'story';
}

const byNameOrId = (items: Rec[], id: unknown, name: unknown, nameKey: string): Rec | undefined =>
    items.find((item) => (str(id) && lower(item.id) === lower(id)) || (str(name) && lower(item[nameKey]) === lower(name)));

function currentBelief(action: DirectiveActionInput, story: ChangeStory): Rec {
    const d = rec(action.details);
    const graph = rec(story.epistemic_graph);
    const holder = resolveEntityId(d.holder_id || action.target_character_id || 'meta_reader', castOf(story));
    const edges = (Array.isArray(graph.holds_belief_edges) ? graph.holds_belief_edges : []) as EpistemicBeliefEdge[];
    const edge = edges.find(
        (e) => e.holder_id === holder && e.proposition_id === str(d.proposition_id) && !e.invalidated_at_scene
    );
    return edge ? { stance: edge.stance, confidence: edge.confidence } : {};
}

/** What the change is about, as it stands in the story now, keyed like the change's `details`. */
export function directiveCurrentValues(action: DirectiveActionInput, story: ChangeStory): Rec {
    const d = rec(action.details);
    switch (action.action_type) {
        case 'MODIFY_STORY_METADATA':
            return { ...rec(story.style), ...story };
        case 'MODIFY_CHARACTER': {
            const found =
                castOf(story).find((c) => str(c.id) && c.id === action.target_character_id) ||
                castOf(story).find((c) => lower(c.name) === lower(d.name));
            return found
                ? { ...found, deep_profile: rec(found.details).deep_profile, target_character_id: found.id }
                : {};
        }
        case 'MODIFY_RELATIONSHIP': {
            const key = relationshipNames(action, story).join('->').toLowerCase();
            const all = rec(story.relationships);
            const found = Object.keys(all).find((k) => k.split('->').map(lower).join('->') === key);
            const [from, to] = relationshipNames(action, story);
            return { ...(found ? rec(all[found]) : {}), from_name: from, to_name: to };
        }
        case 'MODIFY_CHARACTER_ARC': {
            const names = [d.char_id || d.name || action.target_character_id]
                .flatMap((given) => {
                    const member = resolveCharacter(given, castOf(story));
                    return [given, member?.name, member?.id];
                })
                .map(lower)
                .filter(Boolean);
            return rec(list(story.character_arcs).find((arc) => names.includes(lower(arc.char_id))));
        }
        case 'ADD_THREAD':
        case 'MODIFY_THREAD':
        case 'DELETE_THREAD':
            return rec(byNameOrId(list(story.threads), d.thread_id || d.id, d.name, 'name'));
        case 'ADD_SECRET':
        case 'MODIFY_SECRET': {
            const found = rec(byNameOrId(list(story.secret_vault), d.secret_id || d.id, d.title, 'title'));
            return {
                ...found,
                public_cover_story: found.public_cover_story || rec(found.cover_story).public_belief,
                known_by: found.known_by || found.known_by_characters,
                concealed_from: found.concealed_from || found.concealed_from_characters
            };
        }
        case 'ADD_LORE':
        case 'MODIFY_LORE': {
            const entry = list(rec(story.memory).canon_entries).find(
                (e) => e.status === 'active' && lower(e.topic) === lower(d.topic)
            );
            const older = list(story.lore).find((e) => lower(e.topic) === lower(d.topic));
            return { detail: entry?.statement ?? older?.detail };
        }
        case 'MODIFY_EPISTEMIC_BELIEF':
            return currentBelief(action, story);
        case 'MODIFY_ACT': {
            const act = rec(list(story.acts)[actIdxOf(action)]);
            return {
                ...act,
                act_mandate: act.act_mandate || act.description,
                point_of_no_return: rec(act.act_end_handoff).point_of_no_return
            };
        }
        case 'MODIFY_SEQUENCE': {
            const seq = rec(list(story.sequences)[seqIdxOf(action)]);
            return {
                ...seq,
                description: seq.description || seq.summary,
                dramatic_question: seq.dramatic_question || seq.tactical_question
            };
        }
        case 'MODIFY_SCENE': {
            const scene = rec(scenesOf(story, seqIdxOf(action))[sceneIdxOf(action)]);
            return { ...scene, objective: scene.objective || scene.goal };
        }
        default:
            return {};
    }
}

/** A field's value as the author reads it: names as a list, a choice by its name, a shift as an arrow. */
export function directiveValueText(field: DirectiveField, value: unknown): string {
    if (field.kind === 'names') return cleanCharacterNames(value).join(', ');
    if (field.key === 'value_shift') {
        const { start_state: from, end_state: to } = parseValueShiftInput(value);
        return from && to ? `${from} ➔ ${to}` : from || to || '';
    }
    if (field.kind === 'choice') {
        const raw = str(value);
        return field.options?.find(([id]) => lower(id) === lower(raw))?.[1] || raw;
    }
    if (field.kind === 'lens') {
        return str(value).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
    }
    if (Array.isArray(value)) {
        const items = value.map((item) => (typeof item === 'object' ? JSON.stringify(item) : str(item))).filter(Boolean);
        return items.join(items.some((item) => item.length > 60) ? '\n' : ', ');
    }
    return typeof value === 'object' && value !== null ? JSON.stringify(value) : str(value);
}

const sceneName = (scene: Rec, seqIdx: number, sceneIdx: number): string => {
    if (scene.isPlannedNew) return str(scene.title) || 'being added';
    const number = str(scene.number) || `${seqIdx + 1}.${sceneIdx + 1}`;
    return str(scene.title) ? `${number} · ${str(scene.title)}` : number;
};
const actName = (story: ChangeStory, idx: number): string => {
    const act = rec(list(story.acts)[idx]);
    return actHeading(str(act.number) || idx + 1, act.title);
};
const sequenceName = (story: ChangeStory, idx: number): string => {
    const seq = rec(list(story.sequences)[idx]);
    if (seq.isPlannedNew) return str(seq.title) || 'the sequence being added';
    return sequenceHeading(str(seq.number) || idx + 1, seq.title);
};

/** "After scene 1.2 · The Book", counted in `scenes` as they are without the moved one. */
function scenePlace(scenes: Rec[], at: number, seqIdx: number): string {
    const before = scenes[at - 1];
    return before ? `After scene ${sceneName(before, seqIdx, at - 1)}` : 'First in the sequence';
}

function placeRow(action: DirectiveActionInput, story: ChangeStory): Omit<DirectiveChangeRow, 'field' | 'id'> | null {
    const d = rec(action.details);
    const seqIdx = seqIdxOf(action);
    if (action.action_type === 'MOVE_SCENE') {
        const scenes = scenesOf(story, seqIdx);
        const from = sceneIdxOf(action);
        const to = str(d.to_idx) === '' ? from : index(d.to_idx);
        if (to === from) return null;
        const others = scenes.filter((_scene, idx) => idx !== from);
        return { before: scenePlace(scenes, from, seqIdx), after: scenePlace(others, to, seqIdx) };
    }
    const isEmpty = str(d.insert_at_idx) === '';
    if (action.action_type === 'ADD_SCENE') {
        const scenes = scenesOf(story, seqIdx);
        const at = isEmpty ? scenes.length : Math.max(0, Math.min(scenes.length, index(d.insert_at_idx)));
        return {
            before: '',
            after: scenes.length ? scenePlace(scenes, at, seqIdx) : `In ${sequenceName(story, seqIdx)}`
        };
    }
    const at = index(d.insert_at_idx);
    return {
        before: '',
        after: isEmpty
            ? `Last in ${actName(story, actIdxOf(action))}`
            : at > 0
              ? `After ${sequenceName(story, at - 1)}`
              : `Before ${sequenceName(story, 0)}`
    };
}

function editRows(action: DirectiveActionInput): Array<{ before: string; after: string }> {
    const d = rec(action.details);
    // With instructions the edit is worked out from them when the change is made, not from the pair.
    if (action.action_type === 'SURGICAL_PATCH_PROSE' && str(d.instructions)) return [];
    const pairs = [{ find: d.find_text, replace: d.replace_text }, ...list(d.line_edits)];
    return pairs
        .filter((pair) => str(pair.find))
        .map((pair) => ({ before: str(pair.find), after: str(pair.replace) }));
}

/** The text a note for later adds. */
const mandateText = (action: DirectiveActionInput): string => {
    const d = rec(action.details);
    return str(d.mandate_text) || str(d.instructions) || str(d.description) || str(action.description);
};

/** Everything the change alters, before and after, in full. Fields it leaves alone are not listed. */
export function directiveChangeRows(action: DirectiveActionInput, story: ChangeStory): DirectiveChangeRow[] {
    const d = rec(action.details);
    const now = directiveCurrentValues(action, story);
    const rows: DirectiveChangeRow[] = [];
    for (const field of directiveFieldsFor(action.action_type)) {
        if (field.kind === 'edits') {
            editRows(action).forEach((edit, at) => rows.push({ id: `${field.key}-${at}`, field, ...edit }));
            continue;
        }
        if (field.kind === 'place') {
            const place = placeRow(action, story);
            if (place) rows.push({ id: field.key, field, ...place });
            continue;
        }
        if (field.key === 'mandate_text') {
            if (mandateText(action)) rows.push({ id: field.key, field, before: '', after: mandateText(action) });
            continue;
        }
        if (field.isTarget || d[field.key] === undefined) continue;
        if (field.key === 'proposition_id') {
            const claims = rec(rec(story.epistemic_graph).propositions) as Record<string, EpistemicProposition>;
            const claim = str(claims[str(d.proposition_id)]?.claim_text) || str(d.claim_text) || str(d.proposition_id);
            rows.push({ id: field.key, field, before: '', after: claim });
            continue;
        }
        const after = directiveValueText(field, d[field.key]);
        const before = directiveValueText(field, now[field.key]);
        if (after === before || (!after && field.keepsWhenEmpty)) continue;
        rows.push({ id: field.key, field, before, after });
    }
    return rows;
}

/** What the change does and to what: "Change scene 1.3 · The Book". */
export function directiveChangeTitle(action: DirectiveActionInput, story: ChangeStory): string {
    const d = rec(action.details);
    const seqIdx = seqIdxOf(action);
    const scene = rec(scenesOf(story, seqIdx)[sceneIdxOf(action)]);
    const sceneText = `scene ${sceneName(scene, seqIdx, sceneIdxOf(action))}`;
    const named = (verb: string, name: unknown): string => (str(name) ? `${verb} · ${str(name)}` : verb);
    const person = (): string => characterName(story, d.char_id, d.name, action.target_character_id);
    const found = directiveCurrentValues(action, story);
    switch (action.action_type) {
        case 'MODIFY_STORY_METADATA':
            return 'Change the story';
        case 'ADD_CHARACTER':
            return named('Add a character', d.name);
        case 'MODIFY_CHARACTER':
            return `Change ${characterName(story, action.target_character_id, d.name)}`;
        case 'DELETE_CHARACTER':
            return `Remove ${characterName(story, action.target_character_id, d.name)} from the cast`;
        case 'MODIFY_CHARACTER_ARC':
            return `Change the arc of ${person()}`;
        case 'MODIFY_RELATIONSHIP': {
            const [from, to] = relationshipNames(action, story);
            return `Change how ${from || 'a character'} sees ${to || 'another'}`;
        }
        case 'ADD_THREAD':
            return named('Add a thread', d.name);
        case 'MODIFY_THREAD':
            return named('Change a thread', found.name || d.name);
        case 'DELETE_THREAD':
            return named('Remove a thread', found.name || d.name);
        case 'ADD_SECRET':
            return named('Add a secret', d.title);
        case 'MODIFY_SECRET':
            return named('Change a secret', found.title || d.title);
        case 'ADD_LORE':
            return named('Add to the world', d.topic);
        case 'MODIFY_LORE':
            return named('Change the world', d.topic);
        case 'ADD_CONTINUITY_FACT':
            return named('Remember a fact', d.key);
        case 'ADD_PROPOSITION':
            return 'Add something people can know';
        case 'MODIFY_EPISTEMIC_BELIEF':
            return `Change what ${lower(d.holder_id) === 'meta_reader' ? 'the reader' : characterName(story, d.holder_id, action.target_character_id)} knows`;
        case 'PERSIST_FUTURE_MANDATE': {
            const place = mandatePlace(action, story);
            if (place === 'story') return "Add to the Author's Note";
            return `Add a note to ${place === 'act' ? actName(story, actIdxOf(action)) : sequenceName(story, seqIdx)}`;
        }
        case 'MODIFY_ACT':
            return `Change ${actName(story, actIdxOf(action))}`;
        case 'MODIFY_SEQUENCE':
            return `Change ${sequenceName(story, seqIdx)}`;
        case 'ADD_SEQUENCE':
            return named('Add a sequence', d.title);
        case 'DELETE_SEQUENCE':
            return `Remove ${sequenceName(story, seqIdx)}`;
        case 'MODIFY_SCENE':
            return `Change ${sceneText}`;
        case 'ADD_SCENE':
            return named('Add a scene', d.title);
        case 'DELETE_SCENE':
            return `Remove ${sceneText}`;
        case 'MOVE_SCENE':
            return `Move ${sceneText}`;
        case 'SURGICAL_PATCH_PROSE':
        case 'LINE_EDIT_PROSE':
            return `Edit the text of ${sceneText}`;
        case 'REWRITE_PROSE':
            return `${writtenWords(story, seqIdx, sceneIdxOf(action)) ? 'Rewrite' : 'Write'} ${sceneText}`;
        default:
            return 'Change';
    }
}

/** What goes with a removal or a rewrite, or '' when nothing written is lost. */
export function directiveChangeLoss(action: DirectiveActionInput, story: ChangeStory): string {
    const seqIdx = seqIdxOf(action);
    const words = (count: number): string => `${count.toLocaleString('en-US')} written words`;
    if (action.action_type === 'DELETE_SCENE' || action.action_type === 'REWRITE_PROSE') {
        const count = writtenWords(story, seqIdx, sceneIdxOf(action));
        if (!count) return '';
        return action.action_type === 'DELETE_SCENE' ? `Its ${words(count)} go too.` : `Replaces ${words(count)}.`;
    }
    if (action.action_type === 'DELETE_SEQUENCE') {
        const scenes = scenesOf(story, seqIdx);
        if (!scenes.length) return '';
        const count = scenes.reduce((sum, _scene, idx) => sum + writtenWords(story, seqIdx, idx), 0);
        const sceneCount = scenes.length === 1 ? 'Its scene goes too' : `Its ${scenes.length} scenes go too`;
        return count ? `${sceneCount}, with ${words(count)}.` : `${sceneCount}.`;
    }
    return '';
}

/** True when the change would leave the story as it is, such as one that is not filled in yet. */
export function isDirectiveChangeEmpty(action: DirectiveActionInput, story: ChangeStory): boolean {
    const type = action.action_type || '';
    // These act without a field: a removal, a rewrite, or a scene or sequence to fill in later.
    if (/^DELETE_|^REWRITE_PROSE$|^ADD_SCENE$|^ADD_SEQUENCE$/.test(type)) return false;
    if (type === 'SURGICAL_PATCH_PROSE' && str(action.description)) return false;
    return directiveChangeRows(action, story).length === 0;
}

const FIELD_NAMES: Record<string, string> = Object.fromEntries(
    Object.values(DIRECTIVE_FIELDS)
        .flat()
        .filter((field) => field.key.includes('_'))
        .map((field) => [field.key, field.label])
);

/** The planner's own words with its code names put into the author's: the `scene_events` is “What happens”. */
export function plainPlanText(value: unknown): string {
    return str(value).replace(/(\bthe )?`?\b([A-Za-z]+(?:_[A-Za-z]+)+)\b`?/gi, (whole, the = '', code: string) => {
        const action = DIRECTIVE_ACTION_META[code];
        if (action) return the + action.label.toLowerCase();
        const field = FIELD_NAMES[code.toLowerCase()];
        if (field) return `“${field}”`;
        return whole.includes('`') ? the + code.replace(/_/g, ' ').toLowerCase() : whole;
    });
}
