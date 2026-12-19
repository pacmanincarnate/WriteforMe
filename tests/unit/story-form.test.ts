import { describe, expect, it } from 'vitest';
import { DEFAULT_STORY_FORM, STORY_FORM_LIMITS } from '@/config/storyForms';
import {
    actForSequence,
    computeSequenceLengthPlan,
    defaultSequenceFunction,
    formActSplit,
    formOf,
    formSequenceCount,
    formSequenceWeights,
    formSequenceWithRole,
    formShapeLabel,
    isFinalActSequence,
    isStoryForm,
    normalizeSequences,
    normalizeStoryForm,
    scaledSceneFloor,
    storyActCount,
    storySequenceCount
} from '@/domain/story';
import type { StoryForm } from '@/types';

/** Four acts of one sequence each, with no midpoint and uneven length shares. */
const fourPart: StoryForm = {
    id: 'four_part',
    name: 'Four Parts',
    version: 1,
    chosen_by: 'writer',
    acts: ['Introduction', 'Development', 'Twist', 'Conclusion'].map((title, i) => ({
        number: 9,
        title,
        function: `${title} of the story.`,
        sequences: [{ number: 9, title, function: `${title} beat`, weight: i === 2 ? 2 : 1 }]
    }))
};

describe('story form: the default', () => {
    it('is three acts and eight sequences split 2-4-2, with shares adding up to 1', () => {
        expect(formActSplit(DEFAULT_STORY_FORM)).toEqual([2, 4, 2]);
        expect(formSequenceCount(DEFAULT_STORY_FORM)).toBe(8);
        expect(formSequenceWeights(DEFAULT_STORY_FORM).reduce((a, b) => a + b, 0)).toBeCloseTo(
            1,
            10
        );
    });

    it('is what a story without a form, or with a broken one, reads as', () => {
        expect(formOf(null)).toBe(DEFAULT_STORY_FORM);
        expect(formOf({ title: 'Old story' })).toBe(DEFAULT_STORY_FORM);
        expect(formOf({ form: { acts: [] } })).toBe(DEFAULT_STORY_FORM);
        expect(formOf({ form: 'eight_sequence' })).toBe(DEFAULT_STORY_FORM);
        expect(storyActCount({})).toBe(3);
        expect(storySequenceCount({})).toBe(8);
    });

    it('puts each sequence in the act it has always been in', () => {
        expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => actForSequence(n, DEFAULT_STORY_FORM))).toEqual([
            1, 1, 2, 2, 2, 2, 3, 3
        ]);
        expect(actForSequence(9, DEFAULT_STORY_FORM)).toBe(3);
    });

    it('marks the sequences the app used to find by number', () => {
        expect(formSequenceWithRole(DEFAULT_STORY_FORM, 'inciting')).toBe(2);
        expect(formSequenceWithRole(DEFAULT_STORY_FORM, 'midpoint')).toBe(4);
        expect(formSequenceWithRole(DEFAULT_STORY_FORM, 'climax')).toBe(7);
        expect(formSequenceWithRole(DEFAULT_STORY_FORM, 'resolution')).toBe(8);
        expect([6, 7, 8].map((n) => isFinalActSequence(DEFAULT_STORY_FORM, n))).toEqual([
            false,
            true,
            true
        ]);
    });
});

describe('story form: other shapes', () => {
    const story = { form: fourPart };

    it('renumbers acts and sequences and scales the shares', () => {
        const form = formOf(story);
        expect(form.acts.map((act) => act.number)).toEqual([1, 2, 3, 4]);
        expect(form.acts.map((act) => act.sequences[0].number)).toEqual([1, 2, 3, 4]);
        expect(formSequenceWeights(form)).toEqual([0.2, 0.2, 0.4, 0.2]);
        expect(formShapeLabel(form)).toBe('4 acts and 4 sequences');
    });

    it('answers null for a role the form does not have, and the last sequence for the resolution', () => {
        const form = formOf(story);
        expect(formSequenceWithRole(form, 'midpoint')).toBeNull();
        expect(formSequenceWithRole(form, 'resolution')).toBe(4);
    });

    it('fills a story out to the sequences of its form', () => {
        const form = formOf(story);
        const sequences = normalizeSequences([{ title: 'Opening' }], form);
        expect(sequences).toHaveLength(4);
        expect(sequences.map((seq) => seq.parent_act)).toEqual([1, 2, 3, 4]);
        expect(sequences[2].sequence_function).toBe('Twist beat');
        expect(defaultSequenceFunction(7, form)).toBe('Sequence 7');
    });

    it('plans length from the form: the heaviest sequence gets the largest budget', () => {
        const budgets = [0, 1, 2, 3].map(
            (i) =>
                computeSequenceLengthPlan({ ...story, target_word_count: 80000 }, i).sequenceBudget
        );
        expect(Math.max(...budgets)).toBe(budgets[2]);
        // A sequence index past the end of the form is clamped to its last sequence.
        expect(
            computeSequenceLengthPlan({ ...story, target_word_count: 80000 }, 9).sequenceBudget
        ).toBe(budgets[3]);
    });

    it('keeps the scene floor of the whole story when the sequence count changes', () => {
        expect(scaledSceneFloor(3, DEFAULT_STORY_FORM)).toBe(3);
        expect(scaledSceneFloor(3, formOf(story))).toBe(6);
    });

    it('rejects a form outside the limits', () => {
        const act = fourPart.acts[0];
        expect(
            isStoryForm({ ...fourPart, acts: Array(STORY_FORM_LIMITS.maxActs + 1).fill(act) })
        ).toBe(false);
        expect(isStoryForm({ ...fourPart, acts: [act] })).toBe(false);
        expect(isStoryForm(normalizeStoryForm(fourPart))).toBe(true);
    });
});
