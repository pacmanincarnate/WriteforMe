import { describe, expect, it } from 'vitest';
import { changedLines } from '@/domain/editing';

const LONG = Array.from({ length: 900 }, (_, i) => `Rule ${i}: write what the scene ${i} needs and no more.`);

describe('changedLines', () => {
    it('gives a redline of each run of lines that changed, and leaves out the rest', () => {
        const before = 'One.\nWrite long names.\nThree.\nFour.';
        const after = 'One.\nWrite short names.\nThree.\nFour.\nFive.';
        expect(changedLines(before, after)).toEqual([
            [
                { kind: 'same', text: 'Write ' },
                { kind: 'cut', text: 'long' },
                { kind: 'added', text: 'short' },
                { kind: 'same', text: ' names.' }
            ],
            [{ kind: 'added', text: 'Five.' }]
        ]);
    });

    it('finds two small changes at both ends of a very long text', () => {
        const edited = [...LONG];
        edited[1] = edited[1].replace('no more', 'no less');
        edited[898] = edited[898].replace('needs', 'wants');
        const words = changedLines(LONG.join('\n'), edited.join('\n'))!.map((parts) =>
            parts.filter(({ kind }) => kind !== 'same').map(({ text }) => text)
        );
        expect(words).toEqual([
            ['more', 'less'],
            ['needs', 'wants']
        ]);
    });

    it('is empty when only blank lines changed, and null when nothing of the text is left', () => {
        expect(changedLines('One.\nTwo.', 'One.\n\n\nTwo.\n')).toEqual([]);
        expect(changedLines('Keep it short.\nKeep it plain.', 'Something else altogether here')).toBeNull();
    });
});
