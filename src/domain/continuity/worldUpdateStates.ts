/**
 * @module domain/continuity/worldUpdateStates
 * Living character state synchronization: physical/emotional state, tension, and location
 * updates plus baseline seeding for newly introduced characters.
 */

import { resolveStateName, type StateCastLike } from './characterStates';
import { compareSceneCoordinates } from './ledgerCoordinates';
import type {
    CharacterStateEntry,
    CharacterStateSnapshot,
    NewCharacterDelta,
    WorldUpdateStoryState
} from './worldUpdateTypes';

function findLatestSnapshotBefore(
    snapshots: Record<string, CharacterStateSnapshot>,
    targetCoord: string
): CharacterStateSnapshot | null {
    const priorCoords = Object.keys(snapshots)
        .filter((c) => compareSceneCoordinates(c, targetCoord) < 0)
        .sort((a, b) => compareSceneCoordinates(a, b));
    if (priorCoords.length === 0) return null;
    return snapshots[priorCoords[priorCoords.length - 1]] || null;
}

function deriveHeadFromSnapshots(
    baseEntry: Partial<CharacterStateEntry>,
    name: string,
    snapshots: Record<string, CharacterStateSnapshot>,
    fallbackCoord: string
): CharacterStateEntry {
    const sortedCoords = Object.keys(snapshots).sort((a, b) => compareSceneCoordinates(a, b));
    const latestCoord = sortedCoords[sortedCoords.length - 1] || fallbackCoord;
    const latest = snapshots[latestCoord];
    return {
        ...baseEntry,
        name,
        physical_state: latest?.physical_state ?? baseEntry.physical_state ?? 'Active condition',
        emotional_state: latest?.emotional_state ?? baseEntry.emotional_state ?? 'Composed',
        unresolved_tension: latest?.unresolved_tension ?? baseEntry.unresolved_tension ?? '',
        location: latest?.location ?? baseEntry.location ?? '',
        ...(latest?.goals !== undefined ? { goals: latest.goals } : {}),
        last_updated_scene: latestCoord,
        snapshots
    };
}

export function syncWorldUpdateCharacterStates<TStory extends WorldUpdateStoryState>(
    baseStory: TStory,
    updates: {
        character_state_updates?: Array<{
            name?: string;
            character_name?: string;
            character?: string;
            physical_state?: string;
            emotional_state?: string;
            unresolved_tension?: string;
            location?: string;
        }>;
        new_characters?: NewCharacterDelta[];
    },
    newCast: NewCharacterDelta[],
    activeSceneNum: number | string
): Record<string, CharacterStateEntry> {
    const newCharStates: Record<string, CharacterStateEntry> = {
        ...(baseStory.character_states || {})
    };
    const sceneCoord = String(activeSceneNum ?? '1.1').trim() || '1.1';

    if (updates.character_state_updates && Array.isArray(updates.character_state_updates)) {
        updates.character_state_updates.forEach((csu) => {
            const cName = resolveStateName(
                csu.name || csu.character_name || csu.character,
                newCast as StateCastLike[]
            );
            if (!cName) return;
            const prev = newCharStates[cName];
            const snapshots: Record<string, CharacterStateSnapshot> = {
                ...(prev?.snapshots || {})
            };
            // Preserve legacy head snapshot at its recorded scene before adding this scene's snapshot
            if (
                prev &&
                prev.last_updated_scene &&
                !snapshots[prev.last_updated_scene] &&
                prev.last_updated_scene !== '0.0'
            ) {
                snapshots[prev.last_updated_scene] = {
                    physical_state: prev.physical_state || 'Active condition',
                    emotional_state: prev.emotional_state || 'Composed',
                    unresolved_tension: prev.unresolved_tension || '',
                    location: prev.location || '',
                    ...(prev.goals !== undefined ? { goals: prev.goals } : {})
                };
            }
            const priorSnap = findLatestSnapshotBefore(snapshots, sceneCoord);
            const canUsePrevHeadAsFallback = Boolean(
                prev &&
                    (!prev.last_updated_scene ||
                        compareSceneCoordinates(prev.last_updated_scene, sceneCoord) < 0)
            );
            const fallbackSource = priorSnap || (canUsePrevHeadAsFallback ? prev : null);
            snapshots[sceneCoord] = {
                physical_state:
                    csu.physical_state || fallbackSource?.physical_state || 'Active condition',
                emotional_state:
                    csu.emotional_state || fallbackSource?.emotional_state || 'Composed',
                unresolved_tension:
                    csu.unresolved_tension || fallbackSource?.unresolved_tension || '',
                location: csu.location || fallbackSource?.location || ''
            };
            newCharStates[cName] = deriveHeadFromSnapshots(prev || {}, cName, snapshots, sceneCoord);
        });
    }

    if (updates.new_characters && Array.isArray(updates.new_characters)) {
        updates.new_characters.forEach((nc) => {
            if (!nc || !nc.name) return;
            if (!newCharStates[nc.name]) {
                const snap: CharacterStateSnapshot = {
                    physical_state: 'Active condition',
                    emotional_state: nc.core_flaw || 'Composed',
                    unresolved_tension: nc.core_flaw || '',
                    location: 'Active scene'
                };
                newCharStates[nc.name] = {
                    name: nc.name,
                    role: nc.role || 'Supporting Character',
                    ...snap,
                    last_updated_scene: sceneCoord,
                    snapshots: { [sceneCoord]: snap }
                };
            }
        });
    }
    return newCharStates;
}
