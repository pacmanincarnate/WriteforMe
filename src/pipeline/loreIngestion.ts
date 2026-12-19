/**
 * @module pipeline/loreIngestion
 * RAG vector ingest: single-item embedding with 3-tier semantic redundancy check
 * and sequential batch ingest with cancellation guards.
 */

import { STORAGE_KEYS } from '@/config';
import { type ProcessedLoreEntry } from '@/domain/continuity';
import { computeLoreFingerprint, normalizeLoreRelations } from '@/domain/lore';
import type { LoreItem } from '@/types';
import { safeLocalStorageSet } from '@/utils';
import {
    asNumber,
    asRecord,
    asString,
    type PipelineRuntimeContext
} from './context';
export interface LoreRebuildControl {
    service: ReturnType<PipelineRuntimeContext['getEmbeddingService']>;
    clearPending: boolean;
    deduplicate: boolean;
    assertCurrent: () => void;
}

export interface IngestedLoreResult extends ProcessedLoreEntry {
    topic?: string;
    detail?: string;
    description?: string;
    valid_from_act?: number;
    valid_from_scene?: number;
    related_to?: string[];
    is_merged: boolean;
    merged_from_topic?: string;
}

export interface IngestLoreBatchOptions {
    clearExisting?: boolean;
    deduplicate?: boolean;
    storyId?: string;
    fingerprintProcessed?: boolean;
    isCurrent?: () => boolean;
    status?: string;
    throwOnError?: boolean;
}

/** Single-item RAG vector ingest with 3-tier semantic redundancy check. */
export async function ingestLore(
    ctx: PipelineRuntimeContext,
    rawItem: Partial<LoreItem> & Record<string, unknown>,
    rebuild: LoreRebuildControl | null = null
): Promise<IngestedLoreResult> {
    if (!rebuild) ctx.bumpRagIndexRevision();
    safeLocalStorageSet(STORAGE_KEYS.ragFingerprint, '');
    if (!rawItem || !rawItem.topic || !rawItem.detail) {
        return { ...rawItem, is_merged: false };
    }
    const normalizedRelated = normalizeLoreRelations(rawItem.related_to);
    const item = { ...rawItem, related_to: normalizedRelated };
    const topicStr = asString(item.topic);
    const detailStr = asString(item.detail);
    const descStr = asString(item.description);

    try {
        const service = rebuild?.service || ctx.getEmbeddingService();
        const vectorStore = ctx.getVectorStore();
        if (!service || !vectorStore) {
            return { ...item, is_merged: false };
        }

        const itemText = `${topicStr}: ${descStr || detailStr}`;
        const tempEmbedding = await service.getEmbedding(itemText);
        if (!tempEmbedding || tempEmbedding.length === 0) {
            if (rebuild) throw new Error('No embedding returned for lore item.');
            return { ...item, is_merged: false };
        }
        if (rebuild) rebuild.assertCurrent();

        const skipRedundancy = Boolean(rebuild?.clearPending || rebuild?.deduplicate === false);
        const redundancy = skipRedundancy
            ? null
            : await vectorStore.checkRedundancy(tempEmbedding, 0.92);

        if (redundancy) {
            const similarityScore = redundancy.score !== undefined ? redundancy.score : 0.92;
            const redMeta = asRecord(redundancy.metadata);
            const existingDetail =
                redMeta.detail !== undefined
                    ? asString(redMeta.detail)
                    : redundancy.text && redundancy.text.includes(':')
                      ? redundancy.text.replace(/^[^:]+:\s*/, '')
                      : '';
            const newDetail = detailStr.trim();

            let chosenDetail = '';
            let chosenEmbedding = tempEmbedding;

            if (similarityScore >= 0.95) {
                console.log(
                    `[ingestLore] Near-duplicate detected (similarity: ${similarityScore.toFixed(3)} >= 0.95). Merging deterministically.`
                );
                if (newDetail.length >= existingDetail.length || !existingDetail) {
                    chosenDetail = newDetail;
                    chosenEmbedding = tempEmbedding;
                } else {
                    chosenDetail = existingDetail;
                    chosenEmbedding = redundancy.vector || tempEmbedding;
                }
            } else {
                console.log(
                    `[ingestLore] Semantic overlap detected (similarity: ${similarityScore.toFixed(3)}). Invoking LLM Lore Keeper.`
                );
                chosenDetail = await ctx.callAI(
                    `Existing: ${redundancy.text}\nNew: ${detailStr}\n\nTask: Merge these two lore entries into one concise, consistent entry.`,
                    'You are a Lore Keeper.',
                    false,
                    'Lore Merger',
                    'review'
                );
                const reEmbedding = await service.getEmbedding(`${topicStr}: ${chosenDetail}`);
                if (rebuild && (!reEmbedding || reEmbedding.length === 0)) {
                    throw new Error('No embedding returned for merged lore item.');
                }
                if (reEmbedding) chosenEmbedding = reEmbedding;
            }

            const mergedMetadata: Record<string, unknown> = {
                ...redMeta,
                topic: topicStr,
                detail: chosenDetail,
                valid_from_act: Math.min(
                    asNumber(redMeta.valid_from_act, 1),
                    asNumber(item.valid_from_act, 1)
                ),
                valid_from_scene: Math.min(
                    asNumber(redMeta.valid_from_scene, 1),
                    asNumber(item.valid_from_scene, 1)
                ),
                related_to: Array.from(
                    new Set([...normalizeLoreRelations(redMeta.related_to), ...normalizedRelated])
                )
            };

            if (rebuild) rebuild.assertCurrent();
            await vectorStore.add(
                redundancy.id,
                `${topicStr}: ${chosenDetail}`,
                chosenEmbedding,
                mergedMetadata
            );

            return {
                ...item,
                detail: chosenDetail,
                valid_from_act: asNumber(mergedMetadata.valid_from_act, 1),
                valid_from_scene: asNumber(mergedMetadata.valid_from_scene, 1),
                related_to: mergedMetadata.related_to as string[],
                is_merged: true,
                merged_from_topic: asString(redMeta.topic) || undefined
            };
        }

        const id = `lore_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        if (rebuild) {
            rebuild.assertCurrent();
            if (rebuild.clearPending) {
                await vectorStore.clear();
                rebuild.clearPending = false;
            }
        }
        await vectorStore.add(id, `${topicStr}: ${detailStr}`, tempEmbedding, {
            topic: topicStr,
            detail: detailStr,
            valid_from_act: asNumber(item.valid_from_act, 1),
            valid_from_scene: asNumber(item.valid_from_scene, 1),
            related_to: normalizedRelated
        });
        return { ...item, is_merged: false };
    } catch (err) {
        if (rebuild) throw err;
        console.warn('[ingestLore] Lore embedding/indexing skipped due to error:', err);
        return { ...item, is_merged: false };
    } finally {
        if (!rebuild) {
            ctx.bumpRagIndexRevision();
            safeLocalStorageSet(STORAGE_KEYS.ragFingerprint, '');
        }
    }
}

/** Sequential batch ingest of lore items for initialization, import, or full index rebuild. */
export async function ingestLoreBatch(
    ctx: PipelineRuntimeContext,
    loreList: Array<Partial<LoreItem> & Record<string, unknown>>,
    options: IngestLoreBatchOptions = {}
): Promise<IngestedLoreResult[]> {
    const {
        clearExisting = false,
        deduplicate = true,
        storyId = asString(ctx.getStory().id),
        fingerprintProcessed = false,
        isCurrent = () => true,
        status = 'indexing_batch',
        throwOnError = false
    } = options;

    const service = ctx.getEmbeddingService();
    const revision = clearExisting ? ctx.bumpRagIndexRevision() : ctx.getRagIndexRevision();
    const rebuild: LoreRebuildControl | null = clearExisting
        ? {
              service,
              clearPending: true,
              deduplicate,
              assertCurrent: () => {
                  if (
                      !isCurrent() ||
                      ctx.getEmbeddingService() !== service ||
                      ctx.getRagIndexRevision() !== revision
                  ) {
                      throw new Error(
                          'Lore indexing cancelled because the story, lore, or embedding provider changed.'
                      );
                  }
              }
          }
        : null;

    ctx.setRagStatus(status);
    try {
        if (clearExisting && !service?.isConfigured()) {
            throw new Error('No embedding credentials configured.');
        }
        const processedList: IngestedLoreResult[] = [];
        const provider = service?.provider || 'gemini';
        const pacingDelayMs = provider === 'gemini' ? 350 : 150;

        for (let itemIdx = 0; itemIdx < loreList.length; itemIdx++) {
            const item = loreList[itemIdx];
            if (rebuild) rebuild.assertCurrent();
            if (itemIdx > 0 && pacingDelayMs > 0) {
                await new Promise((r) => setTimeout(r, pacingDelayMs));
            }
            const processed = await ingestLore(ctx, item, rebuild);
            if (!processed.is_merged) {
                processedList.push(processed);
            } else {
                const idx = processedList.findIndex(
                    (p) =>
                        (processed.merged_from_topic && p.topic === processed.merged_from_topic) ||
                        p.topic === processed.topic
                );
                if (idx !== -1) {
                    processedList[idx] = processed;
                } else {
                    processedList.push(processed);
                }
            }
        }

        if (rebuild && service) {
            rebuild.assertCurrent();
            if (!rebuild.clearPending) {
                const fingerprintItems = (fingerprintProcessed ? processedList : loreList) as LoreItem[];
                safeLocalStorageSet(
                    STORAGE_KEYS.ragFingerprint,
                    computeLoreFingerprint(storyId, fingerprintItems, service.getProviderLabel())
                );
            }
        }
        return processedList;
    } catch (err) {
        if (throwOnError) throw err;
        console.warn('[RAG] lore ingest stopped:', err);
        return loreList.map((item) => ({ ...item, is_merged: false }));
    } finally {
        ctx.setRagStatus('ready');
    }
}
