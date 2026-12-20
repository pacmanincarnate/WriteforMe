import { describe, expect, it, vi } from 'vitest';
import { IDB_DATABASES } from '@/config/storageKeys';
import {
    VectorStore,
    formatCanonForEmbedding,
    hybridSearchCanon,
    resolveFactRequests,
    runKeywordFallbackSweep,
    searchCanonBm25,
    searchCanonForPlanner,
    searchLoreLexicalFixed,
    syncCanonEmbeddings
} from '@/services/rag';
import type { CanonEntry, TrackedEntity } from '@/types/memory';

function makeVector(seed: number[]): number[] {
    const norm = Math.sqrt(seed.reduce((s, v) => s + v * v, 0)) || 1;
    return seed.map((v) => v / norm);
}

const ENTITY_MAP: Record<string, TrackedEntity> = {
    place_harbor: {
        id: 'place_harbor',
        primitive: 'place',
        subtype: 'site',
        canonical_name: 'Iron Harbor',
        aliases: ['Old Pier'],
        created_coord: '0.0',
        merged_into_id: null
    }
};

function makeCanon(overrides: Partial<CanonEntry> & Pick<CanonEntry, 'id' | 'statement'>): CanonEntry {
    return {
        entity_ids: ['place_harbor'],
        category: 'world_rule',
        scope: 'regional',
        authority: 'user_canon',
        salience: 0.8,
        created_coord: '0.0',
        valid_from_coord: '0.0',
        status: 'active',
        ...overrides
    };
}

describe('Phase 3 — Per-Story Vector Store & Fixed Hybrid Search', () => {
    it('isolates vectors by storyId and preserves EllipsisSceneVectorStore version independence', async () => {
        expect(IDB_DATABASES.vector.version).toBe(2);
        expect(IDB_DATABASES.sceneVector.version).toBe(1);

        const store = new VectorStore(`test_vec_${Date.now()}_${Math.random()}`, 2);
        const sceneStore = new VectorStore(`test_scene_${Date.now()}_${Math.random()}`, 1);
        expect(store.version).toBe(2);
        expect(sceneStore.version).toBe(1);

        const v = makeVector([1, 0, 0]);
        await store.add('a::1', 'Story A harbor curfew', v, { kind: 'canon', canonId: 'c1' }, 'story_a');
        await store.add('b::1', 'Story B spaceship hull', v, { kind: 'canon', canonId: 'c2' }, 'story_b');

        const hitsA = await store.search(v, 5, 0.5, null, 'story_a');
        expect(hitsA.map((h) => h.id)).toEqual(['a::1']);

        const hitsB = await store.search(v, 5, 0.5, null, 'story_b');
        expect(hitsB.map((h) => h.id)).toEqual(['b::1']);

        await store.clearStory('story_a');
        expect(await store.getByStory('story_a')).toEqual([]);
        expect((await store.getByStory('story_b')).map((r) => r.id)).toEqual(['b::1']);

        await store.deleteById('b::1');
        expect(await store.getByStory('story_b')).toEqual([]);
    });

    it('formats contextualized canon embeddings and performs hash-stamped incremental sync', async () => {
        const entry = makeCanon({
            id: 'c1',
            topic: 'Curfew Bell',
            statement: 'Rings at midnight to lock the outer sea gate.'
        });
        const formatted = formatCanonForEmbedding(entry, ENTITY_MAP);
        expect(formatted).toBe(
            'world_rule | Entities: Iron Harbor | Curfew Bell: Rings at midnight to lock the outer sea gate.'
        );
        expect(formatted).not.toContain('Imported Lore Segment');

        const store = new VectorStore(`test_sync_${Date.now()}_${Math.random()}`, 2);
        const getEmbedding = vi.fn(async () => makeVector([1, 0.1, 0]));
        const embedder = {
            isConfigured: () => true,
            getProviderLabel: () => 'mock|v1',
            getEmbedding
        };

        const first = await syncCanonEmbeddings('s1', [entry], ENTITY_MAP, embedder, store);
        expect(first).toEqual({ indexed: 1, reused: 0, removed: 0, skipped: false });
        expect(getEmbedding).toHaveBeenCalledTimes(1);

        // Re-running with unchanged text reuses hash-stamped record
        const second = await syncCanonEmbeddings('s1', [entry], ENTITY_MAP, embedder, store);
        expect(second).toEqual({ indexed: 0, reused: 1, removed: 0, skipped: false });
        expect(getEmbedding).toHaveBeenCalledTimes(1);

        // Superseded entry removes its vector
        const third = await syncCanonEmbeddings(
            's1',
            [{ ...entry, status: 'superseded' }],
            ENTITY_MAP,
            embedder,
            store
        );
        expect(third).toEqual({ indexed: 0, reused: 0, removed: 1, skipped: false });
    });

    it('enforces raw BM25 floor without maxScore inflation and keeps searchLoreLexicalFixed calibrated', () => {
        const entries = [
            makeCanon({ id: 'c1', topic: 'Curfew Law', statement: 'Harbor gates seal at midnight after the bell.' }),
            makeCanon({ id: 'c2', topic: 'Bakery', statement: 'Fresh rye loaves bake every dawn near the square.' })
        ];
        // Irrelevant query must return [] (old maxScore normalization would return Bakery at 0.95!)
        const irrelevant = searchCanonBm25('spaceship plasma reactor', entries, ENTITY_MAP);
        expect(irrelevant).toEqual([]);

        const relevant = searchCanonBm25('harbor midnight bell', entries, ENTITY_MAP);
        expect(relevant.map((h) => h.entry.id)).toEqual(['c1']);

        const legacyHits = searchLoreLexicalFixed('brass salt clock chronometer', [
            { topic: 'Bakery', detail: 'Fresh rye bread every morning.' },
            { topic: 'Brass Salt-Clock', detail: 'A tidal chronometer calibrated with brine weights.' }
        ]);
        expect(legacyHits[0]?.metadata?.topic).toBe('Brass Salt-Clock');
        expect(legacyHits[0]?.score).toBeGreaterThan(0);
        expect(legacyHits[0]?.score).toBeLessThan(1);
    });

    it('thresholds dense and BM25 before RRF fusion and breaks close ties toward user_canon', async () => {
        const userEntry = makeCanon({
            id: 'u1',
            authority: 'user_canon',
            salience: 0.5,
            statement: 'Harbor guilds seal the outer sea gate at curfew.'
        });
        const proseEntry = makeCanon({
            id: 'p1',
            authority: 'prose_derived',
            salience: 0.9,
            statement: 'Harbor guilds seal the outer sea gate at curfew.'
        });
        const store = new VectorStore(`test_rrf_${Date.now()}_${Math.random()}`, 2);
        const vecMatch = makeVector([1, 0, 0]);
        const vecWeak = makeVector([0.55, 0.835, 0]); // ~0.55 cosine (below 0.68, above 0.48)

        await store.add('s1::canon::u1', 'u1', vecMatch, { kind: 'canon', storyId: 's1', canonId: 'u1', category: 'world_rule', entityIds: ['place_harbor'], authority: 'user_canon', stamp: 'x' }, 's1');
        await store.add('s1::canon::p1', 'p1', vecMatch, { kind: 'canon', storyId: 's1', canonId: 'p1', category: 'world_rule', entityIds: ['place_harbor'], authority: 'prose_derived', stamp: 'x' }, 's1');

        const embedder = {
            isConfigured: () => true,
            getProviderLabel: () => 'mock|v1',
            getEmbedding: async () => vecMatch
        };

        const tied = await hybridSearchCanon({
            storyId: 's1',
            query: 'harbor gate',
            entries: [proseEntry, userEntry],
            entityMap: ENTITY_MAP,
            embedder,
            vectorStore: store
        });
        expect(tied.hits[0]?.entry.id).toBe('u1');

        // Sub-threshold dense query with zero lexical overlap flags nearMissFound and returns []
        const weakEmbedder = {
            isConfigured: () => true,
            getProviderLabel: () => 'mock|v1',
            getEmbedding: async () => vecWeak
        };
        const missed = await hybridSearchCanon({
            storyId: 's1',
            query: 'zzzz unrelated token',
            entries: [userEntry],
            entityMap: ENTITY_MAP,
            embedder: weakEmbedder,
            vectorStore: store,
            minDenseScore: 0.68
        });
        expect(missed.hits).toEqual([]);
        expect(missed.nearMissFound).toBe(true);
    });

    it('implements Safe Miss Guard, Stage 4 fallback sweep, and planner mode search', async () => {
        const entry = makeCanon({
            id: 'c1',
            topic: 'Customs Seal',
            statement: 'Every Iron Harbor manifest requires two wax customs seals.'
        });
        const store = new VectorStore(`test_stage3_${Date.now()}_${Math.random()}`, 2);
        const vecHit = makeVector([1, 0, 0]);
        const vecNear = makeVector([0.55, 0.835, 0]);
        const vecZero = makeVector([0, 0, 1]);
        await store.add('s1::canon::c1', 'c1', vecHit, { kind: 'canon', storyId: 's1', canonId: 'c1', category: 'world_rule', entityIds: ['place_harbor'], authority: 'user_canon', stamp: 'x' }, 's1');

        // 1. Qualified hit
        const hitRes = await resolveFactRequests({
            storyId: 's1',
            requests: [{ query: 'customs seal manifest', entities: ['Iron Harbor'] }],
            entries: [entry],
            entityMap: ENTITY_MAP,
            embedder: { isConfigured: () => true, getProviderLabel: () => 'm', getEmbedding: async () => vecHit },
            vectorStore: store
        });
        expect(hitRes.requestedHits.map((c) => c.id)).toEqual(['c1']);

        // 2. Near-miss -> verify via tool hint (never safe to invent!)
        const nearRes = await resolveFactRequests({
            storyId: 's1',
            requests: [{ query: 'unusual wax color' }],
            entries: [entry],
            entityMap: ENTITY_MAP,
            embedder: { isConfigured: () => true, getProviderLabel: () => 'm', getEmbedding: async () => vecNear },
            vectorStore: store
        });
        expect(nearRes.verifyViaToolHints).toHaveLength(1);
        expect(nearRes.unestablishedSafeToInvent).toEqual([]);

        // 3. Embeddings disabled with entity-tagged canon -> verify via tool hint
        const offRes = await resolveFactRequests({
            storyId: 's1',
            requests: [{ query: 'night patrol uniform', entities: ['Iron Harbor'] }],
            entries: [entry],
            entityMap: ENTITY_MAP,
            embedder: { isConfigured: () => false, getProviderLabel: () => 'm', getEmbedding: async () => null },
            vectorStore: store
        });
        expect(offRes.verifyViaToolHints).toHaveLength(1);
        expect(offRes.unestablishedSafeToInvent).toEqual([]);

        // 4. Genuine zero-hit with embeddings active and no entity-tagged canon -> safe to invent
        const zeroRes = await resolveFactRequests({
            storyId: 's1',
            requests: [{ query: 'bakery pastry flavor' }],
            entries: [entry],
            entityMap: ENTITY_MAP,
            embedder: { isConfigured: () => true, getProviderLabel: () => 'm', getEmbedding: async () => vecZero },
            vectorStore: store
        });
        expect(zeroRes.unestablishedSafeToInvent).toEqual(['bakery pastry flavor']);

        // Stage 4 fallback sweep respects excludeIds
        const sweep = await runKeywordFallbackSweep({
            storyId: 's1',
            beatText: 'Ilse inspected the Customs Seal on the Iron Harbor manifest.',
            entries: [entry],
            entityMap: ENTITY_MAP,
            embedder: { isConfigured: () => true, getProviderLabel: () => 'm', getEmbedding: async () => vecHit },
            vectorStore: store
        });
        expect(sweep.map((c) => c.id)).toEqual(['c1']);

        const planner = await searchCanonForPlanner({
            storyId: 's1',
            query: 'Status Quo Setting',
            entries: [
                makeCanon({ id: 'sq', topic: 'Status Quo Setting', statement: 'Harbor town status quo.' }),
                entry
            ],
            entityMap: ENTITY_MAP,
            excludeGlobalStatusQuo: true
        });
        expect(planner.some((p) => p.id === 'sq')).toBe(false);
    });
});
