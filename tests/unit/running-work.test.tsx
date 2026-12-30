import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeRunningWork } from '@/domain/story';
import { useRunningWork, type UseRunningWorkParams } from '@/hooks';
import type { PipelineRuntimeContext } from '@/pipeline/context';
import { reportStepDone, reportStepFailure } from '@/pipeline/stepNotices';
import { refuseChangesAfterStop } from '@/pipeline/stopGuard';
import {
    ModelStopError,
    modelCallsStopped,
    modelStopSignal,
    resumeModelCalls,
    stopModelCalls
} from '@/services/llm';
import { useAudioStore } from '@/stores/useAudioStore';

describe('describeRunningWork', () => {
    it('names the part of the story, then what is happening to it', () => {
        expect(describeRunningWork('Checking it', { elementType: 'scene', sceneLabel: '1.3' })).toEqual({
            title: 'Writing scene 1.3',
            detail: 'Checking it'
        });
        expect(describeRunningWork('', { elementType: 'scene', sceneLabel: '1.3', isRewrite: true }).title).toBe(
            'Rewriting scene 1.3'
        );
        expect(describeRunningWork('2 of 5 done', { elementType: 'character', characterName: 'Mara' }).title).toBe(
            'Interviewing Mara'
        );
        expect(describeRunningWork('', { elementType: 'sequence', seqNumber: 4 }).title).toBe(
            'Planning Sequence 4'
        );
    });
    it('does not say the same thing twice', () => {
        expect(describeRunningWork('Planning the acts', { elementType: 'act' }).detail).toBe('');
        expect(describeRunningWork('Reading notes.txt', null)).toEqual({ title: 'Reading notes.txt', detail: '' });
        expect(describeRunningWork('', null).title).toBe('Working');
    });
});

describe('useRunningWork', () => {
    let host: HTMLDivElement;
    let root: Root;
    let result: ReturnType<typeof useRunningWork>;
    const toggleAutopilot = vi.fn();
    const toggleAudioAutopilot = vi.fn();
    let current: Partial<UseRunningWorkParams> = {};
    function Host() {
        result = useRunningWork({
            loading: false,
            loadingStep: '',
            work: null,
            continuousAutopilot: false,
            toggleAutopilot,
            isAudioAutopilotRunning: false,
            toggleAudioAutopilot,
            ...current
        });
        return null;
    }
    const render = (params: Partial<UseRunningWorkParams>) => {
        current = params;
        act(() => root.render(<Host />));
    };

    beforeEach(() => {
        vi.useFakeTimers();
        host = document.createElement('div');
        root = createRoot(host);
        toggleAutopilot.mockReset();
        toggleAudioAutopilot.mockReset();
    });
    afterEach(() => {
        act(() => root.unmount());
        resumeModelCalls();
        vi.useRealTimers();
    });

    it('names a recording that was started by its own button when nothing else runs', () => {
        const stop = vi.fn();
        const id = Symbol('job');
        const audioJob = { id, title: 'Recording scene 1.2', detail: 'Line 3 of 40', isStopping: false, stop };
        render({});
        act(() => useAudioStore.getState().putAudioJob(audioJob));
        expect(result).toMatchObject({ isRunning: true, title: 'Recording scene 1.2', detail: 'Line 3 of 40' });
        act(() => result.stop());
        expect(stop).toHaveBeenCalledTimes(1);
        expect(modelCallsStopped()).toBe(false);
        act(() => useAudioStore.getState().putAudioJob({ ...audioJob, isStopping: true }));
        expect(result).toMatchObject({ isRunning: true, isStopping: true, announcement: 'Stopping' });
        render({ loading: true, loadingStep: 'Writing the text' });
        expect(result.title).toBe('Writing the text');
        act(() => useAudioStore.getState().dropAudioJob(id));
        render({});
        expect(result.isRunning).toBe(false);
    });

    it('stops a step that was started by its own button, then lets calls through again', () => {
        render({ loading: true, loadingStep: 'Writing the text' });
        const signal = modelStopSignal();
        act(() => result.stop());
        expect(signal.aborted).toBe(true);
        expect(modelCallsStopped()).toBe(true);
        expect(result.isStopping).toBe(true);
        expect(result.announcement).toBe('Stopping');
        render({ loading: false });
        expect(modelCallsStopped()).toBe(false);
        expect(result.isStopping).toBe(false);
        expect(result.isRunning).toBe(false);
        expect(result.announcement).toBe('Stopped');
        expect(toggleAutopilot).not.toHaveBeenCalled();
    });
    it('stops Autopilot and Audio Autopilot with their own switches', () => {
        render({ loading: true, continuousAutopilot: true });
        act(() => result.stop());
        expect(toggleAutopilot).toHaveBeenCalledOnce();
        render({ loading: true, isAudioAutopilotRunning: true, loadingStep: 'Scene 1.1, line 2 of 40' });
        expect(result.title).toBe('Recording the audio');
        act(() => result.stop());
        expect(toggleAudioAutopilot).toHaveBeenCalledOnce();
        expect(modelCallsStopped()).toBe(false);
    });
    it('shows Stopping while an Autopilot step lets go, then nothing', () => {
        render({ loading: true, continuousAutopilot: true });
        act(() => stopModelCalls({ hold: true }));
        render({ loading: false, continuousAutopilot: false });
        expect(result).toMatchObject({ isRunning: true, isStopping: true });
        act(() => resumeModelCalls());
        expect(result).toMatchObject({ isRunning: false, isStopping: false });
    });
    it('says what runs, and does not call a finished step stopped', () => {
        expect(result?.announcement ?? '').toBe('');
        render({ loading: true, loadingStep: 'Planning the acts' });
        act(() => result.stop());
        render({ loading: false });
        render({ loading: true, loadingStep: 'Planning the acts' });
        expect(result.announcement).toBe('Planning the acts');
        render({ loading: false });
        expect(result.announcement).toBe('');
    });
    it('counts from when the work changed, not from each part of it', () => {
        const scene = { elementType: 'scene', sceneLabel: '1.1' };
        render({ loading: true, work: scene, loadingStep: 'Writing the text' });
        const began = result.since;
        vi.advanceTimersByTime(5000);
        render({ loading: true, work: scene, loadingStep: 'Checking it' });
        expect(result.since).toBe(began);
        render({ loading: true, work: { elementType: 'scene', sceneLabel: '1.2' } });
        expect(result.since).toBe(began + 5000);
    });
});

describe('the notice at the end of a step', () => {
    const showToast = vi.fn();
    const ctx = { showToast } as unknown as PipelineRuntimeContext;
    beforeEach(() => showToast.mockReset());

    it('links a result to its page', () => {
        reportStepDone(ctx, 'Scene written', 'writer');
        expect(showToast).toHaveBeenCalledWith('Scene written', 'success', { goTo: 'writer' });
    });
    it('says once that a step failed, and nothing after a Stop', () => {
        reportStepFailure(ctx, 'Scene not written', new Error('The key was refused'));
        expect(showToast).toHaveBeenCalledOnce();
        expect(showToast.mock.calls[0][0]).toContain('Scene not written: the key was refused');
        expect(showToast.mock.calls[0][2]).toEqual({ durationMs: 0 });
        reportStepFailure(ctx, 'Scene not written', new ModelStopError());
        expect(showToast).toHaveBeenCalledOnce();
    });
});

describe('the story after a Stop', () => {
    afterEach(() => resumeModelCalls());

    it('cannot be changed by the step that is unwinding', async () => {
        const setStory = vi.fn((update: unknown) => update);
        const updateStoryById = vi.fn(async () => null);
        const ctx = refuseChangesAfterStop({ setStory, updateStoryById } as unknown as PipelineRuntimeContext);
        stopModelCalls({ hold: true });
        expect(() => ctx.setStory({})).toThrow(ModelStopError);
        await expect(ctx.updateStoryById('a', {})).rejects.toThrow(ModelStopError);
        expect(setStory).not.toHaveBeenCalled();
        expect(updateStoryById).not.toHaveBeenCalled();
        resumeModelCalls();
        ctx.setStory({});
        expect(setStory).toHaveBeenCalledOnce();
    });
});
