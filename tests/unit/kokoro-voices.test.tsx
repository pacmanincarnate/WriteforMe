import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
    castVoices,
    castWithKokoroVoices,
    kokoroVoiceOf,
    kokoroVoicesThatFit,
    type AudioStoryLike,
    type VoiceCastMember
} from '@/domain/audio';
import { useKokoroCast } from '@/hooks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const person = (name: string, vocal_cadence: string, more: Partial<VoiceCastMember> = {}): VoiceCastMember => ({
    id: name.toLowerCase(),
    name,
    vocal_cadence,
    ...more
});
const storyOf = (...cast: VoiceCastMember[]) => ({ id: 'harbour', cast }) as unknown as AudioStoryLike;
const voicesOf = (cast: VoiceCastMember[] | null) => (cast || []).map((member) => member.kokoro_voice);

const men = [
    person('Tom', 'A steady adult male voice.'),
    person('Ned', 'A steady adult male voice.'),
    person('Abel', 'A deep adult male voice.')
];

describe('the Kokoro voice of a character', () => {
    it('fits how they sound', () => {
        expect(kokoroVoicesThatFit('A deep adult male voice.', 'Abel')[0]).toBe('am_onyx');
        expect(kokoroVoicesThatFit('A whispering adult female voice, hushed.', 'Clara')[0]).toBe('af_nicole');
        expect(kokoroVoicesThatFit('An adult male voice, British.', 'Ned').every((id) => id.startsWith('bm_'))).toBe(true);
        // Whom they are speaking of does not make them a woman.
        expect(kokoroVoicesThatFit('A male voice, gentle with his mother.', 'Ned')[0]).toBe('am_michael');
    });

    it('is not that of anyone else in the cast, or of the narrator, while there are others', () => {
        const eight = Array.from({ length: 8 }, (_, i) => person(`Man ${i}`, 'A steady adult male voice.'));
        const voices = voicesOf(castWithKokoroVoices(storyOf(...eight), false));
        expect(new Set(voices).size).toBe(8);
        expect(voices).not.toContain('bm_george');
        const nine = voicesOf(castWithKokoroVoices(storyOf(...eight, person('Late', 'A male voice.')), false));
        expect(nine.at(-1)).toBeTruthy();
    });

    it('stays theirs when others come and go', () => {
        const cast = castWithKokoroVoices(storyOf(...men), false)!;
        expect(castWithKokoroVoices(storyOf(...cast), false)).toBeNull();
        expect(castWithKokoroVoices(storyOf(cast[1], cast[2]), true)).toBeNull();
        const joined = castWithKokoroVoices(storyOf(person('New', 'A male voice.'), ...cast), true)!;
        expect(joined.slice(1)).toEqual(cast);
        expect(voicesOf(cast)).not.toContain(joined[0].kokoro_voice);
    });

    it('stays the old one in a story recorded before voices were kept', () => {
        expect(voicesOf(castWithKokoroVoices(storyOf(...men), true))).toEqual(['am_adam', 'am_adam', 'am_adam']);
    });

    it('changes when it is of another sex by now', () => {
        const story = storyOf(person('Sam', 'An adult female voice.', { kokoro_voice: 'am_puck' }));
        expect(voicesOf(castWithKokoroVoices(story, true))).toEqual(['af_heart']);
        expect(kokoroVoiceOf('Sam', story)).toMatch(/^af_/);
    });

    it('is the one shown and the one that reads', () => {
        const story = storyOf(person('Tom', 'A steady adult male voice.', { kokoro_voice: 'am_eric' }));
        expect(kokoroVoiceOf('TOM', story)).toBe('am_eric');
        expect(kokoroVoiceOf('Narrator', story)).toBe('bm_george');
        expect(castVoices(story).map((voice) => voice.kokoroVoice)).toEqual(['George', 'Eric']);
    });
});

describe('useKokoroCast', () => {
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

    it('waits until the recordings of the open story are listed, then writes once', () => {
        const written = vi.fn();
        let story: AudioStoryLike | null = null;
        function Probe({ listed }: { listed: string }): null {
            const [open, setOpen] = useState<AudioStoryLike | null>(storyOf(...men));
            story = open;
            useKokoroCast({
                story: open,
                setStory: (next) => {
                    written();
                    setOpen(next);
                },
                listedStoryId: listed,
                hasRecordings: false
            });
            return null;
        }
        act(() => root.render(<Probe listed="another" />));
        expect(written).not.toHaveBeenCalled();
        act(() => root.render(<Probe listed="harbour" />));
        expect(written).toHaveBeenCalledTimes(1);
        expect(new Set(voicesOf(story!.cast as VoiceCastMember[])).size).toBe(3);
    });
});
