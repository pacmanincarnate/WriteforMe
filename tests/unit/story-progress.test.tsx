import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    actHeading,
    computeNovelProgressEstimate,
    describeStorySteps,
    describeWrittenScenes,
    progressPct,
    sequenceTitle,
    shortSequenceName
} from '@/domain/story';
import { useStoryProgress } from '@/hooks';
import { describeNextWork } from '@/pipeline/autopilotNextWork';
import type { PipelineStory } from '@/pipeline';
import type { RunningWork } from '@/domain/story';
import type { Story } from '@/types';
import { LibraryView } from '@/views';
import { PipelineStoryTab } from '@/views/pipeline/PipelineStoryTab';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const scene = (title: string) => ({ title, scene_events: 'Someone does something.' });

/** Two sequences of a form with eight: one with two scenes, one of them written, one still open. */
const story = (over: Partial<Story> = {}): Story =>
    ({
        id: 'story_progress',
        title: 'The Amber Tide',
        concept: 'A coast that sinks a little every night.',
        status_quo: 'The town still stands.',
        core_thematic_argument: 'Memory has a cost.',
        target_word_count: 80000,
        cast: [{ id: 'C1', name: 'Mara' }],
        acts: [
            { number: 1, title: 'Act I: Salt & Ink' },
            { number: 2, title: 'Low Water' },
            { number: 3, title: 'Act III' }
        ],
        sequences: Array.from({ length: 8 }, (_, i) => ({
            number: i + 1,
            parent_act: i < 2 ? 1 : i < 6 ? 2 : 3,
            title: `Sequence ${i + 1}: Tide ${i + 1}`
        })),
        scenes: { '0': [scene('Signal Fire'), scene('Lantern at Pier Four')] },
        prose: { '0-0': { draft: 'Mara climbed the stairs in the dark.' } },
        ...over
    }) as unknown as Story;

const planned = (value: Story) => value as unknown as PipelineStory;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

describe('how much of a story is written', () => {
    it('is the written scenes of all it will have, never 0 after the first nor 100 before the last', () => {
        expect(progressPct(0, 48)).toBe(0);
        expect(progressPct(1, 400)).toBe(1);
        expect(progressPct(399, 400)).toBe(99);
        expect(progressPct(400, 400)).toBe(100);
        expect(progressPct(0, 0)).toBe(0);
    });

    it('counts scenes that are not in the outline yet and says that it is about', () => {
        const progress = computeNovelProgressEstimate(story());
        expect(progress).toMatchObject({ writtenScenes: 1, wordsWritten: 7, wovenSeqCount: 1, seqCount: 8 });
        expect(progress.totalScenes).toBeGreaterThan(20);
        expect(progress.writtenPct).toBeLessThan(6);
        expect(describeWrittenScenes(progress)).toBe(`1 of about ${progress.totalScenes} scenes`);
    });

    it('is 100% only when every sequence has all its scenes written', () => {
        const scenes = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`${i}`, [scene(`S${i}`)]]));
        const prose = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`${i}-0`, { final: 'The end.' }]));
        const whole = computeNovelProgressEstimate(story({ scenes, prose } as never));
        expect(whole.writtenPct).toBe(100);
        expect(describeWrittenScenes(whole)).toBe('8 of 8 scenes');
        expect(
            computeNovelProgressEstimate(story({ scenes, prose: { ...prose, '7-0': '' } } as never)).writtenPct
        ).toBe(88);
    });
});

describe('names of acts and sequences', () => {
    it('carry their number once', () => {
        expect(actHeading(1, 'Act I: Salt & Ink')).toBe('Act 1: Salt & Ink');
        expect(actHeading(2, 'Low Water')).toBe('Act 2: Low Water');
        expect(actHeading(3, 'Act III')).toBe('Act 3');
        expect(actHeading(1, 'Action at Dawn')).toBe('Act 1: Action at Dawn');
        expect(actHeading(1, 'Act One: Salt')).toBe('Act 1: Salt');
        expect(actHeading(2, 'Act 2 The Flood')).toBe('Act 2: The Flood');
        expect(actHeading(2, 'Act Six Sense')).toBe('Act 2: Act Six Sense');
        expect(shortSequenceName(4, 'Sequence 4 - Low Water')).toBe('Seq 4: Low Water');
        expect(shortSequenceName(4, '')).toBe('Seq 4');
        expect(sequenceTitle('Sequence 3: Tide 3')).toBe('Tide 3');
        expect(sequenceTitle('Sequence 3')).toBe('');
        expect(sequenceTitle(undefined)).toBe('');
    });
});

describe('the next piece of work', () => {
    it('is named by the scene or the part it makes', () => {
        const next = (over: Partial<Story>) => describeNextWork(planned(story(over)), false);
        expect(next({})).toEqual({
            title: 'Scene 1.2, Lantern at Pier Four',
            elementType: 'scene',
            seqIdx: 0,
            sceneIdx: 1
        });
        expect(next({ scenes: {}, prose: {} })?.title).toBe('Scenes of Sequence 1, Tide 1');
        expect(next({ sequences: [], scenes: {}, prose: {} })?.title).toBe('Sequences');
        expect(next({ acts: [], sequences: [], scenes: {}, prose: {} })?.title).toBe('Acts');
    });
});

describe('what the story is made of', () => {
    const steps = (value: Story, options = { isChecked: false, wantsCheck: false }) =>
        describeStorySteps(value, computeNovelProgressEstimate(value), options);

    it('says what is there and leaves polishing out when nobody asked for it', () => {
        expect(steps(story()).map((step) => [step.label, step.state, step.detail])).toEqual([
            ['Cast and world', 'done', '1 character'],
            ['Story arc', 'done', ''],
            ['Outline', 'started', '1 of 8 sequences have scenes']
        ]);
        expect(steps(story(), { isChecked: false, wantsCheck: true }).at(-1)).toMatchObject({
            label: 'Polish',
            state: 'open'
        });
    });

    it('shows a new story as not started', () => {
        const empty = { id: 'new', cast: [], acts: [], sequences: [] } as unknown as Story;
        expect(steps(empty).map((step) => step.state)).toEqual(['open', 'open', 'open']);
    });

    it('tells a screen reader the state, and marks the one that is being made', () => {
        const work = { elementType: 'sequence', title: 'Scenes' } as RunningWork;
        const setView = vi.fn();
        act(() => root.render(<LiveProgress value={story({ sequences: [], scenes: {}, prose: {} })} />));
        const open = [...host.querySelectorAll('[role="img"]')].map((mark) => mark.getAttribute('aria-label'));
        expect(open).toEqual(['Done', 'Done', 'Started']);
        act(() => root.render(<LiveProgress value={story()} isRunning work={work} setView={setView} />));
        const marks = [...host.querySelectorAll('[role="img"]')].map((mark) => mark.getAttribute('aria-label'));
        expect(marks).toEqual(['Done', 'Done', 'Running now']);
        act(() => host.querySelectorAll<HTMLButtonElement>('li button')[2].click());
        expect(setView).toHaveBeenCalledWith('structure');
    });
});

function LiveProgress({
    value,
    isRunning = false,
    isAutopilot = isRunning,
    work = null,
    setView = vi.fn()
}: {
    value: Story;
    isRunning?: boolean;
    isAutopilot?: boolean;
    work?: RunningWork | null;
    setView?: (view: string) => void;
}) {
    const storyProgress = useStoryProgress(value, false);
    return (
        <PipelineStoryTab
            story={value}
            runningText={isRunning ? { title: 'Writing scene 1.2', detail: 'Checking it' } : null}
            artifacts={{ latestProse: null, latestCharacter: null }}
            isStoryRunning={isRunning}
            activePipelineWork={work}
            continuousAutopilot={isAutopilot}
            storyProgress={storyProgress}
            isAudioAutopilotRunning={false}
            openWork={vi.fn()}
            handleAutopilot={vi.fn()}
            enterReaderMode={vi.fn()}
            setSelectedSequence={vi.fn()}
            setView={setView}
        />
    );
}

describe('the screens', () => {
    it('the Bookshelf and Live Progress show the same figure', () => {
        const value = story();
        const { writtenPct } = computeNovelProgressEstimate(value);
        act(() => root.render(<LiveProgress value={value} />));
        expect(host.textContent).toContain(`${writtenPct}% written`);
        expect(host.textContent).toContain('Act 1: Salt & Ink');
        expect(host.textContent).toContain('1. Tide 1');

        act(() => {
            root.render(
                <LibraryView
                    activeStoryId=""
                    theme="light"
                    libraryStories={[{ id: value.id as string, timestamp: 1700000000000, data: value as never }]}
                    libraryCovers={{}}
                    libraryAudioCounts={{}}
                    librarySearchQuery=""
                    setLibrarySearchQuery={vi.fn()}
                    initializingStoryId={null}
                    setView={vi.fn()}
                    handleImport={vi.fn()}
                    handleDeleteLibraryStory={vi.fn()}
                    handleDuplicateStory={vi.fn()}
                    handleUpdateStoryCoverStyle={vi.fn()}
                    onSelectStory={vi.fn()}
                />
            );
        });
        expect(host.querySelector('.lib-meta-progress')?.textContent).toBe(`${writtenPct}%`);
    });

    it('Live Progress has one main button: Start, Stop while it runs, and the Reading Room at the end', () => {
        const buttons = () => [...host.querySelectorAll('button')].map((button) => button.textContent);
        act(() => root.render(<LiveProgress value={story()} />));
        expect(buttons()).toContain('Start Autopilot');
        act(() => root.render(<LiveProgress value={story()} isRunning isAutopilot={false} />));
        expect(buttons().filter((text) => text?.includes('Autopilot'))).toEqual([]);
        act(() => root.render(<LiveProgress value={story()} isRunning />));
        expect(buttons()).toContain('Stop Autopilot');
        expect(host.textContent).toContain('Writing scene 1.2');

        const scenes = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`${i}`, [scene(`S${i}`)]]));
        const prose = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`${i}-0`, { final: 'The end.' }]));
        act(() => root.render(<LiveProgress value={story({ scenes, prose } as never)} />));
        expect(host.textContent).toContain('100% written');
        expect(host.textContent).toContain('Finished');
        expect(host.textContent).not.toContain('80,000');
        expect(buttons()).toContain('Open Reading Room');
    });

    it('a new story starts with what comes next, without zeros and nameless sequences', () => {
        const empty = { id: 'new', target_word_count: 80000, cast: [], acts: [], sequences: [] } as unknown as Story;
        act(() => root.render(<LiveProgress value={empty} />));
        expect(host.textContent).toMatch(/^NextCast and world/);
        expect(host.textContent).not.toContain('%');
        expect(host.textContent).not.toContain('Sequence 1');
    });

    it('sequences that are still being planned show by name and are no buttons', () => {
        const draft = { basis: 'x', sequences: [{ number: 1, title: 'Sequence 1: Tide 1' }] };
        act(() =>
            root.render(
                <LiveProgress value={story({ sequences: [], scenes: {}, prose: {}, sequence_draft: draft } as never)} />
            )
        );
        expect(host.textContent).toContain('1. Tide 1');
        expect(host.textContent).toContain('Sequence 8');
        const names = [...host.querySelectorAll('button')].map((button) => button.textContent);
        expect(names.some((name) => name?.includes('Tide 1'))).toBe(false);
    });
});
