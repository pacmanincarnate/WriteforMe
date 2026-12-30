import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUDIO_DRAMA_SETTINGS } from '@/config';
import {
    askAboutSequenceGaps,
    askAboutStoryGaps,
    computeSceneProseHash,
    sceneAudioText,
    type SequenceAudioPlanResult,
    type StoryAudioExportPlan
} from '@/domain/audio';
import { runAudioJob, untilStopped, type AudioJobHandle } from '@/hooks/audioJob';
import type { UseAudioProductionResult } from '@/hooks/audioProductionTypes';
import { useSceneAudioActions } from '@/hooks/sceneAudioActions';
import { useSequenceStoryAudioExport } from '@/hooks/sequenceStoryAudioExport';
import { useStoryAudioActions } from '@/hooks/storyAudioActions';
import type { AudioStoryRecord } from '@/hooks/useVoiceManagement';
import { stitchAudioBlobsToMp3, stitchExportMp3 } from '@/services/audio';
import { downloadBlob } from '@/services/browser';
import { useAudioStore } from '@/stores/useAudioStore';

vi.mock('@/services/audio', async (load) => ({
    ...(await load<typeof import('@/services/audio')>()),
    stitchExportMp3: vi.fn(),
    stitchAudioBlobsToMp3: vi.fn()
}));
vi.mock('@/services/browser', async (load) => ({
    ...(await load<typeof import('@/services/browser')>()),
    downloadBlob: vi.fn()
}));

const header = () => useAudioStore.getState().audioJobs.at(-1) ?? null;
const mp3 = (text = 'mp3') => new Blob([text], { type: 'audio/mpeg' });

const STORY: AudioStoryRecord = {
    id: 'story-1',
    title: 'The Marrow',
    prose: { '0-0': { final: 'Elena opened the door.' }, '0-1': { final: 'Marcus waited.' } },
    sequences: [{ number: 1, title: 'One' }],
    scenes: { 0: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] }
};

interface SavedAudio {
    storyId: string;
    seqIdx: number;
    sceneIdx: number;
    blob: Blob;
    textHash: string;
    durationSec: number;
}

let saved: SavedAudio[];
const saveSequenceAudio = vi.fn<(record: Record<string, unknown>) => Promise<void>>(async () => {});
const toasts: Array<[string, string | undefined]> = [];
const save = (sceneIdx: number) => {
    const textHash = computeSceneProseHash(sceneAudioText(STORY, 0, sceneIdx));
    saved.push({
        storyId: 'story-1',
        seqIdx: 0,
        sceneIdx,
        blob: mp3(`saved ${sceneIdx}`),
        textHash,
        durationSec: 10
    });
};

/** Records a scene the way the real one does: says each line, then keeps the file. */
const record = vi.fn(async (_seqIdx: number, sceneIdx: number, options: { onProgress?: unknown }) => {
    const onProgress = options.onProgress as ((progress: Record<string, unknown>) => void) | undefined;
    onProgress?.({ stage: 'synthesizing', current: 2, total: 9 });
    spokenWhileRecording.push(header()?.detail ?? 'nothing');
    save(sceneIdx);
    return { mp3Blob: mp3(`recorded ${sceneIdx}`) };
});
let spokenWhileRecording: string[];

type Actions = ReturnType<typeof useSceneAudioActions> &
    ReturnType<typeof useSequenceStoryAudioExport> &
    Pick<ReturnType<typeof useStoryAudioActions>, 'handleDownloadStoryAudio'>;

describe('audio downloads', () => {
    let root: Root;
    let actions: Actions;
    const requestConfirm = vi.fn();
    const ref = <T,>(current: T) => ({ current });

    beforeEach(() => {
        saved = [];
        spokenWhileRecording = [];
        toasts.length = 0;
        vi.clearAllMocks();
        vi.mocked(stitchExportMp3).mockResolvedValue(mp3());
        vi.mocked(stitchAudioBlobsToMp3).mockResolvedValue(mp3('voice only'));
        (window as unknown as { audioStore?: unknown }).audioStore = {
            getSceneAudio: async (_id: string, seqIdx: number, sceneIdx: number) =>
                saved.find((r) => r.seqIdx === seqIdx && r.sceneIdx === sceneIdx) || null,
            getAllStoryAudioRecords: async () => [...saved],
            getAllStorySequenceAudioRecords: async () => [],
            getSequenceAudio: async () => null,
            saveSequenceAudio
        };
        const settings = { ...DEFAULT_AUDIO_DRAMA_SETTINGS, backgroundMusic: false };
        const shared = {
            story: STORY,
            storyRef: ref<AudioStoryRecord | null>(STORY),
            selectedSequence: 0,
            selectedScene: 0,
            audioDramaSettings: settings,
            audioDramaSettingsRef: ref(settings),
            requestConfirm,
            isExportingSceneAudio: false,
            isExportingSequenceAudio: false,
            isExportingStoryAudio: false,
            isRegeneratingSceneAudio: false,
            showToastRef: ref((message: string, variant?: string) => void toasts.push([message, variant])),
            generateAndStoreSceneAudio:
                record as unknown as UseAudioProductionResult['generateAndStoreSceneAudio']
        };
        const Host = () => {
            actions = {
                ...useSceneAudioActions({
                    ...shared,
                    setIsExportingSceneAudio: vi.fn(),
                    setIsRegeneratingSceneAudio: vi.fn()
                }),
                ...useSequenceStoryAudioExport({
                    ...shared,
                    getSceneProseText: sceneAudioText as UseAudioProductionResult['getSceneProseText'],
                    setIsExportingSequenceAudio: vi.fn(),
                    refreshAvailableSceneAudioRef: ref(async () => {})
                }),
                ...useStoryAudioActions({
                    ...shared,
                    storyAudioSummary: {} as never,
                    isAudioAutopilotRunning: false,
                    setIsAudioAutopilotRunning: vi.fn(),
                    isAudioAutopilotRunningRef: ref(false),
                    setIsAudioAutopilotQueued: vi.fn(),
                    isAudioAutopilotQueuedRef: ref(false),
                    audioAutopilotAbortRef: ref(null),
                    continuousAutopilotRef: ref(false),
                    stopTtsPlaybackRef: ref(() => {}),
                    setAudioAutopilotProgress: vi.fn(),
                    availableSceneAudioMapRef: ref({}),
                    setIsExportingStoryAudio: vi.fn(),
                    setAvailableSceneAudioMap: vi.fn(),
                    setAvailableSequenceAudioMap: vi.fn()
                })
            };
            return null;
        };
        root = createRoot(document.createElement('div'));
        act(() => root.render(<Host />));
    });
    afterEach(() => {
        act(() => root.unmount());
        delete (window as unknown as { audioStore?: unknown }).audioStore;
        useAudioStore.setState({ audioJobs: [] });
    });

    it('downloads the saved audio of a scene, and says so once', async () => {
        save(0);
        await actions.handleDownloadSceneAudio(0, 0);
        expect(record).not.toHaveBeenCalled();
        expect(vi.mocked(stitchExportMp3).mock.calls[0][1]).toEqual([
            { blob: saved[0].blob, label: 'Scene 1.1', seqIdx: 0, sceneIdx: 0 }
        ]);
        expect(downloadBlob).toHaveBeenCalledTimes(1);
        expect(toasts).toEqual([['Scene 1.1 is downloaded', 'success']]);
        expect(header()).toBeNull();
    });

    it('records a scene without saved audio first, with the line in the header', async () => {
        await actions.handleDownloadSceneAudio(0, 1);
        expect(spokenWhileRecording).toEqual(['Line 2 of 9']);
        expect(toasts).toEqual([['Scene 1.2 is downloaded', 'success']]);
    });

    it('says when other voices recorded the scene', async () => {
        record.mockResolvedValueOnce({ mp3Blob: mp3(), readBy: 'kokoro' } as never);
        await actions.handleRegenerateSceneAudio(0, 0);
        expect(toasts).toEqual([
            ['Scene 1.1 is recorded. Drama-3 is not available, so Kokoro reads', 'warning']
        ]);
    });

    it('names the scene that was not recorded, and why', async () => {
        record.mockRejectedValueOnce(new Error('OpenRouter Authorization Failed (401): Details: No auth'));
        await actions.handleRegenerateSceneAudio(0, 0);
        expect(toasts).toEqual([['Scene 1.1 was not recorded: OpenRouter refused the key', 'error']]);
        await actions.handleRegenerateSceneAudio(0, 2);
        expect(toasts[1]).toEqual(['Scene 1.3 has no text to record yet', 'warning']);
    });

    it('says nothing after Stop, and shows that it stops until the recording has let go', async () => {
        record.mockImplementationOnce(async () => {
            header()?.stop();
            expect(header()).toMatchObject({ isStopping: true, sceneKey: '0-0' });
            throw new Error('Aborted');
        });
        await actions.handleRegenerateSceneAudio(0, 0);
        expect(toasts).toEqual([]);
        expect(downloadBlob).not.toHaveBeenCalled();
    });

    it('says when an MP3 has no music although it was asked for', async () => {
        save(0);
        vi.mocked(stitchExportMp3).mockImplementationOnce(async (_story, _clips, options) => {
            options?.onUnavailable?.('the music model did not start');
            return mp3();
        });
        await actions.handleDownloadSceneAudio(0, 0);
        expect(toasts).toEqual([
            ['Scene 1.1 is downloaded without music: the music model did not start', 'warning']
        ]);
    });

    it('records a whole sequence that has no audio without asking, and keeps the joined file', async () => {
        await actions.handleDownloadSequenceAudio(0);
        expect(requestConfirm).not.toHaveBeenCalled();
        expect(spokenWhileRecording).toEqual(['Scene 1.1, line 2 of 9', 'Scene 1.2, line 2 of 9']);
        expect(toasts).toEqual([['Sequence 1 is downloaded without scene 1.3', 'warning']]);
        expect(saveSequenceAudio.mock.calls[0][0]).toMatchObject({
            seqIdx: 0,
            includedSceneIndices: [0, 1],
            totalScenesInStructure: 3,
            durationSec: 20
        });
    });

    it('asks about the scenes a sequence is missing, and does as told', async () => {
        save(0);
        requestConfirm.mockResolvedValueOnce(false);
        await actions.handleDownloadSequenceAudio(0);
        expect(requestConfirm.mock.calls[0][0]).toEqual({
            title: 'Record the missing scene first?',
            message: '1 of 3 scenes are recorded. Missing: 1.2. Scene 1.3 has no text yet.',
            confirmLabel: 'Record and download',
            secondaryLabel: 'Download without it'
        });
        expect(downloadBlob).not.toHaveBeenCalled();

        requestConfirm.mockResolvedValueOnce('secondary');
        await actions.handleDownloadSequenceAudio(0);
        expect(record).not.toHaveBeenCalled();
        expect(vi.mocked(stitchExportMp3).mock.calls[0][1]).toHaveLength(1);

        requestConfirm.mockResolvedValueOnce(true);
        await actions.handleDownloadSequenceAudio(0);
        expect(record).toHaveBeenCalledTimes(1);
        expect(vi.mocked(stitchExportMp3).mock.calls[1][1]).toHaveLength(2);
        // Joined from files of different ages, so it is not kept as the audio of the sequence.
        expect(saveSequenceAudio).not.toHaveBeenCalled();
    });

    it('offers to record again what is out of date, and downloads it as it is when told to', async () => {
        save(0);
        save(1);
        saved[1].textHash = 'an older text';
        requestConfirm.mockResolvedValueOnce('secondary');
        await actions.handleDownloadSequenceAudio(0);
        expect(requestConfirm.mock.calls[0][0]).toEqual({
            title: 'Record scene 1.2 again first?',
            message: 'Scene 1.2 is out of date. Scene 1.3 has no text yet.',
            confirmLabel: 'Record and download',
            secondaryLabel: 'Download as it is'
        });
        expect(record).not.toHaveBeenCalled();
        expect(vi.mocked(stitchExportMp3).mock.calls[0][1]).toHaveLength(2);

        requestConfirm.mockResolvedValueOnce(true);
        await actions.handleDownloadSequenceAudio(0);
        expect(record.mock.calls.map(([, sceneIdx]) => sceneIdx)).toEqual([1]);
        expect(toasts.at(-1)).toEqual(['Sequence 1 is downloaded', 'success']);

        // Others than the chosen voices recorded it: that is said with the file.
        saved.at(-1)!.textHash = 'an older text';
        record.mockImplementationOnce(async () => ({ mp3Blob: mp3(), readBy: 'kokoro' }));
        requestConfirm.mockResolvedValueOnce(true);
        await actions.handleDownloadSequenceAudio(0);
        expect(toasts.at(-1)?.[0]).toMatch(/^Sequence 1 is downloaded\. .* so Kokoro reads$/);
    });

    it('asks once when nothing that is missing can be recorded', async () => {
        save(0);
        save(1);
        requestConfirm.mockResolvedValueOnce(true);
        await actions.handleDownloadSequenceAudio(0);
        expect(requestConfirm.mock.calls[0][0]).toEqual({
            title: 'Download sequence 1 with scenes missing?',
            message: '2 of 3 scenes are recorded. Scene 1.3 has no text yet.',
            confirmLabel: 'Download'
        });
        expect(toasts).toEqual([['Sequence 1 is downloaded', 'success']]);
    });

    it('downloads the story, after asking about what is missing', async () => {
        await actions.handleDownloadStoryAudio();
        expect(toasts).toEqual([['No scene is recorded yet. Audio Autopilot records them all', 'warning']]);

        save(0);
        requestConfirm.mockResolvedValueOnce(true);
        await actions.handleDownloadStoryAudio();
        expect(requestConfirm.mock.calls[0][0].title).toBe('Download the story with scenes missing?');
        expect(requestConfirm.mock.calls[0][0].message).toBe(
            '1 of 3 scenes are recorded. Missing: scenes 1.2 and 1.3. Audio Autopilot records those that have text.'
        );
        expect(toasts[1]).toEqual(['The story is downloaded', 'success']);
    });
});

describe('an audio job', () => {
    it('is in the header while it runs, and comes back when a newer one ends', async () => {
        let first: AudioJobHandle | null = null;
        let letGo = () => {};
        const running = runAudioJob('Recording scene 1.1', async (job) => {
            first = job;
            await new Promise<void>((resolve) => (letGo = resolve));
        });
        await runAudioJob('Making the voice of Mara', async (job) => {
            first?.say('Line 3 of 9');
            expect(header()).toMatchObject({ title: 'Making the voice of Mara', detail: '' });
            job.say('Waiting its turn');
            expect(header()).toMatchObject({ detail: 'Waiting its turn' });
        });
        expect(header()).toMatchObject({
            title: 'Recording scene 1.1',
            detail: 'Line 3 of 9',
            isStopping: false
        });
        header()?.stop();
        expect(header()).toMatchObject({ title: 'Recording scene 1.1', isStopping: true });
        letGo();
        expect(await running).toBe(false);
        expect(header()).toBeNull();
    });

    it('tells how far it is, for voices that read line by line and for those that read in parts', async () => {
        await runAudioJob('Recording scene 1.1', async (job) => {
            job.sayLine()({ stage: 'synthesizing', current: 3, total: 40 });
            expect(header()?.detail).toBe('Line 3 of 40');
            job.sayLine('1.2')({
                stage: 'chunk_synthesis',
                current: 45,
                total: 100,
                chunkCurrent: 2,
                chunkTotal: 6
            });
            expect(header()?.detail).toBe('Scene 1.2, part 2 of 6');
            job.sayLine()({ stage: 'mastering', current: 90, total: 100 });
            expect(header()?.detail).toBe('Scene 1.2, part 2 of 6');
        });
    });

    it('lets go at once of work that waits for something else', async () => {
        const isDone = await runAudioJob('Making the voice of Mara', async (job) => {
            setTimeout(job.stop, 0);
            await untilStopped(job.signal, new Promise(() => {}));
        });
        expect(isDone).toBe(false);
    });

    it('hands on what went wrong, unless it was stopped', async () => {
        await expect(
            runAudioJob('Recording scene 1.1', async () => {
                throw new Error('no voice');
            })
        ).rejects.toThrow('no voice');
        expect(header()).toBeNull();
    });
});

describe('the question before the story is downloaded', () => {
    const plan = (seqNum: number, covered: number[], totalScenes: number) => ({
        seqNum,
        totalScenes,
        items: covered.map(() => ({})),
        missingIndices: [...Array(totalScenes).keys()].filter((sceneIdx) => !covered.includes(sceneIdx))
    });
    const unplanned = [4, 5, 6, 7, 8].map((seqNum) => plan(seqNum, [], 0));
    const ask = (seqPlans: Array<ReturnType<typeof plan>>, old?: string[]) =>
        askAboutStoryGaps({
            seqPlans,
            coveredSceneCount: seqPlans.reduce((sum, { items }) => sum + items.length, 0),
            totalOutlinedScenes: seqPlans.reduce((sum, { totalScenes }) => sum + totalScenes, 0)
        } as unknown as StoryAudioExportPlan, old);

    it('names whole sequences without audio by their numbers, and leaves out those without scenes', () => {
        const { title, message } = ask([plan(1, [0], 2), plan(2, [], 1), plan(3, [0], 1), ...unplanned]);
        expect(title).toBe('Download the story with scenes missing?');
        expect(message).toBe(
            '2 of 4 scenes are recorded. Missing: scene 1.2, sequence 2. Audio Autopilot records those that have text.'
        );
    });

    it('is about the story so far when only unplanned sequences are missing', () => {
        const { title, message } = ask([plan(1, [0, 1], 2), ...unplanned]);
        expect(title).toBe('Download the story so far?');
        expect(message).toBe('Sequences 4 to 8 have no scenes yet.');
    });

    it('says which recordings are out of date, and counts them when there are many', () => {
        expect(ask([plan(1, [0, 1], 2), ...unplanned], ['0-0', '0-1'])).toMatchObject({
            title: 'Download the story with scenes out of date?',
            message: 'Scenes 1.1 and 1.2 are out of date. Audio Autopilot records them again.'
        });
        expect(ask([plan(1, [0], 2)], ['0-0']).message).toMatch(/those that have text\. Scene 1\.1 is out of date\.$/);
        const many = [0, 1, 2, 3, 4, 5, 6];
        const all = many.map((at) => `0-${at}`);
        expect(ask([plan(1, many, 7)], all).message).toContain('Scenes 1.1 to 1.7 are out of date.');
        const spread = many.map((at) => `0-${at * 2}`);
        expect(ask([plan(1, many, 7)], spread).message).toContain('7 scenes are out of date.');
    });

    it('puts what is missing and what is out of date of a sequence in one question', () => {
        const sequence = { ...plan(2, [0, 1], 3), coveredSceneIndices: [0, 1] } as unknown as SequenceAudioPlanResult;
        expect(askAboutSequenceGaps(sequence, [2], [0])).toEqual({
            title: 'Record 2 scenes first?',
            message: '2 of 3 scenes are recorded. Missing: 2.3. Scene 2.1 is out of date.',
            confirmLabel: 'Record and download',
            secondaryLabel: 'Download as it is'
        });
    });
});
