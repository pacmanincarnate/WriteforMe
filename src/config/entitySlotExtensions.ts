/**
 * @module config/entitySlotExtensions
 * Shared registry spec interfaces plus genre-tagged entity subtypes and temporal
 * state slots covering all 14 `PREMISE_GENRES` (plus nautical/medical sub-genres).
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

export const GENRE_SUBTYPE_EXTENSIONS: readonly EntitySubtypeSpec[] = [
    {
        primitive: 'place',
        subtype: 'realm',
        label: 'Plane / Realm / Pocket Domain',
        genres: ['fantasy', 'scifi', 'sci-fi', 'science fiction', 'horror']
    },
    {
        primitive: 'connector',
        subtype: 'portal',
        label: 'Portal / Jump Gate / Rift',
        genres: ['fantasy', 'scifi', 'sci-fi', 'science fiction']
    },
    {
        primitive: 'object',
        subtype: 'artifact',
        label: 'Relic / Artifact / Focus',
        genres: ['fantasy', 'scifi', 'sci-fi', 'science fiction', 'horror', 'mystery']
    }
];

export const GENRE_SLOT_EXTENSIONS: readonly SlotSpec[] = [
    // Fantasy / Paranormal / LitRPG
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
    // Horror
    {
        slot_key: 'sanctuary_state',
        primitives: ['place'],
        allowed_values: ['safe', 'uneasy', 'haunted', 'breached', 'cursed'],
        default_value: 'safe',
        ttl_days: 7,
        time_immune_values: ['haunted', 'cursed'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['horror', 'gothic', 'paranormal', 'folk horror', 'ghost']
    },
    {
        slot_key: 'taint_or_curse',
        primitives: ['object', 'character_ref'],
        allowed_values: ['none', 'suspected', 'afflicted', 'spreading', 'purged'],
        default_value: 'none',
        ttl_days: null,
        time_immune_values: ['afflicted', 'spreading'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['horror', 'dark fantasy', 'paranormal', 'gothic']
    },
    // Science Fiction / Cyberpunk / Space Opera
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
        genres: ['scifi', 'sci-fi', 'science fiction', 'cyberpunk', 'thriller', 'espionage', 'war', 'military']
    },
    // Mystery / Thriller / Crime / Noir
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
    // Romance / Erotica
    {
        slot_key: 'privacy_state',
        primitives: ['place'],
        allowed_values: ['normal', 'private', 'semi_public', 'public', 'interrupted'],
        default_value: 'normal',
        ttl_days: 1,
        expires_on_break: true,
        mechanic: 'enum',
        genres: ['romance', 'erotica', 'romantasy', 'contemporary']
    },
    {
        slot_key: 'commitment_status',
        primitives: ['character_ref'],
        allowed_values: ['unattached', 'courting', 'engaged', 'married', 'separated', 'secret_liaison'],
        default_value: 'unattached',
        ttl_days: null,
        expires_on_break: false,
        mechanic: 'status',
        genres: ['romance', 'erotica', 'literary', 'historical']
    },
    // Comedy
    {
        slot_key: 'disguise_or_cover',
        primitives: ['character_ref'],
        allowed_values: ['none', 'in_disguise', 'impersonating', 'exposed', 'blown'],
        default_value: 'none',
        ttl_days: 3,
        time_immune_values: ['exposed', 'blown'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['comedy', 'espionage', 'crime', 'thriller', 'action', 'adventure']
    },
    {
        slot_key: 'embarrassment_crisis',
        primitives: ['place', 'group'],
        allowed_values: ['normal', 'awkward', 'scandal', 'viral', 'blacklisted'],
        default_value: 'normal',
        ttl_days: 3,
        time_immune_values: ['blacklisted'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['comedy', 'romance', 'literary']
    },
    // Action & Adventure / Western
    {
        slot_key: 'mount_or_vehicle_status',
        primitives: ['object', 'place'],
        allowed_values: ['operational', 'damaged', 'stranded', 'stolen', 'destroyed'],
        default_value: 'operational',
        ttl_days: null,
        time_immune_values: ['stolen', 'destroyed'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['action', 'adventure', 'western', 'thriller', 'post-apocalyptic']
    },
    {
        slot_key: 'wanted_status',
        primitives: ['character_ref'],
        allowed_values: ['clear', 'questioned', 'wanted', 'bounty', 'outlaw'],
        default_value: 'clear',
        ttl_days: null,
        time_immune_values: ['wanted', 'bounty', 'outlaw'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['western', 'crime', 'action', 'adventure', 'historical']
    },
    // Historical / War & Military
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
        genres: ['historical', 'war', 'military', 'post-apocalyptic', 'adventure']
    },
    // Literary / Domestic / Medical
    {
        slot_key: 'treatment_status',
        primitives: ['character_ref'],
        allowed_values: ['none', 'admitted', 'under_care', 'quarantined', 'discharged'],
        default_value: 'none',
        ttl_days: 7,
        time_immune_values: ['quarantined'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['medical', 'literary', 'thriller', 'horror', 'drama']
    },
    {
        slot_key: 'financial_standing',
        primitives: ['character_ref', 'group'],
        allowed_values: ['stable', 'tight', 'indebted', 'insolvent', 'windfall'],
        default_value: 'stable',
        ttl_days: null,
        expires_on_break: false,
        mechanic: 'status',
        genres: ['literary', 'historical', 'crime', 'romance', 'comedy', 'drama']
    },
    // Nautical / Maritime sub-genres
    {
        slot_key: 'vessel_status',
        primitives: ['place'],
        subtypes: ['vessel'],
        allowed_values: ['ready', 'becalmed', 'damaged', 'taking_water', 'adrift', 'sunk'],
        default_value: 'ready',
        ttl_days: null,
        time_immune_values: ['sunk'],
        expires_on_break: false,
        mechanic: 'status',
        genres: ['nautical', 'maritime', 'pirate', 'sea', 'adventure', 'historical', 'war']
    }
];
