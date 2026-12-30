/**
 * @module domain/audio/audioRun
 * What the author is asked before Audio Autopilot starts: how many scenes it records, how long that
 * is to listen to and which voices speak. Pure.
 */

export interface AudioRunFacts {
    /** Written scenes without audio that still matches their text. */
    scenes: number;
    /** How many of those have a recording that is out of date, which is replaced. */
    replaced: number;
    /** Words in all of them. */
    words: number;
    voices: string;
}

/** A calm reading pace; the voices differ, so the figure is only given roughly. */
const SPOKEN_WORDS_PER_MINUTE = 150;

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

function listeningTime(words: number): string {
    const minutes = words / SPOKEN_WORDS_PER_MINUTE;
    if (minutes < 10) return count(Math.max(1, Math.round(minutes)), 'minute');
    if (minutes < 55) return `${Math.round(minutes / 5) * 5} minutes`;
    const hours = Math.round(minutes / 30) / 2;
    return count(Math.max(1, hours), 'hour');
}

export function askAboutAudioRun({ scenes, replaced, words, voices }: AudioRunFacts) {
    const older =
        replaced === 0
            ? ''
            : ` Replaces ${count(replaced, 'recording')} that ${replaced === 1 ? 'is' : 'are'} out of date.`;
    return {
        title: `Record ${count(scenes, 'scene')}?`,
        message: `About ${listeningTime(words)} of audio.${older}\n\nVoices: ${voices}`,
        confirmLabel: 'Start recording'
    };
}
