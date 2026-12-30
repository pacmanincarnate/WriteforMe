/**
 * @module hooks/audioJob
 * One recording, or one MP3 being put together, that the author started with its own button. While
 * it runs the header says what it is and can stop it, so nothing is toasted before its end.
 */

import { recordingProblem } from '@/domain/audio';
import { useAudioStore } from '@/stores/useAudioStore';
import type { UseAudioProductionParams } from './audioProductionTypes';

export interface AudioJobHandle {
    signal: AbortSignal;
    /** What the Stop button in the header does; for a job that has a Stop button of its own too. */
    stop: () => void;
    /** What is happening now, for the second half of the line in the header. */
    say: (detail: string) => void;
    /** For the `onProgress` of a recording. `scene` names it when the job is about several. */
    sayLine: (scene?: string) => (progress: Record<string, unknown>) => void;
}

/** The line a recording is at. Voices that read line by line and those that read in parts tell it differently. */
function lineIn(progress: Record<string, unknown>): string {
    const isLineByLine = progress.stage === 'synthesizing';
    if (!isLineByLine && progress.stage !== 'chunk_synthesis') return '';
    const current = Number(isLineByLine ? progress.current : progress.chunkCurrent);
    const total = Number(isLineByLine ? progress.total : progress.chunkTotal);
    return current && total ? `${isLineByLine ? 'line' : 'part'} ${current} of ${total}` : '';
}

/** `work`, or a refusal at the press on Stop: for work that waits for something else and cannot let go by itself. */
export function untilStopped<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
    const stopped = new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
    });
    return Promise.race([work, stopped]);
}

/** Runs one job. True when it ended by itself, false when the author stopped it. */
export async function runAudioJob(
    title: string,
    work: (job: AudioJobHandle) => Promise<void>,
    { sceneKey }: { sceneKey?: string } = {}
): Promise<boolean> {
    const { putAudioJob, dropAudioJob } = useAudioStore.getState();
    const controller = new AbortController();
    const { signal } = controller;
    const id = Symbol(title);
    let detail = '';
    const show = () => putAudioJob({ id, title, detail, sceneKey, isStopping: signal.aborted, stop });
    const stop = () => {
        if (signal.aborted) return;
        controller.abort();
        show();
    };
    const say = (now: string) => {
        if (signal.aborted) return;
        detail = now;
        show();
    };
    const sayLine: AudioJobHandle['sayLine'] =
        (scene = '') =>
        (progress) => {
            const line = lineIn(progress);
            if (line) say(scene ? `Scene ${scene}, ${line}` : line[0].toUpperCase() + line.slice(1));
        };

    show();
    try {
        await work({ signal, stop, say, sayLine });
        return !signal.aborted;
    } catch (err) {
        if (signal.aborted) return false;
        throw err;
    } finally {
        dropAudioJob(id);
    }
}

/** Says what was not done and why. It stays until dismissed: a recording takes minutes, and its author may be away. */
export function reportAudioFailure(
    showToast: UseAudioProductionParams['showToast'],
    what: string,
    error: unknown,
    backend?: string
): void {
    showToast(`${what}: ${recordingProblem(error, backend)}`, 'error', { durationMs: 0 });
}
