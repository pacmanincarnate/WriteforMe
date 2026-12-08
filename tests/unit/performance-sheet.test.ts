import { describe, expect, it, vi } from 'vitest';
import {
    assignSpeakersByRules,
    chunkAudioDramaTurnsLineByLine,
    cleanDelivery,
    isAudioDramaScriptText,
    mergeSheetLines,
    numberedSceneForTagger,
    parseAudioDramaScript,
    parseTaggerAnswer,
    sceneAudioText,
    splitProseIntoSpans,
    toPerformanceScript,
    untaggedQuoteCount,
    type DramaTurnLike,
    type PerformanceSheet
} from '@/domain/audio';
import type { PipelineRuntimeContext } from '@/pipeline/context';
import { tagScenePerformance } from '@/pipeline/performanceSheetPipeline';

const CAST = [
    { name: 'Mara Voss', gender: 'female' },
    { name: 'Tomas Reyes', gender: 'male', aliases: ['Tom'] },
    { name: 'Edda Quill', gender: 'female' }
];

const SCENE = [
    'The ferry office smelled of diesel and wet rope (as it always did). Mara set the ledger on the counter.',
    '“You kept two sets of books,” Mara said. “I want the *other* one.”',
    '“There is no other one.” Tomas did not look up from the till.',
    '“There is.”',
    '“Then find it.”',
    'She was furious, and she let him see it. He called the place “the shed” and went back to counting.',
    '“Who told you?” he asked quietly.',
    '“Does it matter?”'
].join('\n\n');

function speakerOf(spans: ReturnType<typeof splitProseIntoSpans>, lines: Record<string, { speaker: string }>, text: string) {
    const span = spans.find((s) => s.kind === 'quote' && s.spoken.includes(text));
    return span?.key ? lines[span.key]?.speaker || '' : 'missing';
}

describe('splitProseIntoSpans', () => {
    it('keeps every word, in order, and separates quotes from narration', () => {
        const spans = splitProseIntoSpans(SCENE);
        const rebuilt = spans.map((s) => s.text).join(' ').replace(/\s+/g, ' ');
        expect(rebuilt).toBe(SCENE.replace(/\s+/g, ' '));
        expect(spans.filter((s) => s.kind === 'quote')).toHaveLength(7);
    });

    it('leaves a short quoted phrase inside a sentence with the narration', () => {
        const spans = splitProseIntoSpans(SCENE);
        expect(spans.some((s) => s.kind === 'quote' && s.spoken === 'the shed')).toBe(false);
        expect(spans.some((s) => s.kind === 'narration' && s.text.includes('“the shed”'))).toBe(true);
    });

    it('gives a repeated line its own key each time', () => {
        const spans = splitProseIntoSpans('"No." Mara stood.\n\n"No."');
        const keys = spans.filter((s) => s.kind === 'quote').map((s) => s.key);
        expect(new Set(keys).size).toBe(2);
    });

    it('carries a speech across paragraphs when the first is left open', () => {
        const spans = splitProseIntoSpans('"It began in spring,\n\n"and it ended badly," Edda said.');
        const quotes = spans.filter((s) => s.kind === 'quote');
        expect(quotes).toHaveLength(2);
        expect(quotes[1].continues).toBe(true);
    });
});

describe('assignSpeakersByRules', () => {
    const spans = splitProseIntoSpans(SCENE);
    const lines = assignSpeakersByRules(spans, CAST);

    it('reads a speech tag and shares it with the rest of the paragraph', () => {
        expect(speakerOf(spans, lines, 'two sets of books')).toBe('Mara Voss');
        expect(speakerOf(spans, lines, 'other')).toBe('Mara Voss');
    });

    it('reads an action beat that opens on the only person named', () => {
        expect(speakerOf(spans, lines, 'no other one')).toBe('Tomas Reyes');
    });

    it('alternates through bare quote paragraphs between two known speakers', () => {
        expect(speakerOf(spans, lines, 'There is.')).toBe('Mara Voss');
        expect(speakerOf(spans, lines, 'Then find it.')).toBe('Tomas Reyes');
    });

    it('resolves a pronoun tag only when one person of that gender is in the scene', () => {
        expect(speakerOf(spans, lines, 'Who told you?')).toBe('Tomas Reyes');
        const two = splitProseIntoSpans('Mara and Edda waited.\n\n"Well?" she asked.');
        expect(speakerOf(two, assignSpeakersByRules(two, CAST), 'Well?')).toBe('');
    });

    it('leaves a line alone when the prose does not settle it', () => {
        expect(speakerOf(spans, lines, 'Does it matter?')).toBe('');
        const beat = splitProseIntoSpans('She looked at Tomas. "Sit down."');
        expect(speakerOf(beat, assignSpeakersByRules(beat, CAST), 'Sit down.')).toBe('');
    });
});

describe('the tagger answer', () => {
    const spans = splitProseIntoSpans(SCENE);
    const rules = assignSpeakersByRules(spans, CAST);

    it('numbers the quotes without changing the prose', () => {
        const numbered = numberedSceneForTagger(spans);
        expect(numbered).toContain('[L1]“You kept two sets of books,”');
        expect(numbered.replace(/\[L\d+\]/g, '')).toBe(SCENE.replace(/\n\n/g, '\n\n'));
    });

    it('keeps a speaker the prose names and takes the delivery note', () => {
        const model = parseTaggerAnswer(
            'L1 | Tomas | cold, certain\nL2 | Mara Voss | low, furious, keeping it quiet\nL7 | Mara | flat\nL99 | Mara | x\nL3 | The Harbourmaster | loud',
            spans,
            CAST
        );
        const merged = mergeSheetLines(rules, model);
        expect(speakerOf(spans, merged, 'two sets of books')).toBe('Mara Voss');
        const second = spans.find((s) => s.spoken.includes('other'))!;
        expect(merged[second.key!].delivery).toBe('low, furious, keeping it quiet');
        expect(speakerOf(spans, merged, 'Does it matter?')).toBe('Mara Voss');
        expect(speakerOf(spans, merged, 'no other one')).toBe('Tomas Reyes');
    });

    it('counts what the model has not seen yet', () => {
        const model = parseTaggerAnswer('L1 | Mara | calm', spans, CAST);
        const sheet: PerformanceSheet = { version: 1, lines: mergeSheetLines(rules, model) };
        expect(untaggedQuoteCount(spans, null)).toBe(7);
        expect(untaggedQuoteCount(spans, sheet)).toBeLessThan(7);
    });

    it('strips markup from a delivery note and keeps it short', () => {
        expect(cleanDelivery('[low, "furious"] <whisper>')).toBe('low, furious whisper');
        expect(cleanDelivery('one two three four five six seven eight nine ten eleven twelve thirteen').split(' ')).toHaveLength(12);
        expect(cleanDelivery('...')).toBe('');
    });
});

describe('toPerformanceScript', () => {
    const spans = splitProseIntoSpans(SCENE);
    const sheet: PerformanceSheet = {
        version: 1,
        lines: mergeSheetLines(
            assignSpeakersByRules(spans, CAST),
            parseTaggerAnswer('L2 | Mara | low, furious, keeping it quiet', spans, CAST)
        )
    };
    const script = toPerformanceScript(SCENE, sheet, CAST);

    it('is a script the Audio Drama parser reads, with cast and narrator turns', () => {
        expect(isAudioDramaScriptText(script)).toBe(true);
        const turns = parseAudioDramaScript(script, { raw: true, collapseNarrator: false });
        const speakers = new Set(turns.map((t) => t.speaker));
        expect(speakers).toEqual(new Set(['Narrator', 'Mara Voss', 'Tomas Reyes']));
        const directed = turns.find((t) => t.spokenText.includes('other'));
        expect(directed?.speaker).toBe('Mara Voss');
        expect(String(directed?.emotion)).toContain('furious');
        expect(String(directed?.drama3Text)).toContain('<emphasis>other</emphasis>');
    });

    it('speaks every word of the prose once, by someone', () => {
        const turns = parseAudioDramaScript(script, { raw: true, collapseNarrator: false });
        const words = (text: string) => (text.toLowerCase().match(/[a-z']+/g) || []).join(' ');
        expect(words(turns.map((t) => t.spokenText).join(' '))).toBe(words(SCENE.replace(/\*/g, '')));
    });

    it('leaves the narrator the quotes nobody is named for and the bracketed aside', () => {
        const turns = parseAudioDramaScript(script, { raw: true, collapseNarrator: false });
        const narrator = turns.filter((t) => t.speaker === 'Narrator').map((t) => t.breezeText).join(' ');
        expect(narrator).toContain('Does it matter?');
        expect(narrator).toContain('as it always did');
        expect(narrator).toContain('she let him see it');
    });

    it('feeds the per-line chunker one voice per line', () => {
        const turns = parseAudioDramaScript(script, { raw: true, collapseNarrator: false });
        const chunks = chunkAudioDramaTurnsLineByLine(turns as unknown as DramaTurnLike[], { sceneSeed: 7 });
        expect(chunks.some((c) => c.speaker === 'Tomas Reyes')).toBe(true);
        expect(chunks.every((c) => c.speakers.length === 1)).toBe(true);
    });

    it('returns nothing when no cast member speaks', () => {
        expect(toPerformanceScript('The tide went out. Nobody came.', null, CAST)).toBe('');
    });
});

describe('sceneAudioText', () => {
    const story = { cast: CAST, prose: { '0-0': { final: SCENE } } };

    it('is the prose itself for a novel', () => {
        expect(sceneAudioText({ ...story, writing_mode: 'novel' }, 0, 0)).toBe(SCENE);
    });

    it('is the performance script for a Full-Cast Novel, from rules alone when no sheet is stored', () => {
        const text = sceneAudioText({ ...story, writing_mode: 'full_cast' }, 0, 0);
        expect(text).toContain('Mara Voss: You kept two sets of books,');
        expect(text.startsWith('Narrator: ')).toBe(true);
    });

    it('changes when the stored sheet does, so saved audio goes stale', () => {
        const spans = splitProseIntoSpans(SCENE);
        const sheet = { version: 1, lines: parseTaggerAnswer('L7 | Mara | flat, tired', spans, CAST) };
        const plain = sceneAudioText({ ...story, writing_mode: 'full_cast' }, 0, 0);
        const tagged = sceneAudioText(
            { ...story, writing_mode: 'full_cast', performance_sheets: { '0-0': sheet } },
            0,
            0
        );
        expect(tagged).not.toBe(plain);
        expect(tagged).toContain('Mara Voss: [flat, tired] Does it matter?');
    });
});

describe('tagScenePerformance', () => {
    const context = (callAI: (...args: unknown[]) => Promise<unknown>) =>
        ({ callAI, setLoadingStep: vi.fn() }) as unknown as PipelineRuntimeContext;
    const story = { writing_mode: 'full_cast', cast: CAST };

    it('sends the scene numbered and unchanged, and stores what comes back', async () => {
        const prompts: string[] = [];
        const callAI = vi.fn(async (prompt: unknown) => {
            prompts.push(String(prompt));
            return 'L7 | Mara Voss | flat, tired\nL3 | Tomas Reyes | not looking up';
        });
        const result = await tagScenePerformance(context(callAI), { proseText: SCENE, story, seq: 1, s: 2 });
        expect(callAI).toHaveBeenCalledTimes(1);
        expect(prompts[0]).toContain('[L7]“Does it matter?”');
        expect(prompts[0]).toContain('L1 | Mara Voss');
        expect(prompts[0]).toContain('<character name="Tomas Reyes">');
        expect(prompts[0]).not.toContain('Edda Quill');
        expect(result?.tagged).toBe(true);
        expect(result?.quotes).toBe(7);
        expect(result?.voiced).toBe(7);
    });

    it('keeps the speakers the prose names when the model fails', async () => {
        const callAI = vi.fn(async () => {
            throw new Error('timeout');
        });
        const result = await tagScenePerformance(context(callAI), { proseText: SCENE, story, seq: 0, s: 0 });
        expect(result?.tagged).toBe(false);
        expect(result?.voiced).toBe(6);
    });

    it('makes no call for a scene nobody speaks in', async () => {
        const callAI = vi.fn();
        const result = await tagScenePerformance(context(callAI), {
            proseText: 'The tide went out. Nobody came.',
            story,
            seq: 0,
            s: 0
        });
        expect(result).toBeNull();
        expect(callAI).not.toHaveBeenCalled();
    });
});
