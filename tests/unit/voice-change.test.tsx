import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    checkSceneRecording,
    computeSceneProseHash,
    computeSceneVoiceSignatureHash,
    isJoinedAudioCurrent,
    outOfDateRecordings,
    sceneAudioText
} from '@/domain/audio';
import { DEFAULT_AUDIO_DRAMA_SETTINGS } from '@/config';
import type { AudioStoryRecord } from '@/hooks';
import { useVoiceCacheInvalidation } from '@/hooks/voiceCacheInvalidation';
import { useVoiceProfileEditors } from '@/hooks/voiceProfileEditors';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Maren speaks in 1.1 and is only named in 1.2; Tomas speaks in 1.2 and 2.1. */
const STORY: AudioStoryRecord = {
    id: 'voices-1',
    title: 'The Salt Clock',
    writing_mode: 'audio_drama',
    cast: [
        { id: 'c1', name: 'Maren Vance', vocal_cadence: 'A low, even voice.', voice_seed: 11 },
        { id: 'c2', name: 'Tomas Kell', vocal_cadence: 'A gravelly old voice.', voice_seed: 22 }
    ] as AudioStoryRecord['cast'],
    prose: {
        '0-0': { final: '**Maren Vance** [quiet]: The tide is wrong tonight.' },
        '0-1': { final: '**Tomas Kell** [dry]: Then ask Maren Vance about it.' },
        '1-0': { final: '**Tomas Kell** [dry]: Nobody reads the ledger any more.' }
    }
};

const recordingOf = (story: AudioStoryRecord, seqIdx: number, sceneIdx: number) => {
    const text = sceneAudioText(story, seqIdx, sceneIdx);
    return {
        seqIdx,
        sceneIdx,
        updatedAt: 100,
        textHash: computeSceneProseHash(text),
        voiceSigHash: computeSceneVoiceSignatureHash(text, story)
    };
};
const statusIn = (story: AudioStoryRecord, recording: ReturnType<typeof recordingOf>) =>
    checkSceneRecording(recording, sceneAudioText(story, recording.seqIdx, recording.sceneIdx), story);
const withSeed =
    (seed: number, name = 'Maren Vance') =>
    (story: AudioStoryRecord) => ({
        ...story,
        cast: story.cast?.map((c) => (c.name === name ? { ...c, voice_seed: seed } : c))
    });

describe('a recorded scene', () => {
    const recordings = [recordingOf(STORY, 0, 0), recordingOf(STORY, 0, 1), recordingOf(STORY, 1, 0)];

    it('is old once its text or one of its voices is another', () => {
        expect(checkSceneRecording(null, 'x', STORY)).toEqual({ fresh: false, reason: 'missing' });
        expect(statusIn(STORY, recordings[0]).fresh).toBe(true);
        const rewritten = {
            ...STORY,
            prose: { ...STORY.prose, '0-0': '**Maren Vance**: The tide is right.' }
        };
        expect(statusIn(rewritten, recordings[0]).reason).toBe('prose_changed');

        const changed = { ...withSeed(99)(STORY), audio_cast_updated_at: 200 };
        expect(statusIn(changed, recordings[0]).reason).toBe('voice_changed');
        // Maren is only named in this one, and does not speak.
        expect(statusIn(changed, recordings[1]).fresh).toBe(true);
        // The voice it was made with is back, and so is the recording.
        expect(statusIn({ ...withSeed(11)(changed), audio_cast_updated_at: 300 }, recordings[0]).fresh).toBe(
            true
        );
    });

    it('goes by the time of the last change when it does not say which voices it has', () => {
        const older = { ...recordings[1], voiceSigHash: '' };
        expect(statusIn(STORY, older).fresh).toBe(true);
        expect(statusIn({ ...STORY, audio_cast_updated_at: 200 }, older).reason).toBe('voice_changed');
    });

    it('is told of before a download, whether the voice or the text is another', () => {
        expect(outOfDateRecordings(recordings, STORY)).toEqual([]);
        expect(outOfDateRecordings(recordings, withSeed(99)(STORY))).toEqual(['0-0']);
        const rewritten = {
            ...STORY,
            prose: { ...STORY.prose, '0-1': 'The tide is right.', '1-0': '' }
        };
        // A scene without a text has no recording, so there is nothing to tell.
        expect(outOfDateRecordings(recordings, rewritten)).toEqual(['0-1']);
        const joined = { '0': recordings[0].textHash, '1': recordings[1].textHash };
        expect(isJoinedAudioCurrent(STORY, 0, joined)).toBe(true);
        expect(isJoinedAudioCurrent(rewritten, 0, joined)).toBe(false);
        expect(isJoinedAudioCurrent(rewritten, 0, {})).toBe(true);
    });
});

describe('changing a voice', () => {
    let root: Root;
    let commit: ReturnType<typeof useVoiceCacheInvalidation>['commitVoiceEditUpdate'];
    const ref = <T,>(current: T) => ({ current });
    const storyRef = ref<AudioStoryRecord | null>(STORY);
    const waiting = ref<Promise<void>>(Promise.resolve());
    const showToast = vi.fn();
    const setQueue = vi.fn();
    const recordings = { deleteSceneAudio: vi.fn(), deleteSequenceAudio: vi.fn(async () => {}) };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
        URL.revokeObjectURL = vi.fn();
        (window as unknown as { audioStore?: unknown }).audioStore = recordings;
        storyRef.current = STORY;
        const Host = () => {
            commit = useVoiceCacheInvalidation({
                story: STORY,
                storyRef,
                setStory: vi.fn(),
                showToastRef: ref(showToast),
                ttsQueueRef: ref([
                    { speaker: 'Maren Vance', audioUrl: 'blob:maren', status: 'ready' },
                    { speaker: 'Tomas Kell', audioUrl: 'blob:tomas', status: 'ready' }
                ]),
                setTtsQueueAndRefRef: ref(setQueue),
                availableSceneAudioMapRef: ref({
                    '0-0': recordingOf(STORY, 0, 0),
                    '0-1': recordingOf(STORY, 0, 1),
                    '1-0': recordingOf(STORY, 1, 0)
                } as never),
                refreshAvailableSceneAudioRef: ref(async () => {}),
                audioDramaSettingsRef: ref(DEFAULT_AUDIO_DRAMA_SETTINGS),
                voiceInvalidationPromiseRef: waiting
            }).commitVoiceEditUpdate;
            return null;
        };
        root = createRoot(document.createElement('div'));
        act(() => root.render(<Host />));
    });
    afterEach(() => {
        act(() => root.unmount());
        delete (window as unknown as { audioStore?: unknown }).audioStore;
        vi.unstubAllGlobals();
    });

    it('keeps the recorded scenes, says how many have the old voice, and drops what is made from them', async () => {
        commit('Maren Vance', withSeed(99));
        await waiting.current;
        expect(recordings.deleteSceneAudio).not.toHaveBeenCalled();
        expect(recordings.deleteSequenceAudio.mock.calls).toEqual([['voices-1', 0]]);
        expect(showToast.mock.calls).toEqual([
            [
                '1 recorded scene still has the old voice of Maren Vance',
                'info',
                { actionLabel: 'Undo', onAction: expect.any(Function) }
            ]
        ]);
        expect(setQueue.mock.calls[0][0]).toEqual([
            { speaker: 'Maren Vance', audioUrl: undefined, status: 'pending' },
            { speaker: 'Tomas Kell', audioUrl: 'blob:tomas', status: 'ready' }
        ]);
        expect(storyRef.current?.audio_cast_updated_at).toBeGreaterThan(0);
    });

    it('says nothing when it goes back to the voice the scenes were recorded with', async () => {
        commit('Maren Vance', withSeed(99));
        commit('Maren Vance', withSeed(11));
        await waiting.current;
        expect(showToast).toHaveBeenCalledTimes(1);
    });

    it('is undone from that notice, unless the cast was changed again', async () => {
        commit('Maren Vance', withSeed(99));
        showToast.mock.calls[0][2].onAction();
        // With the date of the last change too, which is all that recordings without signatures go by.
        expect(storyRef.current).toEqual(STORY);
        expect(showToast.mock.calls[1]).toEqual(['The old voice is back', 'success']);

        commit('Maren Vance', withSeed(99));
        commit('Maren Vance', withSeed(12));
        showToast.mock.calls[2][2].onAction();
        expect(storyRef.current?.cast?.[0].voice_seed).toBe(12);
        expect(showToast.mock.calls.at(-1)?.[0]).toBe('The new voice stays: the cast has changed since');
        await waiting.current;
    });

    it('counts every scene for the narrator', async () => {
        commit('Narrator', (story) => ({ ...story, narrator_voice_seed: 5 }));
        await waiting.current;
        expect(showToast.mock.calls[0][0]).toBe(
            '3 recorded scenes still have the old voice of the narrator'
        );
        expect(recordings.deleteSequenceAudio).toHaveBeenCalledTimes(2);
    });

    it('leaves everything alone when the voice stays as it was', async () => {
        const next = commit(
            'Maren Vance',
            (story) => ({ ...story, concept: 'Another concept' }) as AudioStoryRecord
        );
        await waiting.current;
        expect(next?.concept).toBe('Another concept');
        expect(next?.audio_cast_updated_at).toBeUndefined();
        expect(recordings.deleteSequenceAudio).not.toHaveBeenCalled();
        expect(showToast).not.toHaveBeenCalled();
        expect(setQueue).not.toHaveBeenCalled();
    });
});

describe('the voice their profile gives', () => {
    it('stands in the box to edit, and is stored only when it is saved', () => {
        const openEditModal = vi.fn();
        const commitVoiceEditUpdate = vi.fn((_who: unknown, change: (story: AudioStoryRecord) => unknown) =>
            change(STORY)
        );
        let editors!: ReturnType<typeof useVoiceProfileEditors>;
        const Host = () => {
            editors = useVoiceProfileEditors({
                story: STORY,
                storyRef: { current: STORY },
                openEditModal,
                showToastRef: { current: vi.fn() },
                commitVoiceEditUpdate: commitVoiceEditUpdate as never
            });
            return null;
        };
        const root = createRoot(document.createElement('div'));
        act(() => root.render(<Host />));
        const written = 'A middle-aged female voice, early forties, clear, in a medium pitch.';
        editors.handleEditCharacterVoiceProfile('Maren Vance', written);
        const [title, value, save] = openEditModal.mock.calls[0];
        expect([title, value]).toEqual(['New voice for Maren Vance', written]);
        expect(commitVoiceEditUpdate).not.toHaveBeenCalled();
        save(value);
        expect(commitVoiceEditUpdate.mock.results[0].value).toMatchObject({
            cast: [{ name: 'Maren Vance', vocal_cadence: written }, { name: 'Tomas Kell' }]
        });
        // Taken as offered it stays the app's. With the author's own words in it, it is theirs.
        const locks = (call: number) =>
            (commitVoiceEditUpdate.mock.results[call].value as AudioStoryRecord).user_edited;
        expect(locks(0)).toBeUndefined();
        save(`${written} She lisps.`);
        expect(locks(1)).toEqual({ 'cast:c1:vocal_cadence': true });
        act(() => root.unmount());
    });
});
