import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
    asWritten,
    chunkProseForTts,
    parseAudioDramaScript,
    pronunciationSummary,
    readPronunciations,
    sceneAudioText,
    speakAs,
    type Pronunciation
} from '@/domain/audio';
import { PronunciationList } from '@/views/dashboard/PronunciationList';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LIST: Pronunciation[] = [
    { term: '602', spoken: 'six-oh-two' },
    { term: 'Siobhan', spoken: 'shi-VAWN' },
    { term: 'Reading', spoken: 'Redding' },
    { term: 'st. john', spoken: 'sinjin' }
];

describe('speakAs', () => {
    it('respells whole terms only', () => {
        expect(speakAs('Apartment 602 was empty.', LIST)).toBe('Apartment six-oh-two was empty.');
        expect(speakAs('In 1602, the 602nd man took 6025 steps.', LIST)).toBe(
            'In 1602, the 602nd man took 6025 steps.'
        );
        expect(speakAs('"602," she said. (602) #602-B', LIST)).toBe(
            '"six-oh-two," she said. (six-oh-two) #six-oh-two-B'
        );
        expect(speakAs('Siobhan’s coat. Siobhans everywhere.', LIST)).toBe(
            'shi-VAWN’s coat. Siobhans everywhere.'
        );
    });

    it('treats a capitalised term as a name and a lower-case term as any case', () => {
        expect(speakAs('She was reading on the train to Reading.', LIST)).toBe(
            'She was reading on the train to Redding.'
        );
        expect(speakAs('"READING!" siobhan?', LIST)).toBe('"Redding!" siobhan?');
        expect(speakAs('St. John and ST.  JOHN', LIST)).toBe('sinjin and sinjin');
    });

    it('prefers the longer term and never respells a respelling', () => {
        const list = [
            { term: 'Ann', spoken: 'Anne' },
            { term: 'Ann Lee', spoken: 'Annalee' },
            { term: 'Anne', spoken: 'Annie' }
        ];
        expect(speakAs('Ann Lee met Ann and Anne.', list)).toBe('Annalee met Anne and Annie.');
    });

    it('leaves cues, tags and script speaker labels alone', () => {
        const script = 'Siobhan: [to Siobhan, in 602] Is <emphasis>Siobhan</emphasis> in 602?';
        expect(speakAs(script, LIST, { script: true })).toBe(
            'Siobhan: [to Siobhan, in 602] Is <emphasis>shi-VAWN</emphasis> in six-oh-two?'
        );
        expect(speakAs('**SIOBHAN** (quietly): Siobhan here.', LIST, { script: true })).toBe(
            '**SIOBHAN** (quietly): shi-VAWN here.'
        );
        expect(speakAs('Siobhan: gone.', LIST)).toBe('shi-VAWN: gone.');
    });

    it('ignores rows that cannot be used and strips marks from the spoken form', () => {
        const raw = [
            { term: ' 602 ', spoken: ' six "oh" [two] ' },
            { term: '602', spoken: 'second row loses' },
            { term: 'x', spoken: '' },
            { term: '', spoken: 'y' },
            { term: 'same', spoken: 'same' },
            null,
            'text'
        ];
        expect(readPronunciations(raw)).toEqual([{ term: '602', spoken: 'six oh two' }]);
        expect(readPronunciations(undefined)).toEqual([]);
        expect(speakAs('Room 602.', undefined)).toBe('Room 602.');
        expect(pronunciationSummary(raw)).toBe('602');
        expect(pronunciationSummary([])).toBeUndefined();
    });
});

describe('asWritten', () => {
    it('puts the page’s own term back so a spoken line can be found on it', () => {
        const spoken = speakAs('Siobhan waited outside 602.', LIST);
        expect(asWritten(spoken, LIST)).toBe('Siobhan waited outside 602.');
        expect(asWritten('Nothing to change.', LIST)).toBe('Nothing to change.');
    });
});

describe('sceneAudioText with a pronunciation list', () => {
    const prose = 'Mara Voss stopped outside 602. "Is this 602?" Mara asked.';
    const story = {
        prose: { '0-0': prose },
        cast: [{ name: 'Mara Voss' }],
        pronunciations: [
            { term: '602', spoken: 'six-oh-two' },
            { term: 'Mara', spoken: 'MAH-ra' }
        ]
    };

    it('changes what the voices get and leaves the stored prose as written', () => {
        const text = sceneAudioText({ ...story, writing_mode: 'novel' }, 0, 0);
        expect(text).toBe('MAH-ra Voss stopped outside six-oh-two. "Is this six-oh-two?" MAH-ra asked.');
        expect(story.prose['0-0']).toBe(prose);
        expect(chunkProseForTts(text)[0].text).toContain('six-oh-two');
        expect(sceneAudioText({ ...story, pronunciations: [] }, 0, 0)).toBe(prose);
    });

    it('keeps a Full-Cast Novel’s speakers findable by their cast names', () => {
        const text = sceneAudioText({ ...story, writing_mode: 'full_cast' }, 0, 0);
        expect(text).toContain('Narrator: MAH-ra Voss stopped outside six-oh-two.');
        expect(text).toContain('Mara Voss: Is this six-oh-two?');
    });

    it('keeps an Audio Drama’s speaker labels and cues', () => {
        const script = 'Narrator: Room 602.\n\nMara: [reading the 602 plate] Mara was here.';
        const text = sceneAudioText({ ...story, writing_mode: 'audio_drama' }, 0, 0, script);
        expect(text).toBe(
            'Narrator: Room six-oh-two.\n\nMara: [reading the 602 plate] MAH-ra was here.'
        );
        const speakers = parseAudioDramaScript(text).map((chunk) => chunk.speaker);
        expect(speakers).toContain('Mara');
        expect(speakers).not.toContain('MAH-ra');
    });
});

describe('PronunciationList', () => {
    let container: HTMLDivElement;
    let root: Root;
    let list: Pronunciation[];

    const render = () =>
        act(() =>
            root.render(
                <PronunciationList
                    list={list}
                    onChange={(next) => {
                        list = next;
                    }}
                />
            )
        );
    const type = (input: HTMLInputElement, value: string) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        act(() => {
            setter?.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        render();
    };
    const inputs = () => Array.from(container.querySelectorAll('input'));

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        list = [];
    });
    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it('adds an entry by typing in the blank row and always keeps one blank row', () => {
        render();
        expect(inputs()).toHaveLength(2);
        type(inputs()[0], '602');
        expect(list).toEqual([{ term: '602', spoken: '' }]);
        expect(inputs()).toHaveLength(4);
        type(inputs()[1], 'six-oh-two');
        expect(list).toEqual([{ term: '602', spoken: 'six-oh-two' }]);
        expect(container.querySelectorAll('button')).toHaveLength(1);
    });

    it('removes a row', () => {
        list = [
            { term: '602', spoken: 'six-oh-two' },
            { term: 'Siobhan', spoken: 'shi-vawn' }
        ];
        render();
        const remove = container.querySelector<HTMLButtonElement>('button[aria-label="Remove 602"]');
        act(() => remove?.click());
        expect(list).toEqual([{ term: 'Siobhan', spoken: 'shi-vawn' }]);
    });
});
