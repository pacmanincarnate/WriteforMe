/**
 * @module pipeline/worldBuilderPipeline
 * "Build a world from a pitch": three model calls, one for each part of the world, each checked
 * in code before the next is asked for. A refused part is asked for once more with its problems
 * listed. The finished world is converted to typed entities and `user_canon` entries and synced
 * via `syncCanonEmbeddings`.
 * document ingestion at story initiation), and saved on `story.generated_world` for Overview.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import {
    WORLD_PART_LABELS,
    WORLD_PARTS,
    WORLD_SIZES,
    cleanWorldPart,
    worldAnswerObject,
    worldDraftLore,
    worldPartAsk,
    worldPartProblems,
    type WorldDraft,
    type WorldPart,
    type WorldSize
} from '@/domain/lore';
import {
    migrateLegacyStoryToUnifiedMemory,
    relinkWorldOnlyCanonEntries,
    resolveOrCreateEntity,
    type LegacyMigratableStory
} from '@/domain/memory';
import { SAFEGUARD_PROMPTS } from '@/prompts';
import { isModelStop } from '@/services/llm';
import { syncCanonEmbeddings } from '@/services/rag';
import type { CanonEntry, UnifiedStoryMemory } from '@/types';
import { problemInWords } from '@/utils';
import type { PipelineRuntimeContext } from './context';
import { asString } from './context';
import { ensureWorldPrimerCompiled } from './worldPrimerCompiler';

export interface WorldBuildRequest {
    pitch: string;
    size?: string;
}

export type WorldBuildResult =
    | { ok: true; draft: WorldDraft; written: number; added: number }
    | { ok: false; problem: string; part?: WorldPart };

export async function buildWorldFromPitch(ctx: PipelineRuntimeContext, request: WorldBuildRequest): Promise<WorldBuildResult> {
    const pitch = asString(request.pitch).trim();
    if (!pitch) return { ok: false, problem: 'Write a pitch first: a few sentences on the world you want.' };
    const size: WorldSize = request.size && request.size in WORLD_SIZES ? (request.size as WorldSize) : 'medium';

    const story = ctx.getStory() || {};
    const existingMem = (story.memory as UnifiedStoryMemory | undefined)?.version === 1
        ? (story.memory as UnifiedStoryMemory)
        : migrateLegacyStoryToUnifiedMemory({ ...story } as LegacyMigratableStory);
    const context = {
        pitch,
        size,
        storyFacts: [
            asString(story.title) ? `Title: ${asString(story.title)}` : '',
            asString(story.genre) ? `Genre: ${asString(story.genre)}` : '',
            asString(story.tone) ? `Tone: ${asString(story.tone)}` : ''
        ].filter(Boolean),
        knownTopics: existingMem.canon_entries
            .filter((c) => c.status === 'active')
            .map((c) => asString(c.topic).trim())
            .filter(Boolean)
    };

    const draft: WorldDraft = {};
    try {
        for (const part of WORLD_PARTS) {
            let problems: string[] = [];
            let accepted = false;
            for (let attempt = 1; attempt <= 2 && !accepted; attempt++) {
                ctx.setLoadingStep(`Building the world: ${WORLD_PART_LABELS[part]}${attempt > 1 ? ' (second try)' : ''}`);
                const answer = await ctx.callAI(
                    worldPartAsk(part, context, draft, problems),
                    SAFEGUARD_PROMPTS.worldBuilder,
                    true,
                    `World Builder: ${part}${attempt > 1 ? ' (retry)' : ''}`,
                    'structure'
                );
                const object = worldAnswerObject(answer);
                if (!object) {
                    problems = ['The answer was not a JSON object.'];
                    continue;
                }
                const cleaned = cleanWorldPart(part, object);
                problems = worldPartProblems(part, cleaned, draft, size);
                if (problems.length === 0) {
                    (draft as Record<WorldPart, unknown>)[part] = cleaned;
                    accepted = true;
                }
            }
            if (!accepted) {
                return {
                    ok: false,
                    part,
                    problem: `The model's answer for ${WORLD_PART_LABELS[part]} still had problems after a second try, so nothing was added. ${problems.slice(0, 3).join(' ')}`
                };
            }
        }
    } catch (err) {
        if (isModelStop(err)) return { ok: false, problem: 'Stopped. Nothing was added.' };
        return { ok: false, problem: problemInWords(err) };
    } finally {
        ctx.setLoadingStep('');
    }

    const lore = worldDraftLore(draft);
    let added = 0;
    const createdAt = new Date().toISOString();
    const updatedStory = ctx.setStory((prev) => {
        const rawPrevMem = prev.memory as UnifiedStoryMemory | undefined;
        const nextMem: UnifiedStoryMemory =
            rawPrevMem?.version === 1
                ? (JSON.parse(JSON.stringify(rawPrevMem)) as UnifiedStoryMemory)
                : migrateLegacyStoryToUnifiedMemory({ ...prev } as LegacyMigratableStory);

        // Emit typed place trees (regions -> places) and group entities (peoples/factions)
        const regionIds = new Map<string, string>();
        for (const region of draft.land?.regions || []) {
            const res = resolveOrCreateEntity(
                nextMem,
                { primitive: 'place', subtype: 'region', canonical_name: region.name },
                '0.0',
                { maxCreations: 200 }
            );
            if (res.id) regionIds.set(region.name.toLowerCase(), res.id);
        }
        const entityByName = new Map<string, string>(regionIds);
        for (const place of draft.land?.places || []) {
            const parentId = place.region ? regionIds.get(place.region.toLowerCase()) || null : null;
            const res = resolveOrCreateEntity(
                nextMem,
                {
                    primitive: 'place',
                    subtype: 'settlement',
                    canonical_name: place.name,
                    parent_place_id: parentId
                },
                '0.0',
                { maxCreations: 200 }
            );
            if (res.id) entityByName.set(place.name.toLowerCase(), res.id);
        }
        for (const people of draft.powers?.peoples || []) {
            const res = resolveOrCreateEntity(
                nextMem,
                { primitive: 'group', subtype: 'family', canonical_name: people.name },
                '0.0',
                { maxCreations: 200 }
            );
            if (res.id) entityByName.set(people.name.toLowerCase(), res.id);
        }
        for (const faction of draft.powers?.factions || []) {
            const res = resolveOrCreateEntity(
                nextMem,
                { primitive: 'group', subtype: 'faction', canonical_name: faction.name },
                '0.0',
                { maxCreations: 200 }
            );
            if (res.id) entityByName.set(faction.name.toLowerCase(), res.id);
        }

        const seenTopics = new Set(
            nextMem.canon_entries
                .filter((c) => c.status === 'active')
                .map((c) => asString(c.topic).trim().toLowerCase())
                .filter(Boolean)
        );
        const nowStamp = Date.now().toString(36);
        lore.forEach((item, idx) => {
            const topicKey = item.topic.trim().toLowerCase();
            if (!topicKey || seenTopics.has(topicKey)) return;
            seenTopics.add(topicKey);
            const colonIdx = item.topic.indexOf(':');
            const prefix = colonIdx > 0 ? item.topic.slice(0, colonIdx).trim().toLowerCase() : '';
            const entityName = colonIdx > 0 ? item.topic.slice(colonIdx + 1).trim().toLowerCase() : '';
            const linkedId = entityByName.get(entityName);
            const category =
                prefix === 'region' || prefix === 'place'
                    ? 'geography'
                    : prefix === 'faction'
                      ? 'faction'
                      : prefix === 'people'
                        ? 'culture'
                        : prefix === 'history'
                          ? 'history'
                          : 'world_rule';
            const entry: CanonEntry = {
                id: `canon_wb_${nowStamp}_${idx}`,
                topic: item.topic,
                statement: item.detail,
                entity_ids: linkedId ? [linkedId] : [WORLD_SINGLETON_ID],
                category,
                scope: prefix === 'place' ? 'local' : prefix === 'region' ? 'regional' : 'global',
                authority: 'user_canon',
                salience: 0.85,
                created_coord: '0.0',
                valid_from_coord: '0.0',
                parent_canon_id: null,
                status: 'active'
            };
            nextMem.canon_entries.push(entry);
            added++;
        });
        relinkWorldOnlyCanonEntries(nextMem);

        return {
            ...prev,
            memory: nextMem,
            generated_world: {
                pitch,
                size,
                createdAt,
                draft
            }
        };
    });

    const targetStory = updatedStory || ctx.getStory() || {};
    const targetId = asString(targetStory.id);
    const targetMem = targetStory.memory as UnifiedStoryMemory | undefined;
    const embedder = ctx.getEmbeddingService?.();
    const vecStore = ctx.getVectorStore?.();
    if (targetId && targetMem?.version === 1 && embedder?.isConfigured() && vecStore) {
        ctx.setLoadingStep('Filing the new world notes');
        try {
            await syncCanonEmbeddings(targetId, targetMem.canon_entries, targetMem.entities, embedder, vecStore);
        } catch (err) {
            console.warn('[buildWorldFromPitch] Canon embedding sync skipped:', err);
        } finally {
            ctx.setLoadingStep('');
        }
    }
    if (targetMem?.version === 1 && added > 0) {
        await ensureWorldPrimerCompiled(ctx, targetStory);
    }
    return { ok: true, draft, written: lore.length, added };
}
