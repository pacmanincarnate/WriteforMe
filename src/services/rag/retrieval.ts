/**
 * @module services/rag/retrieval
 * Client-side Okapi BM25 lexical ranking and hybrid Vector + BM25 + Knowledge Graph lore retrieval.
 */

import { RAG_LIMITS } from '@/config';
import { expandQueryLocally, searchTokens, type GraphManager } from '@/domain/lore';
import type { LoreItem } from '@/types';
import type { EmbeddingService } from './embeddingService';
import type { VectorStore } from './vectorStore';

export interface LoreSearchOptions {
    filterFn?: ((metadata: Record<string, unknown>) => boolean) | null;
    limit?: number;
    threshold?: number;
}

export interface LoreRetrievalResult {
    id: string;
    text: string;
    score: number;
    metadata: Record<string, unknown>;
}

export interface LoreRetrievalContextDeps {
    embeddingService?: Pick<EmbeddingService, 'isConfigured' | 'getEmbedding'> | null;
    vectorStore?: Pick<VectorStore, 'search'> | null;
    graphManager?: Pick<GraphManager, 'getNeighbors'> | null;
    fallbackLoreList?: LoreItem[] | null;
}

/** Ranks story lore entries using client-side Okapi BM25 with topic and relation boosting. */
export function searchLoreLexical(
    query: string,
    loreList: ReadonlyArray<Partial<LoreItem>> | null | undefined,
    { filterFn = null, limit = 3, threshold = 0.05 }: LoreSearchOptions = {}
): LoreRetrievalResult[] {
    if (!query || !loreList || !Array.isArray(loreList) || loreList.length === 0) return [];

    // 1. Filter candidates by validity (e.g. act/scene constraints or custom predicate)
    const candidates = loreList.filter((item) => {
        if (!item || (!item.detail && !item.topic)) return false;
        const meta =
            item.metadata && typeof item.metadata === 'object'
                ? (item.metadata as Record<string, unknown>)
                : (item as Record<string, unknown>);
        if (filterFn && !filterFn(meta)) return false;
        return true;
    });
    if (candidates.length === 0) return [];

    // 2. Tokenize and clean query
    let expandedQuery = query;
    if (!query.startsWith('Concept:')) {
        const extra = expandQueryLocally(query, RAG_LIMITS.queryExpansionLexical);
        if (extra) expandedQuery = `${query} ${extra}`;
    }

    const queryTokens = searchTokens(expandedQuery);
    if (queryTokens.length === 0) return [];

    // 3. Document pre-processing and corpus statistics
    const N = candidates.length;
    let totalLength = 0;
    const docData = candidates.map((item) => {
        const topicStr = (item.topic || '').toLowerCase();
        const detailStr = (item.detail || item.description || '').toLowerCase();
        const relatedStr = Array.isArray(item.related_to)
            ? item.related_to.join(' ').toLowerCase()
            : '';

        const topicTokens = searchTokens(topicStr);
        const detailTokens = searchTokens(detailStr);
        const relatedTokens = searchTokens(relatedStr);

        const docLen = topicTokens.length + detailTokens.length + relatedTokens.length;
        totalLength += docLen;

        return {
            item,
            topicStr,
            topicTokens,
            detailTokens,
            relatedTokens,
            docLen
        };
    });

    const avgdl = Math.max(1, totalLength / N);
    const k1 = RAG_LIMITS.bm25K1;
    const b = 0.75;

    // 4. Calculate Document Frequency (df) for query terms
    const dfMap = new Map<string, number>();
    for (const term of queryTokens) {
        let count = 0;
        for (const doc of docData) {
            if (
                doc.topicTokens.includes(term) ||
                doc.detailTokens.includes(term) ||
                doc.relatedTokens.includes(term)
            ) {
                count++;
            }
        }
        dfMap.set(term, count);
    }

    // 5. Score candidates
    const queryLower = query.toLowerCase();
    const scored = docData.map((doc) => {
        let score = 0;

        // Exact topic substring bonus (topic boosting +5.0)
        if (
            doc.topicStr.length > 3 &&
            (queryLower.includes(doc.topicStr) || doc.topicStr.includes(queryLower))
        ) {
            score += 5.0;
        }

        for (const term of queryTokens) {
            const df = dfMap.get(term) || 0;
            if (df === 0) continue;

            // BM25 IDF
            const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));

            // Weighted term frequencies: topic 4.0x, detail 1.0x, related 2.0x
            const fTopic = doc.topicTokens.filter((t) => t === term).length;
            const fDetail = doc.detailTokens.filter((t) => t === term).length;
            const fRelated = doc.relatedTokens.filter((t) => t === term).length;
            const weightedTf =
                fTopic * RAG_LIMITS.bm25Weights.topic +
                fDetail * RAG_LIMITS.bm25Weights.detail +
                fRelated * RAG_LIMITS.bm25Weights.related;

            if (weightedTf > 0) {
                const tfComponent =
                    (weightedTf * (k1 + 1)) / (weightedTf + k1 * (1 - b + b * (doc.docLen / avgdl)));
                score += idf * tfComponent;
            }
        }

        return {
            item: doc.item,
            score
        };
    });

    // 6. Normalize scores to [0.0, 1.0] range
    const maxScore = Math.max(...scored.map((s) => s.score), 0);
    if (maxScore <= 0) return [];

    const ranked: LoreRetrievalResult[] = scored
        .filter((s) => s.score > 0)
        .map((s) => {
            const normalized = Math.min(0.99, (s.score / (maxScore + 0.001)) * 0.95);
            return {
                id: s.item.id || `lore_lexical_${Math.random().toString(36).substr(2, 7)}`,
                text: `${s.item.topic}: ${s.item.detail}`,
                score: normalized,
                metadata: {
                    ...s.item,
                    topic: s.item.topic,
                    detail: s.item.detail,
                    retrieval_mode: 'bm25_lexical'
                }
            };
        })
        .filter((r) => r.score >= threshold)
        .sort((a, b) => b.score - a.score);

    return ranked.slice(0, limit);
}

/** Lower-cased topic, or the id when a result has none: what makes two results the same entry. */
function entryKey(result: LoreRetrievalResult): string {
    const topic = result.metadata?.topic;
    return typeof topic === 'string' && topic.trim() ? topic.trim().toLowerCase() : result.id;
}

/** True when the query names this entry's topic outright. */
function namesTopic(queryLower: string, result: LoreRetrievalResult): boolean {
    const topic = result.metadata?.topic;
    if (typeof topic !== 'string') return false;
    const clean = topic.trim().toLowerCase();
    return clean.length > 3 && queryLower.includes(clean);
}

/**
 * Merges the meaning search and the word search into one ranked list (reciprocal rank fusion).
 *
 * An entry gets in when the meaning search scores it at or above `threshold`, when both searches
 * find it and the meaning score is within `hybridNearMiss` of the threshold, or when the query
 * names its topic. Entries both searches found rank higher.
 */
export function fuseLoreResults(
    query: string,
    byMeaning: LoreRetrievalResult[],
    byWords: LoreRetrievalResult[],
    threshold: number,
    limit: number = RAG_LIMITS.loreResults
): LoreRetrievalResult[] {
    const queryLower = query.toLowerCase();
    const k = RAG_LIMITS.rrfK;
    const merged = new Map<string, { result: LoreRetrievalResult; score: number; admitted: boolean }>();

    const wordRank = new Map<string, number>();
    byWords.forEach((r, i) => {
        if (!wordRank.has(entryKey(r))) wordRank.set(entryKey(r), i);
    });

    byMeaning.forEach((r, i) => {
        const key = entryKey(r);
        if (merged.has(key)) return;
        const inWords = wordRank.has(key);
        merged.set(key, {
            result: { ...r, metadata: { ...r.metadata, retrieval_mode: inWords ? 'hybrid' : 'vector' } },
            score: 1 / (k + i) + (inWords ? 1 / (k + wordRank.get(key)!) : 0),
            admitted: r.score >= threshold || inWords || namesTopic(queryLower, r)
        });
    });

    byWords.forEach((r, i) => {
        const key = entryKey(r);
        if (merged.has(key)) return;
        merged.set(key, { result: r, score: 1 / (k + i), admitted: namesTopic(queryLower, r) });
    });

    return [...merged.values()]
        .filter((m) => m.admitted)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((m) => m.result);
}

/**
 * Retrieves relevant lore by meaning (vector search, when configured) and by exact words (BM25)
 * together, then adds a capped number of `GraphManager` neighbors of the results.
 */
export async function retrieveLoreContext(
    query: string,
    deps: LoreRetrievalContextDeps = {},
    threshold = 0.5,
    filterFn: ((metadata: Record<string, unknown>) => boolean) | null = null,
    loreList: ReadonlyArray<Partial<LoreItem>> | null = null
): Promise<LoreRetrievalResult[]> {
    const effectiveLoreList = loreList || deps.fallbackLoreList || [];
    let byMeaning: LoreRetrievalResult[] = [];

    // 1. Meaning: the vector search, down to a near miss so the word search can vouch for it
    if (deps.embeddingService && deps.embeddingService.isConfigured() && deps.vectorStore) {
        try {
            let searchKey = query;
            if (!query.startsWith('Concept:')) {
                const expanded = expandQueryLocally(query, RAG_LIMITS.queryExpansionVector);
                if (expanded) searchKey = `${query} ${expanded}`;
            }

            const queryVector = await deps.embeddingService.getEmbedding(searchKey, 'query');
            if (queryVector && queryVector.length > 0) {
                byMeaning = await deps.vectorStore.search<Record<string, unknown>>(
                    queryVector,
                    RAG_LIMITS.hybridPool,
                    Math.max(0, threshold - RAG_LIMITS.hybridNearMiss),
                    filterFn
                );
            }
        } catch (e) {
            console.warn('[retrieveContext] Vector search failed, using the word search alone:', e);
        }
    }

    // 2. Words: with no vector results the word search stands alone, as it always did
    const results =
        byMeaning.length === 0
            ? searchLoreLexical(query, effectiveLoreList, {
                  filterFn,
                  limit: RAG_LIMITS.loreResults,
                  threshold: 0.05
              })
            : fuseLoreResults(
                  query,
                  byMeaning,
                  searchLoreLexical(query, effectiveLoreList, {
                      filterFn,
                      limit: RAG_LIMITS.hybridPool,
                      threshold: 0.05
                  }),
                  threshold
              );

    // 3. Related topics of the results, best result first, up to the cap
    const augmentedResults: LoreRetrievalResult[] = [...results];
    const processedTopics = new Set(
        results
            .map((r) => r.metadata?.topic)
            .filter((topic): topic is string => typeof topic === 'string' && topic.length > 0)
    );

    if (deps.graphManager) {
        let added = 0;
        for (const res of results) {
            const topic = res.metadata?.topic;
            if (typeof topic !== 'string' || !topic) continue;
            const neighbors = deps.graphManager.getNeighbors(topic) || [];
            for (const neighborTopic of neighbors) {
                if (added >= RAG_LIMITS.loreNeighbors) break;
                if (processedTopics.has(neighborTopic)) continue;
                const neighborItem = effectiveLoreList.find((l) => l && l.topic === neighborTopic);
                if (!neighborItem) continue;
                const meta = neighborItem as Record<string, unknown>;
                if (filterFn && !filterFn(meta)) continue;
                augmentedResults.push({
                    id: neighborItem.id || `lore_graph_${neighborTopic}`,
                    text: `${neighborItem.topic}: ${neighborItem.detail}`,
                    score: 1.0,
                    metadata: {
                        ...neighborItem,
                        topic: neighborItem.topic,
                        relation: `Graph Neighbor of ${topic}`
                    }
                });
                processedTopics.add(neighborTopic);
                added++;
            }
        }
    }

    return augmentedResults;
}
