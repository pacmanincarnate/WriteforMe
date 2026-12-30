/**
 * @module domain/memory/storyNow
 * What people, places and things are like at this point of the story, in the writer's words. Only
 * what differs from the ordinary is told: an open door and a healthy person are left out.
 */

import { ENTITY_SLOT_SPECS } from '@/config/entityRegistry';
import type { EntityPrimitive, TemporalSlotRecord, TrackedEntity, UnifiedStoryMemory } from '@/types/memory';
import { analyzeMemoryHealth, type MemoryHealthIssue } from './health';
import { migrateLegacyStoryToUnifiedMemory, type LegacyMigratableStory } from './legacyMigration';
import { commitSlotUpdate } from './stateStore';

/** The story's memory, or one built from an older story's fields. Never changes the story. */
export function storyMemoryOf(story: object): UnifiedStoryMemory {
    const { memory } = story as { memory?: UnifiedStoryMemory };
    return memory?.version === 1
        ? memory
        : migrateLegacyStoryToUnifiedMemory({ ...story } as LegacyMigratableStory);
}

/** States whose value says it all: "Locked", "Damaged", "Hostile". */
const SAID_BY_VALUE = new Set([
    'season',
    'macro_alert',
    'access_state',
    'structural_condition',
    'ambient_condition',
    'occupancy_state',
    'passability',
    'condition',
    'custody_state',
    'posture',
    'away_status'
]);

/** Names for the rest, where the stored key does not read well once its underscores are gone. */
const STATE_NAMES: Record<string, string> = {
    charge_or_supply: 'Supply',
    resource_state: 'Resources',
    injury_severity: 'Injury',
    taint_or_curse: 'Curse',
    disguise_or_cover: 'Disguise',
    mount_or_vehicle_status: 'Ride',
    embarrassment_crisis: 'Embarrassment'
};

const inWords = (stored: string): string => stored.replace(/_/g, ' ').trim();
const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** "Locked" or "Supply: low"; '' for the value everything of this kind starts with. */
export function stateInWords(slot: Pick<TemporalSlotRecord, 'slot_key' | 'value'>): string {
    const spec = ENTITY_SLOT_SPECS.find((known) => known.slot_key === slot.slot_key);
    const value = String(slot.value ?? '').trim();
    if (!value || value === spec?.default_value) return '';
    if (SAID_BY_VALUE.has(slot.slot_key) || value === 'dead' || value === 'bruised') return capital(inWords(value));
    const name = STATE_NAMES[slot.slot_key] || capital(inWords(slot.slot_key.replace(/_(state|status|level)$/, '')));
    return `${name}: ${inWords(value)}`;
}

/** "Carried by Jo", "Hidden at the mill"; only what is with someone or somewhere has a holder. */
function withHolder(words: string, thing: TrackedEntity | undefined, memory: UnifiedStoryMemory): string {
    const holder = thing?.attached_to ? memory.entities[thing.attached_to] : undefined;
    if (!holder) return words;
    const isAtPlace = holder.primitive === 'place';
    const holds = isAtPlace ? /^(Hidden|Stored|Dropped)$/ : /^(Carried|Hidden|Confiscated)$/;
    return holds.test(words) ? `${words} ${isAtPlace ? 'at' : 'by'} ${holder.canonical_name}` : words;
}

export interface NowItem {
    id: string;
    /** '' for the world, whose group says it. */
    name: string;
    /** "Building"; '' for a person, whose group says it. */
    kind: string;
    alsoCalled: string[];
    states: string[];
}

export interface NowGroup {
    title: string;
    items: NowItem[];
}

export interface NowFix {
    id: string;
    text: string;
    action: string;
    apply: (memory: UnifiedStoryMemory) => void;
}

export interface StoryNow {
    groups: NowGroup[];
    /** Places where the notes disagree with themselves, each with the one change that settles it. */
    fixes: NowFix[];
    /** Everything else the health check found, for whoever looks after the notes. */
    notes: string[];
}

const GROUPS: ReadonlyArray<readonly [EntityPrimitive, string]> = [
    ['world', 'World'],
    ['character_ref', 'People'],
    ['place', 'Places'],
    ['connector', 'Doors and roads'],
    ['object', 'Things'],
    ['group', 'Groups']
];

function fixFor(issue: MemoryHealthIssue): NowFix | null {
    const { entityId, suggestedParentId } = issue;
    if (issue.kind === 'orphan_place' && entityId && suggestedParentId) {
        return {
            id: `${issue.kind}-${entityId}`,
            text: issue.message,
            action: 'Put it inside',
            apply: (memory) => {
                const place = memory.entities[entityId];
                if (place) place.parent_place_id = suggestedParentId;
            }
        };
    }
    if (issue.kind === 'custody_slot_mismatch' && entityId) {
        return {
            id: `${issue.kind}-${entityId}`,
            text: issue.message,
            action: 'Mark as stored',
            apply: (memory) => {
                const day = memory.world_clock?.story_day;
                commitSlotUpdate(
                    memory,
                    { entity_id: entityId, slot_key: 'custody_state', value: 'stored' },
                    memory.world_clock?.last_coord || '0.0',
                    Number.isFinite(day) ? day : 0
                );
            }
        };
    }
    return null;
}

export function buildStoryNow(memory: UnifiedStoryMemory): StoryNow {
    const today = memory.world_clock?.story_day ?? 0;
    const states = new Map<string, string[]>();
    for (const slot of memory.state_slots) {
        if (slot.valid_until_coord !== null || slot.hidden_from_context) continue;
        // Darkness ends with the day: a state that has run out no longer reaches the scenes either.
        if (typeof slot.expires_at_day === 'number' && slot.expires_at_day <= today) continue;
        const words = withHolder(stateInWords(slot), memory.entities[slot.entity_id], memory);
        if (words) states.set(slot.entity_id, [...(states.get(slot.entity_id) || []), words]);
    }
    const toItem = (entity: TrackedEntity): NowItem => ({
        id: entity.id,
        name: entity.primitive === 'world' ? '' : entity.canonical_name,
        kind: ['character_ref', 'world'].includes(entity.primitive) ? '' : capital(inWords(entity.subtype || '')),
        alsoCalled: entity.aliases || [],
        states: states.get(entity.id) || []
    });
    // The cast has its own page, and the world is always there: both are listed only for a change.
    const isTold = (entity: TrackedEntity, item: NowItem) =>
        item.states.length > 0 || !['character_ref', 'world'].includes(entity.primitive);

    const live = Object.values(memory.entities).filter((entity) => entity && !entity.merged_into_id);
    const groups = GROUPS.map(([primitive, title]) => ({
        title,
        items: live
            .filter((entity) => entity.primitive === primitive)
            .map((entity) => [entity, toItem(entity)] as const)
            .filter(([entity, item]) => isTold(entity, item))
            .map(([, item]) => item)
    })).filter((group) => group.items.length > 0);

    const fixes: NowFix[] = [];
    const notes: string[] = [];
    for (const issue of analyzeMemoryHealth(memory).issues) {
        const fix = fixFor(issue);
        if (fix) fixes.push(fix);
        else notes.push(issue.message);
    }
    return { groups, fixes, notes };
}
