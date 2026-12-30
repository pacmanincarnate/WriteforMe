import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SceneLensSelect } from '@/components';
import { isCreationUnfinished } from '@/domain/story';
import { nextAutopilotWork } from '@/pipeline/autopilotNextWork';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { useSettingsStore } from '@/stores';
import type { CastMember, UnfinishedCreation } from '@/types';
import { DashboardInitializationBanner } from '@/views/dashboard/DashboardInitializationBanner';

const { arc, finalize } = vi.hoisted(() => ({ arc: vi.fn(), finalize: vi.fn() }));
vi.mock('@/pipeline/initStoryWorldAndMemory', () => ({
    runInitStoryArc: arc,
    finalizeInitStoryWorld: finalize
}));
const { finishCreation } = await import('@/pipeline/completeCreation');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stopped = (): PipelineStory =>
    ({
        id: 's1',
        concept: 'A clerk hides a ledger.',
        status_quo: 'The tide office opens at six.',
        form: { id: 'custom', name: 'Three acts', acts: [], sequences: [] },
        user_edited: { 'cast:C2:core_desire': true },
        unfinished_creation: { interviewed: ['C1'], season: 'winter', places: ['The tide office'] },
        cast: [
            {
                id: 'C1',
                name: 'Mara',
                core_desire: 'To be left alone',
                details: { deep_profile: 'I sort the post.' }
            },
            { id: 'C2', name: 'Tom', core_desire: 'A boat of his own' }
        ]
    }) as unknown as PipelineStory;

function contextFor(start: PipelineStory, callAI: () => Promise<string>) {
    let story = start;
    const ctx = {
        getStory: () => story,
        updateStoryById: async (_id: string, change: (prev: PipelineStory) => PipelineStory) =>
            (story = change(story)),
        getEffectiveModelConfig: () => ({ provider: 'anthropic' }),
        getSlopConfig: () => null,
        callAI: vi.fn(callAI),
        logPipelineValidation: vi.fn(),
        setLoading: vi.fn(),
        setLoadingStep: vi.fn(),
        setInitializingStoryId: vi.fn(),
        setActivePipelineWork: vi.fn(),
        showToast: vi.fn()
    };
    return { ctx: ctx as unknown as PipelineRuntimeContext, spies: ctx, story: () => story };
}

const answer = async () =>
    '<response><first_person_interview>I mend nets.</first_person_interview><core_yearning>Something new</core_yearning></response>';

const roots: Root[] = [];
function show(element: React.ReactElement): HTMLElement {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    roots.push(root);
    act(() => root.render(element));
    return host;
}

afterEach(() => {
    act(() => roots.splice(0).forEach((root) => root.unmount()));
    document.body.innerHTML = '';
    vi.clearAllMocks();
});

describe('a creation that was stopped', () => {
    beforeEach(() => {
        arc.mockImplementation(async ({ initialStoryState }) => ({
            storyState: { ...initialStoryState, core_thematic_argument: 'Owning up is cheaper.' },
            storyArcGenerated: true
        }));
        finalize.mockImplementation(async ({ initialStoryState }) => initialStoryState);
    });

    it('interviews only who is missing, then makes the arc and the world', async () => {
        const { ctx, spies, story } = contextFor(stopped(), answer);
        await finishCreation(ctx);
        expect(spies.callAI.mock.calls.map((call) => (call as unknown[])[3])).toEqual([
            'Character Developer (Tom)'
        ]);
        const [mara, tom] = story().cast as Array<CastMember & Record<string, unknown>>;
        expect(mara.details).toEqual({ deep_profile: 'I sort the post.' });
        expect((tom.details as Record<string, unknown>).deep_profile).toBe('I mend nets.');
        expect(tom.core_desire).toBe('A boat of his own');
        expect((story().unfinished_creation as UnfinishedCreation).interviewed).toEqual(['C1', 'C2']);
        expect(arc).toHaveBeenCalledTimes(1);
        expect(finalize.mock.calls[0][0]).toMatchObject({
            initialSeason: 'winter',
            initialPlaces: ['The tide office']
        });
        expect(spies.setInitializingStoryId.mock.calls).toEqual([['s1'], [null]]);
        expect(spies.setLoading).toHaveBeenLastCalledWith(false);
    });

    it('does not plan an arc again that the author has planned meanwhile', async () => {
        const { ctx } = contextFor({ ...stopped(), starting_value_state: 'Hidden' }, answer);
        await finishCreation(ctx);
        expect(arc).not.toHaveBeenCalled();
        expect(finalize).toHaveBeenCalledTimes(1);
    });

    it('says why an interview failed, and can go on again', async () => {
        const { ctx, spies, story } = contextFor(stopped(), async () =>
            Promise.reject(new Error('service down'))
        );
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await finishCreation(ctx);
        expect(arc).not.toHaveBeenCalled();
        expect(spies.showToast.mock.calls[0][0]).toMatch(/^Cast and world not finished: /);
        expect(isCreationUnfinished(story())).toBe(true);
    });

    it('is what Autopilot does first', () => {
        expect(nextAutopilotWork(stopped(), false)).toEqual({ kind: 'bible' });
        expect(nextAutopilotWork({ ...stopped(), unfinished_creation: undefined }, false)).toEqual({
            kind: 'arc'
        });
    });

    const banner = (story: PipelineStory, loading = false, finish = vi.fn()) =>
        show(
            <DashboardInitializationBanner
                story={story as never}
                loading={loading}
                continuousAutopilot={false}
                initializingStoryId={null}
                initStory={vi.fn()}
                finishCreation={finish}
            />
        );

    it('is shown on the Overview with what is done and a way on', () => {
        const finish = vi.fn();
        const host = banner(stopped(), false, finish);
        expect([...host.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
            'Cast and world',
            'Interviews, 1 of 2',
            'Story arc'
        ]);
        act(() => host.querySelector('button')!.click());
        expect(finish).toHaveBeenCalledTimes(1);
    });

    it('is not shown for a finished story, once there are acts, or while something runs', () => {
        expect(banner({ ...stopped(), unfinished_creation: undefined }).textContent).toBe('');
        expect(banner({ ...stopped(), acts: [{ number: 1 }] } as unknown as PipelineStory).textContent).toBe(
            ''
        );
        expect(banner(stopped(), true).textContent).toBe('');
    });
});

describe('a lens on a scene while lenses are off', () => {
    it('can be turned on where it is picked', () => {
        useSettingsStore.setState({ enableNarrativeLenses: false });
        const modes = { BASELINE_NEUTRAL: {}, SUSPENSE: {} };
        const host = show(
            <SceneLensSelect value="SUSPENSE" modes={modes} enabled={false} onChange={vi.fn()} />
        );
        act(() => host.querySelector('button')!.click());
        expect(useSettingsStore.getState().enableNarrativeLenses).toBe(true);
    });
});
