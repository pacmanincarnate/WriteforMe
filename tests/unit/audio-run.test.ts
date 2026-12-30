import { describe, expect, it } from 'vitest';
import { askAboutAudioRun } from '@/domain/audio';

const ask = (facts: Partial<Parameters<typeof askAboutAudioRun>[0]>) =>
    askAboutAudioRun({ scenes: 12, replaced: 0, words: 18_000, voices: 'Kokoro TTS', ...facts });

describe('askAboutAudioRun', () => {
    it('says how much there is to record, how long that is, and with which voices', () => {
        expect(ask({})).toEqual({
            title: 'Record 12 scenes?',
            message: 'About 2 hours of audio.\n\nVoices: Kokoro TTS',
            confirmLabel: 'Start recording'
        });
        expect(ask({ scenes: 1 }).title).toBe('Record 1 scene?');
    });

    it.each([
        [100, '1 minute'],
        [900, '6 minutes'],
        [3_900, '25 minutes'],
        [8_400, '1 hour'],
        [24_000, '2.5 hours']
    ])('rounds %i words to %s', (words, time) => {
        expect(ask({ words }).message).toContain(`About ${time} of audio.`);
    });

    it('says when recordings are replaced', () => {
        expect(ask({ replaced: 3 }).message).toContain(
            'of audio. Replaces 3 recordings that are out of date.'
        );
        expect(ask({ replaced: 1 }).message).toContain('Replaces 1 recording that is out of date.');
    });
});
