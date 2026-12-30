import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUDIO_DRAMA_SETTINGS } from '@/config';
import { useAudioAutopilotLoop, type UseAudioAutopilotLoopParams } from '@/hooks/audioAutopilotLoop';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const STORY = {
    id: 's1',
    sequences: [{ number: 1 }],
    scenes: { '0': [{ title: 'A' }, { title: 'B' }] },
    prose: { '0-0': { final: 'Rain fell.' }, '0-1': { final: 'It stopped.' } }
};

/** A whole run in which `readBy` records every scene. Answers its notices. */
async function run(readBy?: string) {
    const showToast = vi.fn();
    const stopped = vi.fn();
    const ref = <T,>(current: T) => ({ current });
    (window as { audioStore?: unknown }).audioStore = { getSceneAudio: async () => null };
    const params = {
        generateAndStoreSceneAudio: async () => ({ blob: new Blob(['x']), ...(readBy && { readBy }) }),
        setIsAudioAutopilotRunning: stopped,
        setLoading: vi.fn(),
        setLoadingStep: vi.fn(),
        setAudioAutopilotProgress: vi.fn(),
        isAudioAutopilotRunning: true,
        isAudioAutopilotRunningRef: ref(false),
        audioAutopilotAbortRef: ref(null),
        showToastRef: ref(showToast),
        storyRef: ref(STORY),
        audioDramaSettingsRef: ref({ ...DEFAULT_AUDIO_DRAMA_SETTINGS, backend: 'breeze' })
    } as unknown as UseAudioAutopilotLoopParams;
    const Probe = () => {
        useAudioAutopilotLoop(params);
        return null;
    };
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(<Probe />));
    await vi.waitFor(() => expect(stopped).toHaveBeenCalledWith(false));
    act(() => root.unmount());
    return showToast.mock.calls;
}

describe('Audio Autopilot, when the chosen voices do not answer', () => {
    afterEach(() => {
        delete (window as { audioStore?: unknown }).audioStore;
    });

    it('says who reads instead with the first scene, and again at the end', async () => {
        const others = expect.stringMatching(/ is not available, so Kokoro reads$/);
        const stays = { durationMs: 0 };
        expect(await run('kokoro')).toEqual([
            [others, 'warning', stays],
            ['Every written scene is recorded. Kokoro read 2 of them', 'warning', stays]
        ]);
    });

    it('says only that it is done when they did', async () => {
        expect(await run()).toEqual([['Every written scene is recorded', 'success']]);
    });
});
