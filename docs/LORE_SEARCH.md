# Canon & Lore Search

Before a scene, act, or character is planned or written, EllipsisProse retrieves relevant canon from `story.memory.canon_entries` using two independent signals fused with Reciprocal Rank Fusion (RRF), without `GraphManager`.

| Signal | Finds | Misses |
| --- | --- | --- |
| Dense meaning (`canonEmbeddings.ts` + `VectorStore` v2) | Paraphrases and conceptual matches (e.g. "harbor guard" → "city watch") | Exact rare names or identifiers |
| Lexical words (`canonBm25.ts`) | Exact proper nouns, rules, and terminology using true Okapi BM25 scores | Paraphrased concepts |

## 1. Per-Story VectorStore v2 (`src/services/rag/vectorStore.ts`)

- IndexedDB database `EllipsisVectorStore` is upgraded to **version 2** with a `storyId` index so searches, redundancy checks, reads (`getByStory`), deletes (`deleteById`), and rebuilds (`clearStory`) are strictly isolated per story.
- `EllipsisSceneVectorStore` remains at version 1 for *Scene Recall*.

## 2. Contextualized Embeddings (`src/services/rag/canonEmbeddings.ts`)

- `formatCanonForEmbedding` formats every active `CanonEntry` as:
  `{category} | Entities: {resolved entity names or Global} | {topic}: {statement}`
- `syncCanonEmbeddings` stores a hash stamp (`djb2(text)|providerLabel`) on each vector record, reusing unchanged embeddings, embedding only changed/new active entries, and deleting vectors for removed or superseded entries.

## 3. Fixed Okapi BM25 (`src/services/rag/canonBm25.ts`)

- `searchCanonBm25` scores active `CanonEntry` records using raw Okapi BM25 (`k1 = 1.5`, `b = 0.75`) against an explicit raw score floor (`minBm25Score`), removing the legacy `score / maxScore * 0.95` inflation bug.
- `searchLoreLexicalFixed` (re-exported as `searchLoreLexical` from `src/services/rag/index.ts`) provides monotonic saturation (`bm25 / (bm25 + 4)`) for `sceneRecall.ts` and `window.searchLoreLexical`, accepting either `(query, items, limit, threshold)` or `(query, items, { limit, threshold, filterFn })`.

## 4. Pre-Fusion Thresholded Hybrid Search (`src/services/rag/canonSearch.ts`)

`hybridSearchCanon` thresholds each signal **independently before RRF** (`rrfK = 60`), breaking close ties in favor of `user_canon`:

| Mode | Dense floor | Raw BM25 floor | Near-miss floor |
| --- | --- | --- | --- |
| Targeted (`<fact_requests>`) | `0.68` | `1.8` | `0.48` |
| Fallback sweep | `0.74` | `2.6` | `0.48` |

These defaults live in `MEMORY_LIMITS` (`src/config/entityRegistry.ts`). When embeddings are unavailable or fail, `hybridSearchCanon` falls back seamlessly to BM25 alone (`embeddingsActive: false`).

- **`resolveFactRequests`** evaluates up to 4 blueprint `<fact_requests>` per scene (`maxRequestedHitsPerRequest = 2`) with a Safe Miss Guard returning `hit`, `verify_via_tool` hints (when dense similarity falls in the near-miss band), or `unestablished_safe_to_invent`.
- **`runKeywordFallbackSweep`** fills remaining `<relevant_lore>` budget (`maxFallbackSweepHits = 4`) with high-confidence unmatched canon.
- **`searchCanonForPlanner`** serves concept/arc/sequence planners via the same hybrid pipeline.

## 5. Any Script

`searchTokens` in `src/domain/lore/searchTokens.ts` splits on Unicode letters (preserving accented and non-Latin terms) and splits spaceless scripts (Chinese, Japanese, Korean, Thai) into overlapping character bigrams.
