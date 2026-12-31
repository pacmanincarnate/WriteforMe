import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    generateScenes,
    generateSequences,
    type PipelineStory
} from '@/pipeline';
import {
    editableStoryForm,
    lockFormSequence,
    pinFormBeat
} from '@/domain/story';
import { storyStore, logStore } from '@/services/storage';
import { EIGHT_SEQUENCES_XML, makeStructureTestContext } from './helpers/pipelineStructureFixtures';

describe('pipeline story structure orchestrators: sequences & scenes', () => {
    beforeEach(() => {
        vi.spyOn(storyStore, 'loadStory').mockResolvedValue(null);
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
        vi.spyOn(storyStore, 'deleteStory').mockResolvedValue(undefined);
        vi.spyOn(logStore, 'saveLogs').mockResolvedValue(undefined);
    });

    it('generateSequences plans a long form in balanced sub-act batches, each call shown what came before', async () => {
        // Three acts of four sequences: planned in 6 balanced 2-sequence sub-act calls.
        const form = {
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
        };
        const sequenceXml = (n: number) => `<sequence><number>${n}</number><parent_act>${Math.ceil(n / 4)}</parent_act><title>Woven ${n}</title><sequence_function>Beat ${n}</sequence_function><dramatic_question>Question ${n}?</dramatic_question><starting_state>Start ${n}.</starting_state><canonical_locations><location>Sector ${n}</location></canonical_locations><description>Sequence ${n} advances the coastal prison confrontation under rising tides and tests Hannah's resolve across active threads.</description><sequence_objective>Objective ${n}.</sequence_objective><thread_storylines><thread_storyline><thread_id>T1</thread_id><storyline_advancement>Thread ${n} advances.</storyline_advancement><weaving_interaction>Tightens pressure on adjacent stakes.</weaving_interaction></thread_storyline></thread_storylines><opposition_move>Warden adapts patrol routes off-stage.</opposition_move><characters_in_focus><character>Hannah Mercer</character></characters_in_focus><sequence_climax>Climax ${n}.</sequence_climax><ending_hook>Hook out of ${n}.</ending_hook><next_sequence_boundary_guard>Guard ${n}.</next_sequence_boundary_guard></sequence>`;
        const plannerPrompts: string[] = [];
        const reviewerPrompts: string[] = [];
        const callAI = vi.fn(async (prompt, _s, _j, logName) => {
            if (String(logName).includes('Reviewer')) {
                reviewerPrompts.push(String(prompt));
                return '<response><critique_analysis>Fine.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
            plannerPrompts.push(String(prompt));
            const match = /This reply holds .*?Sequences (\d+)(?:–| to )(\d+)/.exec(String(prompt));
            const first = Number(match?.[1]);
            const last = Number(match?.[2]);
            return `<response><sequences>${Array.from({ length: last - first + 1 }, (_, i) => sequenceXml(first + i)).join('')}</sequences></response>`;
        });
        const initial: PipelineStory = {
            id: 'story_seq_long',
            concept: 'Sinking coastal prison.',
            status_quo: 'Baseline.',
            target_word_count: 80000,
            form,
            acts: [1, 2, 3].map((n) => ({ number: n, title: `Act ${n}`, act_mandate: 'Mandate.' })),
            cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
            threads: [{ id: 'T1', name: 'A-Story', description: 'Wall' }],
            lore: []
        };
        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);

        await generateSequences(ctx, initial, true);

        const sequences = getStorySnapshot().sequences as Array<{ number: number; title: string }>;
        expect(sequences.map((seq) => seq.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
        expect(sequences.map((seq) => seq.title)).toEqual(
            sequences.map((seq) => `Woven ${seq.number}`)
        );
        expect(plannerPrompts.length).toBe(6);
        expect(plannerPrompts[0]).toContain('This reply holds Act 1A (Sequences 1–2) ONLY');
        expect(plannerPrompts[0]).not.toContain('<sequences_already_planned>');
        expect(plannerPrompts[1]).toContain('This reply holds Act 1B (Sequences 3–4) ONLY');
        expect(plannerPrompts[1]).toContain('<ending_hook>Hook out of 2.</ending_hook>');
        expect(plannerPrompts[2]).toContain('<ending_hook>Hook out of 4.</ending_hook>');
        expect(plannerPrompts[4]).toContain('<ending_hook>Hook out of 8.</ending_hook>');
        expect(plannerPrompts[4]).toContain('<number>9</number>');
        // The critic is told the rest of the story is absent on purpose.
        expect(reviewerPrompts[1]).toContain('Only Act 1B (Sequences 3–4) is under review here');
        expect(reviewerPrompts[1]).not.toContain('Auto-synthesized');
    });

    it('generateSequences keeps a locked sequence as planned and tells the planner to work around it', async () => {
        const prompts: string[] = [];
        const callAI = vi.fn(async (prompt, _s, _j, logName) => {
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Fine.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
            prompts.push(String(prompt));
            return EIGHT_SEQUENCES_XML;
        });
        const form = pinFormBeat(lockFormSequence(editableStoryForm({}), 3, true), 6, 'Hannah opens the floodgate herself.');
        const initial: PipelineStory = {
            id: 'story_locked',
            concept: 'Sinking coastal prison.',
            status_quo: 'Baseline.',
            target_word_count: 80000,
            form,
            acts: [1, 2, 3].map((n) => ({ number: n, title: `Act ${n}`, act_mandate: 'Mandate.' })),
            sequences: [
                { number: 3, parent_act: 2, title: 'The Kept One', description: 'The plan the author locked.', ending_hook: 'Kept hook.' },
                { number: 4, parent_act: 2, title: 'Old Four', description: 'Not locked.' }
            ],
            cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
            threads: [{ id: 'T1', name: 'A-Story', description: 'Wall' }],
            lore: []
        };
        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);
        await generateSequences(ctx, initial, true);

        const sequences = getStorySnapshot().sequences as Array<Record<string, unknown>>;
        expect(sequences.length).toBe(8);
        expect(sequences[2]).toMatchObject({ number: 3, title: 'The Kept One', description: 'The plan the author locked.' });
        expect(sequences[3].title).not.toBe('Old Four');
        expect(prompts[0]).toContain('<sequences_locked_by_author>');
        expect(prompts[0]).toContain('The plan the author locked.');
        expect(prompts[0]).toContain('<fixed_by_author>Hannah opens the floodgate herself.</fixed_by_author>');
        expect(prompts[0]).toContain('<author_fixed_points>Sequence 6 carries <fixed_by_author>');
    });

    it('generateScenes parses scene blueprints and persists length plan', async () => {
        const scenesXml = `<response><scenes>\n${Array.from({ length: 4 }, (_, i) => `<scene>
  <scene_id>1.${i + 1}</scene_id>
  <title>Floodgate Inspection ${i + 1}</title>
  <scene_style>DRAMATIC_DIALOGUE</scene_style>
  <pov_character>Hannah Mercer</pov_character>
  <setting>Lower Lockhouse</setting>
  <characters_present>Hannah Mercer</characters_present>
  <staging_and_atmosphere>Damp limestone walls and rusting sluice gears in the lower lockhouse.</staging_and_atmosphere>
  <goal>Measure seepage rate</goal>
  <scene_events>Hannah inspects the warped rivets in section ${i + 1}, marks the water line in chalk, and records the rising pressure before the tide turns.</scene_events>
  <turning_point>A rivet shears loose under her wrench.</turning_point>
  <stakes_shift>Confidence -> Alarm</stakes_shift>
  <exit_hook>Alarm bell rings below deck.</exit_hook>
</scene>`).join('\n')}\n</scenes></response>`;

        const callAI = vi.fn(async (_p, _s, _j, logName) => {
            if (String(logName).includes('Review')) {
                return '<response><status>PASS</status><critique_analysis>Approved.</critique_analysis></response>';
            }
            return scenesXml;
        });

        const { ctx, getStorySnapshot } = makeStructureTestContext(
            {
                id: 'story_scenes_1',
                concept: 'Sinking coastal prison.',
                target_word_count: 60000,
                cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
                sequences: [
                    { number: 1, parent_act: 1, title: 'Inspection', description: 'Check walls' },
                    { number: 2, parent_act: 1, title: 'Breach', description: 'Wall cracks' }
                ],
                scenes: {},
                lore: []
            },
            callAI
        );

        await generateScenes(ctx, 0, null, true, false);
        const scenesMap = getStorySnapshot().scenes as Record<string, unknown[]>;
        expect(scenesMap['0'].length).toBeGreaterThanOrEqual(4);
    });
});
