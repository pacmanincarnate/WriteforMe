# Lore search

Before a scene, an act or a character is written, the app looks up the world lore that bears on it.
It looks two ways at once and merges the answers.

| Search | Finds | Misses |
| --- | --- | --- |
| By meaning (embeddings) | "the harbor guard" for a query about "the city watch" | Names. "Astrid" and "Agnes" look alike to it. |
| By words (BM25) | The entry whose topic or text holds the exact name | Anything worded differently |

## How the two are merged

`retrieveLoreContext` in `src/services/rag/retrieval.ts`:

1. The meaning search returns its best 8, down to 0.15 under the caller's similarity threshold.
2. The word search returns its best 8.
3. `fuseLoreResults` ranks them together (reciprocal rank fusion), so an entry both found comes first.
4. An entry gets in when one of these holds:
   - the meaning search scored it at or above the threshold;
   - both searches found it;
   - the query names its topic.
5. The best 3 go to the prompt, then up to 3 of their related topics. A related topic the caller's
   filter rejects (lore from a later act) is left out.

With no embedding provider, or when the meaning search finds nothing, the word search stands alone.

## Any script

`searchTokens` in `src/domain/lore/searchTokens.ts` splits on Unicode letters, so accented and
non-Latin words count. Scripts written without spaces (Chinese, Japanese, Korean, Thai) are split
into overlapping character pairs.

The numbers are `RAG_LIMITS` in `src/config/limits.ts`.
