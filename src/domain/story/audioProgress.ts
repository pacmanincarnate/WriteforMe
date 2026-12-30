/**
 * @module domain/story/audioProgress
 * How much of the written story has a recording that still matches it, scene by scene, and what
 * the recording of a scene is at. See `docs/STORY_PROGRESS.md`.
 */

import { ttsTierLabel } from '@/config';
import type { AudioDramaSettings } from '@/config';
import type { CastMember, Story } from '@/types';
import { proseEntryText } from './sceneEditing';

export type AudioSceneState = 'ready' | 'recording' | 'failed' | 'text_changed' | 'voice_changed' | 'open';

export interface AudioScene {
    seqIdx: number;
    sceneIdx: number;
    /** "2.3", as the scene is called everywhere else. */
    number: string;
    title: string;
    state: AudioSceneState;
    seconds: number;
    /** Why the last try failed. */
    problem?: string;
}

export interface AudioSequence {
    index: number;
    number: number | string;
    title: string;
    scenes: AudioScene[];
}

export interface AudioProgress {
    /** Written scenes with a recording that matches. */
    pct: number;
    /** The same with the scene that is recorded now in part. */
    barPct: number;
    writtenScenes: number;
    readyScenes: number;
    seconds: number;
    /** What reads the story aloud. */
    engine: string;
    castCount: number;
    voicedCount: number;
    next: AudioScene | null;
    /** Only those with a written scene. */
    sequences: AudioSequence[];
}

/** A run of Audio Autopilot, or the last one after it ended. */
export interface AudioRun {
    currentSeqIdx: number | null;
    currentSceneIdx: number | null;
    activeStageId: string;
    /** How far the scene that is recorded now is. */
    stagePct: number;
    activeSpeaker: string | null;
    /** Why a scene got no audio, by its key "sequence-scene". */
    problems: Record<string, string>;
}

export interface AudioProgressInput {
    story: (Partial<Story> & Record<string, unknown>) | null | undefined;
    recordings: Record<string, { durationSec?: number } | null | undefined>;
    /** Whether a recording still matches the text and the voices. */
    statusOf: (seqIdx: number, sceneIdx: number) => { status: string; reason?: string | null };
    run: AudioRun | null;
    isRunning: boolean;
    settings: Partial<AudioDramaSettings> | null;
}

function stateOf(status: string, reason: string | null | undefined): AudioSceneState {
    if (status === 'ready') return 'ready';
    if (status !== 'stale') return 'open';
    return reason === 'voice_changed' ? 'voice_changed' : 'text_changed';
}

export function audioProgress(input: AudioProgressInput): AudioProgress {
    const { story, recordings, statusOf, run, settings } = input;
    const running = input.isRunning && run ? `${run.currentSeqIdx}-${run.currentSceneIdx}` : null;
    const cast = (story?.cast || []) as Array<CastMember & { voice_seed?: unknown }>;
    const sequences: AudioSequence[] = [];

    (story?.sequences || []).forEach((sequence, seqIdx) => {
        const number = sequence?.number || seqIdx + 1;
        const scenes: AudioScene[] = [];
        (story?.scenes?.[seqIdx] || []).forEach((scene, sceneIdx) => {
            const key = `${seqIdx}-${sceneIdx}`;
            if (!proseEntryText(story?.prose?.[key]).trim()) return;
            const { status, reason } = statusOf(seqIdx, sceneIdx);
            let state = stateOf(status, reason);
            if (key === running) state = 'recording';
            else if (state !== 'ready' && run?.problems[key]) state = 'failed';
            scenes.push({
                seqIdx,
                sceneIdx,
                number: String(scene?.number || `${number}.${sceneIdx + 1}`),
                title: String(scene?.title || ''),
                state,
                seconds: Number(recordings[key]?.durationSec) || 0,
                ...(state === 'failed' ? { problem: run?.problems[key] } : {})
            });
        });
        if (scenes.length > 0) {
            sequences.push({ index: seqIdx, number, title: String(sequence?.title || ''), scenes });
        }
    });

    const all = sequences.flatMap(({ scenes }) => scenes);
    const ready = all.filter(({ state }) => state === 'ready');
    const missing = all.filter(({ state }) => state !== 'ready' && state !== 'recording');
    const part = all.some(({ state }) => state === 'recording')
        ? Math.min(0.99, (run?.stagePct || 0) / 100)
        : 0;
    const share = (scenes: number): number => (all.length > 0 ? Math.round((scenes / all.length) * 100) : 0);
    return {
        pct: share(ready.length),
        barPct: share(ready.length + part),
        writtenScenes: all.length,
        readyScenes: ready.length,
        seconds: ready.reduce((sum, { seconds }) => sum + seconds, 0),
        engine: ttsTierLabel(settings),
        castCount: cast.length,
        voicedCount: cast.filter((person) => person?.vocal_cadence || person?.voice_seed).length,
        // What failed comes after what was not tried.
        next: missing.find(({ state }) => state !== 'failed') || missing[0] || null,
        sequences
    };
}

/** What is being done to the scene that is recorded now. Which line it is at is in the header. */
export function describeRecording(run: AudioRun | null): string {
    if (!run) return '';
    switch (run.activeStageId) {
        case 'casting':
            return 'Choosing the voices';
        case 'synthesis':
            return `Recording ${run.activeSpeaker || ''}`.trim();
        case 'mastering':
            return 'Mixing';
        case 'archiving':
        case 'done':
            return 'Saving';
        default:
            return 'Preparing the script';
    }
}
