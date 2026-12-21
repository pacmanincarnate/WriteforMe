/**
 * @module domain/memory/settingResolver
 * Deterministic resolver mapping free-text scene blueprint settings, cast, and mentions
 * to canonical entity IDs in `UnifiedStoryMemory`.
 */

import { findCastMember, normalizeEntityId } from '@/domain/continuity/castMemberMatching';
import type { CastMember, SceneBlueprint } from '@/types';
import type { TrackedEntity, UnifiedStoryMemory } from '@/types/memory';
import { followMergedEntityId, normalizeEntityName } from './entityCollisionGuard';

export interface ResolvedSceneEntities {
    settingId: string | null;
    presentCharacterIds: string[];
    mentionedCharacterIds: string[];
    groupIds: string[];
    connectorIds: string[];
}

function liveEntitiesOf(memory: UnifiedStoryMemory): TrackedEntity[] {
    return Object.values(memory.entities).filter((e) => !e.merged_into_id);
}

function matchPlaceEntity(
    memory: UnifiedStoryMemory,
    settingId: string | undefined,
    settingText: string
): string | null {
    if (settingId && memory.entities[settingId]) {
        const real = followMergedEntityId(memory, settingId);
        if (memory.entities[real]?.primitive === 'place') return real;
    }
    const clean = String(settingText || '').trim();
    if (!clean) return null;
    const lower = clean.toLowerCase();
    const norm = normalizeEntityName(clean);
    const places = liveEntitiesOf(memory).filter((e) => e.primitive === 'place');

    // 1. Exact ID / canonical name / alias match
    const exact = places.find((p) => {
        if (p.id === clean) return true;
        if (p.canonical_name.toLowerCase() === lower) return true;
        if (p.aliases.some((a) => a.toLowerCase() === lower)) return true;
        return normalizeEntityName(p.canonical_name).fullKey === norm.fullKey && Boolean(norm.fullKey);
    });
    if (exact) return exact.id;

    // 2. Longest substring match of canonical name or alias inside free-text setting
    let best: TrackedEntity | null = null;
    let bestLen = 0;
    for (const p of places) {
        const names = [p.canonical_name, ...p.aliases];
        for (const candidate of names) {
            const cLower = candidate.trim().toLowerCase();
            if (cLower.length < 3) continue;
            if (lower.includes(cLower) && cLower.length > bestLen) {
                best = p;
                bestLen = cLower.length;
            }
        }
    }
    if (best) return best.id;

    // 3. Head-noun match (only if unique to avoid mis-linking)
    if (norm.headNounKey.length >= 4) {
        const headMatches = places.filter(
            (p) => normalizeEntityName(p.canonical_name).headNounKey === norm.headNounKey
        );
        if (headMatches.length === 1) return headMatches[0].id;
    }

    return null;
}

/** Collects searchable lowercase blueprint text for entity/object mention checks. */
export function collectBlueprintTextBlob(scene: Record<string, unknown> | null | undefined): string {
    if (!scene) return '';
    return [
        scene.title,
        scene.goal,
        scene.objective,
        scene.scene_events,
        scene.opening_state,
        scene.entrance_conditions,
        scene.opening_bridge,
        scene.transition_jump,
        scene.staging_and_atmosphere,
        scene.atmospheric_overview
    ]
        .filter((v) => typeof v === 'string' && v.trim().length > 0)
        .join('\n')
        .toLowerCase();
}

function textMentionsName(blob: string, name: string): boolean {
    const clean = name.trim().toLowerCase();
    if (clean.length < 3) return false;
    return blob.includes(clean);
}

/**
 * Resolves a scene blueprint's setting, present characters, mentioned characters,
 * active groups, and travel-relevant connectors to canonical entity IDs.
 */
export function resolveBlueprintEntities(
    memory: UnifiedStoryMemory,
    cast: readonly CastMember[] | null | undefined,
    scene: (SceneBlueprint & Record<string, unknown>) | null | undefined,
    prevSettingId?: string | null
): ResolvedSceneEntities {
    if (!scene) {
        return {
            settingId: null,
            presentCharacterIds: [],
            mentionedCharacterIds: [],
            groupIds: [],
            connectorIds: []
        };
    }

    const settingText = String(scene.setting || scene.location || '').trim();
    const settingId = matchPlaceEntity(memory, scene.setting_id, settingText);

    const presentSet = new Set<string>();
    const pushCastName = (raw: unknown) => {
        if (!raw) return;
        const member = findCastMember(raw, cast);
        const id = member ? normalizeEntityId(member.id || member.name) : normalizeEntityId(raw);
        if (id && id !== 'entity_unknown') presentSet.add(followMergedEntityId(memory, id));
    };
    if (scene.pov_character) pushCastName(scene.pov_character);
    if (Array.isArray(scene.characters_present)) scene.characters_present.forEach(pushCastName);
    if (Array.isArray(scene.cast_ids)) scene.cast_ids.forEach(pushCastName);

    const blob = collectBlueprintTextBlob(scene);
    const mentionedSet = new Set<string>();
    for (const c of cast || []) {
        if (!c?.name) continue;
        const id = followMergedEntityId(memory, normalizeEntityId(c.id || c.name));
        if (presentSet.has(id)) continue;
        const names = [c.name, ...(Array.isArray(c.aliases) ? c.aliases : [])];
        if (names.some((n) => typeof n === 'string' && textMentionsName(blob, n))) {
            mentionedSet.add(id);
        }
    }

    const live = liveEntitiesOf(memory);
    const groupIds = live
        .filter((e) => e.primitive === 'group')
        .filter((g) => [g.canonical_name, ...g.aliases].some((n) => textMentionsName(blob, n)))
        .map((g) => g.id);

    const prevReal = prevSettingId ? followMergedEntityId(memory, prevSettingId) : null;
    const isTravel = Boolean(prevReal && settingId && prevReal !== settingId);
    const connectorIds = live
        .filter((e) => e.primitive === 'connector')
        .filter((conn) => {
            const links = conn.connects_place_ids || [];
            if (isTravel && settingId && prevReal && links.includes(settingId) && links.includes(prevReal)) {
                return true;
            }
            if (settingId && links.includes(settingId) && isTravel) return true;
            return [conn.canonical_name, ...conn.aliases].some((n) => textMentionsName(blob, n));
        })
        .map((c) => c.id);

    return {
        settingId,
        presentCharacterIds: Array.from(presentSet),
        mentionedCharacterIds: Array.from(mentionedSet),
        groupIds,
        connectorIds
    };
}
