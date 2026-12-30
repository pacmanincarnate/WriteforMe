import { describe, expect, it } from 'vitest';
import { recordingProblem } from '@/domain/audio';
import { audioProgress, describeRecording, type AudioProgressInput, type AudioRun } from '@/domain/story';

const run = (over: Partial<AudioRun> = {}): AudioRun => ({
    currentSeqIdx: 1,
    currentSceneIdx: 0,
    activeStageId: 'synthesis',
    stagePct: 50,
    activeSpeaker: 'Mara',
    problems: {},
    ...over
});

/** Four written scenes in two sequences, one scene and one sequence without text. */
const input = (over: Partial<AudioProgressInput> = {}): AudioProgressInput => ({
    story: {
        cast: [
            { id: 'C1', name: 'Mara', vocal_cadence: 'Low and dry.' },
            { id: 'C2', name: 'Tomas' }
        ],
        sequences: [
            { number: 1, title: 'Salt' },
            { number: 2, title: 'Ink' },
            { number: 3, title: 'Tide' }
        ],
        scenes: {
            '0': [{ title: 'Signal Fire' }, { title: 'The Ledger' }, { title: 'Not written' }],
            '1': [{ title: 'Low Water' }, { title: 'The Pier' }],
            '2': [{ title: 'Later' }]
        },
        prose: {
            '0-0': 'Text.',
            '0-1': { draft: 'Text.' },
            '1-0': { final: 'Text.' },
            '1-1': { draft: 'Text.' }
        }
    } as never,
    recordings: { '0-0': { durationSec: 95 }, '0-1': { durationSec: 60 } },
    statusOf: (seqIdx, sceneIdx) =>
        seqIdx === 0
            ? sceneIdx === 0
                ? { status: 'ready' }
                : { status: 'stale', reason: 'prose_changed' }
            : { status: 'none' },
    run: null,
    isRunning: false,
    settings: null,
    ...over
});

describe('how much of a story is recorded', () => {
    it('counts written scenes only, and a recording only while it matches the text', () => {
        const progress = audioProgress(input());
        expect(progress).toMatchObject({ pct: 25, writtenScenes: 4, readyScenes: 1, seconds: 95 });
        expect(progress).toMatchObject({ castCount: 2, voicedCount: 1 });
        expect(progress.sequences.map(({ title }) => title)).toEqual(['Salt', 'Ink']);
        expect(
            progress.sequences.flatMap(({ scenes }) => scenes.map(({ number, state }) => [number, state]))
        ).toEqual([
            ['1.1', 'ready'],
            ['1.2', 'text_changed'],
            ['2.1', 'open'],
            ['2.2', 'open']
        ]);
        expect(progress.next).toMatchObject({ number: '1.2', title: 'The Ledger' });
    });

    it('tells a changed voice from a changed text', () => {
        const progress = audioProgress(
            input({ statusOf: () => ({ status: 'stale', reason: 'voice_changed' }) })
        );
        expect(progress.next?.state).toBe('voice_changed');
    });

    it('shows the scene that is recorded now, and counts what it has so far', () => {
        const progress = audioProgress(input({ run: run(), isRunning: true }));
        expect(progress.sequences[1].scenes[0].state).toBe('recording');
        expect(progress).toMatchObject({ pct: 25, barPct: 38 });
    });

    it('keeps why a scene failed after the run, and offers it after those that were not tried', () => {
        const progress = audioProgress(input({ run: run({ problems: { '0-1': 'No voice' } }) }));
        expect(progress.sequences[0].scenes[1]).toMatchObject({ state: 'failed', problem: 'No voice' });
        expect(progress.next?.number).toBe('2.1');
    });

    it('is empty for a story without text', () => {
        expect(audioProgress(input({ story: null }))).toMatchObject({ pct: 0, writtenScenes: 0, next: null });
    });
});

describe('what a recording is at', () => {
    it('names who speaks, and what is done around the lines', () => {
        expect(describeRecording(run())).toBe('Recording Mara');
        expect(describeRecording(run({ activeSpeaker: null }))).toBe('Recording');
        expect(describeRecording(run({ activeStageId: 'mastering' }))).toBe('Mixing');
        expect(describeRecording(null)).toBe('');
    });
});

describe('why a scene got no audio', () => {
    it('is told in plain words where the error is known, and as it came where it is not', () => {
        expect(recordingProblem(new Error('Failed to fetch'), 'hybrid')).toBe(
            'Audio.cpp is not running. “Launch EllipsisProse.bat” starts it'
        );
        expect(recordingProblem(new Error('Failed to fetch dynamically imported module'), 'kokoro')).toBe(
            'Kokoro did not load'
        );
        // The port of Audio.cpp is not the status 502 or 402.
        expect(recordingProblem(new Error('No reply from http://127.0.0.1:4020'), 'kokoro')).toBe(
            'no reply from http://127.0.0.1:4020'
        );
        expect(recordingProblem(new Error('No voice for Mara'), 'hybrid')).toBe('no voice for Mara');
        // A full browser store is not an empty account.
        expect(recordingProblem(new Error('QuotaExceededError: storage quota'), 'gemini')).toBe(
            'there is no room left for audio'
        );
    });
});
