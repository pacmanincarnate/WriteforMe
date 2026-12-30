/**
 * @module domain/continuity/worldUpdateCastSync
 * Cast synchronization for post-scene world updates: timeline appends, field-lock-aware
 * goal updates, new-character merge/synthesis, and voice profile backfill.
 */

import {
    cleanCharacterNameFromVoiceProfile,
    getDeterministicVoiceSeed,
    isValidVoiceDesignProfile,
    synthesizeVoiceDesignProfile,
    type AudioStoryLike
} from '@/domain/audio';
import {
    isCastFieldLocked,
    upsertCastTimelineEntry
} from '@/domain/cast';
import { isCollectiveOrBackgroundName } from '@/domain/story/characterNameSanitizer';
import { compareSceneCoordinates } from './ledgerCoordinates';
import { findCastMember } from './entityIds';
import type {
    CastUpdateDelta,
    NewCharacterDelta,
    WorldUpdateStoryState
} from './worldUpdateTypes';

function upsertDesireEntry(
    existingEntries: Array<{ coord: string; text: string; source?: 'user' | 'init' | 'archivist' }> | undefined,
    sceneCoord: string,
    text: string
): Array<{ coord: string; text: string; source?: 'user' | 'init' | 'archivist' }> {
    const clean = text.trim();
    const list = Array.isArray(existingEntries) ? [...existingEntries] : [];
    const idx = list.findIndex((e) => e && e.coord === sceneCoord);
    const nextEntry = { coord: sceneCoord, text: clean, source: 'archivist' as const };
    if (idx !== -1) {
        list[idx] = nextEntry;
    } else {
        list.push(nextEntry);
    }
    list.sort((a, b) => compareSceneCoordinates(a.coord, b.coord));
    return list;
}

export function syncWorldUpdateCast<TStory extends WorldUpdateStoryState>(
    baseStory: TStory,
    updates: { cast_updates?: CastUpdateDelta[]; new_characters?: NewCharacterDelta[] },
    sceneCoord: string
): NewCharacterDelta[] {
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
                const charRec = char as Record<string, unknown>;
                if (
                    charRec.initial_core_desire === undefined &&
                    typeof charRec.core_desire === 'string' &&
                    (!Array.isArray(char.details.desire_entries) ||
                        char.details.desire_entries.length === 0)
                ) {
                    charRec.initial_core_desire = charRec.core_desire;
                }
                const nextDesireEntries = upsertDesireEntry(
                    char.details.desire_entries,
                    sceneCoord,
                    up.update_goals
                );
                char.details.desire_entries = nextDesireEntries;
                const latestEntry = nextDesireEntries[nextDesireEntries.length - 1];
                charRec.core_desire = latestEntry ? latestEntry.text : up.update_goals;
            }
            newCast[idx] = char;
        }
    });
}

if (updates.new_characters) {
    updates.new_characters.forEach((nc) => {
        if (!nc.name || isCollectiveOrBackgroundName(nc.name)) return;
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
                    if (merged.initial_aliases === undefined) {
                        merged.initial_aliases = [...existingAliases];
                    }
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

        const newChar: NewCharacterDelta = {
            ...nc,
            spawned_dynamically: true,
            created_coord: nc.created_coord || sceneCoord
        };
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
        if (newChar.initial_core_desire === undefined && typeof newChar.core_desire === 'string') {
            newChar.initial_core_desire = newChar.core_desire;
        }
        const rawNewCadence = cleanCharacterNameFromVoiceProfile(newChar.vocal_cadence || '', [
            newChar.name || ''
        ]);
        const castAugmentedStory = {
            ...baseStory,
            cast: newCast
        } as unknown as AudioStoryLike;
        newChar.vocal_cadence = isValidVoiceDesignProfile(rawNewCadence)
            ? rawNewCadence
            : synthesizeVoiceDesignProfile(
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
    return newCast;
}
