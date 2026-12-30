/**
 * @module pipeline/postSceneExtraction
 * Two-call cache-shared post-scene extractor (`Archivist (1/2)` & `Archivist (2/2)`).
 * Both calls share the exact immutable `PROMPTS.postSceneMemorySystem` and a
 * byte-identical frozen context prefix ending in `CACHE_POINT`, placing pass-specific
 * task instructions strictly AFTER `CACHE_POINT` so the KV prefix cache hits 100%.
 */

import { MEMORY_LIMITS, WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import {
    formatArchivistBlueprintContext,
    formatStoryRegisterXml,
    normalizeEntityId,
    selectActivePropositionsForPrompt,
    type CastUpdateDelta,
    type ContinuityStoryState,
    type NewCharacterDelta,
    type RelationshipUpdateDelta
} from '@/domain/continuity';
import { compareSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import {
    buildEntityHandleTable,
    filterRegistryForStory,
    formatActiveRegistryForPrompt,
    formatEntityHandle,
    formatScopedKeyForPrompt,
    formatStoryClockLabel,
    queryActivePinnedFlagsAt,
    queryActiveSlotsAt,
    textMatchesEntityLabel,
    type EntityHandleTable
} from '@/domain/memory';
import { CACHE_POINT, takeCachePoint } from '@/domain/prompt/cacheLayout';
import { formatLongformContinuityAddendum, type SerialSceneReport } from '@/domain/serial';
import type { SeriesSceneReport } from '@/domain/series';
import type { ActiveCastMember } from '@/domain/story';
import { PROMPTS } from '@/prompts';
import type { CanonChronology, CanonFacet, EntityPrimitive, PinnedFlagKind, Story, TimeOfDay, TrackedEntity, UnifiedStoryMemory } from '@/types';
import { extractTag } from '@/utils';
import { asArray, asRecord, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { tryParseJsonWithSanitize } from './postSceneVerify';

export interface PostSceneNarrativePayload {
    scene_synopsis?: string;
    scene_importance?: number | string;
    cast_updates?: CastUpdateDelta[];
    new_characters?: NewCharacterDelta[];
    character_state_updates?: Array<{
        name?: string;
        character_name?: string;
        character?: string;
        physical_state?: string;
        emotional_state?: string;
        unresolved_tension?: string;
        location?: string;
    }>;
    relationship_updates?: RelationshipUpdateDelta[];
    epistemic_transitions?: Array<Record<string, unknown>>;
    open_thread_updates?: SeriesSceneReport['open_thread_updates'];
    new_thread_candidates?: SeriesSceneReport['new_thread_candidates'];
    secret_events?: SeriesSceneReport['secret_events'];
    serial_thread_notes?: SerialSceneReport['serial_thread_notes'];
}

export interface PostSceneWorldPayload {
    continuity_handoff?: string[];
    entity_creations?: Array<{
        temp_id?: string;
        primitive?: EntityPrimitive;
        subtype?: string;
        canonical_name?: string;
        aliases?: string[];
        parent_place_id?: string | null;
        connects_place_ids?: string[] | null;
        attached_to?: string | null;
        owner_id?: string | null;
        qualifiers?: string;
    }>;
    alias_additions?: Array<{ entity_id?: string; alias?: string }>;
    slot_updates?: Array<{
        entity_id?: string;
        slot_key?: string;
        value?: string;
        detail_note?: string;
        quote_evidence?: string;
    }>;
    custody_transfers?: Array<{
        object_id?: string;
        to_holder_id?: string;
        quote_evidence?: string;
    }>;
    pinned_flag_creations?: Array<{
        entity_id?: string;
        flag_key?: string;
        flag_kind?: PinnedFlagKind;
        due_day?: number | null;
        statement?: string;
        quote_evidence?: string;
    }>;
    resolved_pinned_flag_ids?: string[];
    emergent_canon?: Array<{
        category?: string;
        topic?: string;
        statement?: string;
        entity_ids?: string[];
        primary_entity_id?: string | null;
        facet?: CanonFacet;
        scope?: 'global' | 'regional' | 'local';
        chronology?: CanonChronology;
        quote_evidence?: string;
    }>;
}

export interface PostSceneExtractionResult {
    narrative: PostSceneNarrativePayload | null;
    world: PostSceneWorldPayload | null;
    frozenPrefix: string;
    call1Prompt: string;
    call2Prompt: string;
    preScannedEntityIds: string[];
    handleTable: EntityHandleTable;
}

/** Robust JSON parser handling optional `<archived_facts>` / `<response>` tags, code fences, and stray commas. */
export function parseArchivistJson<T>(raw: string | null | undefined): T | null {
    if (!raw || typeof raw !== 'string') return null;
    const tagged = extractTag(raw, 'archived_facts') || extractTag(raw, 'response');
    if (tagged) {
        const parsedTagged = tryParseJsonWithSanitize<T>(tagged);
        if (parsedTagged) return parsedTagged;
    }
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    return firstBrace !== -1 && lastBrace > firstBrace
        ? tryParseJsonWithSanitize<T>(cleaned.slice(firstBrace, lastBrace + 1))
        : null;
}

const GENERIC_PRESCAN_OBJECT_NOUNS = new Set([
    'item', 'thing', 'stuff', 'piece', 'part', 'door', 'room', 'wall', 'floor',
    'chair', 'table', 'glass', 'bottle', 'phone', 'light', 'cord', 'note', 'card',
    'paper', 'book', 'hand', 'head', 'face', 'body', 'line', 'side', 'back', 'open',
    'closed', 'dark', 'cold', 'warm', 'good', 'main', 'front', 'house', 'home'
]);

function buildUniqueObjectCueTokens(memory: UnifiedStoryMemory): Map<string, string[]> {
    const tokenOwners = new Map<string, Set<string>>();
    for (const ent of Object.values(memory.entities)) {
        if (!ent || ent.merged_into_id || ent.primitive !== 'object') continue;
        const baseName = ent.canonical_name.replace(/\([^)]*\)/g, ' ');
        const tokens = baseName
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((t) => t.length >= 4 && !GENERIC_PRESCAN_OBJECT_NOUNS.has(t));
        for (const tok of new Set(tokens)) {
            const set = tokenOwners.get(tok) || new Set<string>();
            set.add(ent.id);
            tokenOwners.set(tok, set);
        }
    }
    const cuesByEntity = new Map<string, string[]>();
    for (const [tok, owners] of tokenOwners.entries()) {
        if (owners.size !== 1) continue;
        const [onlyId] = owners;
        const list = cuesByEntity.get(onlyId) || [];
        list.push(tok);
        cuesByEntity.set(onlyId, list);
    }
    return cuesByEntity;
}

/** Zero-LLM entity pre-scan matching active cast + prose mentions against live `memory.entities`. */
export function preScanEntitiesForScene(
    memory: UnifiedStoryMemory,
    proseText: string,
    activeCast: ReadonlyArray<{ id?: string; name?: string }>,
    settingId: string | null
): TrackedEntity[] {
    const matched = new Map<string, TrackedEntity>();
    const uniqueObjectCues = buildUniqueObjectCueTokens(memory);

    const add = (ent: TrackedEntity | undefined) => {
        if (!ent || ent.merged_into_id) return;
        matched.set(ent.id, ent);
    };

    add(memory.entities[WORLD_SINGLETON_ID]);
    if (settingId) {
        let cur: string | null | undefined = settingId;
        const seen = new Set<string>();
        while (cur && !seen.has(cur)) {
            seen.add(cur);
            const ent: TrackedEntity | undefined = memory.entities[cur];
            add(ent);
            cur = ent?.parent_place_id;
        }
    }

    const castIds = new Set(
        activeCast.map((c) => normalizeEntityId(c.id || c.name || '')).filter(Boolean)
    );
    const castNames = new Set(
        activeCast.map((c) => String(c.name || '').trim().toLowerCase()).filter(Boolean)
    );

    for (const ent of Object.values(memory.entities)) {
        if (!ent || ent.merged_into_id) continue;
        if (ent.primitive === 'character_ref') {
            if (
                castIds.has(ent.id) ||
                castNames.has(ent.canonical_name.toLowerCase()) ||
                (proseText && ent.canonical_name.length >= 3 && textMatchesEntityLabel(proseText, ent.canonical_name))
            ) {
                add(ent);
            }
            continue;
        }
        if (ent.primitive === 'world') continue;
        const labels = [ent.canonical_name, ...ent.aliases];
        if (proseText && labels.some((lbl) => textMatchesEntityLabel(proseText, lbl))) {
            add(ent);
            continue;
        }
        if (ent.primitive === 'object' && proseText) {
            const cues = uniqueObjectCues.get(ent.id) || [];
            if (cues.some((tok) => textMatchesEntityLabel(proseText, tok))) {
                add(ent);
            }
        }
    }

    return Array.from(matched.values()).slice(0, MEMORY_LIMITS.maxKnownEntitiesForExtractor);
}

/** Formats capped active-cast backstory so Call 1 only appends genuinely new pre-story history. */
function formatKnownCharacterBackstoryForArchivist(
    activeCast: ReadonlyArray<{ name?: string; details?: { history?: string } }>,
    maxCharsPerChar = 280
): string {
    const lines: string[] = [];
    for (const member of activeCast) {
        const name = String(member?.name || '').trim();
        const history = String(member?.details?.history || '').trim().replace(/\s+/g, ' ');
        if (!name || !history) continue;
        const clipped =
            history.length > maxCharsPerChar
                ? `${history.slice(0, maxCharsPerChar).trimEnd()}…`
                : history;
        lines.push(`- ${name}: ${clipped}`);
    }
    return lines.length > 0
        ? `<known_character_backstory>\n${lines.join('\n')}\n</known_character_backstory>`
        : '';
}

export interface PostScenePrefixInput {
    storyState: PipelineStory;
    memory: UnifiedStoryMemory;
    scene: Record<string, unknown>;
    proseText: string;
    activeCast: ActiveCastMember[];
    sceneCoord: string;
    effectiveStoryDay: number;
    effectiveWeekday?: number | null;
    effectiveTimeOfDay?: TimeOfDay | null;
    isContinuous: boolean;
    settingId: string | null;
}

/** Builds the byte-identical frozen context prefix shared by Call 1 and Call 2. */
export function buildPostSceneFrozenPrefix(
    args: PostScenePrefixInput
): { frozenPrefix: string; preScannedEntityIds: string[]; handleTable: EntityHandleTable } {
    const {
        storyState, memory, scene, proseText, activeCast, sceneCoord,
        effectiveStoryDay, effectiveWeekday, effectiveTimeOfDay, isContinuous, settingId
    } = args;

    const castList = asArray<Record<string, unknown>>(storyState.cast);
    const propOwnerMap = new Map<string, string>();
    for (const member of castList) {
        const displayName = asString(member?.name);
        if (!displayName) continue;
        propOwnerMap.set(normalizeEntityId(displayName), displayName);
        const rawId = asString(member?.id);
        if (rawId) propOwnerMap.set(normalizeEntityId(rawId), displayName);
    }

    const epGraph = asRecord(storyState.epistemic_graph);
    const activePropsLines =
        epGraph && epGraph.propositions
            ? selectActivePropositionsForPrompt(epGraph as never, activeCast, {
                  limit: 25,
                  includeRootLies: true
              }).map((p) => {
                  if (p.predicate === 'HOLDS_ROOT_LIE' || p.predicate === 'NEEDS_TRUTH') {
                      const owner = propOwnerMap.get(normalizeEntityId(p.subject_id)) || p.subject_id;
                      const kind = p.predicate === 'HOLDS_ROOT_LIE' ? 'Root Lie' : 'Needs Truth';
                      return `- ${p.id} [${kind} — Owner-only: ${owner}]: "${p.claim_text}" (Truth: ${p.objective_truth})`;
                  }
                  return `- ${p.id}: "${p.claim_text}" (Truth: ${p.objective_truth})`;
              })
            : [];

    const preScanned = preScanEntitiesForScene(memory, proseText, activeCast, settingId);
    const preScannedIds = preScanned.map((e) => e.id);
    const handleTable = buildEntityHandleTable(memory, preScanned);
    const entityLines = preScanned.map((e) => {
        const handle = formatEntityHandle(handleTable, e.id);
        const aliasTag = e.aliases.length > 0 ? ` (aliases: ${e.aliases.join(', ')})` : '';
        const ownerTag = e.owner_id ? ` [owner: ${formatEntityHandle(handleTable, e.owner_id)}]` : '';
        const qualTag = e.qualifiers ? ` [notes: ${e.qualifiers}]` : '';
        const attachTag = e.attached_to ? ` [attached_to: ${formatEntityHandle(handleTable, e.attached_to)}]` : '';
        const parentTag = e.parent_place_id ? ` [in: ${formatEntityHandle(handleTable, e.parent_place_id)}]` : '';
        return `- ${handle} [${e.primitive}/${e.subtype}]: ${e.canonical_name}${aliasTag}${ownerTag}${qualTag}${parentTag}${attachTag}`;
    });

    const activeSlots = queryActiveSlotsAt(
        memory,
        preScannedIds,
        effectiveStoryDay,
        isContinuous,
        sceneCoord,
        storyState as ContinuityStoryState
    );
    const slotLines = activeSlots.map(
        (s) =>
            `- ${formatEntityHandle(handleTable, s.entity_id)}.${s.slot_key} = ${s.value}${s.detail_note ? ` (${s.detail_note})` : ''}`
    );

    const activeFlags = queryActivePinnedFlagsAt(
        memory,
        preScannedIds,
        sceneCoord,
        storyState as ContinuityStoryState
    );
    const fmtH = (id: string) => formatEntityHandle(handleTable, id);
    const flagLines = activeFlags.map((f) => {
        const meta: string[] = [];
        if (f.flag_kind) meta.push(f.flag_kind);
        const fk = formatScopedKeyForPrompt(f.flag_key, fmtH);
        if (fk) meta.push(`key=${fk}`);
        if (typeof f.due_day === 'number') {
            meta.push(
                f.due_day < effectiveStoryDay
                    ? `due Day ${f.due_day} — OVERDUE (now Day ${effectiveStoryDay}, resolve if passed/completed)`
                    : `due Day ${f.due_day}`
            );
        }
        meta.push(`since ${f.created_coord}`);
        return `- [${f.id}] (${fmtH(f.entity_id)}, ${meta.join(', ')}): ${f.statement}`;
    });

    const priorHandoff = (memory.scene_handoffs || [])
        .filter((h) => compareSceneCoordinates(h.coord, sceneCoord, storyState as ContinuityStoryState) < 0)
        .sort((a, b) => compareSceneCoordinates(b.coord, a.coord, storyState as ContinuityStoryState))[0];
    const clockLabel = formatStoryClockLabel({
        story_day: effectiveStoryDay,
        weekday: effectiveWeekday ?? memory.world_clock?.weekday,
        time_of_day: effectiveTimeOfDay ?? memory.world_clock?.time_of_day
    });

    const preScannedSet = new Set(preScannedIds);
    const relevantCanon = memory.canon_entries
        .filter((c) => c.status === 'active')
        .sort((a, b) => {
            const aHit = a.entity_ids.some((id) => preScannedSet.has(id)) ? 1 : 0;
            const bHit = b.entity_ids.some((id) => preScannedSet.has(id)) ? 1 : 0;
            if (aHit !== bHit) return bHit - aHit;
            if (a.authority !== b.authority) return a.authority === 'user_canon' ? -1 : 1;
            return (b.salience || 0) - (a.salience || 0);
        })
        .slice(0, MEMORY_LIMITS.maxExistingCanonForExtractor)
        .map((c) => {
            const ck = formatScopedKeyForPrompt(c.canon_key, fmtH);
            const meta = [c.category, c.authority, ...(ck ? [ck] : [])].join(', ');
            return `- [${c.id}] (${meta}): ${c.topic ? `${c.topic}: ` : ''}${c.statement}`;
        });

    const genreRaw = asString(asRecord(storyState.style).genre || storyState.genre);
    const registryText = formatActiveRegistryForPrompt(
        filterRegistryForStory(genreRaw, memory.selected_slot_keys)
    );
    const knownBackstory = formatKnownCharacterBackstoryForArchivist(activeCast);
    const blueprint = formatArchivistBlueprintContext(scene);
    const targetDeltas = asArray(scene.target_epistemic_deltas);

    const blocks: string[] = [
        `<scene_coord>${sceneCoord}</scene_coord>`,
        `<world_clock>${clockLabel}</world_clock>`,
        ...(formatStoryRegisterXml(storyState) ? [formatStoryRegisterXml(storyState)] : []),
        `<cast_list>\n${activeCast.map((c) => c.name).join(', ') || 'None'}\n</cast_list>`
    ];
    if (priorHandoff && priorHandoff.bullets.length > 0) {
        blocks.push(
            `<previous_scene_handoff coord="${priorHandoff.coord}" day="${priorHandoff.story_day}">\n${priorHandoff.bullets.map((b) => `- ${b}`).join('\n')}\n</previous_scene_handoff>`
        );
    }
    if (knownBackstory) blocks.push(knownBackstory);
    if (activePropsLines.length > 0) {
        blocks.push(`<active_epistemic_propositions>\n${activePropsLines.join('\n')}\n</active_epistemic_propositions>`);
    }
    if (entityLines.length > 0) {
        blocks.push(`<known_entities>\n${entityLines.join('\n')}\n</known_entities>`);
    }
    if (slotLines.length > 0) {
        blocks.push(`<active_state_slots>\n${slotLines.join('\n')}\n</active_state_slots>`);
    }
    if (flagLines.length > 0) {
        blocks.push(`<active_pinned_flags>\n${flagLines.join('\n')}\n</active_pinned_flags>`);
    }
    if (relevantCanon.length > 0) {
        blocks.push(`<existing_canon>\n${relevantCanon.join('\n')}\n</existing_canon>`);
    }
    blocks.push(`<active_registry>\n${registryText}\n</active_registry>`);
    if (blueprint) blocks.push(blueprint);
    if (targetDeltas.length > 0) {
        blocks.push(`<target_epistemic_deltas>\n${JSON.stringify(targetDeltas, null, 2)}\n</target_epistemic_deltas>`);
    }
    blocks.push(`<scene_text>\n${proseText}\n</scene_text>`);

    return {
        frozenPrefix: blocks.join('\n\n'),
        preScannedEntityIds: preScannedIds,
        handleTable
    };
}

/** Runs Call 1 (`Archivist (1/2)`) then Call 2 (`Archivist (2/2)`) sequentially over the shared KV prefix. */
export async function extractPostSceneMemoryDeltas(
    args: PostScenePrefixInput & { ctx: PipelineRuntimeContext }
): Promise<PostSceneExtractionResult> {
    const { ctx, storyState } = args;
    const { frozenPrefix, preScannedEntityIds, handleTable } = buildPostSceneFrozenPrefix(args);
    const longformAddendum = formatLongformContinuityAddendum(storyState as Partial<Story>).trim();

    const call1Prompt = `${frozenPrefix}\n\n${CACHE_POINT}\n\n${PROMPTS.postSceneNarrativeTask}${
        longformAddendum ? `\n\n${longformAddendum}` : ''
    }`;
    const call2Prompt = `${frozenPrefix}\n\n${CACHE_POINT}\n\n${PROMPTS.postSceneWorldTask}`;

    const reviewProvider =
        typeof ctx.getEffectiveModelConfig === 'function'
            ? ctx.getEffectiveModelConfig('review')?.provider || ''
            : '';
    // On Basalt, temperature: 0 activates exact greedy decoding and bypasses server/pack penalties.
    const jsonRetryTemp = reviewProvider === 'basalt' ? 0 : 0.05;
    // Enable structured JSON mode on hosted API providers that support it natively.
    const useJsonMode =
        reviewProvider === 'gemini' || reviewProvider === 'openrouter' || reviewProvider === 'nanogpt';

    const jsonRetrySuffix = '\n\nIMPORTANT: Your previous output was not valid JSON. Return strictly valid raw JSON matching the schema with properly escaped quotes and no stray trailing punctuation.';
    let narrative: PostSceneNarrativePayload | null = null;
    let raw1 = '';
    try {
        raw1 = await ctx.callAI(call1Prompt, PROMPTS.postSceneMemorySystem, useJsonMode, 'Archivist (1/2)', 'review', { temperature: 0.15 });
        narrative = parseArchivistJson<PostSceneNarrativePayload>(raw1);
        if (!narrative) {
            const retryRaw1 = await ctx.callAI(`${call1Prompt}${jsonRetrySuffix}`, PROMPTS.postSceneMemorySystem, useJsonMode, 'Archivist (1/2) (JSON retry)', 'review', { temperature: jsonRetryTemp });
            const retryParsed1 = parseArchivistJson<PostSceneNarrativePayload>(retryRaw1);
            if (retryParsed1) { raw1 = retryRaw1; narrative = retryParsed1; }
        }
    } catch (err) {
        console.warn('[postSceneExtraction] Call 1 (narrative) failed:', err);
    }

    let world: PostSceneWorldPayload | null = null;
    try {
        // Only chain multi-turn when Call 1 parsed cleanly; malformed JSON must never prime Call 2.
        const useMultiTurn = Boolean(narrative && raw1 && reviewProvider && reviewProvider !== 'gemini');
        const call2Extra = useMultiTurn
            ? {
                  temperature: 0.15,
                  messages: [
                      { role: 'system', content: PROMPTS.postSceneMemorySystem },
                      { role: 'user', content: takeCachePoint(call1Prompt).prompt },
                      { role: 'assistant', content: raw1 },
                      { role: 'user', content: PROMPTS.postSceneWorldTask }
                  ]
              }
            : { temperature: 0.15 };
        const raw2 = await ctx.callAI(call2Prompt, PROMPTS.postSceneMemorySystem, useJsonMode, 'Archivist (2/2)', 'review', call2Extra);
        world = parseArchivistJson<PostSceneWorldPayload>(raw2);
        if (!world) {
            const retryRaw2 = await ctx.callAI(`${call2Prompt}${jsonRetrySuffix}`, PROMPTS.postSceneMemorySystem, useJsonMode, 'Archivist (2/2) (JSON retry)', 'review', { temperature: jsonRetryTemp });
            world = parseArchivistJson<PostSceneWorldPayload>(retryRaw2);
        }
    } catch (err) {
        console.warn('[postSceneExtraction] Call 2 (world) failed:', err);
    }

    return { narrative, world, frozenPrefix, call1Prompt, call2Prompt, preScannedEntityIds, handleTable };
}
