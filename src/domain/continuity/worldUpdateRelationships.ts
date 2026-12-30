/**
 * @module domain/continuity/worldUpdateRelationships
 * Pairwise relationship endpoint updates with trust clamping and hidden-tension lifecycle.
 */

import { resolveRelationshipEndpoints } from './entityIds';
import { compareSceneCoordinates } from './ledgerCoordinates';
import type {
    RelationshipHistorySnapshot,
    RelationshipRecord,
    RelationshipUpdateDelta,
    WorldUpdateStoryState
} from './worldUpdateTypes';

const BASELINE_CHAPTER_RE = /starting|initial|manual|act structure|directive/i;

function extractHistoryCoord(entry: RelationshipHistorySnapshot): string | null {
    if (typeof entry.coord === 'string' && entry.coord.trim()) {
        return entry.coord.trim();
    }
    const ch = String(entry.chapter || '').trim();
    if (!ch || BASELINE_CHAPTER_RE.test(ch)) return '0.0';
    const dotMatch = ch.match(/(\d+)\.(\d+)/);
    if (dotMatch) return `${dotMatch[1]}.${dotMatch[2]}`;
    const sceneMatch = ch.match(/Scene\s+(\d+)/i);
    if (sceneMatch) return `1.${sceneMatch[1]}`;
    return null;
}

function hasSceneHistory(history: RelationshipHistorySnapshot[]): boolean {
    return history.some((entry) => {
        const c = extractHistoryCoord(entry);
        return Boolean(c && c !== '0.0');
    });
}

function sortHistoryEntries(history: RelationshipHistorySnapshot[]): RelationshipHistorySnapshot[] {
    return history
        .map((entry, idx) => ({ entry, idx, coord: extractHistoryCoord(entry) }))
        .sort((a, b) => {
            if (!a.coord && !b.coord) return a.idx - b.idx;
            if (!a.coord) return -1;
            if (!b.coord) return 1;
            const cmp = compareSceneCoordinates(a.coord, b.coord);
            return cmp !== 0 ? cmp : a.idx - b.idx;
        })
        .map((item) => item.entry);
}

export function syncWorldUpdateRelationships<TStory extends WorldUpdateStoryState>(
    baseStory: TStory,
    relationshipUpdates: RelationshipUpdateDelta[] | undefined,
    newCast: Array<{ name?: string }>,
    activeActNum: number | string,
    activeSceneNum: number | string
): Record<string, RelationshipRecord> {
    const newRels: Record<string, RelationshipRecord> = { ...(baseStory.relationships || {}) };
    const sceneCoord = String(activeSceneNum ?? '1.1').trim() || '1.1';
    const chapterLabel = `Act ${activeActNum}, Scene ${activeSceneNum}`;

    if (relationshipUpdates) {
        relationshipUpdates.forEach((up) => {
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
                    const existed = Boolean(newRels[key]);
                    if (!existed) {
                        newRels[key] = {
                            current: '',
                            created_coord: sceneCoord,
                            history: []
                        };
                    } else {
                        const prev = newRels[key];
                        const prevHistory = Array.isArray(prev.history) ? [...prev.history] : [];
                        const hadSceneUpdates = hasSceneHistory(prevHistory);
                        newRels[key] = {
                            ...prev,
                            history: prevHistory,
                            ...(!hadSceneUpdates && prev.initial_feeling === undefined
                                ? { initial_feeling: prev.current || '' }
                                : {}),
                            ...(!hadSceneUpdates && prev.initial_hidden_tension === undefined
                                ? { initial_hidden_tension: prev.hidden_tension ?? null }
                                : {}),
                            ...(!hadSceneUpdates &&
                            prev.initial_trust_level === undefined &&
                            prev.trust_level !== undefined
                                ? { initial_trust_level: prev.trust_level }
                                : {})
                        };
                    }

                    const rel = newRels[key];
                    const priorEntries = rel.history.filter((h) => {
                        const c = extractHistoryCoord(h);
                        return !c || c === '0.0' || compareSceneCoordinates(c, sceneCoord) < 0;
                    });
                    const latestPrior = priorEntries[priorEntries.length - 1];

                    let nextTrust: number | undefined =
                        typeof latestPrior?.trust_level === 'number'
                            ? latestPrior.trust_level
                            : typeof rel.initial_trust_level === 'number'
                              ? rel.initial_trust_level
                              : typeof rel.trust_level === 'number'
                                ? rel.trust_level
                                : undefined;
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
                            nextTrust = Math.max(1, Math.min(10, Math.round(parsedTrust)));
                        }
                    }

                    let nextTension: string | null | undefined =
                        latestPrior && latestPrior.hidden_tension !== undefined
                            ? latestPrior.hidden_tension
                            : rel.initial_hidden_tension !== undefined
                              ? rel.initial_hidden_tension
                              : rel.hidden_tension;
                    let tensionExplicitlyCleared = false;
                    if (up.hidden_tension !== undefined) {
                        const trimmedTension =
                            typeof up.hidden_tension === 'string' ? up.hidden_tension.trim() : '';
                        if (
                            up.hidden_tension === null ||
                            trimmedTension.length === 0 ||
                            /^(?:none|null|n\/a|resolved)$/i.test(trimmedTension)
                        ) {
                            nextTension = null;
                            tensionExplicitlyCleared = true;
                        } else {
                            nextTension = trimmedTension;
                        }
                    }

                    const newSnapshot: RelationshipHistorySnapshot = {
                        chapter: chapterLabel,
                        coord: sceneCoord,
                        change: `${up.new_feeling || ''} (${up.trigger || ''})`,
                        feeling: up.new_feeling || '',
                        ...(nextTrust !== undefined ? { trust_level: nextTrust } : {}),
                        ...(nextTension !== undefined ? { hidden_tension: nextTension } : {})
                    };

                    const filteredHistory = rel.history.filter(
                        (h) => extractHistoryCoord(h) !== sceneCoord && h.chapter !== chapterLabel
                    );
                    filteredHistory.push(newSnapshot);
                    const sortedHistory = sortHistoryEntries(filteredHistory);
                    rel.history = sortedHistory;

                    const headEntry = sortedHistory[sortedHistory.length - 1];
                    const isHeadThisScene = headEntry === newSnapshot;
                    if (isHeadThisScene) {
                        rel.current = up.new_feeling || '';
                        if (nextTrust !== undefined) rel.trust_level = nextTrust;
                        if (tensionExplicitlyCleared || nextTension === null) {
                            delete rel.hidden_tension;
                        } else if (typeof nextTension === 'string' && nextTension.length > 0) {
                            rel.hidden_tension = nextTension;
                        }
                    } else if (headEntry) {
                        if (typeof headEntry.feeling === 'string') {
                            rel.current = headEntry.feeling;
                        }
                        if (typeof headEntry.trust_level === 'number') {
                            rel.trust_level = headEntry.trust_level;
                        }
                        if (headEntry.hidden_tension === null) {
                            delete rel.hidden_tension;
                        } else if (typeof headEntry.hidden_tension === 'string' && headEntry.hidden_tension) {
                            rel.hidden_tension = headEntry.hidden_tension;
                        }
                    }
                }
            }
        });
    }
    return newRels;
}
