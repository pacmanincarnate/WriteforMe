/**
 * @module domain/lifecycle/rollbackPreservation
 * Pure pre-writing preservation, cast cleaning, relationship rewinding, and scene filtering helpers for rollback.
 */

import type { CastTimelineEntry, SecretEntry, Sequence } from '@/types';
import {
    extractBaselineText,
    isCastFieldLocked,
    renderCastTimelineText
} from '@/domain/cast';
import { isStatusQuoTopic } from '@/domain/memory/canonKeyHelpers';
import { HAND_EDIT_CHAPTER, type RelationshipHandEdit } from '@/domain/story/relationshipEdits';
import type {
    RollbackCastMember,
    RollbackLoreItem,
    RollbackRelationshipEntry,
    RollbackRelationshipHistoryEntry,
    RollbackStoryState,
    StoryResetStageKey
} from './rollbackStageConfig';

/** Returns true when a lore item belongs to initial setup or uploaded docs that survive rollback. */
export function isPreservedPreWritingLoreItem(item: RollbackLoreItem | null | undefined): boolean {
    if (!item || typeof item !== 'object') return false;
    const topic = String(item.topic || '').trim();
    const mergedFrom = String(item.merged_from_topic || '').trim();
    const desc = String(item.description || '').trim();
    const rels = Array.isArray(item.related_to) ? item.related_to : [];
    const rawText = String(item.text || item.detail || '');
    if (isStatusQuoTopic(topic) || isStatusQuoTopic(mergedFrom)) {
        return true;
    }
    if (
        desc === 'World Bible Setting' ||
        desc === 'Imported Lore Segment' ||
        desc === 'User Added Lore'
    ) {
        return true;
    }
    if (desc.startsWith('Imported from ')) return true;
    if (Boolean(item.docTitle) || Boolean(item.sectionTitle)) return true;
    if (rawText.startsWith('[Document: ')) return true;
    if (rels.includes('Manual Entry')) return true;
    return false;
}

/** Restores a merged/compacted pre-writing lore entry to its clean initial baseline. */
export function restorePreservedLoreItem(
    item: RollbackLoreItem,
    sourceStory?: RollbackStoryState | null
): RollbackLoreItem {
    const cloned: RollbackLoreItem = { ...item };
    if (cloned.is_merged) {
        if (cloned.text && String(cloned.text).startsWith('[Document: ')) {
            cloned.detail = cloned.text;
            if (cloned.title) cloned.topic = cloned.title;
        } else if (
            (isStatusQuoTopic(cloned.topic) || isStatusQuoTopic(cloned.merged_from_topic)) &&
            sourceStory?.status_quo
        ) {
            cloned.topic = 'Status Quo Setting';
            cloned.detail = sourceStory.status_quo;
        }
    }
    delete cloned.is_merged;
    delete cloned.merged_from_topic;
    cloned.valid_from_act = 1;
    cloned.valid_from_scene = 1;
    return cloned;
}

/** Returns true if a cast member was dynamically spawned at or after the target reset stage. */
export function isGeneratedCastMemberForStage(
    char: RollbackCastMember | null | undefined,
    stage: StoryResetStageKey | string,
    sourceStory?: RollbackStoryState | null
): boolean {
    if (!char || typeof char !== 'object') return true;
    if (char.is_initial_cast) return false;
    const id = String(char.id || '').trim();
    if (id.startsWith('C_dyn_')) return true;
    if (/^C_.+_\d{10,}/.test(id)) return true;

    const eventsText = String(char.details?.story_events || '');
    const historyText = String(char.details?.history || '');
    if (eventsText.startsWith('Identified in conceptual worldbuilding')) return false;
    if (eventsText.startsWith('Newly added to cast.')) return false;

    const isActSpawn =
        eventsText.includes('Act division and pacing') ||
        historyText.includes('Act division and pacing');
    const isSeqSpawn =
        eventsText.includes('Novel Sequence Architecture') ||
        historyText.includes('Novel Sequence Architecture');
    const isArcSpawn =
        eventsText.includes('Story Arc planning') || historyText.includes('Story Arc planning');
    if (isArcSpawn) return false;
    if (isActSpawn) return stage === 'acts';
    if (isSeqSpawn) return stage === 'sequences' || stage === 'acts';
    if (eventsText.startsWith('Spawned during ')) return true;
    if (char.spawned_dynamically === true) return true;
    if (id.startsWith('char_')) return false;

    const hasDeepProfile = Boolean(
        char.details &&
            typeof char.details === 'object' &&
            typeof char.details.deep_profile === 'string' &&
            char.details.deep_profile.trim().length > 0
    );
    const nameLower = String(char.name || '')
        .trim()
        .toLowerCase();
    const inArcs = (sourceStory?.character_arcs || []).some(
        (arc) =>
            arc &&
            [arc.char_id, arc.id, arc.character_name].some(
                (v) => v && String(v).trim().toLowerCase() === nameLower
            )
    );
    if (/^C\d+$/i.test(id) || hasDeepProfile || Boolean(char.corner_role) || inArcs) return false;
    return true;
}

export interface CleanPreservedCastOptions {
    sourceStory?: RollbackStoryState | null;
    hadWritingProgress?: boolean;
}

function isUserTimelineEntry(entry: CastTimelineEntry | null | undefined): boolean {
    if (!entry || typeof entry !== 'object') return false;
    const coord = typeof entry.coord === 'string' ? entry.coord.trim().toLowerCase() : '';
    return coord === 'user' || entry.source === 'user';
}

/** Strips prose-time `[New]:` mutations, legacy backfilled `'0.0'` prose lines, and post-setup event bullets from preserved cast profiles. */
export function cleanPreservedCastMember(
    char: RollbackCastMember,
    options: CleanPreservedCastOptions = {}
): RollbackCastMember {
    const nextChar: RollbackCastMember = { ...char };
    let hadNonUserTimelineEntries = false;

    if (char.details && typeof char.details === 'object') {
        const nextDetails: NonNullable<RollbackCastMember['details']> = {
            ...char.details
        };

        if (Array.isArray(char.details.history_entries)) {
            const keptUserHistory = (char.details.history_entries as CastTimelineEntry[]).filter(
                isUserTimelineEntry
            );
            if (keptUserHistory.length < char.details.history_entries.length) {
                hadNonUserTimelineEntries = true;
            }
            const baselineHistory = extractBaselineText(char.details.history, 'history');
            nextDetails.history_entries = keptUserHistory;
            nextDetails.history = renderCastTimelineText(baselineHistory, keptUserHistory, 'history');
        } else if (typeof nextDetails.history === 'string') {
            const stripped = extractBaselineText(nextDetails.history, 'history');
            if (stripped !== nextDetails.history.trim()) hadNonUserTimelineEntries = true;
            nextDetails.history = stripped;
        }

        if (Array.isArray(char.details.story_event_entries)) {
            const keptUserEvents = (char.details.story_event_entries as CastTimelineEntry[]).filter(
                isUserTimelineEntry
            );
            if (keptUserEvents.length < char.details.story_event_entries.length) {
                hadNonUserTimelineEntries = true;
            }
            const rawEvents = typeof char.details.story_events === 'string' ? char.details.story_events : '';
            const baselineEvents = rawEvents.startsWith('Identified in conceptual worldbuilding')
                ? 'Identified in conceptual worldbuilding'
                : rawEvents.startsWith('Newly added to cast.')
                  ? 'Newly added to cast.'
                  : extractBaselineText(rawEvents, 'story_events');
            nextDetails.story_event_entries = keptUserEvents;
            nextDetails.story_events = renderCastTimelineText(
                baselineEvents,
                keptUserEvents,
                'story_events'
            );
        } else if (typeof nextDetails.story_events === 'string') {
            if (nextDetails.story_events.startsWith('Identified in conceptual worldbuilding')) {
                if (nextDetails.story_events.trim() !== 'Identified in conceptual worldbuilding') {
                    hadNonUserTimelineEntries = true;
                }
                nextDetails.story_events = 'Identified in conceptual worldbuilding';
            } else if (nextDetails.story_events.startsWith('Newly added to cast.')) {
                if (nextDetails.story_events.trim() !== 'Newly added to cast.') {
                    hadNonUserTimelineEntries = true;
                }
                nextDetails.story_events = 'Newly added to cast.';
            } else {
                const stripped = extractBaselineText(nextDetails.story_events, 'story_events');
                if (stripped !== nextDetails.story_events.trim()) hadNonUserTimelineEntries = true;
                nextDetails.story_events = stripped;
            }
        }

        if (nextDetails.story_events_digest) {
            hadNonUserTimelineEntries = true;
        }
        delete nextDetails.story_events_digest;
        if (Array.isArray(nextDetails.desire_entries) && nextDetails.desire_entries.length > 0) {
            hadNonUserTimelineEntries = true;
        }
        delete nextDetails.desire_entries;
        delete (nextDetails as Record<string, unknown>)['goals'];
        nextChar.details = nextDetails;
    }

    if (typeof char.initial_core_desire === 'string') {
        nextChar.core_desire = char.initial_core_desire;
    } else if (
        (options.hadWritingProgress || hadNonUserTimelineEntries) &&
        !isCastFieldLocked(
            options.sourceStory as { user_edited?: Record<string, boolean | undefined> } | null | undefined,
            char,
            'core_desire'
        )
    ) {
        nextChar.core_desire = '';
    }

    if (Array.isArray(char.initial_aliases)) {
        nextChar.aliases = [...char.initial_aliases];
    }

    return nextChar;
}

/** Rebuilds baseline runtime character state entries for surviving cast members. */
export function rebuildBaselineCharacterStates(
    castList: ReadonlyArray<RollbackCastMember> = []
): Record<string, Record<string, unknown>> {
    const nextStates: Record<string, Record<string, unknown>> = {};
    (castList || []).forEach((c) => {
        if (!c || !c.name) return;
        nextStates[c.name] = {
            name: c.name,
            role: c.role || '',
            physical_state: 'Baseline active condition',
            emotional_state: c.core_flaw || 'Baseline tension',
            location: 'Starting status quo',
            unresolved_tension: c.core_flaw || ''
        };
    });
    return nextStates;
}

/**
 * The relationship as its author last wrote it. The values it had before that edit go too, so the
 * next scene starts from the edit.
 */
function relationshipAsHandEdited(
    rel: RollbackRelationshipEntry,
    edit: RelationshipHandEdit,
    history: RollbackRelationshipHistoryEntry[]
): RollbackRelationshipEntry {
    const next: RollbackRelationshipEntry = {
        ...rel,
        current: edit.feeling,
        hidden_tension: edit.hidden_tension || undefined,
        trust_level: edit.trust_level,
        history: history.map((entry) => ({ ...entry }))
    };
    delete next.initial_feeling;
    delete next.initial_hidden_tension;
    delete next.initial_trust_level;
    return next;
}

/** Rewinds relationship dynamics and prunes dynamically spawned character pairs. */
export function cleanRelationshipsForRollback(
    sourceRels: Record<string, RollbackRelationshipEntry> | null | undefined,
    preservedCast: ReadonlyArray<RollbackCastMember>,
    clearActs: boolean
): Record<string, RollbackRelationshipEntry> {
    const castNamesLower = new Set(
        (preservedCast || [])
            .map((c) => String(c?.name || '').trim().toLowerCase())
            .filter(Boolean)
    );
    const nextRels: Record<string, RollbackRelationshipEntry> = {};
    Object.entries(sourceRels || {}).forEach(([key, rel]) => {
        if (!rel || typeof rel !== 'object') return;
        const parts = key.split('->');
        if (parts.length === 2) {
            const fromLower = parts[0].trim().toLowerCase();
            const toLower = parts[1].trim().toLowerCase();
            if (
                castNamesLower.size > 0 &&
                (!castNamesLower.has(fromLower) || !castNamesLower.has(toLower))
            ) {
                return;
            }
        }
        const origHistory = Array.isArray(rel.history) ? rel.history : [];
        const keptHistory = origHistory.filter((h) => {
            if (!h) return false;
            const chap = String(h.chapter || '').trim();
            if (chap === 'Act 1, Starting' || chap === HAND_EDIT_CHAPTER || chap === 'Initial') return true;
            if (!clearActs && chap === 'Act Structure planning') return true;
            return false;
        });
        if (origHistory.length > 0 && keptHistory.length === 0) {
            return;
        }
        const lastKept = keptHistory[keptHistory.length - 1];
        if (lastKept?.chapter === HAND_EDIT_CHAPTER && lastKept.feeling) {
            nextRels[key] = relationshipAsHandEdited(rel, lastKept as RelationshipHandEdit, keptHistory);
            return;
        }
        let restoredCurrent = rel.current || '';
        if (keptHistory.length > 0) {
            const lastEntry = keptHistory[keptHistory.length - 1];
            const lastChap = String(lastEntry.chapter || '').trim();
            const lastChange = String(lastEntry.change || '').trim();
            if (!clearActs && lastChap === 'Act Structure planning') {
                restoredCurrent =
                    lastChange.replace(/\s*\(Structured shift\)\s*$/i, '').trim() ||
                    restoredCurrent;
            } else if (rel.initial_feeling) {
                restoredCurrent = rel.initial_feeling;
            } else if (/\((Initial Dynamic|Created manually)\)\s*$/i.test(lastChange)) {
                restoredCurrent = lastChange
                    .replace(/\s*\((Initial Dynamic|Created manually)\)\s*$/i, '')
                    .trim();
            } else if (origHistory.length > keptHistory.length) {
                restoredCurrent = 'Initial dynamic established in status quo';
            }
        } else if (rel.initial_feeling) {
            restoredCurrent = rel.initial_feeling;
        }
        const hadProseMutations = origHistory.length > keptHistory.length;
        const nextRel: RollbackRelationshipEntry = {
            ...rel,
            current: restoredCurrent,
            history: keptHistory.map((h) => ({ ...h }))
        };

        if (rel.initial_hidden_tension !== undefined) {
            if (rel.initial_hidden_tension === null || rel.initial_hidden_tension === '') {
                delete nextRel.hidden_tension;
            } else {
                nextRel.hidden_tension = rel.initial_hidden_tension;
            }
        } else if (hadProseMutations) {
            delete nextRel.hidden_tension;
        }

        if (rel.initial_trust_level !== undefined) {
            nextRel.trust_level = rel.initial_trust_level;
        } else if (hadProseMutations) {
            nextRel.trust_level = 5;
        }

        nextRels[key] = nextRel;
    });
    return nextRels;
}

/** Resets all secret vault entries and scheduled clue flags back to `dormant`. */
export function resetSecretVaultForRollback(
    sourceVault: SecretEntry[] | null | undefined
): SecretEntry[] {
    if (!Array.isArray(sourceVault)) return [];
    return sourceVault.map((sec) => {
        if (!sec || typeof sec !== 'object') return sec;
        const nextSec: SecretEntry = {
            ...sec,
            status: 'dormant',
            clue_schedule: Array.isArray(sec.clue_schedule)
                ? sec.clue_schedule.map((clue: Record<string, unknown>) => ({
                      ...clue,
                      seeded_in_prose: false
                  }))
                : []
        };
        delete nextSec.revealed_in_scene;
        return nextSec;
    });
}

/** Filters bridge scenes and removed characters out of surviving scene outlines after prose reset. */
export function cleanScenesForProseRollback(
    sourceScenes: Record<string, Array<Record<string, unknown>>> | null | undefined,
    sequences: Sequence[] | Array<Record<string, unknown>> | null | undefined,
    removedCharIds: string[],
    removedCharNames: string[]
): Record<string, Array<Record<string, unknown>>> {
    const removedIdSet = new Set(
        (removedCharIds || []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
    );
    const removedNameSet = new Set(
        (removedCharNames || []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
    );
    const filterCastArr = (val: unknown, isIdList = false): unknown => {
        if (!Array.isArray(val)) return val;
        const targetSet = isIdList ? removedIdSet : removedNameSet;
        return val.filter((item) => {
            const str =
                typeof item === 'object' && item !== null
                    ? String(
                          (item as { id?: unknown; name?: unknown }).id ||
                              (item as { id?: unknown; name?: unknown }).name ||
                              ''
                      )
                    : String(item || '');
            return !targetSet.has(str.trim().toLowerCase());
        });
    };
    const nextScenes: Record<string, Array<Record<string, unknown>>> = {};
    Object.entries(sourceScenes || {}).forEach(([seqKey, list]) => {
        if (!Array.isArray(list)) return;
        const seqIdx = parseInt(seqKey, 10);
        const seqNum =
            Array.isArray(sequences) && Number.isInteger(seqIdx) && sequences[seqIdx]?.number
                ? Number(sequences[seqIdx].number)
                : Number.isInteger(seqIdx)
                  ? seqIdx + 1
                  : 1;
        nextScenes[seqKey] = list
            .filter((sc) => sc && !sc.is_bridge_scene)
            .map((sc, idx) => {
                const numStr = `${seqNum}.${idx + 1}`;
                return {
                    ...sc,
                    id: numStr,
                    number: numStr,
                    ...(Array.isArray(sc.cast_ids)
                        ? { cast_ids: filterCastArr(sc.cast_ids, true) }
                        : {}),
                    ...(Array.isArray(sc.characters_present)
                        ? { characters_present: filterCastArr(sc.characters_present, false) }
                        : {})
                };
            });
    });
    return nextScenes;
}

export {
    cleanCastBoardForRollback,
    cleanSequencesForRollback,
    resetLongformStateForRollback
} from './rollbackLongform';
