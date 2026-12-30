/**
 * @module domain/cast/characterInStory
 * What the story holds about one character by now: how they are, where their arc goes and what they
 * think of the others. Each is kept with the story and not with the character, under a name or an id.
 */

import { STATE_LABELS } from '@/config/storyFieldLabels';

interface Named {
    id?: string;
    name?: string;
    aliases?: string[];
}

export interface CharacterInStory {
    /** How they are after the last scene they were in. */
    state: Array<{ label: string; text: string }>;
    /** The number of that scene, e.g. "3.2". */
    stateScene: string;
    arc: string;
    /** How they see the others. */
    ties: Array<{ name: string; text: string; trust: string }>;
}

const STATE_FIELDS = ['location', 'emotional_state', 'physical_state', 'unresolved_tension'] as const;

const text = (value: unknown): string =>
    typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

export function characterInStory(
    character: Named,
    story: Record<string, unknown> | null | undefined
): CharacterInStory {
    const names = new Set(
        [character.name, character.id, ...(character.aliases || [])]
            .map((name) => text(name).toLowerCase())
            .filter(Boolean)
    );
    const isThem = (value: unknown) => names.has(text(value).toLowerCase());

    const state = record(Object.entries(record(story?.character_states)).find(([name]) => isThem(name))?.[1]);
    const arcs = Array.isArray(story?.character_arcs) ? story.character_arcs.map(record) : [];
    const arc = arcs.find((one) => [one.char_id, one.id, one.character_name].some(isThem)) || {};

    return {
        state: STATE_FIELDS.map((field) => ({ label: STATE_LABELS[field], text: text(state[field]) })).filter(
            (fact) => fact.text
        ),
        stateScene: /\d+\.\d+/.exec(text(state.last_updated_scene))?.[0] || '',
        arc: text(arc.description),
        ties: Object.entries(record(story?.relationships)).flatMap(([pair, value]) => {
            const [from, to] = pair.split('->').map((end) => end.trim());
            const tie = record(value);
            const seen = text(tie.current) || text(tie.initial_feeling) || text(tie.dynamic);
            return to && isThem(from) && seen ? [{ name: to, text: seen, trust: text(tie.trust_level) }] : [];
        })
    };
}
