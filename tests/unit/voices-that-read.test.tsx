import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUDIO_DRAMA_SETTINGS, STORAGE_KEYS } from '@/config';
import {
    askAudioCpp,
    audioStudioUrl,
    isOutOfReach,
    tierOnThisDevice,
    tierWithAudioCpp,
    useVoiceManagement,
    useVoiceTrials,
    type AudioStoryRecord,
    type UseVoiceTrialsResult
} from '@/hooks';
import { createResolveLiveTtsTier } from '@/hooks/ttsTierResolution';
import { synthesizeAudioDramaChunk } from '@/services/audio';

vi.mock('@/services/audio', async (original) => ({
    ...(await original<typeof import('@/services/audio')>()),
    synthesizeAudioDramaChunk: vi.fn(async () => 'blob:voice')
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
const ref = <T,>(current: T) => ({ current });
const bridge = (waves: number[]) =>
    vi.fn(async () => new Response(JSON.stringify({ available_waves: waves })));

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
});

describe('which voices read', () => {
    const running = (...models: number[]) => ({ isRunning: true, models });

    it.each([
        [0, { isRunning: false, models: null }, 0],
        [1, { isRunning: false, models: null }, 1],
        [4, { isRunning: false, models: null }, 1],
        [4, running(1, 2), 4],
        [3, running(1, 2), 3],
        [4, running(1), 2],
        [4, running(3), 1],
        [2, running(2), 1],
        [4, { isRunning: true, models: null }, 4]
    ])('are, with %i chosen and %j there, those of tier %i', (chosen, health, reads) => {
        expect(tierWithAudioCpp(chosen, health)).toBe(reads);
    });

    it('takes an address the way it was typed', () => {
        expect(audioStudioUrl(' 10.0.0.5:5020/ ')).toBe('http://10.0.0.5:5020');
        expect(audioStudioUrl('')).toBe(DEFAULT_AUDIO_DRAMA_SETTINGS.studioBridgeUrl);
    });

    it('does not look for a program on the phone itself, and does not start Kokoro there unasked', async () => {
        vi.stubGlobal('fetch', bridge([1, 2]));
        vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
        expect(isOutOfReach('http://127.0.0.1:5020')).toBe(true);
        expect((await askAudioCpp('http://127.0.0.1:5020', 100)).isRunning).toBe(false);
        expect(fetch).not.toHaveBeenCalled();
        expect((await askAudioCpp('http://192.168.1.4:5020', 100)).isRunning).toBe(true);
        expect(tierOnThisDevice(1)).toBe(0);
        localStorage.setItem(STORAGE_KEYS.kokoroOptIn, 'true');
        expect([tierOnThisDevice(1), tierOnThisDevice(4)]).toEqual([1, 4]);
    });

    it('stays with the fallback for the session, and asks Audio.cpp once in a while', async () => {
        const fetcher = bridge([1]);
        vi.stubGlobal('fetch', fetcher);
        const cap = ref<number | null>(null);
        const resolve = createResolveLiveTtsTier({
            audioDramaSettingsRef: ref(DEFAULT_AUDIO_DRAMA_SETTINGS),
            sessionTtsTierCapRef: cap,
            ttsProbeCacheRef: ref(null)
        });
        const breeze = { tier: 2, backend: 'breeze', engineLabel: 'Breeze 2', demotedFrom: 4 };
        expect(await resolve()).toEqual(breeze);
        expect(await resolve()).toEqual(breeze);
        expect(cap.current).toBe(2);
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(await resolve(1)).toMatchObject({ tier: 1, demotedFrom: null });
    });
});

describe('trying voices', () => {
    it('goes back through the ones before, the last one first', () => {
        const play = vi.fn();
        const seeds: number[] = [];
        let trials!: UseVoiceTrialsResult;
        const Host = ({ seed }: { seed: number }) => {
            trials = useVoiceTrials({ seed, setSeed: (next) => seeds.push(next), play });
            return null;
        };
        const root = createRoot(document.createElement('div'));
        const show = (seed: number) => act(() => root.render(<Host seed={seed} />));
        show(11);
        expect(trials.goBack).toBeNull();
        act(() => trials.tryAnother());
        show(seeds[0]);
        act(() => trials.tryAnother());
        show(seeds[1]);
        act(() => trials.goBack!());
        show(seeds[2]);
        act(() => trials.goBack!());
        expect(seeds.slice(2)).toEqual([seeds[0], 11]);
        expect(trials.goBack).toBeNull();
        expect(play).toHaveBeenCalledTimes(4);
        act(() => root.unmount());
    });
});

describe('the voices of the cast', () => {
    const STORY: AudioStoryRecord = {
        id: 'story 7',
        title: 'The Salt Clock',
        cast: [{ id: 'c1', name: 'Maren Vance', vocal_cadence: 'A low, even voice.', voice_seed: 11 }]
    } as AudioStoryRecord;
    let root: Root;
    let voice: ReturnType<typeof useVoiceManagement>;
    const storyRef = ref<AudioStoryRecord | null>(STORY);
    const showToast = vi.fn();
    const requestConfirm = vi.fn();
    const played = vi.fn(async () => {});

    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
        vi.stubGlobal(
            'Audio',
            class {
                play = played;
                pause() {}
                load() {}
                removeAttribute() {}
            }
        );
        URL.revokeObjectURL = vi.fn();
        storyRef.current = STORY;
        const Host = () => {
            voice = useVoiceManagement({
                story: STORY,
                storyRef,
                setStory: vi.fn(),
                getLlmKeys: () => ({ apiKey: '', openRouterKey: '' }),
                showToast,
                requestConfirm,
                openEditModal: vi.fn(),
                ttsQueueRef: ref([]),
                setTtsQueueAndRefRef: ref(vi.fn()),
                ttsWorkerRef: ref(null),
                ttsStatusRef: ref('ready'),
                isTtsBusyOrPlayingRef: ref(false),
                stopTtsPlaybackRef: ref(vi.fn()),
                getOrCreateTtsWorkerRef: ref(() => null),
                initTtsEngineRef: ref(async () => true),
                availableSceneAudioMapRef: ref({}),
                setAvailableSceneAudioMapRef: ref(vi.fn()),
                setAvailableSequenceAudioMapRef: ref(vi.fn()),
                refreshAvailableSceneAudioRef: ref(async () => {})
            });
            return null;
        };
        root = createRoot(document.createElement('div'));
        act(() => root.render(<Host />));
    });
    afterEach(() => {
        act(() => root.unmount());
        vi.clearAllMocks();
    });

    it('are read by Kokoro while Audio.cpp does not run, and the author is told', async () => {
        await act(() => voice.testAuditionCharacterVoice('Maren Vance') as Promise<void>);
        expect(vi.mocked(synthesizeAudioDramaChunk).mock.calls[0][0].backend).toBe('kokoro');
        expect(showToast.mock.calls).toEqual([['Drama-3 is not available, so Kokoro reads', 'info']]);
        expect(played).toHaveBeenCalled();
        expect(voice.auditioningTarget).toBe('Maren Vance');
    });

    it('switch from one speaker to the next with one press', async () => {
        await act(() => voice.testAuditionCharacterVoice('Maren Vance') as Promise<void>);
        await act(() => voice.testAuditionCharacterVoice('Narrator') as Promise<void>);
        expect(voice.auditioningTarget).toBe('Narrator');
        expect(played).toHaveBeenCalledTimes(2);
    });

    it('get a seed by member or as the narrator', () => {
        act(() => voice.handleSetVoiceSeed(STORY.cast![0], 77));
        act(() => voice.handleSetVoiceSeed('Narrator', 88));
        expect(storyRef.current?.cast?.[0].voice_seed).toBe(77);
        expect(storyRef.current?.narrator_voice_seed).toBe(88);
    });

    it('are deleted for this story alone', async () => {
        act(() => voice.handleResetAllVoiceAndAudioCaches());
        await act(() => requestConfirm.mock.calls[0][0].onConfirm());
        const calls = vi.mocked(fetch).mock.calls;
        expect(calls.some(([url]) => String(url).endsWith('/voices/prune'))).toBe(false);
        const asked = calls.map(([, init]) => JSON.parse(String(init?.body || '{}')));
        expect(asked).toContainEqual({
            storyId: 'story_7',
            speakerAliases: expect.arrayContaining(['Narrator', 'Maren Vance'])
        });
    });
});
