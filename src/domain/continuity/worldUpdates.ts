/**
 * @module domain/continuity/worldUpdates
 * Pure post-scene continuity synchronization across cast profiles, world lore, relationships,
 * hard continuity ledger, and living character states.
 */

import {
    cleanCharacterNameFromVoiceProfile,
    getDeterministicVoiceSeed,
    isValidQwenVoiceProfile,
    synthesizeQwenVoiceDesignProfile,
    type AudioStoryLike,
    type VoiceCastMember
} from '@/domain/audio';
import {
    isCastFieldLocked,
    rollbackCastTimelineToCoord,
    upsertCastTimelineEntry,
    type CastTimelineStoryState
} from '@/domain/cast/canonicalCast';
import type { CastTimelineEntry } from '@/types';
import { resolveStateName, type StateCastLike } from './characterStates';
import { findCastMember, resolveRelationshipEndpoints } from './entityIds';
import { isLegacyValenceEntry } from '@/domain/story';
import {
    canonicalizeTrackingSlot,
    classifyFactPersistence,
    parseSceneCoordinates,
    type ContinuityStoryState,
    type FactPersistence
} from './ledger';

export interface CastUpdateDelta {
    name?: string;
    append_history?: string;
    append_story_events?: string;
    update_goals?: string;
}

export interface NewCharacterDelta extends VoiceCastMember {
    aliases?: string[];
    description?: string;
    details?: {
        history?: string;
        story_events?: string;
        history_entries?: CastTimelineEntry[];
        story_event_entries?: CastTimelineEntry[];
        goals?: string;
        [key: string]: unknown;
    };
}

export interface RelationshipUpdateDelta {
    from?: string;
    to?: string;
    new_feeling?: string;
    trigger?: string;
    trust_level?: number | string;
    hidden_tension?: string | null;
}

export interface ContinuityFactDelta {
    category?: string;
    key?: string;
    subject?: string;
    name?: string;
    detail?: string;
    fact?: string;
    value?: string;
    description?: string;
    character?: string;
    entity_id?: string;
    character_id?: string;
    tracking_tag?: string;
    persistence?: FactPersistence | string;
    is_intentional_change?: boolean;
    source_scene?: string;
    valid_from_act?: number;
    valid_from_sequence?: number;
    valid_from_scene?: number;
}

export interface CharacterStateUpdateDelta {
    name?: string;
    character_name?: string;
    character?: string;
    physical_state?: string;
    emotional_state?: string;
    unresolved_tension?: string;
    location?: string;
}

export interface WorldUpdatesPayload {
    scene_synopsis?: string;
    scene_importance?: number | string;
    cast_updates?: CastUpdateDelta[];
    new_characters?: NewCharacterDelta[];
    relationship_updates?: RelationshipUpdateDelta[];
    continuity_facts?: ContinuityFactDelta[];
    continuity_updates?: ContinuityFactDelta[];
    hard_facts?: ContinuityFactDelta[];
    resolved_facts?: string[];
    character_state_updates?: CharacterStateUpdateDelta[];
}

export interface ProcessedLoreEntry extends Record<string, unknown> {
    topic?: string;
    detail?: string;
    is_merged?: boolean;
    merged_from_topic?: string;
    is_intentional_change?: boolean;
}

export interface RelationshipRecord {
    current: string;
    hidden_tension?: string | null;
    trust_level?: number;
    history: Array<{ chapter: string; change: string }>;
    [key: string]: unknown;
}

interface CharacterStateEntry {
    name: string;
    role?: string;
    physical_state: string;
    emotional_state: string;
    unresolved_tension: string;
    location: string;
    goals?: string;
    last_updated_scene: string;
}

export interface WorldUpdateStoryState extends Record<string, unknown> {
    cast?: NewCharacterDelta[];
    lore?: ProcessedLoreEntry[];
    relationships?: Record<string, RelationshipRecord>;
    continuity_ledger?: Array<Record<string, unknown>>;
    character_states?: Record<string, CharacterStateEntry>;
    user_edited?: Record<string, boolean | undefined>;
}

/** Applies post-scene Archivist world updates immutably onto a story snapshot. */
export function applyWorldUpdates<TStory extends WorldUpdateStoryState>(
    baseStory: TStory,
    updates: WorldUpdatesPayload | null | undefined,
    processedLoreStart: ReadonlyArray<ProcessedLoreEntry> = [],
    activeActNum: number | string = 1,
    activeSceneNum: number | string = 1
): TStory {
    if (!baseStory || !updates) return baseStory;

    const coords = parseSceneCoordinates(
        activeSceneNum,
        baseStory as unknown as ContinuityStoryState
    );
    const parsedAct = Number(activeActNum);
    const validAct = Number.isFinite(parsedAct) && parsedAct > 0 ? parsedAct : coords.act || 1;
    const validSeq = coords.sequence || 1;
    const validScn = coords.scene || 1;
    const sceneCoord =
        typeof activeSceneNum === 'string' && activeSceneNum.includes('.')
            ? activeSceneNum.trim()
            : `${validAct}.${validScn}`;

    const newCast: NewCharacterDelta[] = [...(baseStory.cast || [])];
    if (updates.cast_updates) {
        updates.cast_updates.forEach((up) => {
            let idx = newCast.findIndex((c) => c.name === up.name);
            if (idx === -1 && up.name) {
                const matched = findCastMember(up.name, newCast);
                if (matched) idx = newCast.indexOf(matched);
            }
            if (idx !== -1) {
                const char = { ...newCast[idx] };
                if (!char.details) {
                    char.details = { history: '', story_events: '' };
                } else {
                    char.details = { ...char.details };
                }
                if (up.append_history) {
                    char.details = upsertCastTimelineEntry(
                        char.details,
                        'history',
                        sceneCoord,
                        up.append_history,
                        'archivist'
                    );
                }
                if (up.append_story_events) {
                    char.details = upsertCastTimelineEntry(
                        char.details,
                        'story_events',
                        sceneCoord,
                        up.append_story_events,
                        'archivist'
                    );
                }
                const isGoalsUserEdited = Boolean(
                    isCastFieldLocked(baseStory, { ...char, name: char.name || '' }, 'core_desire', idx) ||
                        baseStory.user_edited?.[`cast.${idx}.goals`] ||
                        baseStory.user_edited?.[`cast.${char.name}.goals`]
                );
                if (up.update_goals && !isGoalsUserEdited) {
                    (char as Record<string, unknown>).core_desire = up.update_goals;
                }
                newCast[idx] = char;
            }
        });
    }

    if (updates.new_characters) {
        updates.new_characters.forEach((nc) => {
            const matchedExisting = nc.name ? findCastMember(nc.name, newCast) : undefined;
            if (matchedExisting) {
                const existingIdx = newCast.indexOf(matchedExisting);
                if (existingIdx !== -1) {
                    const existing = newCast[existingIdx];
                    const merged: NewCharacterDelta = { ...existing };
                    const incomingName = typeof nc.name === 'string' ? nc.name.trim() : '';
                    const existingAliases = Array.isArray(existing.aliases)
                        ? existing.aliases.filter(
                              (a): a is string => typeof a === 'string' && a.trim().length > 0
                          )
                        : [];
                    if (
                        incomingName &&
                        incomingName.toLowerCase() !==
                            String(existing.name || '').trim().toLowerCase() &&
                        !existingAliases.some(
                            (a) => a.toLowerCase() === incomingName.toLowerCase()
                        )
                    ) {
                        merged.aliases = [...existingAliases, incomingName];
                    }
                    let existingDetails: NonNullable<NewCharacterDelta['details']> = existing.details
                        ? { ...existing.details }
                        : { history: '', story_events: '' };
                    const incomingHistory = nc.details?.history || nc.description || '';
                    if (incomingHistory && !existingDetails.history) {
                        existingDetails.history = incomingHistory;
                    } else if (incomingHistory) {
                        existingDetails = upsertCastTimelineEntry(
                            existingDetails,
                            'history',
                            sceneCoord,
                            incomingHistory,
                            'archivist'
                        );
                    }
                    if (nc.details?.story_events && !existingDetails.story_events) {
                        existingDetails.story_events = nc.details.story_events;
                    }
                    merged.details = existingDetails;
                    if (!merged.core_flaw && nc.core_flaw) {
                        merged.core_flaw = nc.core_flaw;
                    }
                    if (!merged.core_desire && nc.core_desire) {
                        merged.core_desire = nc.core_desire;
                    }
                    newCast[existingIdx] = merged;
                    return;
                }
            }

            const newChar: NewCharacterDelta = { ...nc };
            if (!newChar.id) {
                newChar.id =
                    'C_' +
                    (newChar.name ? newChar.name.replace(/\s+/g, '_') : 'char') +
                    '_' +
                    Date.now() +
                    '_' +
                    Math.random().toString(36).substr(2, 5);
            }
            if (!newChar.role) newChar.role = 'Supporting Character';
            if (!newChar.details) {
                newChar.details = {
                    history: nc.description || '',
                    story_events: ''
                };
            } else if (typeof newChar.details === 'object') {
                const restDetails: Record<string, unknown> = { ...newChar.details };
                for (const retiredKey of ['goals', 'evolution', 'relationships', 'extra_notes']) {
                    delete restDetails[retiredKey];
                }
                newChar.details = {
                    ...restDetails,
                    history: newChar.details.history || nc.description || '',
                    story_events: newChar.details.story_events || ''
                };
            }
            if (!newChar.core_flaw) {
                newChar.core_flaw = 'Unspecified flaw';
            }
            if (!newChar.core_desire) {
                newChar.core_desire = 'Unspecified desire';
            }
            const rawNewCadence = cleanCharacterNameFromVoiceProfile(newChar.vocal_cadence || '', [
                newChar.name || ''
            ]);
            const castAugmentedStory = {
                ...baseStory,
                cast: newCast
            } as unknown as AudioStoryLike;
            newChar.vocal_cadence = isValidQwenVoiceProfile(rawNewCadence)
                ? rawNewCadence
                : synthesizeQwenVoiceDesignProfile(
                      newChar,
                      newChar.name || '',
                      castAugmentedStory
                  );
            if (!newChar.voice_seed) {
                newChar.voice_seed = getDeterministicVoiceSeed(
                    newChar,
                    baseStory as unknown as AudioStoryLike
                );
            }
            if (!newCast.find((c) => c.name === newChar.name)) newCast.push(newChar);
        });
    }

    const newLore: ProcessedLoreEntry[] = [...(baseStory.lore || [])];
    if (processedLoreStart && processedLoreStart.length > 0) {
        processedLoreStart.forEach((pItem) => {
            const targetTopic = String(pItem.merged_from_topic || pItem.topic || '')
                .trim()
                .toLowerCase();
            const existingIdx = newLore.findIndex((l) => {
                const lTopic = String(l.topic || '')
                    .trim()
                    .toLowerCase();
                return (
                    (Boolean(pItem.is_merged) &&
                        Boolean(pItem.merged_from_topic) &&
                        l.topic === pItem.merged_from_topic) ||
                    (Boolean(targetTopic) && lTopic === targetTopic)
                );
            });

            if (existingIdx !== -1) {
                const existing = newLore[existingIdx];
                const hasExistingDetail =
                    typeof existing.detail === 'string' && existing.detail.trim().length > 0;
                if (hasExistingDetail && pItem.is_intentional_change !== true) {
                    return;
                }
                newLore[existingIdx] = { ...existing, ...pItem };
            } else {
                newLore.push(pItem);
            }
        });
    }

    const newRels: Record<string, RelationshipRecord> = { ...(baseStory.relationships || {}) };
    if (updates.relationship_updates) {
        updates.relationship_updates.forEach((up) => {
            const { from: resolvedFroms, to: resolvedTos } = resolveRelationshipEndpoints(
                up.from,
                up.to,
                newCast
            );
            if (resolvedFroms.length === 0 || resolvedTos.length === 0) return;
            for (const fromName of resolvedFroms) {
                for (const toName of resolvedTos) {
                    if (fromName === toName) continue;
                    const key = `${fromName}->${toName}`;
                    if (!newRels[key]) {
                        newRels[key] = { current: '', history: [] };
                    } else {
                        newRels[key] = {
                            ...newRels[key],
                            history: [...(newRels[key].history || [])]
                        };
                    }
                    newRels[key].current = up.new_feeling || '';
                    if (up.trust_level !== undefined && up.trust_level !== null) {
                        const trimmedTrust =
                            typeof up.trust_level === 'string' ? up.trust_level.trim() : '';
                        const parsedTrust =
                            typeof up.trust_level === 'number'
                                ? up.trust_level
                                : typeof up.trust_level === 'string' && trimmedTrust.length > 0
                                  ? Number(trimmedTrust)
                                  : NaN;
                        if (Number.isFinite(parsedTrust)) {
                            newRels[key].trust_level = Math.max(1, Math.min(10, Math.round(parsedTrust)));
                        }
                    }
                    if (up.hidden_tension !== undefined) {
                        const trimmedTension =
                            typeof up.hidden_tension === 'string' ? up.hidden_tension.trim() : '';
                        if (
                            up.hidden_tension === null ||
                            trimmedTension.length === 0 ||
                            /^(?:none|null|n\/a|resolved)$/i.test(trimmedTension)
                        ) {
                            delete newRels[key].hidden_tension;
                        } else {
                            newRels[key].hidden_tension = trimmedTension;
                        }
                    }
                    newRels[key].history.push({
                        chapter: `Act ${activeActNum}, Scene ${activeSceneNum}`,
                        change: `${up.new_feeling || ''} (${up.trigger || ''})`
                    });
                }
            }
        });
    }

    // Ingest Hard Facts from Archivist & prune legacy valence shifts
    const newLedger = (baseStory.continuity_ledger || [])
        .filter((e) => e && !isLegacyValenceEntry(e))
        .map((e) => ({ ...e }));

    const sceneRef =
        typeof activeSceneNum === 'string' && activeSceneNum.includes('.')
            ? `Scene ${activeSceneNum}`
            : `Act ${validAct}, Scene ${validScn}`;

    if (Array.isArray(updates.resolved_facts) && updates.resolved_facts.length > 0) {
        const resolvedTokens = new Set(
            updates.resolved_facts
                .filter((t): t is string => typeof t === 'string')
                .map((t) => t.trim().toLowerCase())
                .filter(Boolean)
        );
        if (resolvedTokens.size > 0) {
            for (let i = 0; i < newLedger.length; i++) {
                const entry = newLedger[i];
                if (entry.status === 'resolved' || entry.resolved_at_scene) continue;
                const tag = String(entry.tracking_tag || '').trim().toLowerCase();
                const key = String(entry.key || '').trim().toLowerCase();
                if ((tag && resolvedTokens.has(tag)) || (key && resolvedTokens.has(key))) {
                    newLedger[i] = {
                        ...entry,
                        status: 'resolved',
                        resolved_at_scene: sceneRef
                    };
                }
            }
        }
    }

    const cFacts =
        updates.continuity_facts || updates.continuity_updates || updates.hard_facts || [];
    if (Array.isArray(cFacts) && cFacts.length > 0) {
        cFacts.forEach((cf) => {
            const category = cf.category || 'Fact';
            if (category.trim().toLowerCase() === 'opinion') return;
            const key = (cf.key || cf.subject || cf.name || 'Fact').trim();
            const value = (cf.detail || cf.fact || cf.value || cf.description || '').trim();
            if (!key || !value) return;

            const entityId = (cf.character || cf.entity_id || cf.character_id || '').trim();
            const persistence = classifyFactPersistence(
                category,
                key,
                value,
                typeof cf.persistence === 'string' ? cf.persistence : undefined
            );
            const trackingSlot = canonicalizeTrackingSlot(category, entityId, key, persistence);
            const tag =
                cf.tracking_tag ||
                (entityId
                    ? `entity:${entityId}:${key.toLowerCase().replace(/\s+/g, '_')}`
                    : `fact:${category.toLowerCase()}:${key.toLowerCase().replace(/\s+/g, '_')}`);
            const src = cf.source_scene || sceneRef;

            if (persistence === 'permanent') {
                const existingPermIdx = newLedger.findIndex(
                    (e) =>
                        e.status !== 'resolved' &&
                        !e.resolved_at_scene &&
                        (e.persistence === 'permanent' || !e.persistence) &&
                        ((e.tracking_tag && e.tracking_tag === tag) ||
                            (typeof e.key === 'string' &&
                                e.key.toLowerCase() === key.toLowerCase() &&
                                String(e.category || '').toLowerCase() === category.toLowerCase()))
                );
                if (existingPermIdx !== -1 && cf.is_intentional_change !== true) {
                    // Earliest-established-fact wins unless explicitly marked as an intentional change
                    return;
                }
                if (existingPermIdx !== -1) {
                    newLedger.splice(existingPermIdx, 1);
                }
            } else {
                // Transient fact: supersede any prior active transient entry in the same slot or matching tag/key
                for (let i = 0; i < newLedger.length; i++) {
                    const e = newLedger[i];
                    if (e.status === 'resolved' || e.resolved_at_scene) continue;
                    const ePersistence =
                        typeof e.persistence === 'string' && e.persistence.trim()
                            ? e.persistence.trim().toLowerCase()
                            : 'permanent';
                    if (ePersistence === 'permanent') continue;

                    const sameSlot =
                        Boolean(trackingSlot) &&
                        (e.tracking_slot === trackingSlot || e.tracking_tag === trackingSlot);
                    const sameTag = Boolean(e.tracking_tag && e.tracking_tag === tag);
                    const sameKey =
                        typeof e.key === 'string' &&
                        e.key.toLowerCase() === key.toLowerCase() &&
                        String(e.category || '').toLowerCase() === category.toLowerCase() &&
                        String(e.entity_id || '').toLowerCase() === entityId.toLowerCase();

                    if (sameSlot || sameTag || sameKey) {
                        newLedger[i] = {
                            ...e,
                            status: 'resolved',
                            resolved_at_scene: sceneRef
                        };
                    }
                }
            }

            const entry: Record<string, unknown> = {
                key,
                value,
                category,
                source_scene: src,
                valid_from_act: cf.valid_from_act || validAct,
                valid_from_sequence: cf.valid_from_sequence || validSeq,
                valid_from_scene: cf.valid_from_scene || validScn,
                entity_id: entityId,
                tracking_tag: tag,
                ...(trackingSlot ? { tracking_slot: trackingSlot } : {}),
                persistence,
                created_at: Date.now(),
                status: 'active'
            };

            newLedger.push(entry);
        });
    }

    // Tier 3: Update Living Character States
    const newCharStates: Record<string, CharacterStateEntry> = {
        ...(baseStory.character_states || {})
    };
    if (updates.character_state_updates && Array.isArray(updates.character_state_updates)) {
        updates.character_state_updates.forEach((csu) => {
            const cName = resolveStateName(
                csu.name || csu.character_name || csu.character,
                newCast as StateCastLike[]
            );
            if (!cName) return;
            newCharStates[cName] = {
                ...(newCharStates[cName] || {}),
                name: cName,
                physical_state:
                    csu.physical_state || newCharStates[cName]?.physical_state || 'Active condition',
                emotional_state:
                    csu.emotional_state || newCharStates[cName]?.emotional_state || 'Composed',
                unresolved_tension:
                    csu.unresolved_tension || newCharStates[cName]?.unresolved_tension || '',
                location: csu.location || newCharStates[cName]?.location || '',
                last_updated_scene: String(activeSceneNum)
            };
        });
    }
    if (updates.new_characters && Array.isArray(updates.new_characters)) {
        updates.new_characters.forEach((nc) => {
            if (!nc || !nc.name) return;
            if (!newCharStates[nc.name]) {
                newCharStates[nc.name] = {
                    name: nc.name,
                    role: nc.role || 'Supporting Character',
                    physical_state: 'Active condition',
                    emotional_state: nc.core_flaw || 'Composed',
                    unresolved_tension: nc.core_flaw || '',
                    location: 'Active scene',
                    last_updated_scene: String(activeSceneNum)
                };
            }
        });
    }

    return {
        ...baseStory,
        cast: newCast,
        lore: newLore,
        character_states: newCharStates,
        relationships: newRels,
        continuity_ledger: newLedger
    };
}

/** Rolls back every cast member's timeline history/story_events to `targetCoord` (inclusive). */
export function rollbackCastHistoryForScene<TStory extends WorldUpdateStoryState>(
    story: TStory,
    targetCoord: unknown
): TStory {
    if (!story || !Array.isArray(story.cast)) return story;
    return {
        ...story,
        cast: story.cast.map((char) => {
            if (!char || !char.details) return char;
            const rolled = rollbackCastTimelineToCoord(
                { ...char, name: char.name || '' },
                targetCoord,
                story as CastTimelineStoryState
            );
            return { ...char, details: rolled.details };
        })
    };
}
