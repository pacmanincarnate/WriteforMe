import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    computeRmsDb,
    decodeWavToMono,
    fitMusicToLength,
    mixMusicBed,
    musicClipSeconds,
    musicCueForScene,
    speechPresence,
    type AudioStoryLike,
    type MusicCue
} from '@/domain/audio';
import {
    buildMusicRequest,
    clearMusicClipCache,
    createMusicRenderer,
    planExportMusic,
    readMusicResponse,
    resetAudioCppStateForTests,
    stitchAudioBlobsToMp3,
    stitchExportMp3
} from '@/services/audio';

const RATE = 24000;

const STORY = {
    id: 'story-1',
    genre: 'Gothic mystery',
    tone: 'Brooding, restrained',
    sequences: [{ title: 'The Ferry Office', summary: 'Mara looks for the second ledger.' }],
    scenes: {
        '0': [
            {
                title: 'Two sets of books',
                location: 'A ferry office at night',
                scene_type: 'Confrontation',
                value_shift: { start_state: 'trust', end_state: 'suspicion' },
                synopsis: 'Mara accuses Tomas of hiding a ledger.'
            },
            { title: 'The quay', synopsis: 'She walks home along the water.' }
        ]
    }
} as unknown as AudioStoryLike;

function tone(seconds: number, hz: number, amp: number): Float32Array {
    const out = new Float32Array(Math.round(seconds * RATE));
    for (let i = 0; i < out.length; i++) out[i] = amp * Math.sin((2 * Math.PI * hz * i) / RATE);
    return out;
}

/** Silence, then a spoken stretch, then silence: one second each. */
function voiceWithGaps(): Float32Array {
    const out = new Float32Array(RATE * 3);
    out.set(tone(1, 220, 0.25), RATE);
    return out;
}

function wavBytes(samples: Float32Array, sampleRate: number, channels = 1): Uint8Array {
    const bytes = new Uint8Array(44 + samples.length * 2);
    const view = new DataView(bytes.buffer);
    const put = (at: number, text: string) => [...text].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
    put(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    put(8, 'WAVE');
    put(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    put(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.round(s * 0x7fff), true));
    return bytes;
}

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));

describe('musicCueForScene', () => {
    it('describes the scene from its outline and asks for no vocals', () => {
        const cue = musicCueForScene(STORY, 0, 0)!;
        expect(cue.prompt).toContain('no vocals');
        expect(cue.prompt).toContain('Genre: Gothic mystery.');
        expect(cue.prompt).toContain('Mood: Brooding, restrained.');
        expect(cue.prompt).toContain('Place: A ferry office at night.');
        expect(cue.prompt).toContain('from trust to suspicion');
        expect(cue.prompt).toContain('Mara accuses Tomas');
    });

    it('gives the same scene the same music and another scene different music', () => {
        const again = musicCueForScene(STORY, 0, 0)!;
        const first = musicCueForScene(STORY, 0, 0)!;
        const second = musicCueForScene(STORY, 0, 1)!;
        expect(again).toEqual(first);
        expect(second.key).not.toBe(first.key);
        expect(second.seed).not.toBe(first.seed);
    });

    it('falls back to the sequence for a whole-sequence clip, and to nothing for an empty story', () => {
        expect(musicCueForScene(STORY, 0)!.prompt).toContain('Mara looks for the second ledger');
        expect(musicCueForScene({ id: 'x' }, 0, 0)).toBeNull();
        expect(musicCueForScene(null, 0, 0)).toBeNull();
    });
});

describe('laying music under a voice', () => {
    it('asks for a clip between 20 seconds and 4 minutes', () => {
        expect(musicClipSeconds(5)).toBe(20);
        expect(musicClipSeconds(47.4)).toBe(47);
        expect(musicClipSeconds(600)).toBe(240);
        expect(musicClipSeconds(Number.NaN)).toBe(20);
    });

    it('loops a short clip to the full length without a gap or a jump in level', () => {
        const clip = tone(1, 330, 0.5);
        const fitted = fitMusicToLength(clip, RATE * 5, RATE, 0.2);
        expect(fitted).toHaveLength(RATE * 5);
        for (let second = 0; second < 5; second++) {
            const slice = fitted.subarray(second * RATE, (second + 1) * RATE);
            expect(computeRmsDb(slice)).toBeGreaterThan(-12);
            expect(computeRmsDb(slice)).toBeLessThan(-6);
        }
        expect(fitMusicToLength(clip, 100, RATE)).toHaveLength(100);
    });

    it('marks where someone is speaking', () => {
        const presence = speechPresence(voiceWithGaps(), RATE);
        expect(presence[Math.floor(RATE * 0.3)]).toBeLessThan(0.05);
        expect(presence[Math.floor(RATE * 1.5)]).toBeGreaterThan(0.95);
        // Still coming back up a moment after the line ends, not snapping.
        expect(presence[Math.floor(RATE * 2.2)]).toBeGreaterThan(0.2);
    });

    it('keeps the voice untouched, lowers the music under it and fades both ends', () => {
        const voice = voiceWithGaps();
        const music = tone(3, 440, 0.4);
        const mixed = mixMusicBed(voice, music, RATE, { musicDb: -30, duckDb: 8, fadeInSec: 0.2, fadeOutSec: 0.2 });
        expect(mixed).toHaveLength(voice.length);
        expect(voice[RATE + 10]).toBeCloseTo(0.25 * Math.sin((2 * Math.PI * 220 * 10) / RATE), 5);

        const bed = mixed.map((sample, i) => sample - voice[i]);
        const inGap = computeRmsDb(bed.subarray(Math.floor(RATE * 0.4), Math.floor(RATE * 0.7)));
        const underVoice = computeRmsDb(bed.subarray(Math.floor(RATE * 1.4), Math.floor(RATE * 1.9)));
        expect(inGap).toBeGreaterThan(-31);
        expect(inGap).toBeLessThan(-29);
        expect(underVoice).toBeGreaterThan(-39);
        expect(underVoice).toBeLessThan(-37);
        expect(Math.abs(bed[0])).toBe(0);
        expect(Math.abs(bed[bed.length - 1])).toBe(0);
    });

    it('returns the voice as it was when the music is silent', () => {
        const voice = voiceWithGaps();
        expect(Array.from(mixMusicBed(voice, new Float32Array(RATE), RATE))).toEqual(Array.from(voice));
    });
});

describe('decodeWavToMono', () => {
    it('reads 16-bit PCM and folds stereo to mono', () => {
        const mono = decodeWavToMono(wavBytes(new Float32Array([0, 0.5, -0.5, 0.25]), 48000))!;
        expect(mono.sampleRate).toBe(48000);
        expect(mono.samples[1]).toBeCloseTo(0.5, 3);
        const stereo = decodeWavToMono(wavBytes(new Float32Array([0.5, -0.5, 0.25, 0.75]), 44100, 2))!;
        expect(stereo.samples).toHaveLength(2);
        expect(stereo.samples[0]).toBeCloseTo(0, 3);
        expect(stereo.samples[1]).toBeCloseTo(0.5, 3);
    });

    it('rejects what is not a WAV', () => {
        expect(decodeWavToMono(new Uint8Array(100))).toBeNull();
        expect(decodeWavToMono(new Uint8Array(3))).toBeNull();
    });
});

describe('the music model', () => {
    const cue: MusicCue = { prompt: 'slow strings', seed: 7, key: 'k-7' };
    const settings = { studioBridgeUrl: 'http://bridge.test/', backgroundMusic: true };

    afterEach(() => {
        vi.unstubAllGlobals();
        clearMusicClipCache();
        resetAudioCppStateForTests();
    });

    function stubBridge(run: () => Response): { calls: Array<{ url: string; body: unknown }> } {
        const calls: Array<{ url: string; body: unknown }> = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (url: string, init?: RequestInit) => {
                calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
                if (String(url).includes('/wave/')) return new Response('{}', { status: 200 });
                return run();
            })
        );
        return { calls };
    }

    const okAnswer = () =>
        new Response(JSON.stringify({ result: { audio: toBase64(wavBytes(tone(0.5, 440, 0.3), RATE)) } }), {
            status: 200
        });

    it('asks for an instrumental clip of the scene length with the scene seed', () => {
        expect(buildMusicRequest('ace-step', cue, 45)).toEqual({
            model: 'ace-step',
            request: {
                text: 'slow strings',
                lyrics: '[Instrumental]',
                options: { route: 'text2music', duration_sec: 45, seed: 7 }
            }
        });
    });

    it('reads the clip from either shape of answer', () => {
        const audio = toBase64(wavBytes(tone(0.1, 440, 0.3), RATE));
        expect(readMusicResponse({ result: { audio } })?.sampleRate).toBe(RATE);
        expect(readMusicResponse({ audio: `data:audio/wav;base64,${audio}` })?.samples.length).toBe(2400);
        expect(readMusicResponse({ result: {} })).toBeNull();
        expect(readMusicResponse({ audio: 'not base64 !!' })).toBeNull();
    });

    it('starts the music wave, renders once and keeps the clip for the next export', async () => {
        const { calls } = stubBridge(okAnswer);
        const render = createMusicRenderer({ settings });

        const clip = await render(cue, 45);
        expect(clip?.samples.length).toBe(RATE / 2);
        expect(calls.map((c) => c.url)).toEqual(['http://bridge.test/wave/4/activate', 'http://bridge.test/v1/tasks/run']);
        expect((calls[1].body as { request: { options: { duration_sec: number } } }).request.options.duration_sec).toBe(45);

        expect(await createMusicRenderer({ settings })(cue, 45)).toBe(clip);
        expect(calls).toHaveLength(2);
    });

    it('says why once and carries on without music when the model fails', async () => {
        stubBridge(() => new Response('model not found', { status: 404 }));
        const reasons: string[] = [];
        const render = createMusicRenderer({ settings, onUnavailable: (r) => reasons.push(r) });

        expect(await render(cue, 30)).toBeNull();
        expect(await render({ ...cue, key: 'other' }, 30)).toBeNull();
        expect(reasons).toEqual(['The music model answered 404: model not found.']);
    });

    it('points at the download when the music wave will not start', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
        const reasons: string[] = [];
        expect(await createMusicRenderer({ settings, onUnavailable: (r) => reasons.push(r) })(cue, 30)).toBeNull();
        expect(reasons[0]).toContain('Download Audio Models.bat');
    });
});

describe('exporting with music', () => {
    const voiced = (): Blob => new Blob([tone(1, 220, 0.25).buffer as ArrayBuffer], { type: 'audio/test-pcm' });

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

    afterEach(() => {
        vi.unstubAllGlobals();
        clearMusicClipCache();
        resetAudioCppStateForTests();
    });

    it('leaves the clips alone when background music is off', () => {
        const items = [{ blob: voiced(), label: 'Scene 1.1', seqIdx: 0, sceneIdx: 0 }];
        const plan = planExportMusic(STORY, items, { settings: { backgroundMusic: false } });
        expect(plan.music).toBeNull();
        expect(plan.items).toBe(items);
    });

    it('gives each clip its scene cue and the volume from settings', () => {
        const items = [
            { blob: voiced(), label: 'Scene 1.1', seqIdx: 0, sceneIdx: 0 },
            { blob: voiced(), label: 'Sequence 1', seqIdx: 0 }
        ];
        const plan = planExportMusic(STORY, items, { settings: { backgroundMusic: true, musicVolumeDb: -24 } });
        expect(plan.music?.musicDb).toBe(-24);
        expect(plan.items[0].musicCue?.prompt).toContain('A ferry office at night');
        expect(plan.items[1].musicCue?.prompt).toContain('Mara looks for the second ledger');
    });

    it('asks for music once per clip, sized to the clip, and encodes even a single clip', async () => {
        stubDecoder();
        const asked: Array<{ key: string; seconds: number }> = [];
        const render = vi.fn(async (cue: MusicCue, seconds: number) => {
            asked.push({ key: cue.key, seconds });
            return { samples: tone(0.5, 440, 0.3), sampleRate: 48000 };
        });
        const cue = musicCueForScene(STORY, 0, 0)!;

        const mp3 = await stitchAudioBlobsToMp3([{ blob: voiced(), label: 'Scene 1.1', musicCue: cue }], {
            endPaddingMs: 0,
            music: { render }
        });

        expect(mp3.type).toBe('audio/mpeg');
        expect(mp3.size).toBeGreaterThan(1000);
        expect(asked).toEqual([{ key: cue.key, seconds: 1 }]);
    });

    it('still exports when the music model is not there', async () => {
        stubDecoder();
        vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
        const reasons: string[] = [];
        const items = [
            { blob: voiced(), label: 'Scene 1.1', seqIdx: 0, sceneIdx: 0 },
            { blob: voiced(), label: 'Scene 1.2', seqIdx: 0, sceneIdx: 1 }
        ];

        const mp3 = await stitchExportMp3(STORY, items, {
            settings: { backgroundMusic: true, studioBridgeUrl: 'http://bridge.test' },
            onUnavailable: (r) => reasons.push(r)
        });

        expect(mp3.size).toBeGreaterThan(1000);
        expect(reasons).toHaveLength(1);
    });
});

describe('the Settings switch', () => {
    it('shows only the volume when on, as a percentage, and saves both', async () => {
        const React = await import('react');
        const { createRoot } = await import('react-dom/client');
        const { act } = await import('react');
        const { SettingsBackgroundMusic, musicVolumePercent } = await import('@/views/settings/SettingsBackgroundMusic');
        const { DEFAULT_AUDIO_DRAMA_SETTINGS } = await import('@/config');
        expect([musicVolumePercent(-42), musicVolumePercent(-30), musicVolumePercent(-18)]).toEqual([0, 50, 100]);

        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        const host = document.createElement('div');
        document.body.appendChild(host);
        const root = createRoot(host);
        const saved: Array<[string, unknown]> = [];
        const draw = (backgroundMusic: boolean) =>
            act(() => {
                root.render(
                    React.createElement(SettingsBackgroundMusic, {
                        audioDramaSettings: { ...DEFAULT_AUDIO_DRAMA_SETTINGS, backgroundMusic },
                        updateAudioDramaSetting: (key, value) => {
                            saved.push([String(key), value]);
                        }
                    })
                );
            });

        await draw(false);
        expect(host.querySelector('input[type="range"]')).toBeNull();
        await act(async () => {
            (host.querySelector('[role="switch"]') as HTMLButtonElement).click();
        });
        expect(saved).toEqual([['backgroundMusic', true]]);

        await draw(true);
        const slider = host.querySelector('input[type="range"]') as HTMLInputElement;
        expect(slider.getAttribute('aria-label')).toBe('Background music volume');
        expect(host.textContent).toContain('50%');

        await act(async () => root.unmount());
        host.remove();
    });
});
