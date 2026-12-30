/**
 * @module domain/lifecycle/temporalEntityProjectors
 * Entity-level point-in-time projectors for `cast`, `character_states`, and `relationships`
 * strictly prior to `targetCoord` (with optional inclusive cast-timeline mode for non-rewrite tools).
 */

import {
    compareCastTimelineCoords,
    eventsDigestOf,
    extractBaselineText,
    isBaselineOrUserCoord,
    isCastFieldLocked,
    renderCastTimelineText
} from '@/domain/cast';
import {
    compareSceneCoordinates,
    parseSceneCoordinates
} from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type {
    CastDetails,
    CastMember,
    CastTimelineEntry,
    Relationship,
    RelationshipHistoryEntry,
    UnifiedStoryMemory
} from '@/types';
import { rebuildBaselineCharacterStates } from './rollbackPreservation';
import type { RollbackCastMember } from './rollbackStageConfig';

export type TemporalProjectionMode = 'prose' | 'scene_plan';

export interface TemporalProjectionOptions {
    mode?: TemporalProjectionMode;
    /** When true in `scene_plan` mode, also strips embedded `scenes` on sequences after `seqIdx`. */
    stripFutureSequenceScenes?: boolean;
    /** When true, preserves `<= targetCoord` entries in cast `history_entries` / `story_event_entries` (used for non-rewrite dossier lookups). */
    inclusiveCastTimeline?: boolean;
}

const BASELINE_REL_CHAPTER_RE = /starting|initial|manual|act structure|directive/i;

function parseProseKey(key: string): { seqIdx: number; sceneIdx: number } | null {
    const legacy = /^(\d+)-0-(\d+)$/.exec(key);
    if (legacy) return { seqIdx: parseInt(legacy[1], 10), sceneIdx: parseInt(legacy[2], 10) };
    const std = /^(\d+)-(\d+)$/.exec(key);
    if (std) return { seqIdx: parseInt(std[1], 10), sceneIdx: parseInt(std[2], 10) };
    return null;
}

export function isSceneKeyStrictlyBefore(
    key: string,
    cutoffSeqIdx: number,
    cutoffSceneIdx: number
): boolean {
    const parsed = parseProseKey(key);
    if (!parsed) return false;
    if (parsed.seqIdx < cutoffSeqIdx) return true;
    if (parsed.seqIdx > cutoffSeqIdx) return false;
    return parsed.sceneIdx < cutoffSceneIdx;
}

/** Extracts the chronological coordinate of a relationship history entry, or `'0.0'` for baseline entries. */
export function extractRelationshipHistoryCoord(
    entry: RelationshipHistoryEntry | null | undefined
): string | null {
    if (!entry || typeof entry !== 'object') return null;
    if (typeof entry.coord === 'string' && entry.coord.trim()) {
        return entry.coord.trim();
    }
    const ch = String(entry.chapter || '').trim();
    if (!ch || BASELINE_REL_CHAPTER_RE.test(ch)) return '0.0';
    const dotMatch = ch.match(/(\d+)\.(\d+)/);
    if (dotMatch) return `${dotMatch[1]}.${dotMatch[2]}`;
    const sceneMatch = ch.match(/Scene\s+(\d+)/i);
    if (sceneMatch) return `1.${sceneMatch[1]}`;
    return null;
}

function storyHasProseAtOrAfter(
    storyState: Record<string, unknown> | undefined,
    cutoffSeqIdx: number,
    cutoffSceneIdx: number
): boolean {
    const prose = storyState?.prose;
    if (!prose || typeof prose !== 'object') return false;
    return Object.entries(prose as Record<string, unknown>).some(([key, val]) => {
        const text =
            typeof val === 'string'
                ? val.trim()
                : val && typeof val === 'object'
                  ? String(
                        (val as Record<string, unknown>).final ||
                            (val as Record<string, unknown>).prose ||
                            (val as Record<string, unknown>).text ||
                            ''
                    ).trim()
                  : '';
        if (!text) return false;
        return !isSceneKeyStrictlyBefore(key, cutoffSeqIdx, cutoffSceneIdx);
    });
}

function collectFutureAliasesByEntity(
    memory: UnifiedStoryMemory | undefined,
    targetCoord: unknown,
    storyState: ContinuityStoryState,
    mode: TemporalProjectionMode
): Map<string, Set<string>> {
    const map = new Map<string, Set<string>>();
    if (!memory || memory.version !== 1 || !Array.isArray(memory.alias_records)) return map;
    const target = parseSceneCoordinates(targetCoord, storyState);

    for (const rec of memory.alias_records) {
        if (!rec || !rec.alias || !rec.created_coord || rec.created_coord === '0.0') continue;
        const isFuture =
            mode === 'scene_plan'
                ? parseSceneCoordinates(rec.created_coord, storyState).sequence >= target.sequence
                : compareSceneCoordinates(rec.created_coord, targetCoord, storyState) >= 0;
        if (!isFuture) continue;
        const ent = memory.entities[rec.entity_id];
        const keys = [rec.entity_id, ent?.canonical_name]
            .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
            .map((k) => k.trim().toLowerCase());
        for (const key of keys) {
            const set = map.get(key) || new Set<string>();
            set.add(rec.alias.trim().toLowerCase());
            map.set(key, set);
        }
    }
    return map;
}

function filterCastTimelineEntries(
    entries: ReadonlyArray<CastTimelineEntry>,
    targetCoord: unknown,
    dropLegacyInitProseAtStart: boolean,
    inclusive: boolean
): CastTimelineEntry[] {
    return entries.filter((entry) => {
        if (!entry || typeof entry !== 'object') return false;
        const coord = typeof entry.coord === 'string' ? entry.coord.trim() : '';
        if (!coord) return false;
        if (coord.toLowerCase() === 'user' || entry.source === 'user') return true;
        if (isBaselineOrUserCoord(coord)) {
            if (dropLegacyInitProseAtStart && entry.source === 'init') return false;
            return true;
        }
        const cmp = compareCastTimelineCoords(coord, targetCoord);
        return inclusive ? cmp <= 0 : cmp < 0;
    });
}

/** Projects `story.cast` strictly prior to `targetCoord`. */
export function projectCastBeforeCoord(
    cast: ReadonlyArray<CastMember> | null | undefined,
    targetCoord: unknown,
    storyState: Record<string, unknown> = {},
    opts: TemporalProjectionOptions = {}
): CastMember[] {
    if (!Array.isArray(cast)) return [];
    const mode: TemporalProjectionMode = opts.mode || 'prose';
    const inclusiveCastTimeline = Boolean(opts.inclusiveCastTimeline);
    const contStory = storyState as ContinuityStoryState;
    const target = parseSceneCoordinates(targetCoord, contStory);
    const cutoffSeqIdx = Math.max(0, target.sequence - 1);
    const cutoffSceneIdx = mode === 'scene_plan' ? 0 : Math.max(0, target.scene - 1);
    const isAtVeryStart = target.sequence <= 1 && (mode === 'scene_plan' || target.scene <= 1);
    const hasFutureOrCurrentProse = storyHasProseAtOrAfter(storyState, cutoffSeqIdx, cutoffSceneIdx);
    const futureAliasMap = collectFutureAliasesByEntity(
        storyState.memory as UnifiedStoryMemory | undefined,
        targetCoord,
        contStory,
        mode
    );

    const out: CastMember[] = [];
    for (let idx = 0; idx < cast.length; idx++) {
        const char = cast[idx];
        if (!char || typeof char !== 'object') continue;

        if (char.spawned_dynamically === true && char.created_coord && char.created_coord !== '0.0') {
            const spawnedCoord = parseSceneCoordinates(char.created_coord, contStory);
            const isFutureSpawn =
                mode === 'scene_plan'
                    ? spawnedCoord.sequence >= target.sequence
                    : compareSceneCoordinates(char.created_coord, targetCoord, contStory) >= 0;
            if (isFutureSpawn) continue;
        }

        const nextChar: CastMember & Record<string, unknown> = { ...char };

        if (Array.isArray(char.aliases) && char.aliases.length > 0 && futureAliasMap.size > 0) {
            const idKey = String(char.id || '').trim().toLowerCase();
            const nameKey = String(char.name || '').trim().toLowerCase();
            const blocked = new Set<string>([
                ...(idKey && futureAliasMap.has(idKey) ? futureAliasMap.get(idKey)! : []),
                ...(nameKey && futureAliasMap.has(nameKey) ? futureAliasMap.get(nameKey)! : [])
            ]);
            if (blocked.size > 0) {
                nextChar.aliases = char.aliases.filter(
                    (a: string) => typeof a === 'string' && !blocked.has(a.trim().toLowerCase())
                );
            }
        }

        let charHadFutureEntries = false;
        if (char.details && typeof char.details === 'object') {
            const nextDetails: CastDetails = { ...char.details };
            const dropLegacyInitAtStart = isAtVeryStart && hasFutureOrCurrentProse;

            if (Array.isArray(char.details.history_entries)) {
                const keptHistory = filterCastTimelineEntries(
                    char.details.history_entries,
                    targetCoord,
                    dropLegacyInitAtStart,
                    inclusiveCastTimeline
                );
                if (keptHistory.length < char.details.history_entries.length) {
                    charHadFutureEntries = true;
                }
                const baseline = extractBaselineText(char.details.history, 'history');
                nextDetails.history_entries = keptHistory;
                nextDetails.history = renderCastTimelineText(baseline, keptHistory, 'history');
            } else if (isAtVeryStart && hasFutureOrCurrentProse && typeof char.details.history === 'string') {
                nextDetails.history = extractBaselineText(char.details.history, 'history');
            }

            if (Array.isArray(char.details.story_event_entries)) {
                const keptEvents = filterCastTimelineEntries(
                    char.details.story_event_entries,
                    targetCoord,
                    dropLegacyInitAtStart,
                    inclusiveCastTimeline
                );
                if (keptEvents.length < char.details.story_event_entries.length) {
                    charHadFutureEntries = true;
                }
                const digest = eventsDigestOf(char.details);
                const digestCmp = digest ? compareCastTimelineCoords(digest.through, targetCoord) : 1;
                const keepDigest =
                    !isAtVeryStart && Boolean(digest && (inclusiveCastTimeline ? digestCmp <= 0 : digestCmp < 0));
                if (!keepDigest) delete nextDetails.story_events_digest;
                const baseline = extractBaselineText(char.details.story_events, 'story_events');
                nextDetails.story_event_entries = keptEvents;
                nextDetails.story_events = renderCastTimelineText(
                    baseline,
                    keptEvents,
                    'story_events',
                    keepDigest ? digest : undefined
                );
            } else {
                const digest = eventsDigestOf(char.details);
                if (
                    digest &&
                    (isAtVeryStart || compareCastTimelineCoords(digest.through, targetCoord) >= 0)
                ) {
                    delete nextDetails.story_events_digest;
                    charHadFutureEntries = true;
                }
                if (isAtVeryStart && hasFutureOrCurrentProse && typeof char.details.story_events === 'string') {
                    nextDetails.story_events = extractBaselineText(
                        char.details.story_events,
                        'story_events'
                    );
                }
            }

            if (Array.isArray(char.details.desire_entries) && char.details.desire_entries.length > 0) {
                const priorDesires = char.details.desire_entries
                    .filter((d: CastTimelineEntry) => d && d.coord && compareCastTimelineCoords(d.coord, targetCoord) < 0)
                    .sort((a: CastTimelineEntry, b: CastTimelineEntry) =>
                        compareCastTimelineCoords(a.coord, b.coord)
                    );
                nextDetails.desire_entries = priorDesires;
                if (priorDesires.length > 0) {
                    nextChar.core_desire = priorDesires[priorDesires.length - 1].text;
                } else if (typeof char.initial_core_desire === 'string') {
                    nextChar.core_desire = char.initial_core_desire;
                } else if (
                    !isCastFieldLocked(
                        storyState as { user_edited?: Record<string, boolean | undefined> },
                        char,
                        'core_desire',
                        idx
                    )
                ) {
                    nextChar.core_desire = '';
                }
            } else if (hasFutureOrCurrentProse || charHadFutureEntries) {
                if (typeof char.initial_core_desire === 'string') {
                    nextChar.core_desire = char.initial_core_desire;
                } else if (
                    !isCastFieldLocked(
                        storyState as { user_edited?: Record<string, boolean | undefined> },
                        char,
                        'core_desire',
                        idx
                    )
                ) {
                    nextChar.core_desire = '';
                }
            }

            nextChar.details = nextDetails;
        } else if (hasFutureOrCurrentProse) {
            if (typeof char.initial_core_desire === 'string') {
                nextChar.core_desire = char.initial_core_desire;
            } else if (
                !isCastFieldLocked(
                    storyState as { user_edited?: Record<string, boolean | undefined> },
                    char,
                    'core_desire',
                    idx
                )
            ) {
                nextChar.core_desire = '';
            }
        }

        out.push(nextChar);
    }
    return out;
}

/** Projects `story.character_states` strictly prior to `targetCoord`. */
export function projectCharacterStatesBeforeCoord(
    story: Record<string, unknown>,
    targetCoord: unknown,
    projectedCast?: ReadonlyArray<CastMember>
): Record<string, Record<string, unknown>> {
    const rawStates =
        story?.character_states && typeof story.character_states === 'object'
            ? (story.character_states as Record<string, Record<string, unknown>>)
            : {};
    const contStory = story as ContinuityStoryState;
    const castList = projectedCast || (Array.isArray(story?.cast) ? (story.cast as CastMember[]) : []);
    const baseline = rebuildBaselineCharacterStates(castList as ReadonlyArray<RollbackCastMember>);
    const allowedCastLower = new Set(
        castList.map((c) => String(c?.name || '').trim().toLowerCase()).filter(Boolean)
    );

    const projected: Record<string, Record<string, unknown>> = {};
    for (const [key, cs] of Object.entries(rawStates)) {
        if (!cs || typeof cs !== 'object') continue;
        const cName = String(cs.name || key).trim();
        const nameLower = cName.toLowerCase();
        const snapshots =
            cs.snapshots && typeof cs.snapshots === 'object'
                ? (cs.snapshots as Record<string, Record<string, unknown>>)
                : null;

        if (snapshots && Object.keys(snapshots).length > 0) {
            const priorCoords = Object.keys(snapshots)
                .filter((c) => compareSceneCoordinates(c, targetCoord, contStory) < 0)
                .sort((a, b) => compareSceneCoordinates(a, b, contStory));
            if (priorCoords.length > 0) {
                const latestCoord = priorCoords[priorCoords.length - 1];
                projected[key] = {
                    ...cs,
                    ...snapshots[latestCoord],
                    name: cName,
                    last_updated_scene: latestCoord
                };
                delete projected[key].snapshots;
                continue;
            }
            if (baseline[cName] || baseline[key]) {
                projected[key] = baseline[cName] || baseline[key];
            } else if (allowedCastLower.has(nameLower)) {
                projected[key] = {
                    name: cName,
                    role: cs.role || '',
                    physical_state: 'Baseline active condition',
                    emotional_state: 'Baseline tension',
                    location: 'Starting status quo',
                    unresolved_tension: ''
                };
            }
            continue;
        }

        const lastUpdated = typeof cs.last_updated_scene === 'string' ? cs.last_updated_scene.trim() : '';
        if (
            !lastUpdated ||
            lastUpdated === '0.0' ||
            compareSceneCoordinates(lastUpdated, targetCoord, contStory) < 0
        ) {
            projected[key] = { ...cs };
        } else if (baseline[cName] || baseline[key]) {
            projected[key] = baseline[cName] || baseline[key];
        }
    }

    return projected;
}

/** Projects `story.relationships` strictly prior to `targetCoord`. */
export function projectRelationshipsBeforeCoord(
    relationships: Record<string, Relationship> | null | undefined,
    targetCoord: unknown,
    removedCastNames?: ReadonlyArray<string>,
    storyState: ContinuityStoryState = {}
): Record<string, Relationship> {
    if (!relationships || typeof relationships !== 'object') return {};
    const removedNamesLower = new Set(
        (removedCastNames || []).map((n) => String(n || '').trim().toLowerCase()).filter(Boolean)
    );
    const projected: Record<string, Relationship> = {};

    for (const [key, rel] of Object.entries(relationships)) {
        if (!rel || typeof rel !== 'object') continue;
        if (removedNamesLower.size > 0) {
            const parts = key.split('->');
            if (parts.length === 2) {
                if (
                    removedNamesLower.has(parts[0].trim().toLowerCase()) ||
                    removedNamesLower.has(parts[1].trim().toLowerCase())
                ) {
                    continue;
                }
            }
        }
        if (
            typeof rel.created_coord === 'string' &&
            rel.created_coord.trim() &&
            rel.created_coord !== '0.0' &&
            compareSceneCoordinates(rel.created_coord, targetCoord, storyState) >= 0
        ) {
            continue;
        }

        const origHistory = Array.isArray(rel.history) ? rel.history : [];
        const keptHistory = origHistory.filter((entry) => {
            const c = extractRelationshipHistoryCoord(entry);
            if (!c || c === '0.0') return true;
            return compareSceneCoordinates(c, targetCoord, storyState) < 0;
        });

        if (origHistory.length > 0 && keptHistory.length === 0) continue;

        const strippedFuture = origHistory.length > keptHistory.length;
        const latestKept = keptHistory[keptHistory.length - 1];
        const nextRel: Relationship = { ...rel, history: keptHistory.map((h) => ({ ...h })) };

        if (latestKept && typeof latestKept.feeling === 'string' && latestKept.feeling.trim()) {
            nextRel.current = latestKept.feeling;
        } else if (strippedFuture) {
            if (keptHistory.length > 0) {
                const lastChange = String(latestKept?.change || '').trim();
                const isInitialOnly = keptHistory.every(
                    (h) => extractRelationshipHistoryCoord(h) === '0.0'
                );
                if (isInitialOnly && rel.initial_feeling) {
                    nextRel.current = rel.initial_feeling;
                } else if (lastChange) {
                    nextRel.current = lastChange.replace(/\s*\([^)]*\)\s*$/, '').trim() || lastChange;
                } else {
                    nextRel.current = rel.initial_feeling || 'Initial dynamic established in status quo';
                }
            } else {
                nextRel.current = rel.initial_feeling || rel.current || '';
            }
        }

        if (latestKept && typeof latestKept.trust_level === 'number') {
            nextRel.trust_level = latestKept.trust_level;
        } else if (strippedFuture) {
            nextRel.trust_level = rel.initial_trust_level !== undefined ? rel.initial_trust_level : 5;
        }

        if (latestKept && latestKept.hidden_tension !== undefined) {
            if (latestKept.hidden_tension === null || latestKept.hidden_tension === '') {
                delete nextRel.hidden_tension;
            } else {
                nextRel.hidden_tension = latestKept.hidden_tension;
            }
        } else if (strippedFuture) {
            if (rel.initial_hidden_tension !== undefined) {
                if (rel.initial_hidden_tension === null || rel.initial_hidden_tension === '') {
                    delete nextRel.hidden_tension;
                } else {
                    nextRel.hidden_tension = rel.initial_hidden_tension;
                }
            } else {
                delete nextRel.hidden_tension;
            }
        }

        projected[key] = nextRel;
    }

    return projected;
}
