/** Applying a requested change: Stop, carrying on, and putting it back. */

import { describe, expect, it, vi } from 'vitest';
import type { DirectiveActionItem, DirectivePlan } from '@/domain/story';
import { executeDirectivePlan, revertDirectivePlan, runDirectivePlanner, type CallAiFn, type PipelineStory } from '@/pipeline';
import { ModelStopError } from '@/services/llm';
import { restorePointStore } from '@/services/storage';
import { makeDirectiveTestContext } from './helpers/pipelineDirectiveFixtures';

const story = (): PipelineStory => ({
    id: 's1',
    title: 'Old title',
    sequences: [{ id: 1, number: 1, parent_act: 1, title: 'Seq 1' }],
    scenes: {
        '0': [
            { id: '1.1', number: '1.1', title: 'Harbor' },
            { id: '1.2', number: '1.2', title: 'Office' }
        ]
    },
    cast: [{ id: 'c1', name: 'Vera' }],
    prose: { '0-0': { final: 'Vera gripped the rusted wheel as cold spray soaked her coat.' } }
});
const step = (action_type: string, details: Record<string, unknown>, more: Partial<DirectiveActionItem> = {}): DirectiveActionItem => ({
    action_type,
    target_act_idx: 0,
    target_sequence_idx: 0,
    target_scene_idx: 0,
    target_character_id: null,
    description: '',
    details,
    ...more
});
const setup = (actions: DirectiveActionItem[], callAI: CallAiFn = vi.fn(async () => '{}'), options = {}) => {
    const harness = makeDirectiveTestContext(story(), callAI, options);
    const plan: DirectivePlan = { evaluation: '', scope_kind: 'local', consistency_notes: '', actions };
    harness.ctx.setDirectivePlan?.(plan);
    const actionsNow = (): DirectiveActionItem[] => harness.getDirectivePlanSnapshot()?.actions || [];
    const statuses = (): unknown[] => actionsNow().map((a) => (a.result as { status?: string } | undefined)?.status);
    return { harness, actionsNow, statuses, run: () => executeDirectivePlan(harness.ctx, actionsNow()) };
};

describe('applying a plan', () => {
    it('does not make a change twice when the rest is tried again', async () => {
        let isDown = true;
        const callAI: CallAiFn = vi.fn(async (_p, _s, _j, name) => {
            if (!String(name).includes('Surgical')) return '{}';
            if (isDown) throw new Error('The model is busy');
            return '<edit><search>the rusted wheel</search><replace>the wheel</replace></edit>';
        });
        const { harness, statuses, actionsNow, run } = setup(
            [step('ADD_SCENE', { title: 'Between', insert_at_idx: 1 }), step('SURGICAL_PATCH_PROSE', { instructions: 'Shorter.' })],
            callAI
        );
        await run();
        expect(statuses()).toEqual(['applied', 'failed']);
        expect(actionsNow()[1].result).toMatchObject({ message: expect.stringContaining('the model is busy') });

        isDown = false;
        await run();
        expect(statuses()).toEqual(['applied', 'applied']);
        const scenes = (harness.getStorySnapshot().scenes as Record<string, Array<{ title: string }>>)['0'];
        expect(scenes.map((scene) => scene.title)).toEqual(['Harbor', 'Between', 'Office']);
        // Revert still goes back to before the first of them.
        expect((harness.getUndoSnapshot()?.scenes as Record<string, unknown[]>)['0']).toHaveLength(2);
    });

    it('ends the run on Stop, keeps what is made, and does not call that a failure', async () => {
        const callAI: CallAiFn = vi.fn(async () => {
            throw new ModelStopError();
        });
        const { harness, statuses, run } = setup(
            [
                step('MODIFY_STORY_METADATA', { title: 'New title' }),
                step('SURGICAL_PATCH_PROSE', { instructions: 'Shorter.' }),
                step('MODIFY_STORY_METADATA', { genre: 'Mystery' })
            ],
            callAI
        );
        await run();
        expect(statuses()).toEqual(['applied', 'stopped', 'stopped']);
        expect(harness.getStorySnapshot().title).toBe('New title');
        expect(harness.toasts).toEqual([]);
    });

    it('carries on with the text of a scene whose plan was changed before a Stop', async () => {
        let isStopping = true;
        const callAI: CallAiFn = vi.fn(async (_p, _s, _j, name) => {
            if (!String(name).includes('Cascade')) return '{}';
            if (isStopping) throw new ModelStopError();
            return '<edit><search>the rusted wheel</search><replace>the wheel</replace></edit>';
        });
        const { harness, actionsNow, statuses, run } = setup(
            [step('MODIFY_SCENE', { scene_events: 'The wheel turns.' })],
            callAI
        );
        await run();
        expect(actionsNow()[0].result).toMatchObject({ status: 'stopped', pendingCascade: expect.any(String) });

        isStopping = false;
        await run();
        expect(statuses()).toEqual(['applied']);
        expect((harness.getStorySnapshot().prose as Record<string, { final: string }>)['0-0'].final).toContain('gripped the wheel');
        // Revert goes back to before the scene's plan was changed, not to the half-made change.
        const [scene] = (harness.getUndoSnapshot()?.scenes as Record<string, Array<{ scene_events?: string }>>)['0'];
        expect(scene.scene_events).toBeUndefined();
    });

    it('leaves the written text alone when only the outline may change', async () => {
        const callAI: CallAiFn = vi.fn(async () => '{}');
        const { harness, statuses, run } = setup(
            [step('MODIFY_SCENE', { scene_events: 'The wheel turns.' }), step('LINE_EDIT_PROSE', { instructions: 'Warmer.' })],
            callAI
        );
        harness.ctx.getCascadeSceneChanges = () => false;
        const before = harness.getStorySnapshot().prose;
        await run();
        expect(statuses()).toEqual(['applied', 'skipped']);
        expect(harness.getStorySnapshot().prose).toEqual(before);
    });

    it('leaves out what is not ticked and does not count it', async () => {
        const { harness, statuses, run } = setup([
            step('MODIFY_STORY_METADATA', { title: 'New title' }),
            step('MODIFY_STORY_METADATA', { genre: 'Mystery' }, { skipped: true })
        ]);
        await run();
        expect(statuses()).toEqual(['applied', 'skipped']);
        expect(harness.toasts).toEqual([{ message: 'Change made', variant: 'success' }]);
    });

    it('says nothing over the page that shows the result, but does when part of it was not made', async () => {
        const { harness, run } = setup([step('MODIFY_STORY_METADATA', { title: 'New title' })]);
        harness.ctx.getView = () => 'directive';
        await run();
        expect(harness.toasts).toEqual([]);
        const part = setup([step('MODIFY_STORY_METADATA', { title: 'New' }), step('DELETE_THREAD', { thread_id: 'T9' })]);
        part.harness.ctx.getView = () => 'directive';
        await part.run();
        expect(part.harness.toasts).toEqual([{ message: '1 of 2 changes made', variant: 'success' }]);
    });

    it('marks an edit that would replace most of the scene, so it can be allowed', async () => {
        const callAI: CallAiFn = vi.fn(
            async () =>
                '<edit><search>Vera gripped the rusted wheel as cold spray soaked her coat.</search><replace>Nothing here is as it was before today in any way at all.</replace></edit>'
        );
        const { actionsNow, run } = setup([step('SURGICAL_PATCH_PROSE', { instructions: 'All of it.' })], callAI);
        await run();
        expect(actionsNow()[0].result).toMatchObject({ status: 'failed', isTooLarge: true });
    });
});

describe('putting a plan back', () => {
    it('restores the story and leaves the plan ready to apply again', async () => {
        const { harness, statuses, run } = setup([step('MODIFY_STORY_METADATA', { title: 'New title' })]);
        await run();
        await revertDirectivePlan(harness.ctx, harness.getUndoSnapshot());
        expect(harness.getStorySnapshot().title).toBe('Old title');
        expect(statuses()).toEqual([undefined]);
        expect(harness.getUndoSnapshot()).toBeNull();
    });

    it('asks before it takes later work back too', async () => {
        const { harness, run } = setup([step('MODIFY_STORY_METADATA', { title: 'New title' })]);
        await run();
        harness.ctx.setStory((prev) => ({ ...prev, prose: { '0-0': { final: 'Rewritten since.' } } }));
        const requestConfirm = vi.fn(async () => false);
        harness.ctx.requestConfirm = requestConfirm;
        await revertDirectivePlan(harness.ctx, harness.getUndoSnapshot());
        expect(requestConfirm).toHaveBeenCalledTimes(1);
        expect(harness.getStorySnapshot().title).toBe('New title');

        harness.ctx.requestConfirm = async () => true;
        await revertDirectivePlan(harness.ctx, harness.getUndoSnapshot());
        expect(harness.getStorySnapshot()).toMatchObject({ title: 'Old title', prose: story().prose });
    });

    it('asks when the work was done between two runs, or is a note, and reverts nothing it cannot keep', async () => {
        const { harness, run } = setup([
            step('MODIFY_STORY_METADATA', { title: 'New title' }),
            step('DELETE_THREAD', { thread_id: 'T9' })
        ]);
        const requestConfirm = vi.fn(async () => false);
        harness.ctx.requestConfirm = requestConfirm;
        await run();
        harness.ctx.setStory((prev) => ({ ...prev, author_note: 'Mine.' }));
        await revertDirectivePlan(harness.ctx, harness.getUndoSnapshot());
        await run();
        await revertDirectivePlan(harness.ctx, harness.getUndoSnapshot());
        expect(requestConfirm).toHaveBeenCalledTimes(2);

        harness.ctx.requestConfirm = async () => true;
        const add = vi.spyOn(restorePointStore, 'add').mockResolvedValue(null);
        await revertDirectivePlan(harness.ctx, harness.getUndoSnapshot());
        add.mockRestore();
        expect(harness.getStorySnapshot()).toMatchObject({ title: 'New title', author_note: 'Mine.' });
        expect(harness.toasts.at(-1)?.message).toContain('Nothing was reverted');
    });

    it('never writes one story into another', async () => {
        const { harness, run } = setup([step('MODIFY_STORY_METADATA', { title: 'New title' })]);
        await run();
        await revertDirectivePlan(harness.ctx, { ...harness.getUndoSnapshot(), id: 'another' } as PipelineStory);
        expect(harness.getStorySnapshot().title).toBe('New title');
    });
});

describe('planning', () => {
    it('keeps the plan on the page when a new one fails or is stopped', async () => {
        const { harness, actionsNow } = setup([step('MODIFY_STORY_METADATA', { title: 'New title' })], async () => {
            throw new ModelStopError();
        });
        await runDirectivePlanner(harness.ctx);
        expect(actionsNow()).toHaveLength(1);
        expect(harness.toasts).toEqual([]);
        expect(harness.ctx.getIsPlanningDirective?.()).toBe(false);
    });
});
