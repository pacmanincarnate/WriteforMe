import 'fake-indexeddb/auto';

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    encodeFloat32PcmToWavBlob,
    type AudioStoryLike,
    type MasterVoiceRecordLike
} from '@/domain/audio';
import {
    activateAudioCppWave,
    base64AudioToBlob,
    blobToBase64,
    buildDrama3Payload,
    buildWave2ActivateBody,
    clearKokoroModelCache,
    decodeWavBlobDirect,
    encodeFloat32PcmToMp3Blob,
    enqueueAudioCppTask,
    ensureAudioDramaVoicesRegistered,
    ensureMp3AudioBlob,
    isAudioCppQueueBusy,
    liveAudioCppWaveState,
    resetAudioCppStateForTests,
    toDrama3HttpBody
} from '@/services/audio';

function buildSineWavePcm(durationSec = 0.25, sampleRate = 24000, freqHz = 440): Float32Array {
    const count = Math.round(durationSec * sampleRate);
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        out[i] = 0.25 * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
    }
    return out;
}

describe('services/audio', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        resetAudioCppStateForTests();
    });

    it('round-trips Float32Array PCM through encodeFloat32PcmToWavBlob and decodeWavBlobDirect', async () => {
        const samples = buildSineWavePcm(0.2, 24000, 330);
        const wavBlob = encodeFloat32PcmToWavBlob(samples, 24000);
        expect(wavBlob.type).toBe('audio/wav');
        expect(wavBlob.size).toBeGreaterThan(44);

        const decoded = await decodeWavBlobDirect(wavBlob);
        expect(decoded.sampleRate).toBe(24000);
        expect(decoded.samples.length).toBe(samples.length);
        // 16-bit PCM quantization preserves waveform closely
        let maxDiff = 0;
        for (let i = 0; i < samples.length; i++) {
            const diff = Math.abs(decoded.samples[i] - samples[i]);
            if (diff > maxDiff) maxDiff = diff;
        }
        expect(maxDiff).toBeLessThan(0.001);
    });

    it('round-trips binary payloads through blobToBase64 and base64AudioToBlob', async () => {
        const bytes = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 250, 255]);
        const original = new Blob([bytes], { type: 'audio/wav' });
        const b64 = await blobToBase64(original);
        expect(typeof b64).toBe('string');
        expect(b64.length).toBeGreaterThan(0);

        const restored = base64AudioToBlob(b64, 'audio/mpeg');
        expect(restored.type).toBe('audio/mpeg');
        const restoredBytes = new Uint8Array(await restored.arrayBuffer());
        expect(Array.from(restoredBytes)).toEqual(Array.from(bytes));
    });

    it('encodes Float32 PCM to MP3 and converts WAV blobs via ensureMp3AudioBlob', async () => {
        const samples = buildSineWavePcm(0.35, 22050, 440);
        const mp3Blob = await encodeFloat32PcmToMp3Blob(samples, 22050, 128);
        expect(mp3Blob.type).toBe('audio/mpeg');
        expect(mp3Blob.size).toBeGreaterThan(500);

        const wavBlob = encodeFloat32PcmToWavBlob(samples, 22050);
        const converted = await ensureMp3AudioBlob(wavBlob, 128);
        expect(converted.type).toBe('audio/mpeg');
        expect(converted.size).toBeGreaterThan(500);

        // Already MP3 should pass through unchanged
        const passthrough = await ensureMp3AudioBlob(converted, 128);
        expect(passthrough).toBe(converted);
    });

    it('serializes AudioCPP queue tasks and builds/activates Wave 2 payloads', async () => {
        const body = buildWave2ActivateBody({
            dramaOffloadProfile: 'resident_hybrid',
            dramaCodecBackend: 'cpu',
            dramaContextLength: 99999,
            dramaCpuExpertLayers: 12,
            dramaExpertCacheSize: 64,
            dramaThreads: 8
        });
        expect(body).toEqual({
            offloadProfile: 'resident_hybrid',
            runMode: 'streaming',
            codecBackend: 'cpu',
            contextLength: 32768,
            cpuExpertLayers: 12,
            expertCacheSize: 64,
            threads: 8
        });

        const order: number[] = [];
        expect(isAudioCppQueueBusy()).toBe(false);

        const p1 = enqueueAudioCppTask(async () => {
            expect(isAudioCppQueueBusy()).toBe(true);
            order.push(1);
            await Promise.resolve();
            return 'first';
        });
        const p2 = enqueueAudioCppTask(async () => {
            order.push(2);
            return 'second';
        });

        await expect(Promise.all([p1, p2])).resolves.toEqual(['first', 'second']);
        expect(order).toEqual([1, 2]);
        expect(isAudioCppQueueBusy()).toBe(false);

        const fetchMock = vi.fn(async () =>
            new Response(
                JSON.stringify({ ok: true, activeWave: 2, dramaModelId: 'fish-drama-3' }),
                {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' }
                }
            )
        );
        vi.stubGlobal('fetch', fetchMock);

        const activated = await activateAudioCppWave(
            'http://127.0.0.1:8787',
            2,
            null,
            5000,
            { dramaOffloadProfile: 'auto' }
        );
        expect(activated).toBe(true);
        expect(liveAudioCppWaveState.activeWave).toBe(2);
        expect(liveAudioCppWaveState.wave2Sig).toBeTruthy();
        expect(fetchMock).toHaveBeenCalledTimes(1);

        // Identical Wave 2 settings should hit cached active state without refetching
        const cached = await activateAudioCppWave(
            'http://127.0.0.1:8787',
            2,
            null,
            5000,
            { dramaOffloadProfile: 'auto' }
        );
        expect(cached).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(1);

        resetAudioCppStateForTests();
        expect(liveAudioCppWaveState.activeWave).toBe(0);
        expect(liveAudioCppWaveState.wave2Sig).toBeNull();
    });

    it('builds Drama-3 cloning payloads with speaker anchors and strips metadata in HTTP body', () => {
        const anchors = new Map<string, MasterVoiceRecordLike>([
            [
                'Narrator_master',
                {
                    refPath: 'C:\\voices\\narrator_master.wav',
                    referenceText: 'The rain in Spain stays mainly in the plain.'
                }
            ],
            [
                'Elena_master',
                {
                    refPath: '/voices/elena_master.wav',
                    referenceText: 'We move before dawn.'
                }
            ]
        ]);

        const payload = buildDrama3Payload(
            {
                baseSeed: 100,
                turns: [
                    { speaker: 'Narrator', spokenText: 'Rain tapped the window.' },
                    { speaker: 'Elena', spokenText: 'Time to go.' },
                    { speaker: 'Elena', spokenText: 'Stay quiet.' }
                ]
            },
            anchors,
            { dramaModelId: 'fish-drama-3', dramaAudioTemperature: 0.85 },
            1
        );

        expect(payload.task).toBe('clon');
        expect(payload.all_refs_valid).toBe(true);
        expect(payload.missing_ref_speakers).toEqual([]);
        expect(payload.speaker_slots).toEqual(['Narrator', 'Elena']);
        expect(payload.references_meta).toEqual([
            {
                text: '<|speaker:0|> The rain in Spain stays mainly in the plain.',
                audio_path: 'C:/voices/narrator_master.wav'
            },
            {
                text: '<|speaker:1|> We move before dawn.',
                audio_path: '/voices/elena_master.wav'
            }
        ]);
        expect(payload.input).toContain('<|speaker:0|> Rain tapped the window.');
        expect(payload.input).toContain('<|speaker:1|> Time to go. Stay quiet.');
        expect(payload.seed).toBe(201);

        const httpBody = toDrama3HttpBody(payload);
        expect('speaker_slots' in httpBody).toBe(false);
        expect('references_meta' in httpBody).toBe(false);
        expect('missing_ref_speakers' in httpBody).toBe(false);
        expect('all_refs_valid' in httpBody).toBe(false);
        expect(httpBody.task).toBe('clon');
        expect(httpBody.options.references).toBeTypeOf('string');

        // A script that calls a speaker by a short name still finds the anchor stored under
        // that label, although the anchor names the cast member in full.
        const nickname = buildDrama3Payload(
            {
                turns: [
                    { speaker: 'Narrator', spokenText: 'The door opened.' },
                    { speaker: 'Lena', spokenText: 'You are late.' }
                ]
            },
            new Map<string, Record<string, unknown>>([
                ['Narrator_master', { refPath: 'C:\\voices\\narrator_master.wav', referenceText: 'Rain.' }],
                [
                    'Lena',
                    {
                        speakerKey: 'Elena "Lena" Marsh',
                        refPath: '/voices/elena_master.wav',
                        referenceText: 'We move before dawn.'
                    }
                ]
            ]),
            {}
        );
        expect(nickname.missing_ref_speakers).toEqual([]);
        expect(nickname.all_refs_valid).toBe(true);
        expect(nickname.task).toBe('clon');
        expect(nickname.speaker_slots).toEqual(['Narrator', 'Elena "Lena" Marsh']);

        // Missing reference for multi-speaker should degrade cleanly to tts
        const partialPayload = buildDrama3Payload(
            {
                turns: [
                    { speaker: 'Narrator', spokenText: 'One line.' },
                    { speaker: 'Stranger', spokenText: 'Another line.' }
                ]
            },
            anchors
        );
        expect(partialPayload.all_refs_valid).toBe(false);
        expect(partialPayload.missing_ref_speakers).toEqual(['Stranger']);
        expect(partialPayload.task).toBe('tts');

        // Pins Narrator to <|speaker:0|> even when another character speaks first,
        // keeps character-only chunks dense at 0, deduplicates aliases, skips empty turns,
        // and defaults to developer-recommended temperature 1.0, top_p 0.9, top_k 30.
        const aliasAnchors = new Map<string, MasterVoiceRecordLike>([
            [
                'Narrator_master',
                {
                    speakerKey: 'Narrator',
                    refPath: 'C:\\voices\\narrator_master.wav',
                    referenceText: 'The rain in Spain stays mainly in the plain.'
                }
            ],
            [
                'Oskar Crump_master',
                {
                    speakerKey: 'Oskar Crump',
                    refPath: 'C:/voices/oskar_master.wav',
                    referenceText: 'I manage the dockyard ledgers before sunrise every morning.'
                }
            ],
            [
                'Crump_master',
                {
                    speakerKey: 'Oskar Crump',
                    refPath: 'C:/voices/oskar_master.wav',
                    referenceText: 'I manage the dockyard ledgers before sunrise every morning.'
                }
            ]
        ]);
        const pinnedPayload = buildDrama3Payload(
            {
                baseSeed: 50,
                turns: [
                    { speaker: 'EmptyGhost', spokenText: '   ' },
                    { speaker: 'Oskar Crump', spokenText: 'Sign the manifest.' },
                    { speaker: 'Narrator', spokenText: 'Thunder rolled across the pier.' },
                    { speaker: 'Crump', spokenText: 'Now.' }
                ]
            },
            aliasAnchors
        );
        expect(pinnedPayload.speaker_slots).toEqual(['Narrator', 'Oskar Crump']);
        expect(pinnedPayload.references_meta).toHaveLength(2);
        expect(pinnedPayload.input).toContain('<|speaker:1|> Sign the manifest.');
        expect(pinnedPayload.input).toContain('<|speaker:0|> Thunder rolled across the pier.');
        expect(pinnedPayload.input).toContain('<|speaker:1|> Now.');
        expect(pinnedPayload.temperature).toBe(1.0);
        expect(pinnedPayload.top_p).toBe(0.9);
        expect(pinnedPayload.top_k).toBe(30);

        const charOnlyPayload = buildDrama3Payload(
            {
                turns: [
                    { speaker: 'Oskar Crump', spokenText: 'Check the locks.' },
                    { speaker: 'Elena', spokenText: 'Already bolted.' }
                ]
            },
            new Map([...aliasAnchors, ...anchors])
        );
        expect(charOnlyPayload.speaker_slots).toEqual(['Oskar Crump', 'Elena']);
        expect(charOnlyPayload.input).toContain('<|speaker:0|> Check the locks.');
        expect(charOnlyPayload.input).toContain('<|speaker:1|> Already bolted.');
    });

    it('registers missing Narrator/unlisted speakers non-destructively while preserving user-edited cadence', () => {
        const baseStory: AudioStoryLike = {
            id: 'story-audio-1',
            title: 'Glass Harbor',
            genre: 'Noir Mystery',
            tone: 'Moody',
            cast: [
                {
                    id: 'c-hero',
                    name: 'Mara',
                    role: 'Protagonist',
                    vocal_cadence: 'Custom user voice cadence, low raspy alto, deliberate.',
                    user_edited_cadence: true
                }
            ]
        };

        const updated = ensureAudioDramaVoicesRegistered(
            [
                { speaker: 'Narrator', spokenText: 'Fog rolled off the pier.' },
                { speaker: 'Mara', spokenText: 'Watch the waterline.' },
                { speaker: 'Detective Vance', spokenText: 'No one leaves tonight.', emotion: 'grim' }
            ],
            baseStory
        );

        expect(updated.narrator_vocal_cadence).toBeTruthy();
        expect(typeof updated.narrator_voice_seed).toBe('number');
        expect(updated.cast?.length).toBe(2);
        const mara = updated.cast?.find((c) => c.name === 'Mara');
        expect(mara?.vocal_cadence).toBe('Custom user voice cadence, low raspy alto, deliberate.');
        const vance = updated.cast?.find((c) => c.name === 'Detective Vance');
        expect(vance).toBeTruthy();
        expect(typeof (vance as Record<string, unknown> | undefined)?.vocal_cadence).toBe('string');

        // Auto-heals contradictory non-user-edited cadence and upgrades stale unedited reference_text
        const contradictionStory: AudioStoryLike = {
            id: 'story-audio-heal',
            title: 'Harbor Night',
            cast: [
                {
                    id: 'c-marisol',
                    name: 'Marisol',
                    gender: 'female',
                    age: '27',
                    vocal_cadence: 'A young adult female voice, late twenties, deep baritone.',
                    reference_text:
                        'Marisol adjusts her scarf and eyes the interviewer from across the noisy cafe table.',
                    details: {
                        deep_profile:
                            'Marisol adjusts her scarf and eyes the interviewer. "I still remember how the brass clock sounded at midnight when every trawler left the cove without turning on a single lantern." "Nobody in Harbor Town trusted a calm sea before dawn, and we always kept extra oars beneath the cedar floorboards in case the foghorn failed."'
                    }
                }
            ]
        };
        const healed = ensureAudioDramaVoicesRegistered(
            [{ speaker: 'Marisol', spokenText: 'We leave at high tide.' }],
            contradictionStory
        );
        const healedMarisol = healed.cast?.find((c) => c.name === 'Marisol');
        expect(healedMarisol?.vocal_cadence).not.toMatch(/\bbaritone\b/i);
        expect(healedMarisol?.reference_text).toContain('I still remember how the brass clock sounded');
        expect(healedMarisol?.reference_text).not.toContain('adjusts her scarf');
    });

    it('clears Kokoro/ONNX caches from CacheStorage while keeping unrelated caches', async () => {
        const deletedKeys: string[] = [];
        const mockCaches = {
            keys: vi.fn(async () => [
                'transformers-cache',
                'kokoro-v1',
                'onnx-wasm',
                'huggingface-hub',
                'app-static-v1'
            ]),
            delete: vi.fn(async (name: string) => {
                deletedKeys.push(name);
                return true;
            })
        };
        vi.stubGlobal('caches', mockCaches);

        const count = await clearKokoroModelCache();
        expect(count).toBe(4);
        expect(deletedKeys).toEqual([
            'transformers-cache',
            'kokoro-v1',
            'onnx-wasm',
            'huggingface-hub'
        ]);
    });

});
