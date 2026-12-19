import { describe, expect, it } from 'vitest';
import { GraphManager, searchTokens } from '@/domain/lore';
import { fuseLoreResults, retrieveLoreContext, searchLoreLexical, type LoreRetrievalResult } from '@/services/rag';

const hit = (topic: string, score: number): LoreRetrievalResult => ({
    id: `id_${topic}`,
    text: `${topic}: detail`,
    score,
    metadata: { topic }
});

const lore = [
    { id: 'a', topic: 'Astrid Vane', detail: 'Captain of the harbor watch.', related_to: ['Harbor Watch', 'Vell', 'Tide Guild', 'Old Mill'] },
    { id: 'b', topic: 'Agnes Vole', detail: 'A baker who hears every rumor.' },
    { id: 'c', topic: 'Harbor Watch', detail: 'The city guard of Vell.' },
    { id: 'd', topic: 'Vell', detail: 'A harbor city.' },
    { id: 'e', topic: 'Tide Guild', detail: 'Harbor pilots.' },
    { id: 'f', topic: 'Old Mill', detail: 'A ruin outside Vell.', valid_from_act: 3 }
];

const deps = (found: LoreRetrievalResult[]) => ({
    embeddingService: { isConfigured: () => true, getEmbedding: async () => [1, 0] },
    vectorStore: {
        search: async (_v: number[], limit?: number, threshold?: number) =>
            found.filter((f) => f.score >= (threshold ?? 0)).slice(0, limit) as never
    },
    fallbackLoreList: lore
});

describe('searchTokens', () => {
    it('keeps accented and non-Latin words', () => {
        expect(searchTokens('Éowyn rode to Москва')).toEqual(['éowyn', 'rode', 'москва']);
    });

    it('splits scripts without spaces into character pairs', () => {
        expect(searchTokens('灯台の守り人')).toEqual(['灯台', '台の', 'の守', '守り', 'り人']);
    });

    it('drops stop words and short words', () => {
        expect(searchTokens('the cat is on a mat')).toEqual(['cat', 'mat']);
    });

    it('lets the word search find a story written in another script', () => {
        const found = searchLoreLexical('灯台', [{ id: 'x', topic: '灯台', detail: 'ヴェルの港にある。' }]);
        expect(found[0]?.metadata.topic).toBe('灯台');
    });
});

describe('fuseLoreResults', () => {
    it('ranks an entry both searches found above one only the meaning search found', () => {
        const fused = fuseLoreResults('who guards the harbor', [hit('Agnes Vole', 0.8), hit('Astrid Vane', 0.7)], [hit('Astrid Vane', 0.9)], 0.65);
        expect(fused.map((r) => r.metadata.topic)).toEqual(['Astrid Vane', 'Agnes Vole']);
        expect(fused[0].metadata.retrieval_mode).toBe('hybrid');
    });

    it('lets in an entry the query names, even when the meaning search missed it', () => {
        const fused = fuseLoreResults('Astrid Vane draws her sword', [hit('Agnes Vole', 0.8)], [hit('Astrid Vane', 0.9)], 0.65);
        expect(fused.map((r) => r.metadata.topic)).toContain('Astrid Vane');
    });

    it('keeps out a word-only match the query does not name', () => {
        const fused = fuseLoreResults('a sword fight', [hit('Agnes Vole', 0.8)], [hit('Tide Guild', 0.9)], 0.65);
        expect(fused.map((r) => r.metadata.topic)).toEqual(['Agnes Vole']);
    });

    it('keeps out a near miss that the word search does not vouch for', () => {
        const fused = fuseLoreResults('a sword fight', [hit('Agnes Vole', 0.55)], [], 0.65);
        expect(fused).toEqual([]);
    });
});

describe('retrieveLoreContext', () => {
    it('returns the named entry when the meaning search prefers a look-alike', async () => {
        const found = await retrieveLoreContext('Astrid Vane inspects the gate', deps([hit('Agnes Vole', 0.8)]), 0.65);
        expect(found.map((r) => r.metadata.topic)).toContain('Astrid Vane');
    });

    it('adds at most three related topics, and none the filter rejects', async () => {
        const graphManager = new GraphManager();
        graphManager.buildGraph(lore);
        const found = await retrieveLoreContext(
            'Astrid Vane',
            { ...deps([hit('Astrid Vane', 0.9)]), graphManager },
            0.65,
            (meta) => Number(meta.valid_from_act || 1) <= 1
        );
        const neighbors = found.filter((r) => r.metadata.relation);
        expect(neighbors.map((r) => r.metadata.topic)).toEqual(['Harbor Watch', 'Vell', 'Tide Guild']);
    });
});
