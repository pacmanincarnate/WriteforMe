import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    DEFAULT_AUDIO_DRAMA_SETTINGS,
    STORAGE_KEYS,
    TTS_PIPELINE_TIERS,
    migrateAudioDramaSettings,
    type AudioDramaSettings
} from '@/config';
import { RAIN_SENTENCE, castVoices, type AudioStoryLike } from '@/domain/audio';
import { lockCastField } from '@/domain/cast';
import { SettingsAudioTab, type SettingsAudioTabProps } from '@/views/settings';
import { musicVolumePercent } from '@/views/settings/SettingsRecording';
import { mountSettings } from './helpers/settingsHarness';

const HER_VOICE = 'A bright young female voice, quick and warm, with a light Irish accent.';
const STORY = {
    id: 's1',
    title: 'The Salt Road',
    concept: 'A ferry town loses its ledger.',
    cast: [
        { id: 'c1', name: 'Mara Quill', vocal_cadence: HER_VOICE, voice_seed: 4711 },
        { id: 'c2', name: 'Ned Osric', vocal_cadence: 'An old male voice, low and dry, slow to answer.' }
    ]
} as unknown as SettingsAudioTabProps['story'];

type Changes = Partial<AudioDramaSettings> & { story?: SettingsAudioTabProps['story'] };
interface HarnessProps extends SettingsAudioTabProps {
    setAudioDramaSettings: (next: (prev: AudioDramaSettings) => AudioDramaSettings) => void;
}

/** The real hook also keeps the tier and its name in step. */
function Tab(props: HarnessProps) {
    return (
        <SettingsAudioTab
            {...props}
            updateAudioDramaSetting={(key, value) => {
                if (props.audioDramaSettings[key] !== value) changed.push([String(key), value]);
                props.setAudioDramaSettings((prev) => ({
                    ...prev,
                    [key]: value,
                    ...(key === 'pipelineTier' ? { backend: TTS_PIPELINE_TIERS[Number(value)].id } : {})
                }));
            }}
        />
    );
}

let changed: Array<[string, unknown]> = [];
let page: ReturnType<typeof mountSettings> | null = null;
const calls = {
    testAuditionCharacterVoice: vi.fn(),
    stopAllAudioPlayback: vi.fn(),
    handleResetAllVoiceAndAudioCaches: vi.fn(),
    handleSetVoiceSeed: vi.fn(),
    handleEditNarratorVoiceProfile: vi.fn(),
    handleEditNarratorSeed: vi.fn(),
    handleEditNarratorReferenceText: vi.fn(),
    handleResetNarratorReferenceText: vi.fn(),
    handleEditCharacterVoiceProfile: vi.fn(),
    handleEditCharacterSeed: vi.fn(),
    handleEditCharacterReferenceText: vi.fn(),
    handleResetCharacterReferenceText: vi.fn()
};

async function open({ story = STORY, ...settings }: Changes = {}, more: Record<string, unknown> = {}) {
    page = mountSettings(Tab, {
        story,
        audioDramaSettings: { ...DEFAULT_AUDIO_DRAMA_SETTINGS, ...settings },
        enableAudioDramaDirectionPass: true,
        auditioningTarget: null,
        ...calls,
        ...more
    });
    await act(async () => {});
    return page;
}

const bridge = (waves: number[] | null) =>
    vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
            if (!waves) throw new TypeError('Failed to fetch');
            return new Response(JSON.stringify({ ok: true, available_waves: waves }));
        })
    );
const text = () => page!.host.textContent!;
const unfold = (heading: string) =>
    act(() =>
        [...page!.host.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')]
            .find((row) => row.textContent!.startsWith(heading))!
            .click()
    );
const pickVoices = (label: string) =>
    act(async () =>
        [...page!.host.querySelectorAll('[role="radiogroup"][aria-label="Voices"] label')]
            .find((row) => row.textContent!.startsWith(label))!
            .querySelector('input')!
            .click()
    );

beforeEach(() => bridge([1, 2]));
afterEach(() => {
    page?.unmount();
    page = null;
    changed = [];
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    localStorage.clear();
    delete window.ellipsisDesktopBackends;
});

describe('which voices read', () => {
    it('lists them from nothing to install to the most demanding, with the chosen one picked', async () => {
        const { host } = await open();
        const radios = [...host.querySelectorAll<HTMLInputElement>('[aria-label="Voices"] input')];
        expect(radios).toHaveLength(5);
        expect(radios.map((radio) => radio.checked)).toEqual([false, false, false, false, true]);
        await pickVoices('Kokoro');
        expect(changed).toEqual([['pipelineTier', 1]]);
    });

    it('says that Audio.cpp runs, and nothing more', async () => {
        await open();
        expect(page!.host.querySelector('[role="status"]')!.textContent).toBe('Running');
        expect(text()).not.toContain('reads until');
    });

    it('says who reads while Audio.cpp does not run, and checks again when asked', async () => {
        bridge(null);
        await open();
        expect(page!.host.querySelector('[role="status"]')!.textContent).toBe('Not running');
        expect(text()).toContain('Kokoro reads until it runs. “Launch EllipsisProse.bat” starts it.');
        bridge([1, 2]);
        await act(async () => page!.button('Check again').click());
        expect(page!.host.querySelector('[role="status"]')!.textContent).toBe('Running');
    });

    it.each([
        [[1], 'Breeze 2'],
        [[], 'Kokoro']
    ])('says who reads when only the models %j are there', async (waves, reader) => {
        bridge(waves);
        await open();
        expect(page!.host.querySelector('[role="status"]')!.textContent).toBe('Voice models missing');
        expect(text()).toContain(`${reader} reads without them. “Download Audio Models.bat” gets them.`);
    });

    it('does not tell a phone to start a program on itself', async () => {
        vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15; Pixel 9)');
        localStorage.setItem(STORAGE_KEYS.kokoroOptIn, 'true');
        await open();
        expect(text()).toContain('Kokoro reads here. It runs on a computer only.');
        expect(page!.button('Check again')).toBeUndefined();
    });

    it('opens the setup of the desktop app instead of naming files it does not have', async () => {
        bridge(null);
        const openBackendsWindow = vi.fn(async () => ({ ok: true }));
        window.ellipsisDesktopBackends = {
            openBackendsWindow
        } as unknown as Window['ellipsisDesktopBackends'];
        await open();
        expect(text()).toContain('Kokoro reads until it runs');
        expect(text()).not.toContain('.bat');
        act(() => page!.button('Set up').click());
        expect(openBackendsWindow).toHaveBeenCalled();
    });

    it('does not ask for Audio.cpp for voices that need nothing', async () => {
        await open({ backend: 'kokoro', pipelineTier: 1 });
        expect(fetch).not.toHaveBeenCalled();
        expect(page!.button('Check again')).toBeUndefined();
    });
});

describe('the recording', () => {
    it('reads the pauses in seconds and the music as a percentage, which shows once it is on', async () => {
        expect([musicVolumePercent(-42), musicVolumePercent(-30), musicVolumePercent(-18)]).toEqual([
            0, 50, 100
        ]);
        const { labelled, type, host } = await open();
        expect(text()).toContain('0.15 s');
        type(labelled<HTMLInputElement>('Pause between speakers')!, '400');
        expect(changed).toEqual([['dialoguePauseMs', 400]]);
        expect(labelled('Music volume')).toBeNull();
        act(() => labelled<HTMLButtonElement>('Toggle Background music')!.click());
        expect(labelled<HTMLInputElement>('Music volume')!.getAttribute('aria-valuetext')).toBe('50%');
        act(() => labelled<HTMLButtonElement>('Toggle Direct the voices')!.click());
        expect(labelled('Toggle Direct the voices')!.getAttribute('aria-checked')).toBe('false');
        expect(host.querySelectorAll('input[type="range"]')).toHaveLength(3);
    });

    it('says what the music lacks when no voice needs Audio.cpp, and asks for nothing else', async () => {
        bridge([1]);
        await open({ backend: 'kokoro', pipelineTier: 1, backgroundMusic: true });
        expect(page!.host.querySelector('[role="status"]')!.textContent).toBe('Music model missing');
        expect(text()).toContain('MP3s have no music without it. “Download Audio Models.bat” gets it.');
        unfold('Audio.cpp');
        expect(page!.host.querySelectorAll('input[type="text"]')).toHaveLength(2);
        expect(text()).not.toContain('Drama-3 model');
    });

    it('says in its own row that the music model is missing when the voices have theirs', async () => {
        await open({ backgroundMusic: true });
        expect(page!.host.querySelectorAll('[role="status"]')).toHaveLength(1);
        expect(text()).toContain('The music model is missing. “Download Audio Models.bat” gets it.');
    });
});

describe('the voices of the open story', () => {
    it('are not there before a story, nor for the voice of the device', async () => {
        await open({ story: { title: '', concept: '' } as unknown as SettingsAudioTabProps['story'] });
        expect(text()).not.toContain('Narrator');
        page!.unmount();
        await open({ backend: 'system', pipelineTier: 0 });
        expect(text()).not.toContain('Mara Quill');
    });

    it.each([
        ['is chosen', { backend: 'kokoro', pipelineTier: 1 } as const],
        ['reads for Audio.cpp', {}]
    ])(
        'name the voice each speaker gets when Kokoro %s, and hide what does nothing there',
        async (_, chosen) => {
            bridge(null);
            await open(chosen);
            const [narrator, mara] = castVoices(STORY as AudioStoryLike);
            expect(narrator.kokoroVoice).not.toBe('');
            unfold(`Mara Quill${mara.kokoroVoice}`);
            expect(text()).toContain(HER_VOICE);
            expect(page!.button('Try another voice')).toBeUndefined();
            expect(text()).not.toContain('Seed');
        }
    );

    it('plays one, and turns its button into a stop', async () => {
        await open();
        act(() => page!.labelled<HTMLButtonElement>('Play the voice of Narrator')!.click());
        expect(calls.testAuditionCharacterVoice).toHaveBeenCalledWith('Narrator');
        page!.unmount();
        await open({}, { auditioningTarget: 'Mara Quill' });
        act(() => page!.labelled<HTMLButtonElement>('Stop the voice of Mara Quill')!.click());
        expect(calls.stopAllAudioPlayback).toHaveBeenCalled();
        expect(page!.labelled('Play the voice of Ned Osric')).not.toBeNull();
    });

    it('tries another seed, plays what it gives, and goes back to the one before', async () => {
        await open();
        unfold('Mara Quill');
        expect(text()).toContain('Seed 4711');
        expect(page!.button('Previous voice')).toBeUndefined();
        act(() => page!.button('Try another voice').click());
        const mara = expect.objectContaining({ id: 'c1' });
        expect(calls.handleSetVoiceSeed).toHaveBeenCalledWith(mara, expect.any(Number));
        expect(calls.testAuditionCharacterVoice).toHaveBeenCalledWith(mara);
        act(() => page!.button('Previous voice').click());
        expect(calls.handleSetVoiceSeed).toHaveBeenLastCalledWith(mara, 4711);
        for (const title of ['Sounds like', 'Seed'])
            act(() => page!.labelled<HTMLButtonElement>(`Edit ${title}: Mara Quill`)!.click());
        expect(calls.handleEditCharacterVoiceProfile).toHaveBeenCalledWith(mara);
        expect(calls.handleEditCharacterSeed).toHaveBeenCalledWith(mara);
    });

    it('deletes the audio of the story from the last row', async () => {
        await open();
        act(() => page!.button('Delete voices and audio').click());
        expect(calls.handleResetAllVoiceAndAudioCaches).toHaveBeenCalled();
    });
});

describe('the sample of a voice', () => {
    const narratorOf = (story: Record<string, unknown>) =>
        castVoices({ ...STORY, ...story } as unknown as AudioStoryLike)[0];

    it('can be reset only when it is not the usual one', () => {
        expect(narratorOf({})).toMatchObject({ sample: RAIN_SENTENCE, canResetSample: false });
        expect(narratorOf({ narrator_reference_text: 'My own words, read slowly.' }).canResetSample).toBe(
            true
        );
        const [, mara, ned] = castVoices({
            ...STORY,
            user_edited: lockCastField(undefined, { id: 'c1', name: 'Mara Quill' }, 'reference_text'),
            cast: [
                { id: 'c1', name: 'Mara Quill', reference_text: 'I count the boats every night.' },
                { id: 'c2', name: 'Ned Osric' }
            ]
        } as unknown as AudioStoryLike);
        expect([mara.canResetSample, ned.canResetSample]).toEqual([true, false]);
    });
});

describe('Audio.cpp', () => {
    it('takes an address when the field is left, and the usual one when it is empty', async () => {
        await open();
        unfold('Audio.cpp');
        const [bridgeField] = page!.host.querySelectorAll<HTMLInputElement>('input[type="text"]');
        page!.type(bridgeField, 'http://127.0.0.1:9000');
        expect(changed).toEqual([]);
        await act(async () => bridgeField.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
        expect(changed).toEqual([['studioBridgeUrl', 'http://127.0.0.1:9000']]);
        page!.type(bridgeField, '');
        await act(async () => bridgeField.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
        expect(changed.at(-1)).toEqual(['studioBridgeUrl', DEFAULT_AUDIO_DRAMA_SETTINGS.studioBridgeUrl]);
    });

    it('asks only for the numbers that the way of loading uses, and empty is automatic', async () => {
        await open({ dramaOffloadProfile: 'pinned_cache', dramaExpertCacheSize: 32 });
        unfold('Audio.cpp');
        expect(text()).toContain('Experts in the cache');
        expect(text()).not.toContain('Layers on the processor');
        const cache = page!.host.querySelector<HTMLInputElement>('input[type="number"]')!;
        page!.type(cache, '');
        expect(changed).toEqual([]);
        act(() => {
            cache.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        });
        expect(changed).toEqual([['dramaExpertCacheSize', null]]);
        expect([cache.value, cache.placeholder]).toEqual(['', 'Automatic']);
    });

    it('forgets the settings that nothing reads', () => {
        const kept = migrateAudioDramaSettings({
            backend: 'hybrid',
            asrMode: 'off',
            studioSwapMode: 'patternB'
        });
        expect(kept).not.toHaveProperty('asrMode');
        expect(kept).not.toHaveProperty('studioSwapMode');
    });
});
