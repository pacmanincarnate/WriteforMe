/**
 * @module domain/continuity/sceneMemoryQuery
 * Reverse-chronological recent scene memory queries over canonical `story_memory.scenes`
 * with fallback to completed sequence scenes.
 */

import { compareSceneCoordinates } from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';

export interface RecentSceneMemoryEntry {
    scene_id: string;
    title?: string;
    summary: string;
}

/** Queries canonical `story_memory.scenes` (with fallback to completed sequence scenes) in reverse chronological order. */
export function queryRecentSceneMemory(
    storyState: ContinuityStoryState = {},
    opts: { entityNames?: string[]; query?: string; limit?: number; beforeCoord?: string } = {}
): RecentSceneMemoryEntry[] {
    const { entityNames = [], query = '', limit = 5, beforeCoord } = opts;
    const cleanEntities = (Array.isArray(entityNames) ? entityNames : [])
        .map((e) => String(e || '').toLowerCase().trim())
        .filter(Boolean);
    const cleanQuery = String(query || '').toLowerCase().trim();

    const collected: Array<RecentSceneMemoryEntry & { sortOrder: number; searchText: string }> = [];
    const mem = (storyState as Record<string, unknown>).story_memory as
        | { scenes?: unknown }
        | undefined;
    const rawMemScenes = mem?.scenes;

    if (rawMemScenes) {
        const list: Array<Record<string, unknown>> = Array.isArray(rawMemScenes)
            ? (rawMemScenes as Array<Record<string, unknown>>)
            : typeof rawMemScenes === 'object'
              ? Object.values(rawMemScenes as Record<string, Record<string, unknown>>)
              : [];

        list.forEach((sc, idx) => {
            if (!sc || typeof sc !== 'object') return;
            const summary = String(sc.synopsis || sc.summary || '').trim();
            if (!summary) return;
            const sceneId = String(sc.sceneNumber || sc.coord || sc.key || '').trim();
            const seqIdx = Number(sc.seqIdx) || 0;
            const sceneIdx = Number(sc.sceneIdx) || 0;
            const entryCoord =
                sceneId || `${seqIdx + 1}.${sceneIdx + 1}`;
            if (beforeCoord && compareSceneCoordinates(entryCoord, beforeCoord, storyState) >= 0) {
                return;
            }
            const title = typeof sc.title === 'string' ? sc.title.trim() : undefined;
            const sortOrder =
                seqIdx > 0 || sceneIdx > 0
                    ? seqIdx * 1000 + sceneIdx
                    : Number(sc.updatedAt) || idx + 1;
            const pov = String(sc.pov || sc.pov_character || '');
            collected.push({
                scene_id: sceneId,
                title,
                summary,
                sortOrder,
                searchText: `${sceneId} ${title || ''} ${pov} ${summary}`.toLowerCase()
            });
        });
    }

    if (collected.length === 0 && Array.isArray(storyState.sequences)) {
        (storyState.sequences as Array<Record<string, unknown>>).forEach((seq, sIdx) => {
            const seqNum = Number(seq?.number) || sIdx + 1;
            const scenes = Array.isArray(seq?.scenes)
                ? (seq.scenes as Array<Record<string, unknown>>)
                : [];
            scenes.forEach((scn, scIdx) => {
                if (!scn || typeof scn !== 'object') return;
                const summary = String(scn.summary || scn.synopsis || '').trim();
                if (!summary) return;
                const sceneId = String(scn.number || `${seqNum}.${scIdx + 1}`).trim();
                if (beforeCoord && compareSceneCoordinates(sceneId, beforeCoord, storyState) >= 0) {
                    return;
                }
                const title = typeof scn.title === 'string' ? scn.title.trim() : undefined;
                const pov = String(scn.pov_character || '');
                collected.push({
                    scene_id: sceneId,
                    title,
                    summary,
                    sortOrder: seqNum * 1000 + (scIdx + 1),
                    searchText: `${sceneId} ${title || ''} ${pov} ${summary}`.toLowerCase()
                });
            });
        });
    }

    collected.sort((a, b) => b.sortOrder - a.sortOrder);

    const matches: RecentSceneMemoryEntry[] = [];
    for (const item of collected) {
        let isMatch = false;
        if (cleanEntities.length > 0 && cleanEntities.some((en) => item.searchText.includes(en))) {
            isMatch = true;
        }
        if (cleanQuery && item.searchText.includes(cleanQuery)) {
            isMatch = true;
        }
        if (isMatch || (cleanEntities.length === 0 && !cleanQuery)) {
            matches.push({
                scene_id: item.scene_id,
                ...(item.title ? { title: item.title } : {}),
                summary: item.summary
            });
            if (matches.length >= limit) break;
        }
    }
    return matches;
}
