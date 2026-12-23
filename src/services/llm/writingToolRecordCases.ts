/**
 * @module services/llm/writingToolRecordCases
 * Sandboxed local runners for `lookup_character_dossier` and `search_story_record`
 * with secret-vault redaction and cross-POV privacy.
 */

import {
    eventsDigestAt,
    extractBaselineText,
    filterCastEntriesUpToCoord,
    renderCastTimelineText
} from '@/domain/cast';
import {
    compareSceneCoordinates,
    projectFocalizedSubgraph,
    queryRecentSceneMemory
} from '@/domain/continuity';
import { scrubSecretFromText } from '@/domain/continuity/secretScrub';
import {
    getStoryDayAtCoord,
    migrateLegacyStoryToUnifiedMemory,
    queryActivePinnedFlagsAt,
    queryActiveSlotsAt,
    queryCustodyHolderAt,
    type LegacyMigratableStory
} from '@/domain/memory';
import { describeTrustLevel } from '@/domain/story';
import type { CastTimelineEntry, UnifiedStoryMemory } from '@/types';
import type { LocalToolExecContext } from './writingToolExecContext';

function readMemory(ctx: LocalToolExecContext): UnifiedStoryMemory {
    const existing = ctx.story.memory as UnifiedStoryMemory | undefined;
    if (existing?.version === 1) return existing;
    return migrateLegacyStoryToUnifiedMemory({ ...ctx.story } as LegacyMigratableStory);
}

export function redactToolSecrets(text: string, ctx: LocalToolExecContext): string {
    let out = String(text || '');
    if (!out || ctx.unrevealedVaultSecrets.length === 0) return out;
    const ignoreWords = (ctx.story.cast || []).map((c) => String(c?.name || '')).filter(Boolean);
    for (const sec of ctx.unrevealedVaultSecrets) {
        out = scrubSecretFromText(out, sec, {
            placeholder: '[Withheld for later reveal]',
            titlePlaceholder: '[Pending reveal]',
            ignoreWords
        });
    }
    return out;
}

export function handleLookupCharacterDossier(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const charQuery = String(args.character_name || '').trim().toLowerCase();
    if (!charQuery) return { ok: false, error: 'Please provide character_name.' };
    const focus = String(args.focus || 'all').toLowerCase();

    const castPool = (ctx.story.cast || ctx.activeCast || []) as Array<Record<string, unknown>>;
    const member = castPool.find(
        (c) =>
            (typeof c.name === 'string' &&
                (c.name.toLowerCase() === charQuery || c.name.toLowerCase().includes(charQuery))) ||
            (typeof c.id === 'string' && c.id.toLowerCase() === charQuery)
    );

    if (!member) {
        return {
            ok: false,
            error: `No character matching "${args.character_name}" found in the cast.`
        };
    }

    const name = String(member.name || 'Character');
    const cId = typeof member.id === 'string' ? member.id : undefined;
    const details = (member.details || {}) as Record<string, unknown>;

    const baseOverview: Record<string, unknown> = {
        name,
        role: String(member.role || 'Character'),
        core_flaw: redactToolSecrets(String(member.core_flaw || ''), ctx),
        core_desire: redactToolSecrets(String(member.core_desire || ''), ctx)
    };
    if (typeof details.appearance === 'string' && details.appearance.trim()) {
        baseOverview.appearance = details.appearance.trim();
    }

    if (ctx.resolvedCoord && Array.isArray(details.history_entries)) {
        const baselineHistory = extractBaselineText(
            typeof details.history === 'string' ? details.history : undefined,
            'history'
        );
        const filtered = filterCastEntriesUpToCoord(
            details.history_entries as CastTimelineEntry[],
            ctx.resolvedCoord,
            ctx.story
        );
        baseOverview.history = redactToolSecrets(
            renderCastTimelineText(baselineHistory, filtered, 'history'),
            ctx
        );
    } else if (typeof details.history === 'string' && details.history.trim()) {
        baseOverview.history = redactToolSecrets(details.history.trim(), ctx);
    }

    const charStatesMap = (ctx.characterStates || {}) as Record<string, Record<string, unknown>>;
    const stateMatchKey = Object.keys(charStatesMap).find(
        (k) => k.toLowerCase() === name.toLowerCase() || k.toLowerCase() === charQuery
    );
    const rawState = stateMatchKey ? charStatesMap[stateMatchKey] : null;
    const sanitizedState = rawState
        ? ctx.sanitizeStateObj(
              Object.fromEntries(
                  Object.entries(rawState).filter(([k]) => k !== 'vocal_cadence')
              ),
              name,
              cId
          )
        : null;

    const povLower = String(ctx.context.povName || ctx.currentScene.pov_character || '')
        .trim()
        .toLowerCase();
    const povMode = ctx.context.povMode || 'close_third';

    const relationships: Array<Record<string, unknown>> = [];
    if (focus === 'relationships' || focus === 'all') {
        Object.entries(ctx.story.relationships || {}).forEach(([relKey, relData]) => {
            const parts = relKey.split('->').map((s) => s.trim());
            if (parts.length !== 2) return;
            const [from, to] = parts;
            if (
                from.toLowerCase() !== name.toLowerCase() &&
                to.toLowerCase() !== name.toLowerCase()
            ) {
                return;
            }
            const relObj = (relData && typeof relData === 'object' ? relData : {}) as Record<
                string,
                unknown
            >;
            const isNonPovSource =
                povMode !== 'omniscient' &&
                Boolean(povLower) &&
                from.toLowerCase() !== povLower;
            const entry: Record<string, unknown> = {
                from,
                to,
                dynamic: redactToolSecrets(String(relObj.current || relObj.feeling || 'Neutral'), ctx),
                trust: describeTrustLevel(relObj.trust_level)
            };
            if (
                !isNonPovSource &&
                typeof relObj.hidden_tension === 'string' &&
                relObj.hidden_tension.trim()
            ) {
                entry.private_tension = redactToolSecrets(relObj.hidden_tension.trim(), ctx);
            }
            relationships.push(entry);
        });
    }

    let recentEvents = '';
    if (focus === 'recent_events' || focus === 'all') {
        if (ctx.resolvedCoord && Array.isArray(details.story_event_entries)) {
            const baselineEvents = extractBaselineText(
                typeof details.story_events === 'string' ? details.story_events : undefined,
                'story_events'
            );
            const filtered = filterCastEntriesUpToCoord(
                details.story_event_entries as CastTimelineEntry[],
                ctx.resolvedCoord,
                ctx.story
            );
            recentEvents = redactToolSecrets(
                renderCastTimelineText(
                    baselineEvents,
                    filtered,
                    'story_events',
                    eventsDigestAt(details, ctx.resolvedCoord)
                ),
                ctx
            );
        } else if (typeof details.story_events === 'string') {
            recentEvents = redactToolSecrets(details.story_events.trim(), ctx);
        }
    }

    const memory = readMemory(ctx);
    const charRef = Object.values(memory.entities).find(
        (e) =>
            !e.merged_into_id &&
            e.primitive === 'character_ref' &&
            (e.canonical_name.toLowerCase() === name.toLowerCase() || (cId && e.id === cId))
    );
    const targetCoord = ctx.resolvedCoord || memory.world_clock?.last_coord || '1.1';
    const strictBefore = Boolean(ctx.resolvedCoord);
    const storyDayAtTarget = getStoryDayAtCoord(memory, targetCoord, ctx.story);
    const charEntityIds = charRef ? [charRef.id] : [];
    const physicalSlots =
        charEntityIds.length > 0
            ? queryActiveSlotsAt(
                  memory,
                  charEntityIds,
                  storyDayAtTarget,
                  true,
                  targetCoord,
                  ctx.story,
                  { strictBefore }
              ).map((s) => ({
                  slot: s.slot_key,
                  value: s.value,
                  ...(s.detail_note ? { note: redactToolSecrets(s.detail_note, ctx) } : {})
              }))
            : [];
    const custodyItems = charRef
        ? Object.values(memory.entities)
              .filter((e) => {
                  if (e.merged_into_id || e.primitive !== 'object') return false;
                  if (
                      strictBefore &&
                      e.created_coord &&
                      e.created_coord !== '0.0' &&
                      compareSceneCoordinates(e.created_coord, targetCoord, ctx.story) >= 0
                  ) {
                      return false;
                  }
                  const holder = queryCustodyHolderAt(memory, e.id, targetCoord, ctx.story, {
                      strictBefore
                  });
                  return holder === charRef.id;
              })
              .map((o) => redactToolSecrets(o.canonical_name, ctx))
        : [];
    const pinnedFlags =
        charEntityIds.length > 0
            ? queryActivePinnedFlagsAt(memory, charEntityIds, targetCoord, ctx.story, {
                  strictBefore
              })
                  .filter((f) => f.entity_id !== 'world_main')
                  .map((f) => redactToolSecrets(f.statement, ctx))
            : [];

    return {
        ok: true,
        dossier: baseOverview,
        ...(sanitizedState ? { current_state: sanitizedState } : {}),
        ...(physicalSlots.length > 0 ? { physical_slots: physicalSlots } : {}),
        ...(custodyItems.length > 0 ? { custody_items: custodyItems } : {}),
        ...(pinnedFlags.length > 0 ? { pinned_facts: pinnedFlags } : {}),
        ...(relationships.length > 0 ? { relationships } : {}),
        ...(recentEvents ? { recent_events: recentEvents } : {})
    };
}

export function handleSearchStoryRecord(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const query = String(args.query || '').trim();
    const entity = String(args.entity || '').trim();
    if (!query) return { ok: false, error: 'Please provide a search query.' };

    const eventMatches = queryRecentSceneMemory(ctx.story, {
        entityNames: entity ? [entity] : [],
        query,
        limit: 5,
        ...(ctx.resolvedCoord ? { beforeCoord: ctx.resolvedCoord } : {})
    }).map((ev) => ({
        scene_id: ev.scene_id,
        summary: redactToolSecrets(ev.summary || '', ctx)
    }));

    const qLower = query.toLowerCase();
    const eLower = entity.toLowerCase();
    const queryTokens = qLower
        .split(/[^a-z0-9-]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2);
    const scoreRecord = (text: string): number => {
        if (!text) return 0;
        const lower = text.toLowerCase();
        if (eLower && lower.includes(eLower)) return 1 + (lower.includes(qLower) ? 1 : 0);
        if (lower.includes(qLower)) return 1.5;
        if (queryTokens.length === 0) return 0;
        let hits = 0;
        for (const tok of queryTokens) {
            if (lower.includes(tok)) hits++;
        }
        return hits > 0 ? hits / queryTokens.length : 0;
    };

    const memory = readMemory(ctx);
    const targetCoord = ctx.resolvedCoord || '999.999';
    const strictBefore = Boolean(ctx.resolvedCoord);
    const storyDayAtTarget = getStoryDayAtCoord(memory, targetCoord, ctx.story);
    const allEntityIds = Object.keys(memory.entities).filter((id) => {
        const ent = memory.entities[id];
        if (!ent || ent.merged_into_id) return false;
        if (
            strictBefore &&
            ent.created_coord &&
            ent.created_coord !== '0.0' &&
            compareSceneCoordinates(ent.created_coord, targetCoord, ctx.story) >= 0
        ) {
            return false;
        }
        return true;
    });
    const activeSlots = queryActiveSlotsAt(
        memory,
        allEntityIds,
        storyDayAtTarget,
        true,
        targetCoord,
        ctx.story,
        { strictBefore }
    );
    const activeFlags = queryActivePinnedFlagsAt(memory, allEntityIds, targetCoord, ctx.story, {
        strictBefore
    });
    const factCandidates: Array<{ key: string; value: string; category: string; score: number }> = [];
    for (const s of activeSlots) {
        const entName = memory.entities[s.entity_id]?.canonical_name || s.entity_id;
        const val = s.detail_note ? `${s.value} (${s.detail_note})` : s.value;
        const score = scoreRecord(`${entName} ${s.slot_key} ${val}`);
        if (score > 0) factCandidates.push({ key: `${entName}.${s.slot_key}`, value: val, category: 'state_slot', score });
    }
    for (const f of activeFlags) {
        const entName = memory.entities[f.entity_id]?.canonical_name || f.entity_id;
        const score = scoreRecord(`${entName} ${f.statement}`);
        if (score > 0) factCandidates.push({ key: entName, value: f.statement, category: 'pinned_flag', score });
    }
    const ledgerMatches = factCandidates
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .map(({ key, value, category }) => ({
            key,
            value: redactToolSecrets(value, ctx),
            category
        }));

    const projection = projectFocalizedSubgraph(ctx.story, {
        povCharId: String(ctx.currentScene.pov_character || ctx.activeCast[0]?.name || ''),
        partnerCharIds: ctx.activeCast.map((c) => String(c?.name || '')).filter(Boolean),
        sceneCoord: ctx.resolvedCoord || '1.1',
        strictBefore: Boolean(ctx.resolvedCoord)
    });
    const knowledgeMatches = (projection.propositions || [])
        .map((p) => ({
            prop: p,
            score: scoreRecord(String(p.claim_text || ''))
        }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
        .map(({ prop: p }) => ({
            claim: redactToolSecrets(p.claim_text || '', ctx),
            pov_stance: projection.povBeliefs[p.id]?.stance || 'UNAWARE'
        }));

    return {
        ok: true,
        query,
        ...(entity ? { entity } : {}),
        events: eventMatches,
        continuity_facts: ledgerMatches,
        epistemic_notes: knowledgeMatches
    };
}
