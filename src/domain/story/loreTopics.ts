/**
 * @module domain/story/loreTopics
 * Relevance-and-recency bounding for `<current_lore_topics>` and near-duplicate
 * topic filtering for Lore Extraction.
 */

const TOPIC_STOPWORDS = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about', 'over',
    'under', 'near', 'detail', 'details', 'geography', 'character', 'cultural',
    'household', 'relationship', 'financial', 'vehicle'
]);

function contentTokens(text: string): Set<string> {
    const tokens = String(text || '')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3 && !TOPIC_STOPWORDS.has(t));
    return new Set(tokens);
}

function stripCategoryPrefix(topic: string): string {
    const colon = topic.indexOf(':');
    return colon >= 0 ? topic.slice(colon + 1).trim() : topic.trim();
}

/**
 * Selects up to `maxTopics` lore topics combining lexical relevance to `queryText`
 * (~60% of budget) and most-recent topics (~40% of budget) so `<current_lore_topics>`
 * stays bounded as a novel grows.
 */
export function selectRelevantLoreTopics(
    loreItems: ReadonlyArray<Record<string, unknown> | null | undefined>,
    queryText: string,
    maxTopics = 100
): string {
    const topics: string[] = [];
    const seen = new Set<string>();
    for (const item of loreItems) {
        if (!item || typeof item !== 'object') continue;
        const topic = typeof item.topic === 'string' ? item.topic.trim() : '';
        if (!topic) continue;
        const key = topic.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            topics.push(topic);
        }
    }
    if (topics.length <= maxTopics) return topics.join(', ');

    const qTokens = contentTokens(queryText);
    const relevantBudget = Math.max(1, Math.floor(maxTopics * 0.6));
    const selected: string[] = [];
    const selectedKeys = new Set<string>();

    if (qTokens.size > 0) {
        const scored = topics
            .map((topic, index) => {
                const tTokens = contentTokens(topic);
                let hits = 0;
                tTokens.forEach((t) => {
                    if (qTokens.has(t)) hits++;
                });
                return { topic, score: hits, index };
            })
            .filter((entry) => entry.score > 0)
            .sort((a, b) => b.score - a.score || b.index - a.index);

        for (const entry of scored) {
            if (selected.length >= relevantBudget) break;
            const key = entry.topic.toLowerCase();
            if (!selectedKeys.has(key)) {
                selectedKeys.add(key);
                selected.push(entry.topic);
            }
        }
    }

    for (let i = topics.length - 1; i >= 0 && selected.length < maxTopics; i--) {
        const topic = topics[i];
        const key = topic.toLowerCase();
        if (!selectedKeys.has(key)) {
            selectedKeys.add(key);
            selected.push(topic);
        }
    }

    return selected.join(', ');
}

/** Returns true when `candidateTopic` closely duplicates an existing lore topic. */
export function isNearDuplicateLoreTopic(
    candidateTopic: string,
    existingTopics: readonly string[],
    threshold = 0.75
): boolean {
    const cleanCand = stripCategoryPrefix(candidateTopic).toLowerCase();
    if (!cleanCand) return true;
    const candTokens = contentTokens(cleanCand);

    for (const existing of existingTopics) {
        const cleanExisting = stripCategoryPrefix(existing).toLowerCase();
        if (!cleanExisting) continue;
        if (cleanCand === cleanExisting) return true;
        if (candTokens.size === 0) continue;
        const exTokens = contentTokens(cleanExisting);
        if (exTokens.size === 0) continue;
        let shared = 0;
        candTokens.forEach((t) => {
            if (exTokens.has(t)) shared++;
        });
        const minSize = Math.min(candTokens.size, exTokens.size);
        if (minSize > 0 && shared / minSize >= threshold) {
            return true;
        }
    }
    return false;
}
