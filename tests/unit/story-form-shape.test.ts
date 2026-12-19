import { describe, expect, it } from 'vitest';
import { DEFAULT_STORY_FORM, STORY_FORM_LIMITS } from '@/config';
import { BLANK_STORY_FORM_ID, bankStoryForm } from '@/config/storyFormBank';
import {
    addFormSequence,
    addStorySequence,
    canReshapeForm,
    editFormBeat,
    editStoryBeat,
    formActSplit,
    formatFormBankXml,
    formSequenceCount,
    formSequences,
    isStoryForm,
    removeFormSequence,
    removeStorySequence,
    scenesInSequence,
    shiftStoryForShape
} from '@/domain/story';

const blank = bankStoryForm(BLANK_STORY_FORM_ID)!;
const titles = (form: typeof blank) => formSequences(form).map((seq) => seq.title);
const total = (form: typeof blank) => formSequences(form).reduce((sum, seq) => sum + seq.weight, 0);

describe('form shape', () => {
    it('adds a beat after a sequence, in its act, and renumbers', () => {
        const form = addFormSequence(blank, 2);
        expect(titles(form)).toEqual(['Beginning', 'Middle', 'New Sequence', 'End']);
        expect(formActSplit(form)).toEqual([1, 2, 1]);
        expect(formSequences(form).map((seq) => seq.number)).toEqual([1, 2, 3, 4]);
        expect(total(form)).toBeCloseTo(1);
        expect(form.id).toBe('custom');
        expect(isStoryForm(form)).toBe(true);
        expect(blank.id).toBe(BLANK_STORY_FORM_ID);
    });

    it('removes a beat, and its act when the act is left empty', () => {
        const four = addFormSequence(blank, 2);
        const form = removeFormSequence(four, 1);
        expect(titles(form)).toEqual(['Middle', 'New Sequence', 'End']);
        expect(form.acts.map((act) => act.number)).toEqual([1, 2]);
        expect(total(form)).toBeCloseTo(1);
    });

    it('keeps a form inside its limits', () => {
        expect(removeFormSequence(blank, 2)).toBe(blank);
        let form = DEFAULT_STORY_FORM;
        for (let i = 0; i < 20; i += 1) form = addFormSequence(form, 1);
        expect(formSequences(form)).toHaveLength(STORY_FORM_LIMITS.maxSequences);
    });

    it('names a beat and says what it is for', () => {
        const form = editFormBeat(blank, 2, {
            title: '  The  Flood ',
            function: 'The canal rises.'
        });
        expect(formSequences(form)[1]).toMatchObject({
            title: 'The Flood',
            function: 'The canal rises.'
        });
        expect(form.id).toBe('custom');
        expect(editFormBeat(blank, 2, { title: 'Middle' })).toBe(blank);
        expect(formSequences(editFormBeat(blank, 2, { title: ' ' }))[1].title).toBe('Middle');
    });

    it('lets the shape change only before anything is planned or written', () => {
        expect(canReshapeForm({})).toBe(true);
        expect(canReshapeForm({ scenes: { '0': [{ title: 'Ink' }] } })).toBe(true);
        expect(canReshapeForm({ sequences: [{ description: 'Planned.' }] })).toBe(false);
        expect(canReshapeForm({ prose: { '0-0': { final: 'It rained.' } } })).toBe(false);
    });

    it('moves scenes and beats along with their sequences', () => {
        const story: {
            scenes: Record<string, Array<Record<string, unknown>>>;
            beats: Record<string, unknown>;
        } = {
            scenes: { '0': [{ title: 'A', number: '1.1' }], '1': [{ title: 'B', number: '2.1' }] },
            beats: { '1-0': [{ text: 'b' }] }
        };
        const grown = shiftStoryForShape(story, { insertedAt: 1 });
        expect(Object.keys(grown.scenes)).toEqual(['0', '2']);
        expect(grown.scenes['2'][0]).toMatchObject({ title: 'B', number: '3.1' });
        expect(grown.beats).toEqual({ '2-0': [{ text: 'b' }] });
        const shrunk = shiftStoryForShape(story, { removedAt: 0 });
        expect(shrunk.scenes).toEqual({ '0': [{ title: 'B', number: '1.1', id: '1.1' }] });
        expect(shrunk.beats).toEqual({ '0-0': [{ text: 'b' }] });
    });

    it('reshapes a story only while its shape is free', () => {
        const story = { form: blank, scenes: { '1': [{ title: 'B' }] } };
        const grown = addStorySequence(story, 1);
        expect(formSequenceCount(grown.form)).toBe(4);
        expect(Object.keys(grown.scenes)).toEqual(['2']);
        expect(scenesInSequence(grown, 3)).toBe(1);
        const shrunk = removeStorySequence(grown, 3);
        expect(formSequenceCount(shrunk.form)).toBe(3);
        expect(shrunk.scenes).toEqual({});
        expect(editStoryBeat(story, 1, { title: 'Dawn' }).form.acts[0].sequences[0].title).toBe(
            'Dawn'
        );
        const planned = { ...story, acts: [{ description: 'Planned.' }] };
        expect(addStorySequence(planned, 1)).toBe(planned);
        expect(removeStorySequence(planned, 1)).toBe(planned);
        expect(editStoryBeat(planned, 1, { title: 'Dawn' })).toBe(planned);
        // At the smallest shape nothing more comes off.
        expect(removeStorySequence(story, 1)).toBe(story);
    });

    it('does not offer the blank form to the model', () => {
        expect(formatFormBankXml()).not.toContain(BLANK_STORY_FORM_ID);
    });
});
