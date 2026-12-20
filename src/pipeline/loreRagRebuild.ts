/**
 * @module pipeline/loreRagRebuild
 * Lore index rebuild from canonical story.lore, bi-temporal World Updates
 * synchronization (GESM + lore ingest), and the Tier 6.5 Lore Extraction Agent.
 */

import {
    applyWorldUpdates,
    commitEpistemicSceneDeltas,
    formatSceneCoord,
    parseSceneCoordinates,
    type ContinuityStoryState,
    type WorldUpdateStoryState,
    type WorldUpdatesPayload
} from '@/domain/continuity';
import { textTellsSecret } from '@/domain/continuity/secretScrub';
import { deriveLoreTitle } from '@/domain/lore';
import { loreProposals, queueLoreProposals } from '@/domain/lore/proposals';
import { isNearDuplicateLoreTopic, selectRelevantLoreTopics } from '@/domain/story';
import { PROMPTS } from '@/prompts';
import { getFeatureOptions } from '@/stores';
import type { LoreItem } from '@/types';
import { extractAllTags, extractTag } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { ingestLore, ingestLoreBatch, type IngestedLoreResult } from './loreIngestion';
const PERSONAL_TRIVIA_LORE_PREFIX =
    /^(?:biographical\s+detail|personal\s+(?:habit|object|detail|item)|character\s+(?:habit|trivia|detail))/i;

/** Forces a clean RAG vector store rebuild from canonical `story.lore`. */
export async function rebuildRagIndex(ctx: PipelineRuntimeContext): Promise<void> {
    const currentStatus = ctx.getRagStatus();
    if (
        ctx.getIsRebuildingRag() ||
        currentStatus === 'indexing' ||
        currentStatus === 'indexing_batch'
    ) {
        return;
    }
    const story = ctx.getStory();
    const lore = asArray<Partial<LoreItem> & Record<string, unknown>>(story.lore);
    ctx.setIsRebuildingRag(true);
    ctx.showToast(`Rebuilding RAG index for ${lore.length} lore entries…`, 'info');
    try {
        await ingestLoreBatch(ctx, lore, {
            clearExisting: true,
            deduplicate: false,
            throwOnError: true
        });
        ctx.showToast('RAG index rebuilt', 'success');
    } catch (error) {
        ctx.showToast(`RAG index rebuild failed: ${extractErrorMessage(error)}`, 'error');
    } finally {
        ctx.setRagStatus('ready');
        ctx.setIsRebuildingRag(false);
    }
}

/**
 * Synchronizes Archivist / GESM updates, newly extracted lore items, and bi-temporal
 * Knowledge Graph / Continuity Ledger mutations onto either `targetStory` or active `story`.
 */
export async function handleWorldUpdates(
    ctx: PipelineRuntimeContext,
    updates: (WorldUpdatesPayload & {
        lore_updates?: Array<{ topic?: string; detail?: string }>;
        epistemic_transitions?: Array<Record<string, unknown>>;
    }) | null | undefined,
    activeActNum: number | string = 1,
    activeSceneNum: number | string = 1,
    targetStory: PipelineStory | null = null,
    sceneObj: Record<string, unknown> | null = null
): Promise<PipelineStory | null> {
    if (!updates) return ctx.getStory() || targetStory || null;

    let committedEpistemicGraph: unknown = null;
    let committedSecretVault: unknown = null;
    const base = { ...(ctx.getStory() || targetStory || {}) };
    const coordHint =
        typeof activeSceneNum === 'string' && activeSceneNum.includes('.')
            ? activeSceneNum.trim()
            : typeof sceneObj?.number === 'string' && String(sceneObj.number).includes('.')
              ? String(sceneObj.number).trim()
              : '';
    const parsedCoord = coordHint
        ? parseSceneCoordinates(coordHint, base as ContinuityStoryState)
        : null;
    const resolvedSeqNum =
        parsedCoord?.sequence ||
        Number(sceneObj?.sequence_number || 0) ||
        1;
    const resolvedSceneNum =
        parsedCoord?.scene ||
        (typeof activeSceneNum === 'number' && activeSceneNum > 0
            ? activeSceneNum
            : Number(activeSceneNum) > 0
              ? Number(activeSceneNum)
              : Number(sceneObj?.scene_number || 0) || 1);
    const resolvedActNum = Number(activeActNum) || parsedCoord?.act || 1;
    const sceneCoord = coordHint || formatSceneCoord(resolvedSeqNum, resolvedSceneNum);

    try {
        await commitEpistemicSceneDeltas(
            base as ContinuityStoryState,
            asArray<Record<string, unknown>>(updates.epistemic_transitions),
            sceneCoord,
            sceneObj || {},
            ctx.callAI
        );
        committedEpistemicGraph = base.epistemic_graph;
        committedSecretVault = base.secret_vault;
    } catch (gesmCommitErr) {
        console.warn('[handleWorldUpdates] GESM commit warning:', gesmCommitErr);
    }

    if (Array.isArray(updates.lore_updates) && updates.lore_updates.length > 0) {
        const existingTopics = asArray<Record<string, unknown>>(base.lore)
            .map((l) => asString(l?.topic))
            .filter(Boolean);
        const keptTopics = [...existingTopics];
        const filteredLore: typeof updates.lore_updates = [];
        let novelCount = 0;
        for (const item of updates.lore_updates) {
            const topic = asString(item?.topic).trim();
            if (!topic || PERSONAL_TRIVIA_LORE_PREFIX.test(topic)) continue;
            const intentional = (item as Record<string, unknown>)?.is_intentional_change === true;
            if (!intentional) {
                if (isNearDuplicateLoreTopic(topic, keptTopics)) continue;
                if (novelCount >= 3) continue;
                novelCount++;
            }
            keptTopics.push(topic);
            filteredLore.push(item);
        }
        updates = { ...updates, lore_updates: filteredLore };
    }

    // Review mode: new lore waits for the author instead of going into the story and the index.
    let heldLore: Array<{ topic?: string; detail?: string }> = [];
    if (getFeatureOptions().reviewNewLore && updates.lore_updates && updates.lore_updates.length > 0) {
        heldLore = updates.lore_updates;
        updates = { ...updates, lore_updates: [] };
    }
    const holdLore = <T extends PipelineStory | null>(result: T): T => {
        if (!result || heldLore.length === 0) return result;
        return queueLoreProposals(result, heldLore, { act: activeActNum, scene: activeSceneNum }).story as T;
    };
    if (heldLore.length > 0) {
        const queued = queueLoreProposals(ctx.getStory() || targetStory || {}, heldLore);
        if (queued.added > 0) {
            // The toast waits for the author, so it counts everything waiting, not just this scene.
            const waiting = loreProposals(queued.story).length;
            ctx.showToast(
                `${waiting} lore item${waiting === 1 ? '' : 's'} to review`,
                'info',
                { goTo: 'lore' }
            );
        }
    }

    const processedLoreStart: IngestedLoreResult[] = [];
    if (updates.lore_updates && updates.lore_updates.length > 0) {
        ctx.setRagStatus('indexing');
        for (const up of updates.lore_updates) {
            const rawItem: Partial<LoreItem> & Record<string, unknown> = {
                topic: up.topic,
                detail: up.detail,
                valid_from_act: resolvedActNum,
                valid_from_scene: resolvedSceneNum,
                ...(asRecord(up).is_intentional_change === true
                    ? { is_intentional_change: true }
                    : {})
            };
            const processed = await ingestLore(ctx, rawItem);
            processedLoreStart.push(processed);
        }
        ctx.setRagStatus('idle');
    }

    const applyWorldFn = ctx.applyWorldUpdates || applyWorldUpdates;

    if (targetStory) {
        const latestBase = ctx.getStory() || targetStory;
        const baseWithEpistemic: PipelineStory = {
            ...targetStory,
            ...latestBase,
            prose: { ...asRecord(targetStory.prose), ...asRecord(latestBase.prose) },
            beats: { ...asRecord(targetStory.beats), ...asRecord(latestBase.beats) },
            scenes: { ...asRecord(targetStory.scenes), ...asRecord(latestBase.scenes) },
            character_states: {
                ...asRecord(targetStory.character_states),
                ...asRecord(latestBase.character_states)
            },
            ...(committedEpistemicGraph ? { epistemic_graph: committedEpistemicGraph } : {}),
            ...(committedSecretVault ? { secret_vault: committedSecretVault } : {})
        };
        return holdLore(
            applyWorldFn(
                baseWithEpistemic as WorldUpdateStoryState,
                updates,
                processedLoreStart,
                activeActNum,
                activeSceneNum
            ) as PipelineStory | null
        );
    }

    let updatedResult: PipelineStory | null = null;
    ctx.setStory((prev) => {
        const baseWithEpistemic: PipelineStory = {
            ...prev,
            ...(committedEpistemicGraph ? { epistemic_graph: committedEpistemicGraph } : {}),
            ...(committedSecretVault ? { secret_vault: committedSecretVault } : {})
        };
        updatedResult = holdLore(
            applyWorldFn(
                baseWithEpistemic as WorldUpdateStoryState,
                updates,
                processedLoreStart,
                activeActNum,
                activeSceneNum
            ) as PipelineStory | null
        );
        return updatedResult as PipelineStory;
    });
    return updatedResult;
}

/** TIER 6.5: Extracts implicit world-building lore from newly generated structural/prose payloads. */
export async function triggerLoreExtraction(
    ctx: PipelineRuntimeContext,
    payload: string,
    activeActNum: number | string = 1,
    activeSceneNum: number | string = 1
): Promise<void> {
    if (!payload) return;
    try {
        const story = ctx.getStory();
        const loreItems = asArray<Record<string, unknown>>(story.lore);
        const existingTopics = loreItems
            .map((l) => asString(asOptionalRecord(l)?.topic))
            .filter(Boolean);
        const currentLoreList = selectRelevantLoreTopics(loreItems, payload, 100);

        const promptText = `<output_format_description>
FORMATTING DIRECTIVE: Return your response strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <extracted_lore>...</extracted_lore>.

Output Schema:
<extracted_lore>
  <lore_entry>
    <category>Category (e.g., Cultural Tradition, Architecture, Magic System)</category>
    <title>A specific 2-6 word noun phrase naming the fact, no trailing punctuation</title>
    <new_fact>Objective, encyclopedic description of the newly established lore.</new_fact>
  </lore_entry>
  <!-- Repeat as necessary -->
</extracted_lore>
</output_format_description>

<current_status_quo>
${asString(story.status_quo)}
</current_status_quo>
<current_lore_topics>
${currentLoreList}
</current_lore_topics>

<newly_generated_payload>
${payload}
</newly_generated_payload>

BEGIN EXTRACTING WORLD LORE
`;
        const extractionOutput = await ctx.callAI(
            promptText,
            PROMPTS.loreExtraction,
            false,
            'Lore Extraction Agent',
            'review'
        );
        if (extractionOutput && !extractionOutput.includes('<extracted_lore>NONE</extracted_lore>')) {
            const entries = extractAllTags(extractionOutput, 'lore_entry');
            if (entries.length > 0) {
                const unrevealedSecrets = asArray<Record<string, unknown>>(story.secret_vault).filter(
                    (sec) =>
                        sec &&
                        asString(sec.status).toLowerCase() !== 'revealed' &&
                        asString(sec.truth).trim().length > 5
                );
                const castNames = asArray<Record<string, unknown>>(story.cast)
                    .map((c) => asString(c?.name))
                    .filter(Boolean);
                const seenBatch: string[] = [...existingTopics];
                const loreUpdates = entries
                    .map((entry) => {
                        const cat = extractTag(entry, 'category');
                        const fact = extractTag(entry, 'new_fact');
                        const title = extractTag(entry, 'title').trim();
                        const topic = title
                            ? `${cat}: ${title}`
                            : `${cat}: ${deriveLoreTitle(fact)}`;
                        return { topic, detail: fact };
                    })
                    .filter((up) => {
                        if (!up.topic || !up.detail) return false;
                        if (PERSONAL_TRIVIA_LORE_PREFIX.test(up.topic)) return false;
                        if (
                            unrevealedSecrets.some((sec) =>
                                textTellsSecret(`${up.topic}: ${up.detail}`, asString(sec.truth), castNames)
                            )
                        ) {
                            return false;
                        }
                        if (isNearDuplicateLoreTopic(up.topic, seenBatch, 0.75)) return false;
                        seenBatch.push(up.topic);
                        return true;
                    })
                    .slice(0, 3);

                if (loreUpdates.length > 0) {
                    ctx.showToast(
                        `Lore Extraction: Found ${loreUpdates.length} new lore items, indexing...`,
                        'info'
                    );
                    await handleWorldUpdates(
                        ctx,
                        { lore_updates: loreUpdates },
                        activeActNum,
                        activeSceneNum
                    );
                }
            }
        }
    } catch (err) {
        console.warn('Lore Extraction Agent execution failed:', err);
    }
}
