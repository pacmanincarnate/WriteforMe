import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VIEW_LABELS } from '@/config';
import { EditorialSubNav } from '@/components';
import { nextOutlineStep, sceneNumber, sceneToOpen, storySequenceCount } from '@/domain/story';
import { useSceneToShow, type SceneToShowParams } from '@/hooks';
import { useSceneWritingStore } from '@/stores';
import type { Story } from '@/types';
import { formatElapsed } from '@/utils';
import { OutlineNextStep, type OutlineNextStepProps } from '@/views/structure/OutlineNextStep';
import { SceneWithoutText } from '@/views/writer/SceneWithoutText';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A story with all its sequences; the first two have two scenes each. */
function plannedStory(prose: Record<string, unknown> = {}) {
    const count = storySequenceCount({});
    const scenes: Record<string, Array<{ title: string; number?: string }>> = {
        0: [{ title: 'Pier' }, { title: 'Boat' }],
        1: [{ title: 'Storm', number: '2.1' }, { title: 'Wreck' }]
    };
    return {
        id: 'story_a',
        title: 'Salt',
        cast: [{ name: 'Mara' }],
        acts: [{ number: 1 }, { number: 2 }, { number: 3 }],
        sequences: Array.from({ length: count }, (_, i) => ({ number: i + 1 })),
        scenes,
        prose
    };
}
const everyScene = { '0-0': { final: 'a' }, '0-1': 'b', '1-0': { draft: 'c' }, '1-1': { final: 'd' } };

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    act(() => useSceneWritingStore.getState().setSceneKey(null));
});

describe('sceneToOpen', () => {
    it('is the first scene without text', () => {
        expect(sceneToOpen(plannedStory())).toEqual({ sequence: 0, scene: 0 });
        expect(sceneToOpen(plannedStory({ '0-0': { final: 'a' }, '0-1': { final: '  ' } }))).toEqual({
            sequence: 0,
            scene: 1
        });
    });
    it('is the last scene once all are written, and nothing without scenes', () => {
        expect(sceneToOpen(plannedStory(everyScene))).toEqual({ sequence: 1, scene: 1 });
        expect(sceneToOpen({})).toBeNull();
    });
});

describe('nextOutlineStep', () => {
    it('goes from the overview to the last scene', () => {
        const story = plannedStory();
        expect(nextOutlineStep({}).kind).toBe('overview');
        expect(nextOutlineStep({ cast: story.cast }).kind).toBe('acts');
        expect(nextOutlineStep({ ...story, sequences: [] }).kind).toBe('sequences');
        expect(nextOutlineStep({ ...story, scenes: {} })).toEqual({ kind: 'scenes', sequence: 0 });
        expect(nextOutlineStep(story)).toEqual({ kind: 'scene', sequence: 0, scene: 0 });
        expect(nextOutlineStep(plannedStory(everyScene))).toEqual({ kind: 'scenes', sequence: 2 });
        const scenes = Object.fromEntries(
            story.sequences.map((_, i) => [i, [{ title: 'S', number: `${i + 1}.1` }]])
        );
        const prose = Object.fromEntries(story.sequences.map((_, i) => [`${i}-0`, 'text']));
        expect(nextOutlineStep({ ...story, scenes, prose }).kind).toBe('done');
    });
    it('calls a scene what the outline calls it', () => {
        expect(sceneNumber(plannedStory(), { sequence: 0, scene: 1 })).toBe('1.2');
        expect(sceneNumber(plannedStory(), { sequence: 1, scene: 0 })).toBe('2.1');
    });
});

describe('OutlineNextStep', () => {
    const props = (story: unknown, runningStep = ''): OutlineNextStepProps => ({
        story: story as OutlineNextStepProps['story'],
        runningStep,
        setView: vi.fn(),
        writeScene: vi.fn(),
        enterReaderMode: vi.fn(),
        generateActsAndSequences: vi.fn(),
        requestSequenceWeaving: vi.fn(),
        requestSceneWeaving: vi.fn()
    });
    const press = (given: OutlineNextStepProps) => {
        act(() => root.render(<OutlineNextStep {...given} />));
        act(() => host.querySelector('button')!.click());
        return host.textContent;
    };
    it('names and does the next thing', () => {
        const write = props(plannedStory({ '0-0': 'a' }));
        expect(press(write)).toBe('Write scene 1.2');
        expect(write.writeScene).toHaveBeenCalledWith(0, 1);
        const weave = props(plannedStory(everyScene));
        expect(press(weave)).toBe('Weave scenes for sequence 3');
        expect(weave.requestSceneWeaving).toHaveBeenCalledWith(2);
    });
    it('shows the step that is running and no button', () => {
        act(() => root.render(<OutlineNextStep {...props(plannedStory(), 'Weaving scenes')} />));
        expect(host.querySelector('button')).toBeNull();
        expect(host.querySelector('[role="status"]')?.textContent).toBe('Weaving scenes');
    });
    it('keeps the keyboard in its place when the button gives way to the step', () => {
        const story = plannedStory();
        act(() => root.render(<OutlineNextStep {...props(story)} />));
        const status = host.querySelector('[role="status"]');
        host.querySelector('button')!.focus();
        act(() => host.querySelector('button')!.click());
        act(() => root.render(<OutlineNextStep {...props(story, 'Writing')} />));
        expect(document.activeElement).toBe(host.firstElementChild);
        // The same element all along, so a screen reader hears it change.
        expect(host.querySelector('[role="status"]')).toBe(status);
    });
});

describe('useSceneToShow', () => {
    const calls = {
        setSelectedSequence: vi.fn(),
        setSelectedScene: vi.fn(),
        setSceneWorkspaceTab: vi.fn(),
        setView: vi.fn()
    };
    function Probe(props: Partial<SceneToShowParams>) {
        useSceneToShow({
            story: plannedStory() as unknown as Story,
            activeStoryId: 'story_a',
            view: 'writer',
            selectedSequence: 0,
            selectedScene: 0,
            ...calls,
            ...props
        });
        return null;
    }
    const show = (props: Partial<SceneToShowParams>) => act(() => root.render(<Probe {...props} />));
    beforeEach(() => vi.clearAllMocks());

    it('opens the next scene to write when the remembered one is not in the story', () => {
        show({ selectedSequence: 6, selectedScene: 3 });
        expect(calls.setSelectedSequence).toHaveBeenCalledWith(0);
        expect(calls.setSelectedScene).toHaveBeenCalledWith(0);
        expect(calls.setView).not.toHaveBeenCalled();
    });
    it('goes to the outline when there are no scenes, and for a sequence that is gone', () => {
        const story = { ...plannedStory(), scenes: {} } as unknown as Story;
        show({ story });
        expect(calls.setView).toHaveBeenCalledWith('structure');
        calls.setView.mockClear();
        show({ story, view: 'sequence_dashboard', selectedSequence: 40 });
        expect(calls.setView).toHaveBeenCalledWith('structure');
    });
    it('waits for the story to load', () => {
        show({ story: { id: 'story_a' } as Story });
        expect(calls.setView).not.toHaveBeenCalled();
        expect(calls.setSelectedScene).not.toHaveBeenCalled();
    });
    it('forgets the scene of another story, except in the Reading Room', () => {
        show({ view: 'library' });
        show({ view: 'reader', activeStoryId: 'story_b' });
        expect(calls.setSelectedScene).not.toHaveBeenCalled();
        show({ view: 'library', activeStoryId: 'story_c' });
        expect(calls.setSelectedSequence).toHaveBeenCalledWith(null);
        expect(calls.setSelectedScene).toHaveBeenCalledWith(null);
    });
    it('opens a written scene on its text and an unwritten one on its plan', () => {
        const story = plannedStory({ '0-0': { final: 'a' } }) as unknown as Story;
        show({ story });
        expect(calls.setSceneWorkspaceTab).toHaveBeenLastCalledWith('manuscript');
        show({ story, selectedScene: 1 });
        expect(calls.setSceneWorkspaceTab).toHaveBeenLastCalledWith('blueprint');
    });
    it('turns to the text when the scene starts being written', () => {
        show({});
        calls.setSceneWorkspaceTab.mockClear();
        act(() => useSceneWritingStore.getState().setSceneKey('0-0'));
        expect(calls.setSceneWorkspaceTab).toHaveBeenCalledWith('manuscript');
    });
});

describe('SceneWithoutText', () => {
    const show = () =>
        act(() => root.render(<SceneWithoutText sceneKey="0-0" isBusy={false} onWrite={onWrite} onKeepDraft={onKeepDraft} />));
    const onWrite = vi.fn();
    const onKeepDraft = vi.fn();
    it('offers to write the scene', () => {
        show();
        act(() => host.querySelector('button')!.click());
        expect(onWrite).toHaveBeenCalledOnce();
    });
    it('shows that this scene is being written, then its draft', () => {
        act(() => useSceneWritingStore.getState().setSceneKey('0-0'));
        show();
        expect(host.textContent).toContain('Writing this scene');
        expect(host.querySelector('button')).toBeNull();
        act(() => useSceneWritingStore.getState().setDraft('The pier was wet.'));
        expect(host.textContent).toContain('The pier was wet.');
        // The next scene does not start with this one's draft.
        act(() => useSceneWritingStore.getState().setSceneKey('0-1'));
        expect(useSceneWritingStore.getState().draft).toBe('');
        // A step that stopped before saving leaves its draft to be kept.
        expect(host.textContent).toContain('Draft, not saved');
        expect(host.textContent).toContain('The pier was wet.');
        const keep = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Keep draft')!;
        act(() => keep.click());
        expect(onKeepDraft).toHaveBeenCalledWith('The pier was wet.');
        act(() => useSceneWritingStore.getState().clearLeftDraft());
        expect(host.textContent).toContain('Not written yet');
    });
});

it('has no scene to open while there are no scenes', () => {
    const tab = () =>
        [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(VIEW_LABELS.writer))!;
    const onSelectView = vi.fn();
    const show = (story: unknown) =>
        act(() =>
            root.render(
                <EditorialSubNav
                    activeView="structure"
                    onSelectView={onSelectView}
                    story={story as Parameters<typeof EditorialSubNav>[0]['story']}
                    selectedSequence={null}
                    selectedScene={null}
                />
            )
        );
    show({ ...plannedStory(), scenes: {} });
    expect(tab().disabled).toBe(true);
    show(plannedStory());
    act(() => tab().click());
    expect(onSelectView).toHaveBeenCalledWith('writer');
});

it('words a time by its size', () => {
    expect([999, 40_000, 125_000, 4_320_000].map(formatElapsed)).toEqual([
        '0 s',
        '40 s',
        '2 min 5 s',
        '1 h 12 min'
    ]);
});
