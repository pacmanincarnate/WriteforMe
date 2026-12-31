import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSequences, type PipelineStory } from '@/pipeline';
import { buildRolledBackStoryState, type StoryResetStageKey } from '@/domain/lifecycle';
import { computeNovelProgressEstimate } from '@/domain/story';
import { logStore, storyStore } from '@/services/storage';
import type { Story } from '@/types';
import { makeStructureTestContext } from './helpers/pipelineStructureFixtures';

const REVIEW_PASS =
    '<response><critique_analysis>Fine.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';

const sequenceXml = (n: number) =>
    `<sequence><number>${n}</number><parent_act>${Math.ceil(n / 4)}</parent_act><title>Woven ${n}</title><sequence_function>Beat ${n}</sequence_function><dramatic_question>Question ${n}?</dramatic_question><starting_state>Start ${n}.</starting_state><canonical_locations><location>Sector ${n}</location></canonical_locations><description>Sequence ${n} advances the coastal prison confrontation under rising tides and tests Hannah's resolve across active threads.</description><sequence_objective>Objective ${n}.</sequence_objective><thread_storylines><thread_storyline><thread_id>T1</thread_id><storyline_advancement>Thread ${n} advances.</storyline_advancement><weaving_interaction>Tightens pressure on adjacent stakes.</weaving_interaction></thread_storyline></thread_storylines><opposition_move>Warden adapts patrol routes off-stage.</opposition_move><characters_in_focus><character>Hannah Mercer</character></characters_in_focus><sequence_climax>Climax ${n}.</sequence_climax><ending_hook>Hook out of ${n}.</ending_hook><next_sequence_boundary_guard>Guard ${n}.</next_sequence_boundary_guard></sequence>`;

/** Three acts of four sequences: planned in 6 balanced 2-sequence sub-act calls. */
const story = (): PipelineStory => ({
    id: 'story_draft',
    concept: 'Sinking coastal prison.',
    status_quo: 'Baseline.',
    target_word_count: 80000,
    form: {
        id: 'custom',
        name: 'Twelve',
        version: 1 as const,
        chosen_by: 'writer' as const,
        acts: [1, 2, 3].map((act) => ({
            number: act,
            title: `Part ${act}`,
            function: `Part ${act} function`,
            sequences: [1, 2, 3, 4].map((n) => ({
                number: (act - 1) * 4 + n,
                title: `Beat ${(act - 1) * 4 + n}`,
                function: `Beat ${(act - 1) * 4 + n}`,
                weight: 1 / 12
            }))
        }))
    },
    acts: [1, 2, 3].map((n) => ({ number: n, title: `Act ${n}`, act_mandate: 'Mandate.' })),
    cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
    threads: [{ id: 'T1', name: 'A-Story', description: 'Wall' }],
    lore: []
});

/** Answers as the model does, and loses the connection from planning call `failFrom` on. */
function planner(failFrom = Infinity) {
    const firsts: number[] = [];
    const callAI = vi.fn(async (prompt: unknown, _s: unknown, _j: unknown, logName: unknown) => {
        if (String(logName).includes('Reviewer')) return REVIEW_PASS;
        if (String(logName).includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
        const match = /This reply holds .*?Sequences (\d+)(?:–| to )(\d+)/.exec(String(prompt));
        const first = Number(match?.[1]);
        const last = Number(match?.[2]);
        if (firsts.length >= failFrom - 1) throw new Error('The connection was lost');
        firsts.push(first);
        const count = last - first + 1;
        return `<response><sequences>${Array.from({ length: count }, (_, i) => sequenceXml(first + i)).join('')}</sequences></response>`;
    });
    return { callAI, firsts };
}

async function planUntilItBreaks(): Promise<PipelineStory> {
    const { ctx, getStorySnapshot } = makeStructureTestContext(story(), planner(5).callAI as never);
    await expect(generateSequences(ctx, story(), true)).rejects.toThrow();
    return getStorySnapshot();
}

describe('sequences planned before a run was cut short', () => {
    beforeEach(() => {
        vi.spyOn(storyStore, 'loadStory').mockResolvedValue(null);
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
        vi.spyOn(storyStore, 'deleteStory').mockResolvedValue(undefined);
        vi.spyOn(logStore, 'saveLogs').mockResolvedValue(undefined);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    it('are saved, shown by name, and not yet the outline', async () => {
        const cut = await planUntilItBreaks();
        expect(cut.sequences ?? []).toEqual([]);
        expect(vi.mocked(storyStore.saveStory).mock.lastCall?.[1]).toMatchObject({
            sequence_draft: { sequences: Array.from({ length: 8 }, (_, i) => ({ title: `Woven ${i + 1}` })) }
        });
        const progress = computeNovelProgressEstimate(cut as never);
        expect(progress.seqCount).toBe(0);
        expect(progress.sequences.map((sequence) => sequence.title)[7]).toBe('Woven 8');
        expect(progress.sequences.map((sequence) => sequence.title)[8]).toBe('');
    });

    it('are kept by the next run, which plans only the rest', async () => {
        const cut = await planUntilItBreaks();
        const { callAI, firsts } = planner();
        const { ctx, getStorySnapshot } = makeStructureTestContext(cut, callAI as never);
        await generateSequences(ctx, cut, true);
        expect(firsts).toEqual([9, 11]);
        const done = getStorySnapshot();
        expect((done.sequences as Array<{ title: string }>).map((seq) => seq.title)).toEqual(
            Array.from({ length: 12 }, (_, i) => `Woven ${i + 1}`)
        );
        expect(done.sequence_draft).toBeUndefined();
    });

    it('are dropped when the acts they were planned from changed', async () => {
        const cut = await planUntilItBreaks();
        const changed = { ...cut, acts: [1, 2, 3].map((n) => ({ number: n, title: `New act ${n}` })) };
        const { callAI, firsts } = planner();
        const { ctx } = makeStructureTestContext(changed, callAI as never);
        await generateSequences(ctx, changed, true);
        expect(firsts).toEqual([1, 3, 5, 7, 9, 11]);
    });

    it('are dropped when the author resets the sequences', async () => {
        const cut = await planUntilItBreaks();
        const after = (stage: StoryResetStageKey) =>
            (buildRolledBackStoryState(cut as never, stage).nextStory as Partial<Story>).sequence_draft;
        expect(after('sequences')).toBeUndefined();
        expect(after('acts')).toBeUndefined();
        expect(after('scenes')).toBeDefined();
    });
});
