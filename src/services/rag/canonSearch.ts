/**
 * @module services/rag/canonSearch
 * Fixed Okapi BM25 (no maxScore inflation), pre-fusion thresholded hybrid search (RRF),
 * Stage 3 `fact_requests` resolution with Safe Miss Guard, Stage 4 keyword fallback sweep,
 * planner mode search, and calibrated `searchLoreLexical` compatibility wrapper.
 */

import { MEMORY_LIMITS } from '@/config/entityRegistry';
import { compareSceneCoordinates } from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import { isStatusQuoTopic } from '@/domain/memory/canonKeyHelpers';
import { textMatchesEntityLabel } from '@/domain/memory/entityLinker';
import { isAcceptableEntityAlias } from '@/domain/memory/entityNameHelpers';
import { searchTokens } from '@/domain/lore/searchTokens';
import type { CanonEntry, FactRequest, TrackedEntity } from '@/types/memory';
import {
    formatCanonForEmbedding,
    type CanonEmbedder,
    type CanonVectorBackend,
    type CanonVectorMeta
} from './canonEmbeddings';
import { searchCanonBm25 } from './canonBm25';

export { searchCanonBm25, searchLoreLexicalFixed, type SearchCanonBm25Options } from './canonBm25';

export interface CanonSearchHit {
    entry: CanonEntry;
    rrfScore: number;
    denseScore: number | null;
    bm25Score: number | null;
}

export interface HybridSearchCanonArgs {
    storyId: string;
    query: string;
    entries: readonly CanonEntry[];
    entityMap?: Readonly<Record<string, TrackedEntity>>;
    entityIds?: readonly string[];
    embedder?: CanonEmbedder | null;
    vectorStore?: CanonVectorBackend | null;
    targetCoord?: string;
    strictBefore?: boolean;
    storyState?: ContinuityStoryState;
    minDenseScore?: number;
    minBm25Score?: number;
    limit?: number;
    excludeIds?: ReadonlySet<string>;
    /** Softly demotes opening status-quo blocks when primer or setting canon already covers the scene. */
    demoteStatusQuo?: boolean;
}

export interface HybridSearchCanonResult {
    hits: CanonSearchHit[];
    nearMissFound: boolean;
    embeddingsActive: boolean;
}

/**
 * Pre-fusion thresholded hybrid search: thresholds dense cosine and raw Okapi BM25
 * independently BEFORE RRF (`k = 60`), breaking close ties in favor of `user_canon`.
 */
export async function hybridSearchCanon(
    args: HybridSearchCanonArgs
): Promise<HybridSearchCanonResult> {
    const {
        storyId,
        query,
        entries,
        entityMap = {},
        entityIds = [],
        embedder = null,
        vectorStore = null,
        targetCoord,
        strictBefore = false,
        storyState = {},
        minDenseScore = MEMORY_LIMITS.minDenseScoreTargeted,
        minBm25Score = MEMORY_LIMITS.minBm25ScoreTargeted,
        limit = 4,
        excludeIds
    } = args;

    const eligible = entries.filter((e) => {
        if (!e || e.status !== 'active') return false;
        if (excludeIds?.has(e.id)) return false;
        if (targetCoord) {
            const validFrom = e.valid_from_coord || e.created_coord || '0.0';
            const cmp = compareSceneCoordinates(validFrom, targetCoord, storyState);
            if (strictBefore ? (validFrom !== '0.0' && cmp >= 0) : cmp > 0) return false;
        }
        return true;
    });

    if (eligible.length === 0 || !String(query || '').trim()) {
        return { hits: [], nearMissFound: false, embeddingsActive: false };
    }

    const byId = new Map<string, CanonEntry>(eligible.map((e) => [e.id, e]));
    const bm25Hits = searchCanonBm25(query, eligible, entityMap, {
        minBm25Score,
        entityIds,
        limit: 12
    });

    const denseHits: Array<{ entry: CanonEntry; score: number }> = [];
    let nearMissFound = false;
    let embeddingsActive = false;

    if (storyId && embedder?.isConfigured() && vectorStore) {
        try {
            const qVec = await embedder.getEmbedding(query, 'query');
            if (qVec && qVec.length > 0) {
                embeddingsActive = true;
                const rawDense = await vectorStore.search<CanonVectorMeta>(
                    qVec,
                    12,
                    MEMORY_LIMITS.nearMissDenseFloor,
                    (meta) => meta?.kind === 'canon' && byId.has(meta.canonId),
                    storyId
                );
                for (const rec of rawDense) {
                    const entry = byId.get(rec.metadata.canonId);
                    if (!entry) continue;
                    if (rec.score >= minDenseScore) {
                        denseHits.push({ entry, score: rec.score });
                    } else if (rec.score >= MEMORY_LIMITS.nearMissDenseFloor) {
                        nearMissFound = true;
                    }
                }
            }
        } catch (err) {
            console.warn('[canonSearch] Dense vector query skipped:', err);
        }
    }

    const fused = new Map<string, CanonSearchHit>();
    const k = MEMORY_LIMITS.rrfK;
    denseHits.forEach((h, idx) => {
        fused.set(h.entry.id, {
            entry: h.entry,
            rrfScore: 1 / (k + idx + 1),
            denseScore: h.score,
            bm25Score: null
        });
    });
    bm25Hits.forEach((h, idx) => {
        const contrib = 1 / (k + idx + 1);
        const existing = fused.get(h.entry.id);
        if (existing) {
            existing.rrfScore += contrib;
            existing.bm25Score = h.bm25Score;
        } else {
            fused.set(h.entry.id, {
                entry: h.entry,
                rrfScore: contrib,
                denseScore: null,
                bm25Score: h.bm25Score
            });
        }
    });

    const ranked = Array.from(fused.values())
        .map((hit) => {
            const isStatusQuo = isStatusQuoTopic(hit.entry.topic);
            let weight = 1;
            if (args.demoteStatusQuo && isStatusQuo) weight *= 0.35;
            if (hit.entry.authority === 'prose_derived') {
                if ((hit.entry.times_injected || 0) >= 6 && (hit.entry.times_referenced || 0) === 0) {
                    weight *= 0.65;
                } else if ((hit.entry.times_referenced || 0) > 0) {
                    weight *= 1.15;
                }
            }
            return { ...hit, rrfScore: hit.rrfScore * weight };
        })
        .sort((a, b) => {
            const diff = b.rrfScore - a.rrfScore;
            if (Math.abs(diff) >= 0.002) return diff;
            if (a.entry.authority !== b.entry.authority) {
                return a.entry.authority === 'user_canon' ? -1 : 1;
            }
            return (b.entry.salience || 0) - (a.entry.salience || 0);
        });

    return {
        hits: ranked.slice(0, limit),
        nearMissFound,
        embeddingsActive
    };
}

export interface FactRequestResolution {
    requestedHits: CanonEntry[];
    verifyViaToolHints: string[];
    unestablishedSafeToInvent: string[];
}

/** Stage 3 `fact_requests` resolver with Safe Miss Guard (never grants false license to invent). */
export async function resolveFactRequests(args: {
    storyId: string;
    requests: readonly FactRequest[];
    entries: readonly CanonEntry[];
    entityMap?: Readonly<Record<string, TrackedEntity>>;
    embedder?: CanonEmbedder | null;
    vectorStore?: CanonVectorBackend | null;
    targetCoord?: string;
    strictBefore?: boolean;
    storyState?: ContinuityStoryState;
    excludeIds?: ReadonlySet<string>;
}): Promise<FactRequestResolution> {
    const requestedHits: CanonEntry[] = [];
    const verifyViaToolHints: string[] = [];
    const unestablishedSafeToInvent: string[] = [];
    const seen = new Set<string>(args.excludeIds || []);
    const entityMap = args.entityMap || {};

    for (const req of args.requests.slice(0, MEMORY_LIMITS.maxFactRequestsPerScene)) {
        const query = String(req?.query || '').trim();
        if (!query) continue;

        const entityIds = (req.entities || [])
            .map((raw) => {
                if (entityMap[raw]) return raw;
                const lower = raw.toLowerCase();
                return Object.values(entityMap).find(
                    (e) =>
                        !e.merged_into_id &&
                        (e.canonical_name.toLowerCase() === lower ||
                            e.aliases.some((a) => a.toLowerCase() === lower))
                )?.id;
            })
            .filter((id): id is string => Boolean(id));

        const hasEntityTaggedCanon =
            entityIds.length > 0 &&
            args.entries.some(
                (c) => c.status === 'active' && c.entity_ids.some((id) => entityIds.includes(id))
            );

        const res = await hybridSearchCanon({
            storyId: args.storyId,
            query,
            entries: args.entries,
            entityMap,
            entityIds,
            embedder: args.embedder,
            vectorStore: args.vectorStore,
            targetCoord: args.targetCoord,
            strictBefore: args.strictBefore,
            storyState: args.storyState,
            minDenseScore: MEMORY_LIMITS.minDenseScoreTargeted,
            minBm25Score: MEMORY_LIMITS.minBm25ScoreTargeted,
            limit: MEMORY_LIMITS.maxRequestedHitsPerRequest,
            excludeIds: seen
        });

        if (res.hits.length > 0) {
            for (const h of res.hits) {
                if (!seen.has(h.entry.id)) {
                    seen.add(h.entry.id);
                    requestedHits.push(h.entry);
                }
            }
            continue;
        }

        if (res.nearMissFound || (!res.embeddingsActive && hasEntityTaggedCanon)) {
            verifyViaToolHints.push(`Check "${query}" with lookup_world_bible before assuming.`);
            continue;
        }

        if (res.embeddingsActive && !hasEntityTaggedCanon) {
            unestablishedSafeToInvent.push(query);
        } else if (!res.embeddingsActive && !hasEntityTaggedCanon) {
            verifyViaToolHints.push(`Check "${query}" with lookup_world_bible before assuming.`);
        }
    }

    return { requestedHits, verifyViaToolHints, unestablishedSafeToInvent };
}

/** Extracts capitalized noun phrases and matched entity aliases from beat/blueprint text. */
export function extractFallbackSweepQuery(
    beatText: string,
    entityMap: Readonly<Record<string, TrackedEntity>> = {}
): string {
    const clean = String(beatText || '').trim();
    if (!clean) return '';
    const terms = new Set<string>();

    for (const ent of Object.values(entityMap)) {
        if (!ent || ent.merged_into_id || ent.primitive === 'world') continue;
        for (const label of [ent.canonical_name, ...ent.aliases]) {
            if (textMatchesEntityLabel(clean, label)) {
                terms.add(label);
            }
        }
    }

    for (const m of clean.matchAll(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\b/g)) {
        if (m[0].length >= 4) terms.add(m[0]);
    }
    for (const tok of searchTokens(clean).slice(0, 10)) {
        terms.add(tok);
    }
    return Array.from(terms).slice(0, 14).join(' ');
}

const CALLBACK_CUE_RX =
    /\b(?:remember|promised?|owed?|agreed|deadline|before\s+\w+day|years?\s+ago|months?\s+ago|rule|forbidden|law|contract|oath|secret|again|still|back\s+to)\b/i;

/**
 * Extracts deterministic targeted canon lookup cues from a scene blueprint so Stage 3
 * works proactively even when the planner emitted zero optional `<fact_requests>`.
 */
export function extractAutomaticFactCues(
    scene: Record<string, unknown> | null | undefined,
    entityMap: Readonly<Record<string, TrackedEntity>> = {},
    maxCues: number = MEMORY_LIMITS.maxFactRequestsPerScene
): FactRequest[] {
    if (!scene || maxCues <= 0) return [];
    const textParts = [
        scene.objective || scene.goal,
        scene.scene_events,
        scene.opening_state,
        scene.exit_hook,
        Array.isArray(scene.plot_commitments)
            ? scene.plot_commitments
                  .map((pc) => (typeof pc === 'string' ? pc : String((pc as { description?: unknown })?.description || '')))
                  .join(' ')
            : scene.plot_commitments
    ]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .join('. ');
    if (!textParts) return [];

    const cues: FactRequest[] = [];
    const seenQueries = new Set<string>();
    const addCue = (query: string, entities?: string[]) => {
        const clean = query.trim();
        const key = clean.toLowerCase();
        if (clean.length < 4 || seenQueries.has(key) || cues.length >= maxCues) return;
        seenQueries.add(key);
        cues.push(entities && entities.length > 0 ? { query: clean, entities } : { query: clean });
    };

    // 1. Tracked non-world entity mentions not strictly limited to characters (skip generic aliases like "the floor")
    for (const ent of Object.values(entityMap)) {
        if (!ent || ent.merged_into_id || ent.primitive === 'world' || ent.primitive === 'character_ref') continue;
        const safeLabels = [
            ent.canonical_name,
            ...ent.aliases.filter((al) => isAcceptableEntityAlias(al, ent.canonical_name))
        ];
        if (safeLabels.some((lbl) => textMatchesEntityLabel(textParts, lbl))) {
            addCue(ent.canonical_name, [ent.canonical_name]);
            if (cues.length >= maxCues) return cues;
        }
    }

    // 2. Sentences carrying temporal/callback/rule cues
    for (const sentence of textParts.split(/(?<=[.!?])\s+/)) {
        if (CALLBACK_CUE_RX.test(sentence)) {
            const toks = searchTokens(sentence).slice(0, 8);
            if (toks.length >= 2) addCue(toks.join(' '));
            if (cues.length >= maxCues) return cues;
        }
    }

    return cues;
}

/** Stage 4 strict deduplicated fallback sweep over beat text (max 4 hits, higher floor). */
export async function runKeywordFallbackSweep(args: {
    storyId: string;
    beatText: string;
    entries: readonly CanonEntry[];
    entityMap?: Readonly<Record<string, TrackedEntity>>;
    embedder?: CanonEmbedder | null;
    vectorStore?: CanonVectorBackend | null;
    targetCoord?: string;
    strictBefore?: boolean;
    storyState?: ContinuityStoryState;
    excludeIds?: ReadonlySet<string>;
    maxHits?: number;
    demoteStatusQuo?: boolean;
}): Promise<CanonEntry[]> {
    const query = extractFallbackSweepQuery(args.beatText, args.entityMap);
    if (!query) return [];
    const res = await hybridSearchCanon({
        storyId: args.storyId,
        query,
        entries: args.entries,
        entityMap: args.entityMap,
        embedder: args.embedder,
        vectorStore: args.vectorStore,
        targetCoord: args.targetCoord,
        strictBefore: args.strictBefore,
        storyState: args.storyState,
        minDenseScore: MEMORY_LIMITS.minDenseScoreFallback,
        minBm25Score: MEMORY_LIMITS.minBm25ScoreFallback,
        limit: args.maxHits ?? MEMORY_LIMITS.maxFallbackSweepHits,
        excludeIds: args.excludeIds,
        demoteStatusQuo: args.demoteStatusQuo
    });
    return res.hits.map((h) => h.entry);
}

/** Planner-mode hybrid canon search returning formatted entries for upstream planning steps. */
export async function searchCanonForPlanner(args: {
    storyId: string;
    query: string;
    entries: readonly CanonEntry[];
    entityMap?: Readonly<Record<string, TrackedEntity>>;
    embedder?: CanonEmbedder | null;
    vectorStore?: CanonVectorBackend | null;
    targetCoord?: string;
    strictBefore?: boolean;
    storyState?: ContinuityStoryState;
    limit?: number;
    excludeGlobalStatusQuo?: boolean;
}): Promise<Array<{ id: string; topic: string; detail: string; text: string; authority: string }>> {
    const filtered = args.excludeGlobalStatusQuo
        ? args.entries.filter((e) => !isStatusQuoTopic(e.topic))
        : args.entries;

    const res = await hybridSearchCanon({
        storyId: args.storyId,
        query: args.query,
        entries: filtered,
        entityMap: args.entityMap,
        embedder: args.embedder,
        vectorStore: args.vectorStore,
        targetCoord: args.targetCoord,
        strictBefore: args.strictBefore,
        storyState: args.storyState,
        minDenseScore: 0.6,
        minBm25Score: 1.2,
        limit: args.limit ?? 6
    });

    return res.hits.map((h) => ({
        id: h.entry.id,
        topic: h.entry.topic || h.entry.category,
        detail: h.entry.statement,
        text: formatCanonForEmbedding(h.entry, args.entityMap),
        authority: h.entry.authority
    }));
}
