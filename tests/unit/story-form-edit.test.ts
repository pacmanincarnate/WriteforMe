import { describe, expect, it } from 'vitest';
import { DEFAULT_STORY_FORM } from '@/config';
import {
    PINNED_BEAT_MAX_CHARS,
    editableStoryForm,
    formLockedSequences,
    formOf,
    formPinnedBeats,
    formatStoryFormXml,
    lockFormSequence,
    lockedSequencePlans,
    pinFormBeat,
    withStoryForm
} from '@/domain/story';

describe('fixing and locking beats of a story form', () => {
    it('fixes a beat in the writer words and takes it away again', () => {
        const form = pinFormBeat(DEFAULT_STORY_FORM, 4, '  Mara burns\n the ledger.  ');
        expect(formPinnedBeats(form).map((seq) => [seq.number, seq.pinned])).toEqual([
            [4, 'Mara burns the ledger.']
        ]);
        // The bank's form is not touched.
        expect(formPinnedBeats(DEFAULT_STORY_FORM)).toEqual([]);
        expect(formPinnedBeats(pinFormBeat(form, 4, '   '))).toEqual([]);
        expect(pinFormBeat(form, 2, 'x'.repeat(2000)).acts[0].sequences[1].pinned?.length).toBe(
            PINNED_BEAT_MAX_CHARS
        );
    });

    it('locks and unlocks a sequence', () => {
        const form = lockFormSequence(lockFormSequence(DEFAULT_STORY_FORM, 2, true), 7, true);
        expect(formLockedSequences(form)).toEqual([2, 7]);
        expect(formLockedSequences(lockFormSequence(form, 2, false))).toEqual([7]);
    });

    it('gives a story on the default form its own copy the first time it is changed', () => {
        const story = { id: 's', title: 'T' };
        const form = pinFormBeat(editableStoryForm(story), 8, 'They part at the lock.');
        const next = withStoryForm(story, form);
        expect(formOf(next).id).toBe(DEFAULT_STORY_FORM.id);
        expect(formPinnedBeats(formOf(next)).length).toBe(1);
        expect(formOf(story)).toBe(DEFAULT_STORY_FORM);
    });

    it('tells the planners which sequences the author fixed, and nothing when there are none', () => {
        expect(formatStoryFormXml(DEFAULT_STORY_FORM)).not.toContain('author_fixed_points');
        const one = formatStoryFormXml(
            pinFormBeat(DEFAULT_STORY_FORM, 4, 'Mara burns the ledger.')
        );
        expect(one).toContain('<author_fixed_points>Sequence 4 carries <fixed_by_author>');
        expect(one).toContain('<fixed_by_author>Mara burns the ledger.</fixed_by_author>');
        const two = formatStoryFormXml(
            pinFormBeat(pinFormBeat(DEFAULT_STORY_FORM, 4, 'A.'), 8, 'B.')
        );
        expect(two).toContain('<author_fixed_points>Sequences 4 and 8 carry <fixed_by_author>');
    });

    it('keeps the plan of a locked sequence only when it has one', () => {
        const form = lockFormSequence(lockFormSequence(DEFAULT_STORY_FORM, 2, true), 5, true);
        const story = {
            sequences: [
                { number: 1, description: 'One.' },
                { number: 2, description: 'Two, locked.' },
                { number: 5, description: '   ' }
            ]
        };
        const kept = lockedSequencePlans(story, form);
        expect([...kept.keys()]).toEqual([2]);
        expect(lockedSequencePlans({}, form).size).toBe(0);
    });
});
