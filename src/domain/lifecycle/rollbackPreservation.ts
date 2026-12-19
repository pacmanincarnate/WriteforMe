/**
 * @module domain/lifecycle/rollbackPreservation
 * Pure pre-writing preservation, cast cleaning, relationship rewinding, and scene filtering helpers for rollback.
 */

import type { SecretEntry, Sequence } from '@/types';
import { extractBaselineText, rollbackCastTimelineToCoord } from '@/domain/cast';
import type {
    RollbackCastMember,
    RollbackLoreItem,
    RollbackRelationshipEntry,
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
    if (
        topic === 'Status Quo Setting' ||
        topic === 'World Bible Setting' ||
        mergedFrom === 'Status Quo Setting'
    ) {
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
            (cloned.topic === 'Status Quo Setting' ||
                cloned.merged_from_topic === 'Status Quo Setting') &&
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
    if (id.startsWith('char_')) return false;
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

/** Strips prose-time `[New]:` mutations and post-setup event bullets from preserved cast profiles. */
export function cleanPreservedCastMember(char: RollbackCastMember): RollbackCastMember {
    if (!char.details || typeof char.details !== 'object') {
        return { ...char };
    }
    const rolled = rollbackCastTimelineToCoord(char, '0.0');
    const nextDetails: NonNullable<RollbackCastMember['details']> = {
        ...(rolled.details || {})
    };
    if (!Array.isArray(nextDetails.history_entries) && typeof nextDetails.history === 'string') {
        nextDetails.history = extractBaselineText(nextDetails.history, 'history');
    }
    if (
        !Array.isArray(nextDetails.story_event_entries) &&
        typeof nextDetails.story_events === 'string'
    ) {
        if (nextDetails.story_events.startsWith('Identified in conceptual worldbuilding')) {
            nextDetails.story_events = 'Identified in conceptual worldbuilding';
        } else if (nextDetails.story_events.startsWith('Newly added to cast.')) {
            nextDetails.story_events = 'Newly added to cast.';
        } else {
            nextDetails.story_events = extractBaselineText(
                nextDetails.story_events,
                'story_events'
            );
        }
    }
    delete (nextDetails as Record<string, unknown>)['goals'];
    return { ...rolled, details: nextDetails };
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
            if (chap === 'Act 1, Starting' || chap === 'Manual' || chap === 'Initial') return true;
            if (!clearActs && chap === 'Act Structure planning') return true;
            return false;
        });
        if (origHistory.length > 0 && keptHistory.length === 0) {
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
        nextRels[key] = {
            ...rel,
            current: restoredCurrent,
            history: keptHistory.map((h) => ({ ...h }))
        };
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
