import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleCascadeSceneToProse } from '@/pipeline';
import { restorePointStore, storyStore } from '@/services/storage';
import { useUiStore } from '@/stores';
import { makeProseTestContext } from './helpers/proseTestContext';

beforeEach(() => {
    vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('Patch Prose', () => {
    it('a patched scene shows its changes, can be undone, and leaves what was done meanwhile', async () => {
        const text = 'Hannah wiped the glass. She checked the iron gauge. Salt crusted the bezel.';
        const stale = { changedFields: ['setting'] };
        const { ctx, getStorySnapshot, toasts } = makeProseTestContext(
            {
                id: 'story_cascade_undo',
                writing_mode: 'novel',
                scenes: { '0': [{ number: '1.1', title: 'Gauge House', setting: 'Gatehouse' }] },
                prose: { '0-0': { final: text, stale } }
            },
            async () => {
                // The author edits the title while the call is running.
                ctx.setStory((prev) => ({ ...prev, title: 'The Salt Clock' }));
                return `<edits><edit><original>She checked the iron gauge.</original><rewritten>She checked the brass gauge.</rewritten></edit></edits>`;
            }
        );
        const keepPoint = vi.spyOn(restorePointStore, 'add').mockResolvedValue(null as never);
        useUiStore.setState({ isShowingSceneEdits: false });

        await handleCascadeSceneToProse(ctx, 0, 0);
        const entry = () => (getStorySnapshot().prose as Record<string, Record<string, unknown>>)['0-0'];
        expect(entry()).toMatchObject({ before_edits: text, memory_stale: true });
        expect(getStorySnapshot().title).toBe('The Salt Clock');
        expect(useUiStore.getState().isShowingSceneEdits).toBe(true);
        expect(keepPoint.mock.calls[0][3]).toBe('Before fitting scene 1.1 to its new plan');
        const toast = toasts.at(-1)!;
        expect(toast.message).toBe('Scene 1.1 updated: 1 change');

        toast.options?.onAction?.();
        expect(entry()).toEqual({ final: text, stale });
        expect(getStorySnapshot().title).toBe('The Salt Clock');
    });

    it('a moved scene is patched to follow its new neighbours', async () => {
        const callAI = vi.fn<(prompt: string) => Promise<string>>().mockResolvedValue('');
        const { ctx } = makeProseTestContext(
            {
                id: 'story_moved',
                writing_mode: 'novel',
                scenes: { '0': [{ number: '1.1', title: 'Storm' }, { number: '1.2', title: 'Arrival' }] },
                prose: {
                    '0-0': { final: 'It rained all night.' },
                    '0-1': { final: 'She arrived.', stale: { moved_from: '0-0', changedFields: ['setting'] } }
                }
            },
            callAI as never
        );
        await handleCascadeSceneToProse(ctx, 0, 1);
        expect(callAI.mock.calls[0][0]).toContain('has been moved');
        expect(callAI.mock.calls[0][0]).toContain('It rained all night.');
        expect(callAI.mock.calls[0][0]).toContain('updated this Scene Blueprint');
    });

    it('a patch is dropped when the author wrote in the scene meanwhile, and its Undo leaves other text alone', async () => {
        const text = 'Hannah wiped the glass. She checked the iron gauge. Salt crusted the bezel.';
        const patch = `<edits><edit><original>She checked the iron gauge.</original><rewritten>She checked the brass gauge.</rewritten></edit></edits>`;
        let typed = '';
        const { ctx, getStorySnapshot, toasts } = makeProseTestContext(
            {
                id: 'story_cascade_typed',
                writing_mode: 'novel',
                scenes: { '0': [{ number: '1.1', title: 'Gauge House' }] },
                prose: { '0-0': { final: text } }
            },
            async () => {
                if (typed) write(typed);
                return patch;
            }
        );
        const write = (final: string) => ctx.setStory((prev) => ({ ...prev, prose: { '0-0': { final } } }));
        const final = () => (getStorySnapshot().prose as Record<string, { final: string }>)['0-0'].final;
        vi.spyOn(restorePointStore, 'add').mockResolvedValue(null as never);

        typed = `${text} The door was open.`;
        await handleCascadeSceneToProse(ctx, 0, 0);
        expect(final()).toBe(typed);
        expect(toasts.at(-1)!.message).toContain('changed meanwhile');

        typed = '';
        await handleCascadeSceneToProse(ctx, 0, 0);
        const undo = toasts.at(-1)!.options!.onAction!;
        write('Something else.');
        undo();
        expect(final()).toBe('Something else.');
    });
});
