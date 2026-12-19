/**
 * @module domain/lifecycle/migrationCastAndLinks
 * Migration schema types, alias cast deduplication, relationship endpoint cleanup, and graph ID remapping.
 */

import type { Act, CastMember, Sequence, Story, StoryMemory } from '@/types';
import { findCastMember, normalizeEntityId, resolveRelationshipEndpoints } from '@/domain/continuity/entityIds';

export interface MigrationCastMember extends CastMember {
    user_edited_cadence?: boolean;
    user_edited_reference_text?: boolean;
    reference_text?: string;
    voice_seed?: number;
    vocal_cadence?: string;
    interview_psychology?: string;
    deep_profile?: string;
    canonical_interview_voice?: string;
    details?: {
        deep_profile?: string;
        goals?: string;
        [key: string]: unknown;
    };
}

export interface LegacyChapterInput {
    title?: string;
    sequence_function?: string;
    dramatic_question?: string;
    tactical_question?: string;
    description?: string;
    chapter_objective?: string;
    sequence_objective?: string;
    threads_advanced?: unknown[];
    characters_in_focus?: unknown[];
    chapter_climax?: string;
    sequence_climax?: string;
    ending_hook?: string;
}

export interface MigratedStory extends Partial<Omit<Story, 'scenes' | 'beats' | 'prose' | 'cast' | 'lore' | 'sequences'>> {
    chapters?: Record<string, LegacyChapterInput[]> | LegacyChapterInput[][];
    continuity_ledger?: Array<Record<string, unknown>>;
    knowledge_graph?: { nodes: unknown[]; edges: unknown[] };
    event_log?: unknown[];
    lore?: Array<Record<string, unknown>>;
    sequences?: Sequence[];
    acts?: Act[];
    scenes?: Record<string, unknown>;
    beats?: Record<string, unknown>;
    prose?: Record<string, unknown>;
    cast?: MigrationCastMember[];
    user_edited?: Record<string, boolean | undefined>;
    narrator_vocal_cadence?: string;
    narrator_voice_seed?: number;
    character_states?: Record<string, Record<string, unknown>>;
    target_word_count?: number;
    book_type?: string;
    length_control?: Record<string, unknown>;
    generation_ranges?: {
        scenes_per_sequence?: { min: number; max: number; justification: string };
        [key: string]: unknown;
    };
    story_so_far?: string;
    story_memory?: StoryMemory;
    slop_allowlist?: string[];
    editorial_harness?: {
        customConstitutionOverrides?: unknown;
        constitution?: {
            intentionalOverrides?: unknown;
            [key: string]: unknown;
        };
        novelignore?: unknown;
        [key: string]: unknown;
    } | null;
    [key: string]: unknown;
}

export function deduplicateAliasCastMembers(story: MigratedStory): {
    nameRemap: Map<string, string>;
    idRemap: Map<string, string>;
} {
    const nameRemap = new Map<string, string>();
    const idRemap = new Map<string, string>();
    if (!Array.isArray(story.cast) || story.cast.length < 2) {
        return { nameRemap, idRemap };
    }

    const deduped: MigrationCastMember[] = [];
    for (const member of story.cast) {
        if (!member || !member.name) {
            if (member) deduped.push(member);
            continue;
        }
        const canonical = findCastMember(member.name, deduped);
        if (!canonical) {
            deduped.push(member);
            continue;
        }

        const canonName = String(canonical.name || '').trim();
        const dupName = String(member.name || '').trim();
        const aliasSet = new Set<string>(
            Array.isArray(canonical.aliases)
                ? canonical.aliases.map((a) => String(a || '').trim()).filter(Boolean)
                : []
        );
        if (dupName && dupName.toLowerCase() !== canonName.toLowerCase()) {
            aliasSet.add(dupName);
        }
        if (Array.isArray(member.aliases)) {
            member.aliases.forEach((a) => {
                const clean = String(a || '').trim();
                if (clean && clean.toLowerCase() !== canonName.toLowerCase()) {
                    aliasSet.add(clean);
                }
            });
        }
        if (aliasSet.size > 0) {
            canonical.aliases = Array.from(aliasSet);
        }

        const dupHistory = String(member.details?.history || '').trim();
        if (dupHistory && !String(canonical.details?.history || '').trim()) {
            canonical.details = { ...(canonical.details || {}), history: dupHistory };
        }

        const dupEvents = (member as Record<string, unknown>).story_events;
        const canonEvents = (canonical as Record<string, unknown>).story_events;
        if (
            Array.isArray(dupEvents) &&
            dupEvents.length > 0 &&
            (!Array.isArray(canonEvents) || canonEvents.length === 0)
        ) {
            (canonical as Record<string, unknown>).story_events = [...dupEvents];
        }

        if (dupName && dupName.toLowerCase() !== canonName.toLowerCase()) {
            nameRemap.set(dupName.toLowerCase(), canonName);
        }
        const canonId = normalizeEntityId(canonical.id || canonName);
        const dupId = normalizeEntityId(member.id || dupName);
        const dupNameId = normalizeEntityId(dupName);
        if (dupId && dupId !== canonId) idRemap.set(dupId, canonId);
        if (dupNameId && dupNameId !== canonId) idRemap.set(dupNameId, canonId);
    }

    story.cast = deduped;

    if (nameRemap.size > 0 && story.character_states && typeof story.character_states === 'object') {
        for (const [key, state] of Object.entries(story.character_states)) {
            const mapped = nameRemap.get(key.trim().toLowerCase());
            if (!mapped || !state || typeof state !== 'object') continue;
            const existing = story.character_states[mapped];
            if (!existing || typeof existing !== 'object') {
                story.character_states[mapped] = { ...state, name: mapped };
            } else {
                for (const [field, val] of Object.entries(state)) {
                    if (field === 'name') continue;
                    if (
                        (existing[field] === undefined || existing[field] === '') &&
                        val !== undefined &&
                        val !== ''
                    ) {
                        existing[field] = val;
                    }
                }
            }
            delete story.character_states[key];
        }
    }

    return { nameRemap, idRemap };
}

function isNullishTension(val: unknown): boolean {
    if (val === null || val === undefined) return true;
    const trimmed = String(val).trim();
    return trimmed.length === 0 || /^(?:none|null|n\/a|resolved)$/i.test(trimmed);
}

function parseValidTrustLevel(val: unknown): number | undefined {
    if (val === null || val === undefined) return undefined;
    if (typeof val === 'string' && val.trim().length === 0) return undefined;
    const num = Number(val);
    return Number.isFinite(num) ? num : undefined;
}

export function cleanupLegacyRelationships(story: MigratedStory): void {
    const rels = story.relationships;
    const cast = Array.isArray(story.cast) ? story.cast : [];
    if (!rels || typeof rels !== 'object' || Array.isArray(rels) || cast.length === 0) return;

    const cleaned: Record<string, Record<string, unknown>> = {};

    const mergeEntry = (key: string, entry: Record<string, unknown>) => {
        const entryHistory = Array.isArray(entry.history) ? entry.history : [];
        const entryTrust = parseValidTrustLevel(entry.trust_level);
        const entryTension = isNullishTension(entry.hidden_tension)
            ? undefined
            : String(entry.hidden_tension).trim();

        const existing = cleaned[key];
        if (!existing) {
            const copy: Record<string, unknown> = {
                ...entry,
                history: [...entryHistory]
            };
            if (entryTrust !== undefined) copy.trust_level = entryTrust;
            else delete copy.trust_level;
            if (entryTension !== undefined) copy.hidden_tension = entryTension;
            else delete copy.hidden_tension;
            cleaned[key] = copy;
            return;
        }

        const existingHistory = Array.isArray(existing.history) ? existing.history : [];
        existing.history = [...existingHistory, ...entryHistory];
        if (!String(existing.current || '').trim() && String(entry.current || '').trim()) {
            existing.current = entry.current;
        }
        const existingTrust = parseValidTrustLevel(existing.trust_level);
        if (existingTrust === undefined && entryTrust !== undefined) {
            existing.trust_level = entryTrust;
        }
        if (isNullishTension(existing.hidden_tension)) {
            if (entryTension !== undefined) existing.hidden_tension = entryTension;
            else delete existing.hidden_tension;
        }
    };

    for (const [relKey, rawEntry] of Object.entries(
        rels as Record<string, Record<string, unknown>>
    )) {
        if (!rawEntry || typeof rawEntry !== 'object') {
            cleaned[relKey] = rawEntry;
            continue;
        }
        const parts = relKey.split('->');
        const hasArrow = parts.length >= 2;
        if (!hasArrow && !rawEntry.from && !rawEntry.to) {
            cleaned[relKey] = rawEntry;
            continue;
        }
        const rawFrom = hasArrow ? parts[0].trim() : String(rawEntry.from || '').trim();
        const rawTo = hasArrow
            ? parts.slice(1).join('->').trim()
            : String(rawEntry.to || '').trim();
        if (!rawFrom || !rawTo) continue;

        const { from: resolvedFroms, to: resolvedTos } = resolveRelationshipEndpoints(
            rawFrom,
            rawTo,
            cast
        );
        if (resolvedFroms.length === 0 || resolvedTos.length === 0) continue;

        for (const cFrom of resolvedFroms) {
            for (const cTo of resolvedTos) {
                if (cFrom === cTo) continue;
                mergeEntry(`${cFrom}->${cTo}`, rawEntry);
            }
        }
    }

    story.relationships = cleaned;
}

export function remapSceneCharactersPresent(
    story: MigratedStory,
    nameRemap: Map<string, string>
): void {
    if (nameRemap.size === 0) return;
    const remapList = (list: unknown): unknown => {
        if (!Array.isArray(list)) return list;
        const seen = new Set<string>();
        const out: string[] = [];
        for (const item of list) {
            const raw = String(item || '').trim();
            if (!raw) continue;
            const mapped = nameRemap.get(raw.toLowerCase()) || raw;
            const key = mapped.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                out.push(mapped);
            }
        }
        return out;
    };

    const updateScene = (sc: unknown) => {
        if (!sc || typeof sc !== 'object') return;
        const rec = sc as Record<string, unknown>;
        if (Array.isArray(rec.characters_present)) {
            rec.characters_present = remapList(rec.characters_present);
        }
    };

    if (Array.isArray(story.sequences)) {
        story.sequences.forEach((seq) => {
            if (Array.isArray(seq?.scenes)) seq.scenes.forEach(updateScene);
        });
    }
    if (story.scenes && typeof story.scenes === 'object') {
        Object.values(story.scenes).forEach((list) => {
            if (Array.isArray(list)) list.forEach(updateScene);
        });
    }
    if (Array.isArray((story as Record<string, unknown>).bridge_scenes)) {
        ((story as Record<string, unknown>).bridge_scenes as unknown[]).forEach(updateScene);
    }
}

export function remapEpistemicGraphReferences(
    story: MigratedStory,
    idRemap: Map<string, string>
): void {
    if (idRemap.size === 0 || !story.epistemic_graph || typeof story.epistemic_graph !== 'object') {
        return;
    }
    const graph = story.epistemic_graph as Record<string, unknown>;
    const remapId = (val: unknown): unknown => {
        if (typeof val !== 'string') return val;
        return idRemap.get(val) || idRemap.get(normalizeEntityId(val)) || val;
    };

    if (graph.entities && typeof graph.entities === 'object') {
        const entities = graph.entities as Record<string, unknown>;
        for (const entityKey of Object.keys(entities)) {
            if (idRemap.has(entityKey) || idRemap.has(normalizeEntityId(entityKey))) {
                delete entities[entityKey];
            }
        }
    }
    if (graph.propositions && typeof graph.propositions === 'object') {
        Object.values(graph.propositions as Record<string, Record<string, unknown>>).forEach(
            (prop) => {
                if (!prop || typeof prop !== 'object') return;
                if (prop.subject_id) prop.subject_id = String(remapId(prop.subject_id));
                if (prop.object_id) prop.object_id = String(remapId(prop.object_id));
            }
        );
    }
    if (Array.isArray(graph.holds_belief_edges)) {
        graph.holds_belief_edges.forEach((edge: Record<string, unknown>) => {
            if (!edge || typeof edge !== 'object') return;
            if (edge.holder_id) edge.holder_id = String(remapId(edge.holder_id));
            if (edge.source_agent_id) edge.source_agent_id = remapId(edge.source_agent_id);
        });
    }
    if (Array.isArray(graph.second_order_edges)) {
        graph.second_order_edges.forEach((edge: Record<string, unknown>) => {
            if (!edge || typeof edge !== 'object') return;
            if (edge.observer_id) edge.observer_id = String(remapId(edge.observer_id));
            if (edge.target_agent_id) edge.target_agent_id = String(remapId(edge.target_agent_id));
        });
    }
}
