import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STORY_FORM, bankStoryForm } from '@/config';
import { SEQUENCE_SECTION_TIERS } from '@/domain/prompt/cacheLayout';
import {
    actPlannerBookendsBlock,
    auditDestinationAgainstSecrets,
    buildSequenceSharedContext,
    normalizeStoryForm,
    parseDestination,
    parseSpineEntries,
    reconcileSecretVaultWithBookends,
    scenePlannerBookendsBlock,
    sequencePlannerBookendsBlock,
    shiftStoryForShape,
    storyBookends,
    type StoryBookends
} from '@/domain/story';
import { buildBookendsStoryContext, planDestination, planSpine } from '@/pipeline/bookendPipeline';
import type { PipelineRuntimeContext } from '@/pipeline/context';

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

function context(
    replies: Array<string | Error>,
    start: Record<string, unknown> = { id: 's1', concept: 'A lighthouse.' }
) {
    let story = start;
    const prompts: string[] = [];
    const ctx = {
        getStory: () => story,
        setStory: (next: unknown) => {
            story =
                typeof next === 'function'
                    ? (next as (p: typeof story) => typeof story)(story)
                    : (next as typeof story);
            return story;
        },
        setLoadingStep: () => undefined,
        showToast: () => undefined,
        callAI: async (prompt: string) => {
            prompts.push(prompt);
            const reply = replies.shift();
            if (reply instanceof Error) throw reply;
            return reply ?? '';
        }
    } as unknown as PipelineRuntimeContext;
    return { ctx, prompts, story: () => story };
}

describe('bookends safeguards', () => {
    beforeEach(() => vi.clearAllMocks());

    it('rejects whitespace-only destination events, parses "Sequence N", and filters damaged spine records', () => {
        expect(
            parseDestination(
                `<response>
                  <closing_scene><event>   </event></closing_scene>
                  <first_turn><event>Open</event></first_turn>
                  <midpoint><event>Mid</event></midpoint>
                </response>`
            )
        ).toBeNull();
        expect(
            parseSpineEntries(
                spineReply([8]).replace('<number>8</number>', '<number>Sequence 8</number>'),
                [8]
            ).map((e) => e.number)
        ).toEqual([8]);
        const damaged = {
            bookends: {
                destination: parseDestination(DESTINATION_REPLY)!,
                spine: [
                    { number: 2, opens: 'O2', closes: 'C2' },
                    { number: 3, opens: '', closes: 'C3' },
                    {}
                ]
            }
        };
        expect(storyBookends(damaged)?.spine).toEqual([
            { number: 2, opens: 'O2', closes: 'C2', stakes: '' }
        ]);
    });

    it('omits status-quo contradiction when a legacy spine already anchors Sequence 1', () => {
        const older = { ...bookends(), spine: parseSpineEntries(spineReply([1, 2]), [1, 2]) };
        const block = sequencePlannerBookendsBlock({ bookends: older });
        expect(block).toContain('<opens>opens 1</opens>');
        expect(block).not.toContain('<status_quo_directive>');
    });

    it('withholds future-reveal secrets from Sequence and Scene bookends blocks without touching reveal batches', () => {
        const secret = {
            id: 'sec_1',
            title: 'The Forged Deed',
            truth: 'Harold forged the harbor deed in 1998.',
            status: 'concealed',
            reveal_anchor: { act_number: 2, sequence_number: 6 }
        };
        const storyWithSecret = {
            id: 's_sec',
            concept: 'Harbor mystery.',
            status_quo: 'Foggy piers.',
            cast: [{ id: 'c1', name: 'Harold' }, { id: 'c2', name: 'Clara' }],
            secret_vault: [secret],
            acts: [{ number: 1, title: 'Act 1', act_mandate: 'Setup.' }],
            bookends: {
                destination: {
                    opening: {
                        event: 'The tide lock jams.',
                        stakes: 'One cargo lost.',
                        no_return: 'Harbor closes.'
                    },
                    midpoint: {
                        event: 'Clara discovers Harold forged the harbor deed in 1998.',
                        stakes: 'Trust breaks.',
                        no_return: 'No peace.'
                    },
                    closing: {
                        event: 'The town burns the forged ledger after Harold forged the harbor deed in 1998.',
                        stakes: 'The harbor.',
                        no_return: 'New charter.'
                    }
                },
                spine: [
                    {
                        number: 2,
                        opens: 'The tide lock jams.',
                        closes: 'Clara suspects tampering.',
                        stakes: 'Cargo.'
                    },
                    {
                        number: 6,
                        opens: 'Clara proves Harold forged the harbor deed in 1998.',
                        closes: 'Harold flees.',
                        stakes: 'Life.'
                    }
                ]
            }
        };
        const preRevealSeq = sequencePlannerBookendsBlock(storyWithSecret, {
            batchTo: 2,
            futureSecrets: [secret],
            castNames: ['Harold', 'Clara']
        });
        expect(preRevealSeq).not.toContain('forged the harbor deed');
        expect(preRevealSeq).not.toContain('<number>6</number>');
        expect(preRevealSeq).toContain('<number>2</number>');

        const revealSeq = buildSequenceSharedContext({
            story: storyWithSecret as never,
            batch: { from: 6, to: 8 }
        });
        expect(revealSeq).toContain('<number>6</number>');
        expect(revealSeq).toContain('forged the harbor deed');

        const earlyScene = scenePlannerBookendsBlock(storyWithSecret, 2, {
            unrevealedSecrets: [secret],
            castNames: ['Harold', 'Clara']
        });
        expect(earlyScene).not.toContain('forged the harbor deed');
        expect(earlyScene).toContain('<opens>The tide lock jams.</opens>');
    });

    it('labels custom midpoint-at-end as closing scene and guards closing scene on midpoint sequence', () => {
        const customForm = normalizeStoryForm({
            id: 'custom_end_mid',
            name: 'Custom End Mid',
            version: 1,
            chosen_by: 'writer',
            acts: [
                {
                    number: 1,
                    title: 'All',
                    function: '',
                    sequences: [
                        { number: 1, title: 'S1', function: 'S1', weight: 1, role: 'inciting' },
                        { number: 2, title: 'S2', function: 'S2', weight: 1 },
                        { number: 3, title: 'S3', function: 'S3', weight: 1, role: 'midpoint' }
                    ]
                }
            ]
        });
        const block = scenePlannerBookendsBlock({ form: customForm, bookends: bookends() }, 3);
        expect(block).toContain('This sequence ends on the closing scene');
        expect(block).not.toContain('This sequence ends on the midpoint');

        const mid = scenePlannerBookendsBlock({ bookends: bookends() }, 4);
        expect(mid).toContain('This sequence ends on the midpoint');
        expect(mid).toContain("Do not stage the book's closing scene in this sequence");
    });

    it('uses non-conflict phrasing for plain-craft forms like Kishotenketsu', () => {
        const kisho = bankStoryForm('kishotenketsu')!;
        const story = { form: kisho, bookends: bookends() };
        expect(actPlannerBookendsBlock(story)).toContain('non-conflict shape');
        expect(actPlannerBookendsBlock(story)).not.toContain('what can be lost');
        expect(sequencePlannerBookendsBlock(story)).toContain('deepens the contrast');
        expect(sequencePlannerBookendsBlock(story)).not.toContain('raises what can be lost');
        expect(scenePlannerBookendsBlock(story, 3)).toContain(
            'shifted in understanding, contrast, or situation'
        );
        expect(scenePlannerBookendsBlock(story, 3)).not.toContain('what can now be lost');
    });

    it('filters revealed secrets, labels held secrets, uses form-aware fallback, and skips stale acts in planDestination', async () => {
        const kisho = bankStoryForm('kishotenketsu')!;
        const story = {
            id: 's_ctx',
            form: kisho,
            world_primer: 'Island lighthouse rules.',
            strict_anti_patterns: 'No omniscient schemes.',
            concept: 'Quiet island.',
            acts: [{ number: 1, title: 'Stale Act', act_mandate: 'STALE_ACT_MARKER' }],
            series: { title: 'Isles', book_number: 1, previous_books: [], returning_cast: [] },
            secret_vault: [
                { id: 'rev', title: 'Old Truth', truth: 'Already revealed.', status: 'revealed' },
                {
                    id: 'held',
                    title: 'Later Secret',
                    truth: 'Book two truth.',
                    status: 'concealed',
                    scope: 'series',
                    reveal_book: 2
                },
                { id: 'book', title: 'This Book Secret', truth: 'Hidden in the lamp.', status: 'concealed' }
            ]
        };
        const withoutActs = buildBookendsStoryContext(story, { includeActs: false });
        expect(withoutActs).toContain('<world_primer>Island lighthouse rules.</world_primer>');
        expect(withoutActs).toContain(
            '<strict_anti_patterns>\nNo omniscient schemes.\n</strict_anti_patterns>'
        );
        expect(withoutActs).not.toContain('Old Truth');
        expect(withoutActs).toContain('HELD for Book 2');
        expect(withoutActs).toContain('planned reveal: sequence 3');
        expect(withoutActs).not.toContain('STALE_ACT_MARKER');

        const { ctx, prompts } = context([DESTINATION_REPLY], story);
        await planDestination(ctx);
        expect(prompts[0]).not.toContain('STALE_ACT_MARKER');
    });

    it('audits destination secrets and retries once on premature disclosure', async () => {
        const secret = {
            id: 'sec_d',
            title: 'The Forged Deed',
            truth: 'Harold forged the harbor deed in 1998.',
            status: 'concealed',
            reveal_anchor: { act_number: 3, sequence_number: 7 }
        };
        const badReply = `<response>
<closing_scene>${anchor('closing')}</closing_scene>
<first_turn><event>Harold forged the harbor deed in 1998 and Clara sees it.</event><stakes>Low.</stakes><no_return>Start.</no_return></first_turn>
<midpoint>${anchor('midpoint')}</midpoint>
</response>`;
        const { ctx, prompts } = context([badReply, DESTINATION_REPLY], {
            id: 's_dest',
            concept: 'Harbor.',
            cast: [{ name: 'Harold' }, { name: 'Clara' }],
            secret_vault: [secret]
        });
        expect(await planDestination(ctx)).not.toBeNull();
        expect(prompts).toHaveLength(2);
        expect(prompts[1]).toContain('<secret_timing_correction>');

        const direct = auditDestinationAgainstSecrets(
            parseDestination(badReply)!,
            [secret],
            ['Harold', 'Clara'],
            { first: 2, midpoint: 4, closing: 8 },
            { totalSequences: 8 }
        );
        expect(direct.premature).toHaveLength(1);
    });

    it('honors locked sequences in planSpine and clears orphaned bookends on form reshape', async () => {
        const form = normalizeStoryForm({
            ...DEFAULT_STORY_FORM,
            acts: DEFAULT_STORY_FORM.acts.map((act) => ({
                ...act,
                sequences: act.sequences.map((seq) =>
                    seq.number === 4 ? { ...seq, locked: true } : seq
                )
            }))
        });
        const storyStart = {
            id: 's_lock',
            form,
            concept: 'A lighthouse.',
            bookends: { ...bookends(), spine: [] },
            sequences: [
                {
                    number: 4,
                    parent_act: 2,
                    title: 'Locked Midpoint',
                    description: 'Mara locks the lantern room.',
                    starting_state: 'LOCKED_OPEN_4',
                    ending_hook: 'LOCKED_CLOSE_4',
                    dramatic_question: 'LOCKED_STAKES_4'
                }
            ]
        };
        const { ctx, prompts, story } = context(
            [spineReply([8, 2]), spineReply([7, 3]), spineReply([6, 5])],
            storyStart
        );
        const spine = await planSpine(ctx);
        expect(prompts).toHaveLength(3);
        expect(prompts[0]).toContain('<sequences_locked_by_author>');
        expect(prompts[0]).toContain('<opens>LOCKED_OPEN_4</opens>');
        expect(spine.find((e) => e.number === 4)).toMatchObject({
            opens: 'LOCKED_OPEN_4',
            closes: 'LOCKED_CLOSE_4'
        });
        expect(storyBookends(story())?.spine).toHaveLength(7);

        expect(shiftStoryForShape({ bookends: bookends() }, { insertedAt: 2 }).bookends).toBeNull();
        expect(SEQUENCE_SECTION_TIERS.bookends_directive).toBe('story');
        expect(SEQUENCE_SECTION_TIERS.status_quo_directive).toBe('story');
    });

    it('updates act_number when reconcileSecretVaultWithBookends crosses an act boundary', () => {
        const vault = [
            {
                id: 'sec_x',
                title: 'Vault Key',
                truth: 'Harold forged the harbor deed in 1998.',
                status: 'concealed',
                reveal_anchor: { act_number: 2, sequence_number: 6 },
                reveal_target_sequence: 6,
                reveal_target_act: 2
            }
        ];
        const spine = [
            { number: 6, opens: 'Archive.', closes: 'Locked.', stakes: 'Time.' },
            {
                number: 7,
                opens: 'Harold forged the harbor deed in 1998.',
                closes: 'Flees.',
                stakes: 'All.'
            }
        ];
        const out = reconcileSecretVaultWithBookends(vault, spine, ['Harold'], {
            totalSequences: 8,
            resolveActNumber: (seq) => (seq >= 7 ? 3 : seq >= 3 ? 2 : 1)
        });
        expect(out.secretVault[0].reveal_anchor).toEqual({ act_number: 3, sequence_number: 7 });
        expect(out.secretVault[0].reveal_target_sequence).toBe(7);
        expect(out.secretVault[0].reveal_target_act).toBe(3);
    });
});
