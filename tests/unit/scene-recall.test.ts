import { describe, expect, it } from 'vitest';
import {
    ensureStoryMemory,
    formatRecalledScenes,
    rankSceneRecall,
    sceneRecallCandidates,
    sceneThreadIds,
    sharedThreadsByScene,
    upsertSceneMemoryDelta
} from '@/domain/continuity';
import { buildProseContext } from '@/pipeline/proseContext';
import { recallEarlierScenes } from '@/pipeline/sceneRecall';
import { sceneNoteText, sceneSimilarities } from '@/services/rag';
import type { StoryMemorySceneEntry } from '@/types';

const note = (seqIdx: number, sceneIdx: number, title: string, synopsis: string, extra: Partial<StoryMemorySceneEntry> = {}): StoryMemorySceneEntry => ({
    key: `${seqIdx}-${sceneIdx}`,
    seqIdx,
    sceneIdx,
    sceneNumber: `${seqIdx + 1}.${sceneIdx + 1}`,
    title,
    synopsis,
    updatedAt: 1,
    ...extra
});

const debt = note(0, 1, 'The Loan', 'Kai borrowed forty crowns from the river guild and signed a note he could not repay.', { importance: 8, characters: ['Kai'], place: 'Vell docks' });
const market = note(0, 2, 'Market Day', 'Wren bought a leather chestpiece in the harbor market while Mira mocked the prices.', { importance: 3, characters: ['Wren', 'Mira'] });
const duel = note(1, 0, 'The Duel', 'Wren fought Captain Rook at the old mill and lost her sword.', { importance: 7 });
const memory = { acts: {}, sequences: {}, scenes: { [debt.key]: debt, [market.key]: market, [duel.key]: duel } };

describe('scene recall ranking', () => {
    it('offers only scenes from earlier sequences, oldest first', () => {
        expect(sceneRecallCandidates(memory, 1).map((c) => c.title)).toEqual(['The Loan', 'Market Day']);
        expect(sceneRecallCandidates(memory, 0)).toEqual([]);
    });

    it('drops scenes that are not relevant, however important', () => {
        const ranked = rankSceneRecall([debt, market], { byMeaning: new Map([[market.key, 0.7], [debt.key, 0.2]]) });
        expect(ranked.map((r) => r.entry.title)).toEqual(['Market Day']);
    });

    it('lets importance break a near tie in relevance', () => {
        const ranked = rankSceneRecall([debt, market], { byMeaning: new Map([[market.key, 0.62], [debt.key, 0.6]]) });
        expect(ranked[0].entry.title).toBe('The Loan');
    });

    it('counts a word match when there are no embeddings', () => {
        const ranked = rankSceneRecall([debt, market], { byWords: new Map([[debt.key, 0.9]]) });
        expect(ranked.map((r) => r.entry.title)).toEqual(['The Loan']);
    });

    it('favours a scene that shares the cast', () => {
        const a = note(0, 0, 'A', 'x', { characters: ['Kai'] });
        const b = note(0, 1, 'B', 'x', { characters: ['Mira'] });
        const ranked = rankSceneRecall([b, a], { byMeaning: new Map([[a.key, 0.6], [b.key, 0.6]]), cast: ['Kai'] });
        expect(ranked[0].entry.title).toBe('A');
    });

    it('formats in story order with the place', () => {
        const text = formatRecalledScenes([{ entry: market, score: 0.9 }, { entry: debt, score: 0.5 }]);
        expect(text.split('\n')[0]).toBe(`- Scene 1.2 (The Loan; at Vell docks): ${debt.synopsis}`);
        expect(text.split('\n')[1]).toContain('Market Day');
    });
});

describe('plot threads', () => {
    it('reads thread ids from a blueprint, without repeats', () => {
        expect(
            sceneThreadIds({ thread_storylines: [{ thread_id: 'T2' }, { thread_id: ' T1 ' }], active_thread_ids: ['T1', 'T3'] })
        ).toEqual(['T2', 'T1', 'T3']);
        expect(sceneThreadIds(null)).toEqual([]);
    });

    it('recalls an earlier step of the same thread that nothing else matched, and names the thread', () => {
        const blueprints: Record<string, unknown> = { [debt.key]: { active_thread_ids: ['T2'] }, [market.key]: { active_thread_ids: ['T1'] } };
        const shared = sharedThreadsByScene((key) => blueprints[key], [debt, market], ['T2']);
        expect([...shared.keys()]).toEqual([debt.key]);

        const ranked = rankSceneRecall([debt, market], { sharedThreads: shared });
        expect(ranked.map((r) => r.entry.title)).toEqual(['The Loan']);
        expect(formatRecalledScenes(ranked, new Map([['T2', "Kai's debt"]]))).toContain("[thread: Kai's debt]");
    });

    it('ranks a thread step above an equally relevant scene off the thread', () => {
        const a = note(0, 0, 'A', 'x');
        const b = note(0, 1, 'B', 'x');
        const ranked = rankSceneRecall([a, b], {
            byMeaning: new Map([[a.key, 0.6], [b.key, 0.6]]),
            sharedThreads: new Map([[b.key, ['T1']]])
        });
        expect(ranked[0].entry.title).toBe('B');
    });

    it('finds thread steps through the story outline', async () => {
        const text = await recallEarlierScenes(
            { getEmbeddingService: () => null },
            {
                story: { id: 's1', story_memory: memory, threads: [{ id: 'T2', name: "Kai's debt" }], scenes: { '0': [{}, { active_thread_ids: ['T2'] }, {}] } },
                seqIdx: 1,
                query: 'A quiet dinner',
                cast: [],
                threads: ['T2']
            }
        );
        expect(text).toContain("(The Loan; at Vell docks) [thread: Kai's debt]");
    });
});

describe('scene memory fields', () => {
    it('keeps importance, cast and place through normalizing and a later upsert', () => {
        const base = { key: '0-0', seqIdx: 0, sceneIdx: 0, sceneNumber: '1.1', title: 'T', parentAct: 1, totalScenesInSeq: 3 };
        let mem = upsertSceneMemoryDelta(null, { ...base, synopsis: 'Kai signs the note at the docks.', importance: 12, characters: ['Kai', ' '], place: ' Vell ' });
        expect(mem.scenes['0-0']).toMatchObject({ importance: 10, characters: ['Kai'], place: 'Vell' });
        mem = upsertSceneMemoryDelta(mem, { ...base, synopsis: 'Kai signs the note at the docks, again.' });
        expect(ensureStoryMemory(mem).scenes['0-0']).toMatchObject({ importance: 10, characters: ['Kai'], place: 'Vell' });
    });

    it('leaves the fields off an old entry', () => {
        const mem = ensureStoryMemory({ scenes: { '0-0': { synopsis: 'Something happened here.' } } });
        expect(mem.scenes['0-0']).not.toHaveProperty('importance');
    });
});

describe('scene memory index', () => {
    const makeStore = () => {
        const rows = new Map<string, { id: string; text: string; vector: number[]; metadata: unknown; timestamp: number }>();
        return {
            rows,
            add: async (id: string, text: string, vector: number[], metadata: unknown) => {
                rows.set(id, { id, text, vector, metadata, timestamp: 0 });
            },
            getAll: async () => [...rows.values()]
        };
    };
    const makeEmbedder = (label = 'test|m') => {
        const calls: string[] = [];
        return {
            calls,
            isConfigured: () => true,
            getProviderLabel: () => label,
            getEmbedding: async (text: string) => {
                calls.push(text);
                return text.includes('crowns') || text.includes('debt') ? [1, 0] : [0, 1];
            }
        };
    };

    it('embeds each note once, and again when its text or the model changes', async () => {
        const store = makeStore();
        const embedder = makeEmbedder();
        const first = await sceneSimilarities('s1', [debt, market], 'Kai is asked about his debt', embedder, store as never);
        expect(first.get(debt.key)).toBeCloseTo(1);
        expect(first.get(market.key)).toBeCloseTo(0);
        expect(embedder.calls).toHaveLength(3);

        await sceneSimilarities('s1', [debt, market], 'debt', embedder, store as never);
        expect(embedder.calls).toHaveLength(4);

        const edited = { ...market, synopsis: 'Wren sold the chestpiece.' };
        await sceneSimilarities('s1', [debt, edited], 'debt', embedder, store as never);
        expect(embedder.calls).toContain(sceneNoteText(edited));

        const other = makeEmbedder('test|other');
        await sceneSimilarities('s1', [debt, edited], 'debt', other, store as never);
        expect(other.calls).toHaveLength(3);
    });

    it('keeps stories apart', async () => {
        const store = makeStore();
        await sceneSimilarities('s1', [debt], 'debt', makeEmbedder(), store as never);
        const embedder = makeEmbedder();
        await sceneSimilarities('s2', [debt], 'debt', embedder, store as never);
        expect(embedder.calls).toContain(sceneNoteText(debt));
    });
});

describe('recallEarlierScenes', () => {
    const story = { id: 's1', story_memory: memory };

    it('recalls by words when there is no embedding provider', async () => {
        const text = await recallEarlierScenes(
            { getEmbeddingService: () => null },
            { story, seqIdx: 1, query: 'The river guild comes to collect on the note Kai signed', cast: ['Kai'] }
        );
        expect(text).toContain('The Loan');
        expect(text).not.toContain('The Duel');
    });

    it('returns nothing in the first sequence, and never throws', async () => {
        expect(await recallEarlierScenes({ getEmbeddingService: () => null }, { story, seqIdx: 0, query: 'x', cast: [] })).toBe('');
        const broken = { getEmbeddingService: () => { throw new Error('boom'); } };
        expect(await recallEarlierScenes(broken as never, { story, seqIdx: 1, query: 'Kai note', cast: [] })).toBe('');
    });
});

describe('writing prompt', () => {
    const base = { storyToUse: { title: 'T', cast: [], sequences: [{}], scenes: { '0': [{ title: 'S' }] } }, scene: { title: 'S' }, s: 0, seq: 0 };

    it('carries recalled scenes after Story So Far, and no block without them', () => {
        const withRecall = buildProseContext({ ...base, recalledScenes: '- Scene 1.2 (The Loan): Kai borrowed forty crowns.' } as never);
        expect(withRecall).toContain('<earlier_scenes_this_one_builds_on>');
        expect(withRecall.indexOf('</story_so_far>')).toBeLessThan(withRecall.indexOf('Kai borrowed forty crowns'));
        expect(buildProseContext(base as never)).not.toContain('earlier_scenes_this_one_builds_on');
    });
});
