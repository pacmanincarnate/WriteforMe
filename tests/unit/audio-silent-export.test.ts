import { afterEach, describe, expect, it, vi } from 'vitest';
import { computePeakDb, generatePinkNoiseRoomTone, hasAudibleSpeech } from '@/domain/audio';
import {
    removeSilentSequenceAudio,
    SilentAudioError,
    stitchAudioBlobsToMp3,
    storedAudioHasVoice
} from '@/services/audio';

const RATE = 24000;

/** One second of a voiced tone over the room tone bed, as a mastered scene would hold. */
function voicedClip(): Float32Array {
    const out = generatePinkNoiseRoomTone(RATE, -58);
    for (let i = 0; i < out.length; i++) {
        out[i] += 0.25 * Math.sin((2 * Math.PI * 220 * i) / RATE);
    }
    return out;
}

/** What a scene mastered from failed synthesis holds: the room tone bed and nothing else. */
function roomToneOnlyClip(): Float32Array {
    return generatePinkNoiseRoomTone(RATE, -58);
}

function clipBlob(samples: Float32Array): Blob {
    return new Blob([samples.buffer as ArrayBuffer], { type: 'audio/test-pcm' });
}

/** Stands in for the browser decoder: the test blobs are raw Float32 PCM. */
function stubDecoder(): void {
    vi.stubGlobal(
        'AudioContext',
        class FakeAudioContext {
            decodeAudioData = async (buf: ArrayBuffer) => {
                const samples = new Float32Array(buf);
                return {
                    sampleRate: RATE,
                    numberOfChannels: 1,
                    length: samples.length,
                    duration: samples.length / RATE,
                    getChannelData: () => samples
                };
            };
            close = async () => {};
        }
    );
}

describe('silent audio export', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('tells room tone apart from a voice', () => {
        expect(hasAudibleSpeech(roomToneOnlyClip())).toBe(false);
        expect(hasAudibleSpeech(new Float32Array(RATE))).toBe(false);
        expect(hasAudibleSpeech(null)).toBe(false);
        expect(hasAudibleSpeech(voicedClip())).toBe(true);
        expect(computePeakDb(new Float32Array([0, 0.5, -1]))).toBeCloseTo(0, 5);
        expect(computePeakDb([])).toBe(-100);
    });

    it('refuses to export a novel whose scenes hold only room tone', async () => {
        stubDecoder();
        const items = [
            { blob: clipBlob(roomToneOnlyClip()), label: 'Scene 1.1' },
            { blob: clipBlob(roomToneOnlyClip()), label: 'Scene 1.2' }
        ];

        const failure = await stitchAudioBlobsToMp3(items).catch((err: unknown) => err);

        expect(failure).toBeInstanceOf(SilentAudioError);
        expect((failure as SilentAudioError).silentLabels).toEqual(['Scene 1.1', 'Scene 1.2']);
        expect((failure as SilentAudioError).message).toContain('2 of 2');
    });

    it('names the silent scene when the others are fine', async () => {
        stubDecoder();
        const items = [
            { blob: clipBlob(voicedClip()), label: 'Scene 1.1' },
            { blob: clipBlob(roomToneOnlyClip()), label: 'Scene 1.2' },
            { blob: clipBlob(voicedClip()), label: 'Scene 1.3' }
        ];

        const failure = await stitchAudioBlobsToMp3(items).catch((err: unknown) => err);

        expect(failure).toBeInstanceOf(SilentAudioError);
        expect((failure as SilentAudioError).silentLabels).toEqual(['Scene 1.2']);
    });

    it('still stitches voiced scenes into an MP3', async () => {
        stubDecoder();
        const items = [
            { blob: clipBlob(voicedClip()), label: 'Scene 1.1' },
            { blob: clipBlob(voicedClip()), label: 'Scene 1.2' }
        ];

        const mp3 = await stitchAudioBlobsToMp3(items, { defaultPauseMs: 100, endPaddingMs: 0 });

        expect(mp3.type).toBe('audio/mpeg');
        expect(mp3.size).toBeGreaterThan(1000);
    });

    it('hears a voice that starts after a long quiet opening', async () => {
        stubDecoder();
        // Longer than the sampled opening, with the voice only at the very end.
        const samples = new Float32Array(300_000);
        samples.set(voicedClip().subarray(0, 1000), samples.length - 1000);

        expect(await storedAudioHasVoice(clipBlob(samples))).toBe(true);
        expect(await storedAudioHasVoice(clipBlob(roomToneOnlyClip()))).toBe(false);
        expect(await storedAudioHasVoice(null)).toBe(false);
    });

    it('removes voiceless sequence audio and keeps the rest', async () => {
        stubDecoder();
        const deleted: number[] = [];
        const store = {
            getAllStorySequenceAudioRecords: async () => [
                { seqIdx: 0, blob: clipBlob(voicedClip()) },
                { seqIdx: 1, blob: clipBlob(roomToneOnlyClip()) },
                { seqIdx: 2, blob: new Blob([new Uint8Array(7)]) }
            ],
            deleteSequenceAudio: async (_storyId: string, seqIdx: number) => {
                deleted.push(seqIdx);
            }
        };

        expect(await removeSilentSequenceAudio(store, 'story-1')).toEqual([1]);
        expect(deleted).toEqual([1]);
        expect(await removeSilentSequenceAudio(store, '')).toEqual([]);
    });
});
