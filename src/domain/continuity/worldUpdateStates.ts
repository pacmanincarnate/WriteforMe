/**
 * @module domain/continuity/worldUpdateStates
 * Living character state synchronization: physical/emotional state, tension, and location
 * updates plus baseline seeding for newly introduced characters.
 */

import { resolveStateName, type StateCastLike } from './characterStates';
import type { NewCharacterDelta, WorldUpdateStoryState } from './worldUpdateTypes';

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
    return newCharStates;
}
