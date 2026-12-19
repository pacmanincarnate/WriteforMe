import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORY_FORM_BANK } from '@/config';
import { BLANK_STORY_FORM_ID } from '@/config/storyFormBank';
import {
    formOf,
    formatFormBankXml,
    parseFormChoice,
    storySequenceCount,
    wantsFormChoice
} from '@/domain/story';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline';
import { chooseStoryForm } from '@/pipeline/storyFormChoice';
import { storyStore } from '@/services/storage';

const reply = (id: string, reason = 'It is a hunt for a killer.') =>
    `<response><form_id>${id}</form_id><reason>${reason}</reason></response>`;

function makeCtx(story: PipelineStory, replies: string[]) {
    let state = story;
    const toasts: string[] = [];
    const prompts: string[] = [];
    const ctx = {
        getStory: () => state,
        setStory: (next: PipelineStory | ((prev: PipelineStory) => PipelineStory)) => {
            state = typeof next === 'function' ? next(state) : next;
            return state;
        },
        setLoadingStep: () => {},
        showToast: (message: string) => toasts.push(message),
        callAI: vi.fn(async (prompt: string) => {
            prompts.push(prompt);
            return replies.shift() ?? '';
        })
    } as unknown as PipelineRuntimeContext;
    return { ctx, story: () => state, toasts, prompts };
}

describe('letting the outline pick a story form', () => {
    beforeEach(() => {
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
    });

    it('is wanted only by a story that asked and has no form yet', () => {
        expect(wantsFormChoice({ form_choice: 'auto' })).toBe(true);
        expect(wantsFormChoice({})).toBe(false);
        expect(wantsFormChoice(null)).toBe(false);
        const form = STORY_FORM_BANK[1].form;
        expect(wantsFormChoice({ form_choice: 'auto', form })).toBe(false);
    });

    it('shows the chooser every form of the bank with its beats', () => {
        const xml = formatFormBankXml();
        for (const { form } of STORY_FORM_BANK) {
            // A blank board is the writer's to shape: the model is not offered it.
            if (form.id === BLANK_STORY_FORM_ID) expect(xml).not.toContain(`id="${form.id}"`);
            else expect(xml).toContain(`<form id="${form.id}"`);
        }
        expect(xml).toContain('beats="15"');
        expect(xml).toContain('<act title="Ki">Introduction</act>');
        // The default form is shown in the writer's words, not planner prose.
        expect(xml).toContain('<act title="Setup">');
    });

    it('reads a reply into the story copy of the form, marked as the model pick', () => {
        const form = parseFormChoice(reply('mystery'));
        expect(form?.id).toBe('mystery');
        expect(form?.chosen_by).toBe('model');
        expect(form?.reason).toBe('It is a hunt for a killer.');
        expect(form).not.toBe(STORY_FORM_BANK.find((entry) => entry.form.id === 'mystery')?.form);
        expect(parseFormChoice(reply('Romance Arc'))?.id).toBe('romance');
        expect(parseFormChoice(reply('made_up'))).toBeNull();
        expect(parseFormChoice('no tags here')).toBeNull();
        expect(parseFormChoice(null)).toBeNull();
    });

    it('stores the picked form on a story that asked', async () => {
        const { ctx, story, toasts, prompts } = makeCtx(
            { id: 's1', concept: 'A body in the canal.', form_choice: 'auto' },
            [reply('mystery')]
        );
        const picked = await chooseStoryForm(ctx);
        expect(picked?.id).toBe('mystery');
        expect(formOf(story()).name).toBe('Mystery');
        expect(storySequenceCount(story())).toBe(10);
        expect(storyStore.saveStory).toHaveBeenCalledWith('s1', story());
        expect(toasts).toEqual(['Story Form: Mystery']);
        expect(prompts[0]).toContain('A body in the canal.');
        expect(prompts[0]).toContain('<story_form_bank>');
        // Asked once: the next outline keeps the form it has.
        expect(await chooseStoryForm(ctx)).toBeNull();
        expect(ctx.callAI).toHaveBeenCalledTimes(1);
    });

    it('asks a second time, then keeps the default form', async () => {
        const second = makeCtx({ id: 's2', concept: 'x', form_choice: 'auto' }, [
            'nonsense',
            reply('thriller')
        ]);
        expect((await chooseStoryForm(second.ctx))?.id).toBe('thriller');

        const none = makeCtx({ id: 's3', concept: 'x', form_choice: 'auto' }, ['a', 'b']);
        expect(await chooseStoryForm(none.ctx)).toBeNull();
        expect(none.story().form).toBeUndefined();
        expect(storySequenceCount(none.story())).toBe(8);
        expect(none.toasts[0]).toContain('Using Eight Sequences');
    });

    it('leaves a story alone that did not ask or already has the writer pick', async () => {
        const plain = makeCtx({ id: 's4', concept: 'x' }, [reply('mystery')]);
        expect(await chooseStoryForm(plain.ctx)).toBeNull();
        expect(plain.ctx.callAI).not.toHaveBeenCalled();
    });

    it('gives the chooser genre, tone, style, persona, dilemma, scale, and form notes while omitting story.title', async () => {
        const { ctx, prompts } = makeCtx(
            {
                id: 's5',
                title: 'SECRET_BAD_TITLE_DO_NOT_LEAK',
                concept: 'Two bakers compete in a quiet coastal town.',
                heart_of_the_dilemma: 'Guard old recipes alone or share the kitchen.',
                status_quo: 'Harbor bakery opens at dawn.',
                synthesized_authorial_persona: 'Warm, observant slice-of-life novelist.',
                target_word_count: 45000,
                book_type: 'novella',
                writing_mode: 'novel',
                style: {
                    genre_raw: '<primary_engine>Cozy Culinary Fiction</primary_engine>',
                    tone_raw: '<authorial_triangulation>Becky Chambers and Sarah Addison Allen</authorial_triangulation>',
                    style_raw: '<focalizer_bias>Notices flour dust and unspoken kindness</focalizer_bias>'
                },
                form_choice: 'auto'
            },
            [reply('kishotenketsu', 'Quiet contrast without an antagonist fits the cozy tone.')]
        );
        const picked = await chooseStoryForm(ctx);
        expect(picked?.id).toBe('kishotenketsu');
        expect(prompts[0]).toContain('<genre_classification>');
        expect(prompts[0]).toContain('<tone_and_atmosphere>');
        expect(prompts[0]).toContain('<writing_style_description>');
        expect(prompts[0]).toContain('<synthesized_authorial_persona>');
        expect(prompts[0]).toContain('<heart_of_the_dilemma>');
        expect(prompts[0]).toContain('<story_scale>');
        expect(prompts[0]).toContain('<form_note>');
        expect(prompts[0]).not.toContain('SECRET_BAD_TITLE_DO_NOT_LEAK');
    });
});
