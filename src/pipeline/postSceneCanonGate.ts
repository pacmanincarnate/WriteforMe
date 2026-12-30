/**
 * @module pipeline/postSceneCanonGate
 * Autonomous Canon Conflict Gate + entity reference resolver for post-scene commit.
 * Enforces secret scrubbing, exact / >=0.96 cosine dedup, 0.80–0.95 (or Jaccard >=0.72)
 * LLM collision classification, inviolable `user_canon`, and incremental embedding sync.
 */

import { MEMORY_LIMITS, WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { textTellsSecret } from '@/domain/continuity';
import {
    detectChronologyConflicts,
    followMergedEntityId,
    inferCanonChronology,
    linkTextToEntityIds,
    resolveCanonSubjectAndFacet,
    resolveHandleOrEntityId,
    type EntityHandleTable
} from '@/domain/memory';
import { PROMPTS } from '@/prompts';
import {
    formatCanonForEmbedding,
    syncCanonEmbeddings,
    type CanonVectorMeta
} from '@/services/rag';
import type { CanonEntry, UnifiedStoryMemory } from '@/types';
import { asString, type PipelineRuntimeContext } from './context';
import {
    parseArchivistJson,
    type PostSceneWorldPayload
} from './postSceneExtraction';
import { isEphemeralSceneStateCanon } from './postSceneReconcile';
import { verifyQuoteEvidenceInProse } from './postSceneVerify';

const CANON_OVERLAP_STOP_WORDS = new Set([
    'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'been', 'were', 'they',
    'them', 'their', 'into', 'over', 'just', 'like', 'more', 'only', 'will', 'would',
    'about', 'there', 'here', 'then', 'than', 'when', 'she', 'her', 'his', 'was', 'are',
    'not', 'but', 'has', 'had', 'its', 'who', 'all', 'also', 'since', 'house', 'room',
    'home', 'place', 'court', 'street', 'every', 'never', 'always', 'still'
]);

/** Computes token Jaccard overlap for fallback collision detection when embeddings are inactive. */
export function jaccardOverlap(a: string, b: string): number {
    const tok = (s: string) =>
        new Set(
            s
                .toLowerCase()
                .split(/[^a-z0-9]+/)
                .filter((t) => t.length >= 3)
        );
    const sa = tok(a);
    const sb = tok(b);
    if (sa.size === 0 || sb.size === 0) return 0;
    let shared = 0;
    for (const w of sa) {
        if (sb.has(w)) shared++;
    }
    return shared / (sa.size + sb.size - shared);
}

/** Measures cross-entity canon paraphrase overlap ignoring generic stopwords and cast names. */
export function crossKeyCanonOverlap(
    a: string,
    b: string,
    ignoredNames: readonly string[] = []
): { shared: number; jaccard: number; overlapCoeff: number } {
    const ignored = new Set<string>(CANON_OVERLAP_STOP_WORDS);
    for (const full of ignoredNames) {
        for (const t of String(full || '').toLowerCase().split(/[^a-z0-9]+/)) {
            if (t.length >= 3) ignored.add(t);
        }
    }
    const tok = (s: string) =>
        new Set(
            s
                .toLowerCase()
                .split(/[^a-z0-9]+/)
                .filter((t) => t.length >= 3 && !ignored.has(t))
        );
    const sa = tok(a);
    const sb = tok(b);
    if (sa.size === 0 || sb.size === 0) return { shared: 0, jaccard: 0, overlapCoeff: 0 };
    let shared = 0;
    for (const w of sa) {
        if (sb.has(w)) shared++;
    }
    const union = sa.size + sb.size - shared;
    return {
        shared,
        jaccard: union > 0 ? shared / union : 0,
        overlapCoeff: shared / Math.min(sa.size, sb.size)
    };
}

/** Resolves a `temp_id`, short handle (`C7`), entity ID (incl. `char_`/`char_c_` typos), name, or alias through `merged_into_id`. */
export function resolveEntityRef(
    memory: UnifiedStoryMemory,
    rawId: string | null | undefined,
    tempIdMap: ReadonlyMap<string, string>,
    handleTable?: EntityHandleTable | null
): string | null {
    const raw = String(rawId || '').trim();
    if (!raw) return null;
    if (tempIdMap.has(raw)) return followMergedEntityId(memory, tempIdMap.get(raw)!);
    return resolveHandleOrEntityId(memory, raw, handleTable);
}

/** Resolves a reference strictly to a live `place` entity ID, returning null for non-place targets. */
export function resolvePlaceEntityRef(
    memory: UnifiedStoryMemory,
    rawId: string | null | undefined,
    tempIdMap: ReadonlyMap<string, string>,
    diagnostics?: string[],
    contextLabel?: string,
    handleTable?: EntityHandleTable | null
): string | null {
    if (!rawId || !String(rawId).trim()) return null;
    const resolved = resolveEntityRef(memory, rawId, tempIdMap, handleTable);
    if (resolved && memory.entities[resolved]?.primitive === 'place') return resolved;
    if (diagnostics) {
        diagnostics.push(
            `Ignored non-place reference (${String(rawId)})${contextLabel ? ` on ${contextLabel}` : ''}.`
        );
    }
    return null;
}

/** Filters, deduplicates, classifies, and commits emergent prose-derived canon entries. */
export async function applyCanonConflictGate(args: {
    ctx: PipelineRuntimeContext;
    storyId: string;
    memory: UnifiedStoryMemory;
    candidates: NonNullable<PostSceneWorldPayload['emergent_canon']>;
    tempIdMap: ReadonlyMap<string, string>;
    handleTable?: EntityHandleTable | null;
    sceneCoord: string;
    unrevealedSecrets: ReadonlyArray<{ truth?: string; title?: string }>;
    castNames: readonly string[];
    proseText?: string;
    diagnostics?: string[];
}): Promise<void> {
    const { ctx, storyId, memory, candidates, tempIdMap, handleTable, sceneCoord, unrevealedSecrets, castNames, proseText = '', diagnostics } = args;
    const embedder = ctx.getEmbeddingService?.() ?? null;
    const vectorStore = ctx.getVectorStore?.() ?? null;
    const useEmbeddings = Boolean(storyId && embedder?.isConfigured() && vectorStore);
    if (candidates.length > 0) {
        diagnostics?.push(
            useEmbeddings
                ? 'Canon gate active: embedding similarity.'
                : 'Canon gate fallback: Jaccard similarity (embeddings unavailable or unconfigured).'
        );
    }

    for (const cand of candidates.slice(0, MEMORY_LIMITS.maxEmergentCanonPerScene)) {
        const statement = asString(cand.statement).trim();
        if (statement.length < 8) continue;
        const topic = asString(cand.topic).trim();
        const combined = topic ? `${topic}: ${statement}` : statement;

        if (unrevealedSecrets.some((sec) => sec.truth && textTellsSecret(combined, sec.truth, castNames))) {
            continue;
        }
        if (isEphemeralSceneStateCanon(statement, cand.category)) {
            const msg = `Rejected ephemeral scene state in emergent_canon: ${statement}`;
            console.warn(`[postSceneCanonGate] ${msg}`);
            diagnostics?.push(msg);
            continue;
        }
        if (proseText && !verifyQuoteEvidenceInProse(cand.quote_evidence, proseText)) {
            const msg = `Rejected emergent_canon (ungrounded quote_evidence): ${topic || statement.slice(0, 40)}`;
            console.warn(`[postSceneCanonGate] ${msg}`);
            diagnostics?.push(msg);
            continue;
        }

        const resolvedIds = (cand.entity_ids || [])
            .map((raw) => resolveEntityRef(memory, raw, tempIdMap, handleTable))
            .filter((id): id is string => Boolean(id));
        const entityIds =
            resolvedIds.length > 0
                ? Array.from(new Set(resolvedIds))
                : linkTextToEntityIds(memory, `${topic} ${statement}`);
        const resolvedPrimary = cand.primary_entity_id
            ? resolveEntityRef(memory, cand.primary_entity_id, tempIdMap, handleTable)
            : null;
        const { primaryEntityId, facet, canonKey } = resolveCanonSubjectAndFacet(memory, {
            primary_entity_id: resolvedPrimary,
            entity_ids: entityIds,
            facet: cand.facet,
            category: asString(cand.category) || 'general',
            topic,
            statement
        });

        const activeEntries = memory.canon_entries.filter((c) => c.status === 'active');
        const activeById = new Map(activeEntries.map((c) => [c.id, c]));
        const normStmt = statement.toLowerCase().replace(/\s+/g, ' ');

        const chronologyConflict = detectChronologyConflicts(
            { statement, topic, entity_ids: entityIds, chronology: cand.chronology },
            activeEntries,
            { ignoredNames: castNames }
        );
        if (chronologyConflict.conflict) {
            const msg = chronologyConflict.reason || `Chronology conflict rejected for "${topic || statement.slice(0, 40)}".`;
            console.warn(`[postSceneCanonGate] ${msg}`);
            diagnostics?.push(msg);
            continue;
        }

        const exactDup = activeEntries.find(
            (e) => e.statement.toLowerCase().replace(/\s+/g, ' ') === normStmt
        );
        if (exactDup) {
            exactDup.salience = Math.min(1, (exactDup.salience || 0.5) + 0.05);
            if (!exactDup.canon_key) {
                exactDup.primary_entity_id = primaryEntityId;
                exactDup.facet = facet;
                exactDup.canon_key = canonKey;
            }
            continue;
        }

        let match: CanonEntry | null = null;
        let matchScore = 0;

        if (useEmbeddings && embedder && vectorStore) {
            try {
                const probeText = formatCanonForEmbedding(
                    { category: cand.category || 'general', entity_ids: entityIds, topic, statement, facet },
                    memory.entities
                );
                const vec = await embedder.getEmbedding(probeText, 'document');
                if (vec && vec.length > 0) {
                    const top = await vectorStore.search<CanonVectorMeta>(
                        vec,
                        3,
                        MEMORY_LIMITS.canonCollisionCosineLow,
                        (meta) => meta?.kind === 'canon' && activeById.has(meta.canonId),
                        storyId
                    );
                    if (top[0]) {
                        match = activeById.get(top[0].metadata.canonId) || null;
                        matchScore = top[0].score;
                    }
                }
            } catch (err) {
                const msg = `Canon similarity probe failed (falling back): ${err instanceof Error ? err.message : String(err)}`;
                console.warn(`[postSceneCanonGate] ${msg}`);
                diagnostics?.push(msg);
            }
        } else {
            for (const existing of activeEntries) {
                const ov = jaccardOverlap(statement, existing.statement);
                const existingKey =
                    existing.canon_key ||
                    resolveCanonSubjectAndFacet(memory, existing).canonKey;
                const sameKey = existingKey === canonKey;
                const threshold = sameKey
                    ? primaryEntityId !== WORLD_SINGLETON_ID
                        ? 0.25
                        : 0.45
                    : 0.72;
                if (ov >= threshold && ov > matchScore) {
                    match = existing;
                    matchScore = ov;
                }
            }
        }
        if (!match && useEmbeddings) {
            for (const existing of activeEntries) {
                const existingKey =
                    existing.canon_key || resolveCanonSubjectAndFacet(memory, existing).canonKey;
                if (existingKey !== canonKey) continue;
                const ov = jaccardOverlap(statement, existing.statement);
                const minOv = primaryEntityId !== WORLD_SINGLETON_ID ? 0.25 : 0.45;
                if (ov >= minOv && ov > matchScore) {
                    match = existing;
                    matchScore = ov;
                }
            }
        }
        // Cross-entity paraphrase fallback: catches near-duplicates keyed to different entities
        // (e.g. house::custom vs coffee_tin::custom) when dense search misses or skips them.
        if (!match) {
            for (const existing of activeEntries) {
                const ov = crossKeyCanonOverlap(statement, existing.statement, castNames);
                const isLikelyCollision =
                    ov.shared >= 5 && (ov.jaccard >= 0.42 || ov.overlapCoeff >= 0.60);
                if (isLikelyCollision && ov.overlapCoeff > matchScore) {
                    match = existing;
                    matchScore = ov.overlapCoeff;
                }
            }
        }

        if (match && useEmbeddings && matchScore >= MEMORY_LIMITS.canonDuplicateCosine) {
            match.salience = Math.min(1, (match.salience || 0.5) + 0.05);
            continue;
        }

        let parentCanonId: string | null = null;
        let finalStatement = statement;

        if (match) {
            let verdict: 'DUPLICATE' | 'REFINEMENT' | 'CONTRADICTION' = 'DUPLICATE';
            let mergedStmt: string | undefined;
            try {
                const gatePrompt = `<existing_canon authority="${match.authority}">\n${match.topic ? `${match.topic}: ` : ''}${match.statement}\n</existing_canon>\n<candidate_canon>\n${combined}\n</candidate_canon>`;
                const raw = await ctx.callAI(
                    gatePrompt,
                    PROMPTS.canonCollisionClassifier,
                    false,
                    'Archivist Canon Gate',
                    'review',
                    { temperature: 0.1 }
                );
                const parsed = parseArchivistJson<{ classification?: string; merged_statement?: string }>(raw);
                const cls = String(parsed?.classification || '').toUpperCase();
                if (cls === 'REFINEMENT' || cls === 'CONTRADICTION' || cls === 'DUPLICATE') {
                    verdict = cls;
                    mergedStmt = asString(parsed?.merged_statement).trim() || undefined;
                }
            } catch (err) {
                const msg = `Canon gate classifier failed for "${topic || statement.slice(0, 40)}": ${err instanceof Error ? err.message : String(err)}`;
                console.warn(`[postSceneCanonGate] ${msg}`);
                diagnostics?.push(msg);
                continue;
            }

            if (verdict === 'DUPLICATE') {
                match.salience = Math.min(1, (match.salience || 0.5) + 0.05);
                if (!match.canon_key) {
                    match.primary_entity_id = primaryEntityId;
                    match.facet = facet;
                    match.canon_key = canonKey;
                }
                continue;
            }
            if (verdict === 'CONTRADICTION') {
                const msg = `Rejected contradicting emergent canon against "${match.topic || match.id}": ${statement}`;
                console.warn(`[postSceneCanonGate] ${msg}`);
                diagnostics?.push(msg);
                ctx.showToast?.(`Not added to the world, because it contradicts ${match.topic ? `“${match.topic}”` : 'a fact there'}: ${statement}`, 'warning');
                continue;
            }
            // REFINEMENT: user_canon is strictly inviolable; prose_derived gets superseded cleanly.
            parentCanonId = match.id;
            if (match.authority === 'prose_derived') {
                match.status = 'superseded';
                if (mergedStmt) finalStatement = mergedStmt;
            }
        }

        const inferredChron =
            asString(cand.category) === 'history' || cand.chronology
                ? inferCanonChronology(statement, cand.chronology)
                : undefined;
        const entryId = `canon_sc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        memory.canon_entries.push({
            id: entryId,
            ...(topic ? { topic } : {}),
            statement: finalStatement,
            entity_ids: entityIds.length > 0 ? entityIds : [WORLD_SINGLETON_ID],
            primary_entity_id: primaryEntityId,
            facet,
            canon_key: canonKey,
            category: asString(cand.category) || 'general',
            scope: cand.scope || 'global',
            authority: 'prose_derived',
            salience: 0.55,
            created_coord: sceneCoord,
            valid_from_coord: sceneCoord,
            parent_canon_id: parentCanonId,
            status: 'active',
            ...(inferredChron ? { chronology: inferredChron } : {}),
            ...(cand.quote_evidence ? { quote_evidence: cand.quote_evidence.trim() } : {})
        });
    }

    if (useEmbeddings && embedder && vectorStore) {
        try {
            await syncCanonEmbeddings(storyId, memory.canon_entries, memory.entities, embedder, vectorStore);
        } catch (err) {
            console.warn('[postSceneCanonGate] Post-scene canon embedding sync skipped:', err);
        }
    }
}
