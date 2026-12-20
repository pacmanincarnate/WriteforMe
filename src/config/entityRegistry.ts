/**
 * @module config/entityRegistry
 * Genre-tagged canonical entity subtypes, temporal state slot definitions,
 * TTL decay rules, transition clock patterns, and memory system budgets.
 */

import type { EntityPrimitive } from '@/types/memory';

export interface EntitySubtypeSpec {
    primitive: EntityPrimitive;
    subtype: string;
    label: string;
    genres?: readonly string[];
}

export interface SlotSpec {
    slot_key: string;
    primitives: readonly EntityPrimitive[];
    subtypes?: readonly string[];
    allowed_values: readonly string[];
    default_value: string;
    ttl_days: number | null;
    tiered_ttl_days?: Readonly<Record<string, number | null>>;
    time_immune_values?: readonly string[];
    expires_on_break: boolean;
    mechanic: 'enum' | 'custody' | 'status';
    genres?: readonly string[];
    description?: string;
}

export interface TransitionClockRule {
    id: string;
    pattern: RegExp;
    dayDelta: number | 'match_multiplier';
    multiplier?: number;
    isContinuous: boolean;
    timelineMode: 'linear' | 'flashback' | 'parallel';
}

export const ENTITY_ID_PREFIX: Readonly<Record<EntityPrimitive, string>> = {
    world: 'world_',
    place: 'place_',
    connector: 'conn_',
    object: 'obj_',
    group: 'group_',
    character_ref: 'char_'
};

export const WORLD_SINGLETON_ID = 'world_main';

export const MEMORY_LIMITS = {
    maxEntityCreationsPerScene: 4,
    maxEmergentCanonPerScene: 3,
    maxHandoffBullets: 5,
    maxFactRequestsPerScene: 4,
    maxRequestedHitsPerRequest: 2,
    maxFallbackSweepHits: 4,
    maxCanonPerSetting: 6,
    maxPreDraftStateChars: 3600,
    maxPreDraftLoreChars: 4200,
    maxExistingCanonForExtractor: 16,
    maxKnownEntitiesForExtractor: 24,
    minDenseScoreTargeted: 0.68,
    minDenseScoreFallback: 0.74,
    nearMissDenseFloor: 0.48,
    minBm25ScoreTargeted: 1.8,
    minBm25ScoreFallback: 2.6,
    rrfK: 60,
    canonDuplicateCosine: 0.96,
    canonCollisionCosineLow: 0.80,
    canonCollisionCosineHigh: 0.95
} as const;

export const ENTITY_SUBTYPES: readonly EntitySubtypeSpec[] = [
    { primitive: 'world', subtype: 'global', label: 'World' },
    { primitive: 'place', subtype: 'region', label: 'Region' },
    { primitive: 'place', subtype: 'settlement', label: 'City / Town / District' },
    { primitive: 'place', subtype: 'building', label: 'Building / Structure' },
    { primitive: 'place', subtype: 'room', label: 'Room / Interior' },
    { primitive: 'place', subtype: 'site', label: 'Landmark / Outdoor Site' },
    { primitive: 'place', subtype: 'vessel', label: 'Ship / Vehicle / Craft' },
    { primitive: 'place', subtype: 'realm', label: 'Plane / Realm / Pocket Domain', genres: ['fantasy', 'scifi', 'horror'] },
    { primitive: 'connector', subtype: 'door', label: 'Door / Gate / Hatch' },
    { primitive: 'connector', subtype: 'route', label: 'Road / Corridor / Bridge / Trail' },
    { primitive: 'connector', subtype: 'transit', label: 'Transit Line / Elevator / Crossing' },
    { primitive: 'connector', subtype: 'portal', label: 'Portal / Jump Gate / Rift', genres: ['fantasy', 'scifi'] },
    { primitive: 'object', subtype: 'document', label: 'Document / Letter / Ledger / Evidence' },
    { primitive: 'object', subtype: 'key_item', label: 'Key / Credential / Badge / Token' },
    { primitive: 'object', subtype: 'weapon', label: 'Weapon / Armament' },
    { primitive: 'object', subtype: 'tool', label: 'Tool / Device / Instrument' },
    { primitive: 'object', subtype: 'container', label: 'Bag / Safe / Chest / Box' },
    { primitive: 'object', subtype: 'artifact', label: 'Relic / Artifact / Focus', genres: ['fantasy', 'scifi', 'horror', 'mystery'] },
    { primitive: 'group', subtype: 'faction', label: 'Faction / Organization / Syndicate' },
    { primitive: 'group', subtype: 'institution', label: 'Agency / Guild / Court / Company' },
    { primitive: 'group', subtype: 'family', label: 'Family / Household / Lineage' },
    { primitive: 'group', subtype: 'crew', label: 'Crew / Squad / Task Force' },
    { primitive: 'character_ref', subtype: 'cast', label: 'Cast Member Reference' }
];

export const ENTITY_SLOT_SPECS: readonly SlotSpec[] = [
    // World singleton
    {
        slot_key: 'season',
        primitives: ['world'],
        allowed_values: ['spring', 'summer', 'autumn', 'winter', 'unspecified'],
        default_value: 'unspecified',
        ttl_days: null,
        expires_on_break: false,
        mechanic: 'enum'
    },
    {
        slot_key: 'macro_alert',
        primitives: ['world'],
        allowed_values: ['normal', 'curfew', 'lockdown', 'evacuation', 'martial_law', 'crisis'],
        default_value: 'normal',
        ttl_days: 7,
        time_immune_values: ['martial_law'],
        expires_on_break: false,
        mechanic: 'status'
    },
    // Places
    {
        slot_key: 'access_state',
        primitives: ['place'],
        allowed_values: ['open', 'restricted', 'locked', 'sealed', 'quarantined', 'guarded'],
        default_value: 'open',
        ttl_days: 3,
        time_immune_values: ['sealed'],
        expires_on_break: false,
        mechanic: 'enum'
    },
    {
        slot_key: 'structural_condition',
        primitives: ['place'],
        allowed_values: ['intact', 'damaged', 'flooded', 'burned', 'collapsed', 'ruined'],
        default_value: 'intact',
        ttl_days: 14,
        time_immune_values: ['burned', 'collapsed', 'ruined'],
        expires_on_break: false,
        mechanic: 'enum'
    },
    {
        slot_key: 'ambient_condition',
        primitives: ['place'],
        allowed_values: ['normal', 'dark', 'stormy', 'smoky', 'noisy', 'cold', 'power_out'],
        default_value: 'normal',
        ttl_days: 1,
        expires_on_break: true,
        mechanic: 'enum'
    },
    {
        slot_key: 'occupancy_state',
        primitives: ['place'],
        allowed_values: ['normal', 'empty', 'crowded', 'occupied_hostile', 'abandoned'],
        default_value: 'normal',
        ttl_days: 2,
        time_immune_values: ['abandoned'],
        expires_on_break: false,
        mechanic: 'enum'
    },
    // Connectors
    {
        slot_key: 'passability',
        primitives: ['connector'],
        allowed_values: ['open', 'obstructed', 'guarded', 'closed', 'impassable', 'destroyed'],
        default_value: 'open',
        ttl_days: 3,
        time_immune_values: ['destroyed', 'impassable'],
        expires_on_break: false,
        mechanic: 'enum'
    },
    {
        slot_key: 'lock_state',
        primitives: ['connector'],
        allowed_values: ['unlocked', 'locked', 'barricaded', 'jammed', 'broken_open'],
        default_value: 'unlocked',
        ttl_days: 2,
        time_immune_values: ['broken_open'],
        expires_on_break: false,
        mechanic: 'enum'
    },
    // Objects
    {
        slot_key: 'condition',
        primitives: ['object'],
        allowed_values: ['intact', 'damaged', 'disabled', 'wet', 'opened', 'destroyed', 'missing'],
        default_value: 'intact',
        ttl_days: null,
        time_immune_values: ['destroyed', 'missing'],
        expires_on_break: false,
        mechanic: 'enum'
    },
    {
        slot_key: 'custody_state',
        primitives: ['object'],
        allowed_values: ['adequate', 'carried', 'hidden', 'stored', 'confiscated', 'dropped', 'lost'],
        default_value: 'adequate',
        ttl_days: null,
        time_immune_values: ['confiscated', 'hidden', 'lost'],
        expires_on_break: false,
        mechanic: 'custody'
    },
    {
        slot_key: 'charge_or_supply',
        primitives: ['object'],
        allowed_values: ['adequate', 'low', 'depleted', 'unloaded', 'empty', 'recharging'],
        default_value: 'adequate',
        ttl_days: 2,
        time_immune_values: ['depleted', 'empty'],
        expires_on_break: false,
        mechanic: 'enum'
    },
    // Groups
    {
        slot_key: 'posture',
        primitives: ['group'],
        allowed_values: ['neutral', 'allied', 'cooperative', 'wary', 'hostile', 'hunting', 'disbanded'],
        default_value: 'neutral',
        ttl_days: null,
        time_immune_values: ['disbanded'],
        expires_on_break: false,
        mechanic: 'status'
    },
    {
        slot_key: 'alert_level',
        primitives: ['group'],
        allowed_values: ['routine', 'heightened', 'searching', 'lockdown', 'compromised'],
        default_value: 'routine',
        ttl_days: 3,
        expires_on_break: false,
        mechanic: 'status'
    },
    {
        slot_key: 'resource_state',
        primitives: ['group'],
        allowed_values: ['adequate', 'strained', 'depleted', 'frozen', 'flush'],
        default_value: 'adequate',
        ttl_days: 14,
        expires_on_break: false,
        mechanic: 'status'
    },
    // Character exceptions
    {
        slot_key: 'injury_severity',
        primitives: ['character_ref'],
        allowed_values: ['healthy', 'bruised', 'minor', 'moderate', 'severe', 'critical', 'permanent_disability', 'dead'],
        default_value: 'healthy',
        ttl_days: 7,
        tiered_ttl_days: {
            healthy: null,
            bruised: 3,
            minor: 4,
            moderate: 10,
            severe: 28,
            critical: 60,
            permanent_disability: null,
            dead: null
        },
        time_immune_values: ['permanent_disability', 'dead'],
        expires_on_break: false,
        mechanic: 'status'
    },
    {
        slot_key: 'away_status',
        primitives: ['character_ref'],
        allowed_values: ['present_normally', 'missing', 'detained', 'unconscious', 'traveling', 'dead', 'fled'],
        default_value: 'present_normally',
        ttl_days: null,
        time_immune_values: ['dead', 'detained', 'missing'],
        expires_on_break: false,
        mechanic: 'status'
    },
    // Genre extensions: fantasy
    {
        slot_key: 'ward_state',
        primitives: ['place', 'connector'],
        allowed_values: ['none', 'active', 'weakened', 'breached', 'collapsed'],
        default_value: 'none',
        ttl_days: 7,
        time_immune_values: ['breached', 'collapsed'],
        expires_on_break: false,
        mechanic: 'enum',
        genres: ['fantasy', 'urban fantasy', 'paranormal', 'horror']
    },
    {
        slot_key: 'mana_saturation',
        primitives: ['place', 'object'],
        allowed_values: ['normal', 'depleted', 'surging', 'corrupted', 'sealed'],
        default_value: 'normal',
        ttl_days: 3,
        time_immune_values: ['corrupted'],
        expires_on_break: false,
        mechanic: 'enum',
        genres: ['fantasy', 'urban fantasy', 'litrpg']
    },
    // Genre extensions: scifi
    {
        slot_key: 'hull_integrity',
        primitives: ['place', 'connector'],
        subtypes: ['vessel', 'door', 'route'],
        allowed_values: ['intact', 'stressed', 'breached', 'sealed_off', 'destroyed'],
        default_value: 'intact',
        ttl_days: null,
        time_immune_values: ['breached', 'destroyed'],
        expires_on_break: false,
        mechanic: 'enum',
        genres: ['scifi', 'sci-fi', 'science fiction', 'cyberpunk', 'space opera']
    },
    {
        slot_key: 'power_level',
        primitives: ['place', 'object'],
        allowed_values: ['adequate', 'auxiliary', 'low', 'offline', 'overloaded'],
        default_value: 'adequate',
        ttl_days: 2,
        expires_on_break: false,
        mechanic: 'enum',
        genres: ['scifi', 'sci-fi', 'science fiction', 'cyberpunk', 'thriller', 'post-apocalyptic']
    },
    {
        slot_key: 'comms_status',
        primitives: ['world', 'place', 'group'],
        allowed_values: ['normal', 'degraded', 'jammed', 'monitored', 'blackout'],
        default_value: 'normal',
        ttl_days: 1,
        expires_on_break: false,
        mechanic: 'status',
        genres: ['scifi', 'sci-fi', 'science fiction', 'cyberpunk', 'thriller', 'espionage', 'war']
    },
    // Genre extensions: mystery / thriller / noir
    {
        slot_key: 'security_level',
        primitives: ['place', 'connector'],
        allowed_values: ['normal', 'heightened', 'alarmed', 'crime_scene', 'locked_down'],
        default_value: 'normal',
        ttl_days: 3,
        time_immune_values: ['crime_scene'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['mystery', 'thriller', 'noir', 'crime', 'espionage', 'detective']
    },
    {
        slot_key: 'evidence_tampering',
        primitives: ['object', 'place'],
        allowed_values: ['intact', 'disturbed', 'wiped', 'forged', 'missing'],
        default_value: 'intact',
        ttl_days: null,
        time_immune_values: ['wiped', 'forged', 'missing'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['mystery', 'thriller', 'noir', 'crime', 'detective', 'legal']
    },
    // Genre extensions: historical / war
    {
        slot_key: 'siege_status',
        primitives: ['place'],
        subtypes: ['settlement', 'building', 'site'],
        allowed_values: ['normal', 'threatened', 'besieged', 'occupied', 'liberated'],
        default_value: 'normal',
        ttl_days: null,
        time_immune_values: ['occupied', 'besieged'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['historical', 'war', 'military', 'fantasy']
    },
    {
        slot_key: 'supply_line',
        primitives: ['connector', 'group'],
        allowed_values: ['adequate', 'delayed', 'cut', 'raided', 'secured'],
        default_value: 'adequate',
        ttl_days: 7,
        time_immune_values: ['cut'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['historical', 'war', 'military', 'post-apocalyptic']
    }
];

export const TRANSITION_CLOCK_RULES: readonly TransitionClockRule[] = [
    {
        id: 'flashback_years',
        pattern: /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+years?\s+(?:earlier|before|ago)\b/i,
        dayDelta: 'match_multiplier',
        multiplier: -365,
        isContinuous: false,
        timelineMode: 'flashback'
    },
    {
        id: 'flashback_days',
        pattern: /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+days?\s+(?:earlier|before|prior|ago)\b/i,
        dayDelta: 'match_multiplier',
        multiplier: -1,
        isContinuous: false,
        timelineMode: 'flashback'
    },
    {
        id: 'flashback_generic',
        pattern: /\b(?:flashback|earlier\s+that\s+(?:morning|day|evening|night)|hours?\s+earlier|minutes?\s+earlier|yesterday\s+flashback|the\s+night\s+before)\b/i,
        dayDelta: 0,
        isContinuous: false,
        timelineMode: 'flashback'
    },
    {
        id: 'parallel',
        pattern: /\b(?:meanwhile|at\s+the\s+same\s+time|simultaneously|across\s+town|elsewhere\s+at\s+that\s+moment|concurrently)\b/i,
        dayDelta: 0,
        isContinuous: false,
        timelineMode: 'parallel'
    },
    {
        id: 'forward_years',
        pattern: /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|several)\s+years?\s+(?:later|after|pass(?:ed)?|on)\b/i,
        dayDelta: 'match_multiplier',
        multiplier: 365,
        isContinuous: false,
        timelineMode: 'linear'
    },
    {
        id: 'forward_months',
        pattern: /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|several)\s+months?\s+(?:later|after|pass(?:ed)?|on)\b/i,
        dayDelta: 'match_multiplier',
        multiplier: 30,
        isContinuous: false,
        timelineMode: 'linear'
    },
    {
        id: 'forward_weeks',
        pattern: /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|several)\s+weeks?\s+(?:later|after|pass(?:ed)?|on)\b/i,
        dayDelta: 'match_multiplier',
        multiplier: 7,
        isContinuous: false,
        timelineMode: 'linear'
    },
    {
        id: 'forward_days',
        pattern: /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|several|few)\s+days?\s+(?:later|after|pass(?:ed)?|on)\b/i,
        dayDelta: 'match_multiplier',
        multiplier: 1,
        isContinuous: false,
        timelineMode: 'linear'
    },
    {
        id: 'next_day',
        pattern: /\b(?:the\s+next\s+(?:morning|day|afternoon|evening|night)|next\s+(?:morning|day)|the\s+following\s+(?:morning|day|dawn|evening)|tomorrow\s+(?:morning|evening|night)|overnight|at\s+dawn|by\s+morning|one\s+night\s+later|a\s+day\s+later)\b/i,
        dayDelta: 1,
        isContinuous: false,
        timelineMode: 'linear'
    },
    {
        id: 'same_day_break',
        pattern: /\b(?:later\s+that\s+(?:morning|afternoon|evening|night|day)|hours?\s+later|that\s+(?:afternoon|evening|night)|by\s+(?:dusk|midnight|noon|nightfall)|after\s+dark|several\s+hours\s+later|an\s+hour\s+later|half\s+an\s+hour\s+later)\b/i,
        dayDelta: 0,
        isContinuous: false,
        timelineMode: 'linear'
    },
    {
        id: 'continuous',
        pattern: /\b(?:moments?\s+later|immediately|without\s+pause|seconds?\s+later|a\s+heartbeat\s+later|straight\s+from|direct\s+continuation|continues?\s+immediately|right\s+after|picks?\s+up\s+immediately|continuous|minutes?\s+later)\b/i,
        dayDelta: 0,
        isContinuous: true,
        timelineMode: 'linear'
    }
];
