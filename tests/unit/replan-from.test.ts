import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateActsAndSequences, generateSequences, type PipelineStory } from '@/pipeline';
import { editableStoryForm, lockFormSequence } from '@/domain/story';
import { logStore, restorePointStore, storyStore } from '@/services/storage';
import { EIGHT_SEQUENCES_XML, VALID_ACTS_XML, makeStructureTestContext } from './helpers/pipelineStructureFixtures';

const PASS =
    '<response><critique_analysis>Fine.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';

/** Answers like a model whose every plan passes, and keeps what the planners were shown. */
function planner(seen: string[] = [], actsAnswer = VALID_ACTS_XML) {
    return vi.fn(async (prompt: string, _s: string, _j: boolean, logName: string) => {
        if (logName.includes('Reviewer')) return PASS;
        if (logName.includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
        seen.push(prompt);
        return logName.includes('Act Agent') ? actsAnswer : EIGHT_SEQUENCES_XML;
    });
}

/** A story with an outline, a written scene and someone who turned up while it was written. */
const written = (): PipelineStory => ({
    id: 'story_again',
    title: 'The Salt Clock',
    concept: 'Sinking coastal prison.',
    status_quo: 'Baseline.',
    target_word_count: 80000,
    cast: [
        { id: 'C1', name: 'Hannah Mercer', role: 'Protagonist', is_initial_cast: true },
        { id: 'C_dyn_1', name: 'Odile Farrow', role: 'Ferry clerk', spawned_dynamically: true }
    ],
    threads: [
        { id: 'T1', name: 'A-Story', description: 'Wall' },
        { id: 'T2', name: 'B-Story', description: 'Bond' },
        { id: 'T3', name: 'C-Story', description: 'Mercy' }
    ],
    acts: [1, 2, 3].map((number) => ({ number, title: `Old act ${number}`, act_mandate: 'Mandate.' })),
    sequences: [1, 2, 3, 4, 5, 6, 7, 8].map((number) => ({
        number,
        parent_act: number < 3 ? 1 : number < 7 ? 2 : 3,
        title: `Old sequence ${number}`,
        description: `Old plan ${number}`
    })),
    scenes: { '0': [{ number: '1.1', title: 'Old scene' }] },
    beats: { '0-0': ['Old beat'] },
    prose: { '0-0': { final: 'Hannah counts the steps.' } },
    story_so_far: 'Hannah counted the steps.',
    lore: []
});

const names = (story: PipelineStory) => (story.cast as Array<{ name: string }>).map(({ name }) => name);

describe('planning the acts or the sequences a second time', () => {
    const add = vi.spyOn(restorePointStore, 'add');

    beforeEach(() => {
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
        vi.spyOn(logStore, 'saveLogs').mockResolvedValue(undefined);
        add.mockReset().mockResolvedValue(null);
    });

    it('new acts leave nothing of what was built on the old ones, and History keeps it', async () => {
        const before = written();
        const seen: string[] = [];
        const { ctx, getStorySnapshot } = makeStructureTestContext(before, planner(seen) as never);
        await generateActsAndSequences(ctx, before);

        const after = getStorySnapshot();
        expect((after.acts as Array<{ title: string }>).map(({ title }) => title)).not.toContain('Old act 1');
        expect(after.sequences).toHaveLength(8);
        expect(JSON.stringify(after.sequences)).not.toContain('Old plan');
        expect([after.scenes, after.beats, after.prose, after.story_so_far]).toEqual([{}, {}, {}, '']);
        expect(names(after)).toContain('Hannah Mercer');
        expect(names(after)).not.toContain('Odile Farrow');
        // The planner is not shown the people of the version it replaces either.
        expect(seen.join('\n')).not.toMatch(/Odile Farrow|Old act|Old plan/);
        expect(add.mock.calls.map(([id, story, kind, label]) => [id, story, kind, label])).toEqual([
            ['story_again', before, 'before', 'Before re-weaving the acts and sequences']
        ]);
    });

    it('new sequences do the same to the scenes, and leave the acts', async () => {
        const before = written();
        const { ctx, getStorySnapshot } = makeStructureTestContext(before, planner() as never);
        await generateSequences(ctx, before);

        const after = getStorySnapshot();
        expect(after.acts).toEqual(before.acts);
        expect(JSON.stringify(after.sequences)).not.toContain('Old plan');
        expect([after.scenes, after.prose, after.story_so_far]).toEqual([{}, {}, '']);
        expect(names(after)).toEqual(['Hannah Mercer']);
        expect(add.mock.calls.map((call) => call[3])).toEqual(['Before re-weaving the sequences']);
    });

    it('keeps someone the new plan brings in', async () => {
        const before = written();
        const brief =
            '<new_character_briefs><brief><id>C9</id><name>Tobias Renn</name><role>Bell keeper</role><core_flaw>Never asks</core_flaw><core_desire>Quiet</core_desire></brief></new_character_briefs>';
        const { ctx, getStorySnapshot } = makeStructureTestContext(
            before,
            planner([], VALID_ACTS_XML.replace('</response>', `${brief}</response>`)) as never
        );
        await generateActsAndSequences(ctx, before);
        expect(names(getStorySnapshot())).toEqual(['Hannah Mercer', 'Tobias Renn']);
    });

    it('a locked sequence keeps its plan through new acts', async () => {
        const start = written();
        const before = { ...start, form: lockFormSequence(editableStoryForm(start), 5, true) };
        const { ctx, getStorySnapshot } = makeStructureTestContext(before, planner() as never);
        await generateActsAndSequences(ctx, before);
        const sequences = getStorySnapshot().sequences as Array<{ description: string }>;
        expect(sequences.map(({ description }) => description.startsWith('Old plan'))).toEqual(
            [1, 2, 3, 4, 5, 6, 7, 8].map((number) => number === 5)
        );
    });

    it('a step that breaks off leaves the story as it was', async () => {
        const before = written();
        const { ctx, getStorySnapshot } = makeStructureTestContext(before, (async () => {
            throw new Error('offline');
        }) as never);
        await expect(generateActsAndSequences(ctx, before)).rejects.toThrow();
        const { acts, sequences, scenes, prose, cast } = getStorySnapshot();
        expect({ acts, sequences, scenes, prose, cast }).toEqual({
            acts: before.acts,
            sequences: before.sequences,
            scenes: before.scenes,
            prose: before.prose,
            cast: before.cast
        });
    });

    it('takes no restore point the first time', async () => {
        const fresh = { ...written(), acts: [], sequences: [], scenes: {}, prose: {} };
        const { ctx } = makeStructureTestContext(fresh, planner() as never);
        await generateActsAndSequences(ctx, fresh);
        expect(add).not.toHaveBeenCalled();
    });
});
