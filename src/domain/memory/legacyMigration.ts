/**
 * @module domain/memory/legacyMigration
 * Deterministic, idempotent auto-migration from legacy `story.lore`,
 * `story.continuity_ledger`, and `story.epistemic_graph` into `story.memory`.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { normalizeEntityId } from '@/domain/continuity/entityIds';
import type { EpistemicGraph } from '@/domain/continuity/epistemicGraphTypes';
import {
    deduplicateActiveBeliefEdges,
    initEpistemicGraph,
    normalizeEpistemicGraphShape
} from '@/domain/continuity/epistemicGraphUtils';
import { formatSceneCoord, parseSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import type {
    CanonCategory,
    CanonEntry,
    CanonScope,
    UnifiedStoryMemory
} from '@/types/memory';
import { isStatusQuoTopic, resolveCanonSubjectAndFacet } from './canonKeyHelpers';
import { resolveOrCreateEntity } from './entityCollisionGuard';
import {
    commitPinnedFlag,
    createEmptyUnifiedMemory,
    ensureCharacterRefEntity
} from './stateStore';

export interface LegacyStoryFields {
    lore?: Array<Record<string, unknown>>;
    continuity_ledger?: Array<Record<string, unknown>>;
    pending_lore?: Array<Record<string, unknown>>;
}

export type LegacyMigratableStory = ContinuityStoryState &
    LegacyStoryFields & {
        memory?: UnifiedStoryMemory;
    };

function inferCanonScope(topic: string, category: string, description: string): CanonScope {
    const joined = `${topic} ${category} ${description}`.toLowerCase();
    if (
        joined.includes('status quo') ||
        joined.includes('world bible') ||
        joined.includes('rule') ||
        joined.includes('axiom') ||
        joined.includes('magic') ||
        joined.includes('law') ||
        joined.includes('system') ||
        joined.includes('imported')
    ) {
        return 'global';
    }
    if (joined.includes('region') || joined.includes('city') || joined.includes('kingdom')) {
        return 'regional';
    }
    if (joined.includes('place') || joined.includes('room') || joined.includes('building')) {
        return 'local';
    }
    return 'global';
}

function inferCanonCategory(topic: string, rawCategory: string): CanonCategory | string {
    const text = `${rawCategory} ${topic}`.toLowerCase();
    if (/rule|law|axiom|taboo/.test(text)) return 'world_rule';
    if (/magic|tech|system|physics/.test(text)) return 'system';
    if (/faction|guild|agency|institution|syndicate|order/.test(text)) return 'faction';
    if (/history|past|war|treaty|origin/.test(text)) return 'history';
    if (/culture|tradition|custom|religion|language/.test(text)) return 'culture';
    if (/geography|place|location|region|city|harbor|building/.test(text)) return 'geography';
    if (rawCategory.trim()) return rawCategory.trim().toLowerCase().replace(/\s+/g, '_');
    return 'general';
}

function legacyLoreCoord(item: Record<string, unknown>, story: LegacyMigratableStory): string {
    const act = Number(item.valid_from_act || 0);
    const scn = Number(item.valid_from_scene || 0);
    if (act <= 1 && scn <= 1) return '0.0';
    const seqForAct = (story.sequences || []).find((s) => Number(s.parent_act) === act);
    const seqNum = Number(seqForAct?.number || act || 1);
    return formatSceneCoord(seqNum, Math.max(1, scn));
}

function inferLegacyEntityPrimitive(
    category: string
): 'place' | 'object' | 'group' | 'world' {
    const c = category.toLowerCase();
    if (/place|location|setting|geography|room|building/.test(c)) return 'place';
    if (/object|item|weapon|key|artifact|document/.test(c)) return 'object';
    if (/faction|group|guild|agency/.test(c)) return 'group';
    return 'world';
}

function resolveLegacyOwnerCharId(
    entry: Record<string, unknown>,
    castList: ReadonlyArray<{ id?: string; name?: string }>,
    memory: UnifiedStoryMemory
): string | null {
    const candidates: string[] = [];
    for (const raw of [entry.entity_id, entry.character, entry.owner]) {
        if (typeof raw === 'string' && raw.trim()) candidates.push(raw.trim());
    }
    if (Array.isArray(entry.related_entities)) {
        for (const raw of entry.related_entities) {
            if (typeof raw === 'string' && raw.trim()) candidates.push(raw.trim());
        }
    }
    for (const cand of candidates) {
        const lower = cand.toLowerCase();
        const castMatch = castList.find(
            (m) =>
                m &&
                ((m.name && m.name.trim().toLowerCase() === lower) ||
                    (m.id && m.id.trim().toLowerCase() === lower))
        );
        if (castMatch?.name) {
            const ref = ensureCharacterRefEntity(memory, { id: castMatch.id, name: castMatch.name }, '0.0');
            return ref.id;
        }
        if (memory.entities[cand] && memory.entities[cand].primitive === 'character_ref') {
            return cand;
        }
    }
    return null;
}

function hashStableId(prefix: string, seed: string, index: number): string {
    let h = 5381;
    for (let i = 0; i < seed.length; i++) {
        h = ((h << 5) + h + seed.charCodeAt(i)) | 0;
    }
    return `${prefix}_${(h >>> 0).toString(36)}_${index}`;
}

/**
 * Idempotently migrates a legacy story (`lore`, `continuity_ledger`, `epistemic_graph`)
 * into `story.memory`. Safe to invoke repeatedly during hydration or tests.
 */
export function migrateLegacyStoryToUnifiedMemory(
    story: LegacyMigratableStory | null | undefined
): UnifiedStoryMemory {
    if (!story || typeof story !== 'object') return createEmptyUnifiedMemory();

    const alreadyInitialized = Boolean(story.memory && story.memory.version === 1);
    const memory: UnifiedStoryMemory = alreadyInitialized
        ? story.memory!
        : createEmptyUnifiedMemory();

    if (!memory.entities[WORLD_SINGLETON_ID]) {
        memory.entities[WORLD_SINGLETON_ID] = {
            id: WORLD_SINGLETON_ID,
            primitive: 'world',
            subtype: 'global',
            canonical_name: 'World',
            aliases: [],
            created_coord: '0.0',
            merged_into_id: null
        };
    }

    // Always keep character_ref links aligned with story.cast
    const castList = Array.isArray(story.cast) ? story.cast : [];
    for (const member of castList) {
        if (member && member.name) {
            ensureCharacterRefEntity(memory, member, '0.0');
        }
    }

    if (alreadyInitialized) {
        story.memory = memory;
        return memory;
    }

    // 1. Migrate legacy `story.lore` -> `user_canon` CanonEntry records
    const loreList = Array.isArray(story.lore) ? story.lore : [];
    loreList.forEach((raw, idx) => {
        if (!raw || typeof raw !== 'object') return;
        const item = raw as Record<string, unknown>;
        const topic = String(item.topic || item.title || '').trim();
        const statement = String(item.detail || item.content || item.text || '').trim();
        if (!statement && !topic) return;
        const description = String(item.description || '').trim();
        const rawCategory = String(item.category || '').trim();
        const coord = legacyLoreCoord(item, story);
        const entryId =
            typeof item.id === 'string' && item.id.trim()
                ? item.id.trim()
                : hashStableId('canon_leg', `${topic}|${statement}`, idx);
        const category = inferCanonCategory(topic, rawCategory);
        const finalStatement = statement || topic;
        const { primaryEntityId, facet, canonKey } = resolveCanonSubjectAndFacet(memory, {
            entity_ids: [WORLD_SINGLETON_ID],
            category,
            topic,
            statement: finalStatement
        });
        const entry: CanonEntry = {
            id: entryId,
            ...(topic ? { topic } : {}),
            statement: finalStatement,
            entity_ids: [WORLD_SINGLETON_ID],
            primary_entity_id: primaryEntityId,
            facet,
            canon_key: canonKey,
            category,
            scope: inferCanonScope(topic, rawCategory, description),
            authority: 'user_canon',
            salience: isStatusQuoTopic(topic) ? 0.95 : 0.75,
            created_coord: coord,
            valid_from_coord: coord,
            parent_canon_id: null,
            status: 'active',
            ...(typeof item.docTitle === 'string' && item.docTitle ? { doc_title: item.docTitle } : {}),
            ...(typeof item.sectionTitle === 'string' && item.sectionTitle
                ? { section_title: item.sectionTitle }
                : {})
        };
        memory.canon_entries.push(entry);
    });

    // 2. Migrate unresolved `story.continuity_ledger` entries (opinions -> GESM, facts -> slots/flags/canon)
    const ledger = Array.isArray(story.continuity_ledger) ? story.continuity_ledger : [];
    const opinionEntries = ledger.filter(
        (raw) =>
            raw &&
            typeof raw === 'object' &&
            (raw as Record<string, unknown>).status !== 'resolved' &&
            !(raw as Record<string, unknown>).resolved_at_scene &&
            String((raw as Record<string, unknown>).category || '').trim().toLowerCase() === 'opinion'
    ) as Array<Record<string, unknown>>;
    if (opinionEntries.length > 0) {
        const graph = initEpistemicGraph(story);
        const propositions = graph.propositions || {};
        const holds = Array.isArray(graph.holds_belief_edges) ? graph.holds_belief_edges : [];
        const toId = (raw: unknown): string => normalizeEntityId(String(raw || 'entity_world'));
        opinionEntries.forEach((entry, lIdx) => {
            const claimText = String(entry.value ?? entry.detail ?? entry.description ?? '').trim();
            if (!claimText) return;
            const rawHolder =
                entry.character ||
                entry.entity_id ||
                entry.from_character ||
                castList[0]?.name ||
                'Protagonist';
            const holderId = toId(rawHolder);
            const slug = String(entry.key || `op_${lIdx}`)
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '_')
                .replace(/^_|_$/g, '')
                .slice(0, 36);
            const propOpId = `prop_opinion_${slug}`;
            const parsedCoord = parseSceneCoordinates(entry.source_scene || entry, story);
            const acquiredCoord =
                parsedCoord && parsedCoord.sequence > 0
                    ? formatSceneCoord(parsedCoord.sequence, parsedCoord.scene || 1)
                    : '0.0';
            if (!propositions[propOpId]) {
                propositions[propOpId] = {
                    id: propOpId,
                    subject_id: holderId,
                    predicate: 'HOLDS_OPINION',
                    object_id: entry.to_character ? toId(entry.to_character) : 'entity_world',
                    claim_text: claimText,
                    benign_behavioral_tell: '',
                    benign_cover_interpretation: '',
                    objective_truth: 'UNRESOLVED',
                    world_valid_from_scene: acquiredCoord,
                    world_valid_to_scene: null,
                    activation_context: ['INTERPERSONAL_CONFLICT', 'DIALOGUE'],
                    tell_seeded_scenes: []
                };
            }
            if (!holds.some((e) => e.holder_id === holderId && e.proposition_id === propOpId)) {
                holds.push({
                    id: `hb_opinion_${slug}_${holderId}`,
                    holder_id: holderId,
                    proposition_id: propOpId,
                    stance: 'BELIEVES_TRUE',
                    confidence: 0.8,
                    source_type: 'INFERRED',
                    source_agent_id: null,
                    acquired_at_scene: acquiredCoord,
                    invalidated_at_scene: null,
                    emotional_charge: 0.6
                });
            }
        });
        graph.propositions = propositions;
        graph.holds_belief_edges = holds;
        normalizeEpistemicGraphShape(graph);
        deduplicateActiveBeliefEdges(graph, story);
        story.epistemic_graph = graph;
    }

    ledger.forEach((raw, idx) => {
        if (!raw || typeof raw !== 'object') return;
        const entry = raw as Record<string, unknown>;
        if (entry.status === 'resolved' || entry.resolved_at_scene) return;
        const cat = String(entry.category || '').trim().toLowerCase();
        if (cat === 'opinion') return;

        const key = String(entry.key || entry.subject || entry.name || '').trim();
        const value = String(entry.value || entry.detail || entry.fact || entry.description || '').trim();
        if (!key && !value) return;

        const parsed = parseSceneCoordinates(entry.source_scene || entry, story);
        const coord =
            parsed.sequence > 0 ? formatSceneCoord(parsed.sequence, parsed.scene || 1) : '0.0';
        const persistence = String(entry.persistence || '').toLowerCase();

        if (persistence === 'permanent' && /rule|lore|axiom|law|place|setting|geography/.test(cat)) {
            memory.canon_entries.push({
                id: hashStableId('canon_ldg', `${key}|${value}`, idx),
                ...(key ? { topic: key } : {}),
                statement: value || key,
                entity_ids: [WORLD_SINGLETON_ID],
                category: inferCanonCategory(key, cat),
                scope: cat.includes('place') ? 'local' : 'global',
                authority: 'prose_derived',
                salience: 0.65,
                created_coord: coord,
                valid_from_coord: coord,
                parent_canon_id: null,
                status: 'active'
            });
            return;
        }

        const primitive = inferLegacyEntityPrimitive(cat);
        const ownerCharId = resolveLegacyOwnerCharId(entry, castList, memory);
        let entityId = ownerCharId || WORLD_SINGLETON_ID;
        if (primitive !== 'world' && key) {
            const res = resolveOrCreateEntity(
                memory,
                {
                    primitive,
                    canonical_name: key,
                    ...(primitive === 'object' && ownerCharId ? { attached_to: ownerCharId } : {})
                },
                coord
            );
            if (res.id) entityId = res.id;
        }
        commitPinnedFlag(
            memory,
            {
                entity_id: entityId,
                statement: key && value && value !== key ? `${key}: ${value}` : value || key
            },
            coord
        );
    });

    // 3. Sync existing non-character GESM entities into memory.entities
    const graph = story.epistemic_graph as EpistemicGraph | null | undefined;
    if (graph?.entities && typeof graph.entities === 'object') {
        for (const [id, gEnt] of Object.entries(graph.entities)) {
            if (!gEnt || id === 'meta_reader' || memory.entities[id]) continue;
            if (gEnt.type === 'character' || id.startsWith('char_')) continue;
            const prim =
                gEnt.type === 'place' || gEnt.type === 'location'
                    ? 'place'
                    : gEnt.type === 'group' || gEnt.type === 'faction'
                      ? 'group'
                      : gEnt.type === 'connector'
                        ? 'connector'
                        : 'object';
            resolveOrCreateEntity(
                memory,
                {
                    id,
                    primitive: prim,
                    canonical_name: gEnt.name || id
                },
                '0.0'
            );
        }
    }

    story.memory = memory;
    delete story.continuity_ledger;
    delete story.pending_lore;
    return memory;
}
