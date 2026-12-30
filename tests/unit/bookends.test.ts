import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    actPlannerBookendsBlock,
    bookendsShape,
    normalizeStoryForm,
    parseDestination,
    parseSpineEntries,
    scenePlannerBookendsBlock,
    sequencePlannerBookendsBlock,
    storyBookends,
    type StoryBookends
} from '@/domain/story';
import { DEFAULT_STORY_FORM } from '@/config/storyForms';
import { WRITING_SETTING_TITLES } from '@/config/writingSettings';
import { clearBookends, planDestination, planSpine } from '@/pipeline/bookendPipeline';
import type { PipelineRuntimeContext } from '@/pipeline/context';
import { listEditablePrompts } from '@/prompts/overrides';
import { ModelStopError } from '@/services/llm';
import { DEFAULT_FEATURE_OPTIONS, normalizeFeatureOptions } from '@/stores';

vi.mock('@/services/storage', () => ({ storyStore: { saveStory: vi.fn(async () => undefined) } }));

const anchor = (name: string) =>
    `<event>${name} event</event><stakes>${name} stakes</stakes><no_return>${name} no return</no_return>`;
const DESTINATION_REPLY = `<response>
<closing_scene>${anchor('closing')}</closing_scene>
<first_turn>${anchor('opening')}</first_turn>
<midpoint>${anchor('midpoint')}</midpoint>
</response>`;

const spineReply = (numbers: number[]) =>
    `<response>${numbers
        .map(
            (n) =>
                `<sequence_anchor><number>${n}</number><opens>opens ${n}</opens><closes>closes ${n}</closes><stakes>stakes ${n}</stakes></sequence_anchor>`
        )
        .join('')}</response>`;

const bookends = (): StoryBookends => ({
    destination: parseDestination(DESTINATION_REPLY)!,
    spine: parseSpineEntries(spineReply([2, 3, 4, 5, 6, 7, 8]), [2, 3, 4, 5, 6, 7, 8])
});

/** A context holding one story, answering model calls from a queue. */
function context(replies: Array<string | Error>, start: Record<string, unknown> = { id: 's1', concept: 'A lighthouse.' }) {
    let story = start;
    const prompts: string[] = [];
    const toasts: string[] = [];
    const ctx = {
        getStory: () => story,
        setStory: (next: unknown) => {
            story = typeof next === 'function' ? (next as (p: typeof story) => typeof story)(story) : (next as typeof story);
            return story;
        },
        setLoadingStep: () => undefined,
        showToast: (message: string) => toasts.push(message),
        callAI: async (prompt: string) => {
            prompts.push(prompt);
            const reply = replies.shift();
            if (reply instanceof Error) throw reply;
            return reply ?? '';
        }
    } as unknown as PipelineRuntimeContext;
    return { ctx, prompts, toasts, story: () => story };
}

describe('reading the fixed points', () => {
    it('reads all three, whatever order they come in', () => {
        expect(parseDestination(DESTINATION_REPLY)).toEqual({
            closing: { event: 'closing event', stakes: 'closing stakes', no_return: 'closing no return' },
            opening: { event: 'opening event', stakes: 'opening stakes', no_return: 'opening no return' },
            midpoint: { event: 'midpoint event', stakes: 'midpoint stakes', no_return: 'midpoint no return' }
        });
    });

    it('refuses a reply that leaves one out', () => {
        expect(parseDestination(DESTINATION_REPLY.replace(/<midpoint>[\s\S]*<\/midpoint>/, ''))).toBeNull();
        expect(parseDestination('I could not decide.')).toBeNull();
    });

    it('keeps only the sequences asked for, once each, and only whole anchors', () => {
        const reply = `${spineReply([8, 1, 8, 3])}<sequence_anchor><number>2</number><opens>half</opens></sequence_anchor>`;
        expect(parseSpineEntries(reply, [8, 1, 2]).map((e) => e.number)).toEqual([8, 1]);
    });

    it('anchors sequences 2 to 8 in chronological half-chaining rounds and leaves sequence 1 alone', () => {
        const shape = bookendsShape(DEFAULT_STORY_FORM);
        expect(shape).toMatchObject({ count: 8, first: 2, midpoint: 4 });
        expect(shape.rounds).toEqual([[2, 3], [4], [5, 6], [7, 8]]);
    });

    it('takes the fixed points of another form from its roles', () => {
        const form = normalizeStoryForm({
            id: 'test',
            name: 'Test',
            version: 1,
            chosen_by: 'writer',
            acts: [3, 6, 3].map((size, act) => ({
                number: act + 1,
                title: `Part ${act + 1}`,
                function: '',
                sequences: Array.from({ length: size }, (_, i) => ({
                    number: 0,
                    title: `Beat ${act}-${i}`,
                    function: `Beat ${act}-${i}`,
                    weight: 1,
                    ...(act === 0 && i === 0 ? { role: 'status_quo' as const } : {}),
                    ...(act === 0 && i === 2 ? { role: 'inciting' as const } : {}),
                    ...(act === 1 && i === 3 ? { role: 'midpoint' as const } : {})
                }))
            }))
        });
        const shape = bookendsShape(form);
        expect(shape).toMatchObject({ count: 12, first: 3, midpoint: 7 });
        expect(shape.rounds).toEqual([[3, 4], [5, 6], [7], [8, 9], [10, 11], [12]]);
        expect(shape.rounds.flat().sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

        const story = {
            form,
            bookends: {
                destination: parseDestination(DESTINATION_REPLY)!,
                spine: parseSpineEntries(
                    spineReply([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
                    [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                )
            }
        };
        expect(sequencePlannerBookendsBlock(story)).toContain('Sequences 1–2 are not anchored');
        expect(sequencePlannerBookendsBlock(story)).toContain('Sequence 7 ends on <midpoint>');
        expect(scenePlannerBookendsBlock(story, 1)).toContain('STATUS QUO DIRECTIVE');
        expect(scenePlannerBookendsBlock(story, 7)).toContain('This sequence ends on the midpoint');
    });

    it('anchors every sequence of a form that opens on its first turn', () => {
        const form = normalizeStoryForm({
            id: 'test',
            name: 'Test',
            version: 1,
            chosen_by: 'writer',
            acts: [
                {
                    number: 1,
                    title: 'All',
                    function: '',
                    sequences: ['a', 'b', 'c'].map((t, i) => ({
                        number: 0,
                        title: t,
                        function: t,
                        weight: 1,
                        ...(i === 0 ? { role: 'inciting' as const } : {})
                    }))
                }
            ]
        });
        const shape = bookendsShape(form);
        expect(shape.first).toBe(1);
        expect(shape.rounds.flat().sort()).toEqual([1, 2, 3]);
        expect(sequencePlannerBookendsBlock({ form, bookends: bookends() })).not.toContain(
            'STATUS QUO DIRECTIVE'
        );
    });

    it('still reads the first version of the reply', () => {
        const old = DESTINATION_REPLY.replace(/first_turn/g, 'opening_scene');
        expect(parseDestination(old)?.opening.event).toBe('opening event');
    });
});

describe('what the planners are told', () => {
    it('says nothing for a story outlined front to back', () => {
        for (const story of [{}, null, { bookends: null }, { bookends: { destination: { closing: { event: '' } } } }]) {
            expect(storyBookends(story)).toBeNull();
            expect(actPlannerBookendsBlock(story)).toBe('');
            expect(sequencePlannerBookendsBlock(story)).toBe('');
            expect(scenePlannerBookendsBlock(story, 3)).toBe('');
        }
    });

    it('holds the sequence planner to the anchors', () => {
        const block = sequencePlannerBookendsBlock({ bookends: bookends() });
        expect(block).toContain('<story_destination>');
        expect(block).toContain('<opens>opens 5</opens>');
        expect(block).toContain('<ending_hook> MUST land on its <closes>');
        expect(block).toContain('Sequence 2 opens on <first_turn>');
        expect(block).toContain('Sequence 1 is not anchored');
        expect(actPlannerBookendsBlock({ bookends: bookends() })).toContain('closing event');
    });

    it('leaves the first sequence to the status quo', () => {
        const block = scenePlannerBookendsBlock({ bookends: bookends() }, 1);
        expect(block).toContain('STATUS QUO DIRECTIVE');
        expect(block).toContain('<first_turn_of_the_story>opening event</first_turn_of_the_story>');
        expect(block).not.toContain('<sequence_anchors>');
        expect(block).not.toContain('closing event');
        expect(block).not.toMatch(/<scene[\s>]/);
    });

    it('keeps anchoring the first sequence of a story planned before it was freed', () => {
        const older = { ...bookends(), spine: parseSpineEntries(spineReply([1, 2]), [1, 2]) };
        expect(scenePlannerBookendsBlock({ bookends: older }, 1)).toContain('<closes>closes 1</closes>');
    });

    it('points a scene plan at the next fixed point without handing it over', () => {
        const early = scenePlannerBookendsBlock({ bookends: bookends() }, 2);
        expect(early).toContain('name="the midpoint"');
        expect(early).toContain('<closes>closes 2</closes>');
        expect(early).toContain('Do not stage the midpoint');
        expect(early).not.toContain('<sequence_anchors>');
        expect(early.indexOf("final scene's ending event")).toBeLessThan(
            early.indexOf("first scene's opening event")
        );
        // The value shift keeps the arrow the scene parser splits on.
        expect(early).toContain('"Start State -> End State"');

        const late = scenePlannerBookendsBlock({ bookends: bookends() }, 6);
        expect(late).toContain('name="the closing scene"');
        expect(late).toContain('Do not stage the closing scene');
    });

    it('lets the sequences that land on a fixed point stage it', () => {
        expect(scenePlannerBookendsBlock({ bookends: bookends() }, 4)).toContain('This sequence ends on the midpoint');
        expect(scenePlannerBookendsBlock({ bookends: bookends() }, 8)).toContain('This sequence ends on the closing scene');
    });

    it('never breaks the scene parser: the anchor tags are not scene tags', () => {
        const block = scenePlannerBookendsBlock({ bookends: bookends() }, 2);
        expect(block).not.toMatch(/<scene[\s>]/);
    });
});

describe('planning the bookends', () => {
    beforeEach(() => vi.clearAllMocks());

    it('fixes the destination, then anchors the sequences in chronological half-chaining rounds', async () => {
        const { ctx, prompts, story } = context([DESTINATION_REPLY, ...bookendsShape(DEFAULT_STORY_FORM).rounds.map(spineReply)]);
        expect(await planDestination(ctx)).not.toBeNull();
        expect(storyBookends(story())?.spine).toEqual([]);

        const spine = await planSpine(ctx);
        expect(spine.map((e) => e.number)).toEqual([2, 3, 4, 5, 6, 7, 8]);
        expect(storyBookends(story())?.spine).toHaveLength(7);

        expect(prompts).toHaveLength(5);
        expect(prompts[1]).toContain('<anchor_these_sequences>2, 3</anchor_these_sequences>');
        expect(prompts[1]).not.toContain('<sequence_spine>');
        // Each later round is shown what the earlier rounds fixed.
        expect(prompts[2]).toContain('<closes>closes 3</closes>');
        expect(prompts[4]).toContain('<closes>closes 6</closes>');
        // The shared story context opens every call, so the calls after the first read it from cache.
        const shared = prompts[0].slice(0, prompts[0].indexOf('FIX THE CLOSING SCENE'));
        expect(prompts[0]).toContain('THEN THE FIRST TURN');
        prompts.slice(1).forEach((p) => expect(p.startsWith(shared.trimEnd())).toBe(true));
    });

    it('asks once more when a reply is unusable', async () => {
        const { ctx, prompts } = context(['no xml here', DESTINATION_REPLY]);
        expect(await planDestination(ctx)).not.toBeNull();
        expect(prompts).toHaveLength(2);
    });

    it('falls back to front to back when no ending comes', async () => {
        const { ctx, toasts, story } = context(['nothing', 'nothing'], { id: 's1', bookends: bookends() });
        expect(await planDestination(ctx)).toBeNull();
        expect(story().bookends).toBeNull();
        expect(toasts).toHaveLength(1);
        expect(await planSpine(ctx)).toEqual([]);
    });

    it('salvages valid anchors and continues to remaining rounds when one sequence fails', async () => {
        // Rounds for DEFAULT_STORY_FORM are [[2, 3], [4], [5, 6], [7, 8]]; maxAttempts = 3.
        const { ctx, story } = context(
            [spineReply([2, 3]), spineReply([4]), 'nothing', spineReply([5]), 'nothing', spineReply([7, 8])],
            {
                id: 's1',
                bookends: { ...bookends(), spine: [] }
            }
        );
        expect((await planSpine(ctx)).map((e) => e.number)).toEqual([2, 3, 4, 5, 7, 8]);
        expect(storyBookends(story())?.spine).toHaveLength(6);
    });

    it('lets a Stop press through', async () => {
        const stop = new ModelStopError();
        await expect(planDestination(context([stop]).ctx)).rejects.toBe(stop);
        await expect(planSpine(context([stop], { id: 's1', bookends: bookends() }).ctx)).rejects.toBe(stop);
    });

    it('clears the bookends of a story outlined front to back again', async () => {
        const { ctx, story } = context([], { id: 's1', bookends: bookends() });
        await clearBookends(ctx);
        expect(story().bookends).toBeNull();
    });
});

describe('the switch and the prompts', () => {
    it('is off until turned on', () => {
        expect(DEFAULT_FEATURE_OPTIONS.bookendsOutline).toBe(false);
        expect(normalizeFeatureOptions({ bookendsOutline: true }).bookendsOutline).toBe(true);
        expect(normalizeFeatureOptions({ bookendsOutline: 'yes' }).bookendsOutline).toBe(false);
    });

    it('lists both prompts for editing', () => {
        const mine = listEditablePrompts({}).filter((p) => p.label.startsWith(WRITING_SETTING_TITLES.bookends));
        expect(mine.map((p) => p.key)).toEqual(['bookendsDestination', 'bookendsSpine']);
        expect(mine.every((p) => p.description)).toBe(true);
    });
});
