/**
 * @module services/rag/canonBm25
 * Fixed Okapi BM25 over `canon_entries` (true raw BM25 floor, zero maxScore inflation)
 * and calibrated `searchLoreLexicalFixed` compatibility wrapper.
 */

import { MEMORY_LIMITS } from '@/config/entityRegistry';
import { searchTokens } from '@/domain/lore/searchTokens';
import type { CanonEntry, TrackedEntity } from '@/types/memory';

export interface SearchCanonBm25Options {
    minBm25Score?: number;
    limit?: number;
    entityIds?: readonly string[];
    excludeIds?: ReadonlySet<string>;
}

interface IndexedCanonDoc {
    entry: CanonEntry;
    statementTokens: string[];
    topicTokens: string[];
    entityTokens: string[];
    length: number;
}

function bm25TermScore(tf: number, dl: number, avgdl: number, idf: number): number {
    if (tf <= 0) return 0;
    const k1 = 1.5;
    const b = 0.75;
    const denom = tf + k1 * (1 - b + b * (dl / Math.max(1, avgdl)));
    return idf * ((tf * (k1 + 1)) / Math.max(0.001, denom));
}

function countTerms(tokens: readonly string[]): Map<string, number> {
    const map = new Map<string, number>();
    for (const t of tokens) map.set(t, (map.get(t) || 0) + 1);
    return map;
}

/**
 * Fixed Okapi BM25 over `canon_entries` using true raw BM25 scores against an explicit floor
 * (no `score / maxScore * 0.95` inflation).
 */
export function searchCanonBm25(
    query: string,
    entries: readonly CanonEntry[],
    entityMap: Readonly<Record<string, TrackedEntity>> = {},
    options: SearchCanonBm25Options = {}
): Array<{ entry: CanonEntry; bm25Score: number }> {
    const qTokens = Array.from(new Set(searchTokens(String(query || ''))));
    if (qTokens.length === 0 || entries.length === 0) return [];

    const excludeIds = options.excludeIds;
    const active = entries.filter(
        (e) => e && e.status === 'active' && (!excludeIds || !excludeIds.has(e.id))
    );
    if (active.length === 0) return [];

    const docs: IndexedCanonDoc[] = active.map((entry) => {
        const statementTokens = searchTokens(entry.statement || '');
        const topicTokens = searchTokens(`${entry.topic || ''} ${entry.category || ''} ${entry.facet || ''}`);
        const entityText = (entry.entity_ids || [])
            .map((id) => {
                const ent = entityMap[id];
                return ent ? `${ent.canonical_name} ${ent.aliases.join(' ')}` : '';
            })
            .join(' ');
        const entityTokens = searchTokens(entityText);
        const length = statementTokens.length + topicTokens.length * 2 + entityTokens.length * 2;
        return { entry, statementTokens, topicTokens, entityTokens, length: Math.max(1, length) };
    });

    const N = docs.length;
    const avgdl = docs.reduce((sum, d) => sum + d.length, 0) / Math.max(1, N);
    const df = new Map<string, number>();
    const docCounts = docs.map((d) => {
        const s = countTerms(d.statementTokens);
        const t = countTerms(d.topicTokens);
        const e = countTerms(d.entityTokens);
        for (const qt of qTokens) {
            if (s.has(qt) || t.has(qt) || e.has(qt)) {
                df.set(qt, (df.get(qt) || 0) + 1);
            }
        }
        return { s, t, e };
    });

    const reqEntities = new Set(options.entityIds || []);
    const minScore = options.minBm25Score ?? MEMORY_LIMITS.minBm25ScoreTargeted;
    const scored: Array<{ entry: CanonEntry; bm25Score: number }> = [];

    for (let i = 0; i < docs.length; i++) {
        const d = docs[i];
        const counts = docCounts[i];
        let raw = 0;
        for (const qt of qTokens) {
            const docFreq = df.get(qt) || 0;
            if (docFreq === 0) continue;
            // Stabilized IDF floor so single-document collections still score meaningfully.
            const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1) + 0.5;
            const weightedTf =
                (counts.s.get(qt) || 0) * 1.0 +
                (counts.t.get(qt) || 0) * 2.5 +
                (counts.e.get(qt) || 0) * 2.0;
            raw += bm25TermScore(weightedTf, d.length, avgdl, idf);
        }
        if (raw <= 0) continue;

        if (reqEntities.size > 0 && d.entry.entity_ids.some((id) => reqEntities.has(id))) {
            raw += 1.2;
        }
        if (d.entry.authority === 'user_canon') {
            raw *= 1.15;
        }
        if (raw >= minScore) {
            scored.push({ entry: d.entry, bm25Score: raw });
        }
    }

    scored.sort((a, b) => b.bm25Score - a.bm25Score);
    return scored.slice(0, options.limit ?? 8);
}

export interface SearchLoreLexicalOptions<T = Record<string, unknown>> {
    limit?: number;
    threshold?: number;
    filterFn?: ((item: T) => boolean) | null;
}

/**
 * Calibrated fixed-BM25 lexical search compatible with `sceneRecall.ts` and `window.searchLoreLexical`.
 * Accepts either a numeric limit (plus threshold) or an options object `{ limit, threshold, filterFn }`.
 * Uses monotonic saturation `bm25 / (bm25 + 4)` instead of dividing by batch `maxScore`.
 */
export function searchLoreLexicalFixed<T extends Record<string, unknown>>(
    query: string,
    items: readonly T[],
    optionsOrLimit: number | SearchLoreLexicalOptions<T> = 5,
    thresholdArg = 0.05
): Array<{ id: string; text: string; metadata: T; score: number }> {
    const opts: SearchLoreLexicalOptions<T> =
        typeof optionsOrLimit === 'object' && optionsOrLimit !== null
            ? optionsOrLimit
            : { limit: optionsOrLimit, threshold: thresholdArg };
    const limit = typeof opts.limit === 'number' ? opts.limit : 5;
    const threshold = typeof opts.threshold === 'number' ? opts.threshold : 0.05;
    const filteredItems = opts.filterFn ? items.filter((item) => opts.filterFn!(item)) : items;
    const entries: CanonEntry[] = filteredItems.map((item, idx) => {
        const topic = String(item.topic || item.title || '').trim();
        const statement = String(item.detail || item.content || item.text || '').trim();
        return {
            id: String(idx),
            ...(topic ? { topic } : {}),
            statement,
            entity_ids: [],
            category: String(item.category || 'general'),
            scope: 'global',
            authority: 'prose_derived',
            salience: 0.5,
            created_coord: '0.0',
            status: 'active'
        };
    });
    const hits = searchCanonBm25(query, entries, {}, {
        minBm25Score: threshold === 0 ? 0.0001 : 0.6,
        limit: Math.max(1, limit)
    });
    return hits
        .map((h) => {
            const idx = Number(h.entry.id);
            const rawItem = filteredItems[idx];
            const score = h.bm25Score / (h.bm25Score + 4);
            return {
                id: String((rawItem as { id?: unknown }).id || `lexical_${idx}`),
                text: `${h.entry.topic ? `${h.entry.topic}: ` : ''}${h.entry.statement}`,
                metadata: rawItem,
                score
            };
        })
        .filter((r) => r.score >= threshold)
        .slice(0, limit);
}
