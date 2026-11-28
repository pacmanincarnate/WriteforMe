import { beforeEach, describe, expect, it } from 'vitest';
import {
    commonPrefixLength,
    forgetSharedPrefixes,
    SHARED_PREFIX_MIN_CHARS,
    SHARED_PREFIX_WINDOW_MS,
    sharedPrefixPoints
} from '@/domain/prompt/sharedPrefix';

const shared = `${'The world bible says a great deal about the harbour.\n'.repeat(200)}`;
const T0 = 1_000_000;

beforeEach(() => forgetSharedPrefixes());

const points = (key: string, prompt: string, now: number, marked: number | null = null) =>
    sharedPrefixPoints(key, prompt, marked, now);

describe('sharedPrefixPoints', () => {
    it('counts the characters two prompts share from the start', () => {
        expect(commonPrefixLength('abcdef', 'abcxyz')).toBe(3);
        expect(commonPrefixLength('abc', 'abcdef')).toBe(3);
        expect(commonPrefixLength('', 'abc')).toBe(0);
    });

    it('marks nothing on a first call, then the shared start, then reuses the same point', () => {
        expect(shared.length).toBeGreaterThan(SHARED_PREFIX_MIN_CHARS);
        expect(points('step', `${shared}Plan sequence 1.`, T0)).toEqual([]);
        expect(points('step', `${shared}Plan sequence 2.`, T0 + 1000)).toEqual([shared.length]);
        // A third prompt that shares a little more still reads back the same start.
        expect(points('step', `${shared}Plan sequence 22.`, T0 + 2000)).toEqual([shared.length]);
    });

    it('ends the shared start at a line break, never inside a line', () => {
        points('step', `${shared}<scene number="1">alpha</scene>`, T0);
        expect(points('step', `${shared}<scene number="2">beta</scene>`, T0 + 1)).toEqual([shared.length]);
    });

    it('covers a retry that adds a note to the end of the same prompt', () => {
        const first = `${shared}Plan the scenes.\n`;
        points('step', first, T0);
        expect(points('step', `${first}RETRY: you returned too few scenes.`, T0 + 1)).toEqual([first.length]);
    });

    it('marks nothing when the start changes, the shared part is short, or the step went quiet', () => {
        points('a', `Section 1\n${shared}`, T0);
        expect(points('a', `Section 2\n${shared}`, T0 + 1)).toEqual([]);

        points('b', 'short shared\nfirst', T0);
        expect(points('b', 'short shared\nsecond', T0 + 1)).toEqual([]);

        points('c', `${shared}one`, T0);
        expect(points('c', `${shared}two`, T0 + SHARED_PREFIX_WINDOW_MS + 1)).toEqual([]);
    });

    it('keeps steps apart and finds a new point when the old one stops fitting', () => {
        points('planner', `${shared}one`, T0);
        expect(points('review', `${shared}two`, T0 + 1)).toEqual([]);

        expect(points('planner', `${shared}two`, T0 + 2)).toEqual([shared.length]);
        const half = shared.slice(0, shared.length / 2);
        expect(points('planner', `${half}A different second half.\n${'x'.repeat(50)}`, T0 + 3)).toEqual([
            half.length
        ]);
    });

    it('marks nothing when the whole prompt is the shared part', () => {
        points('step', shared, T0);
        expect(points('step', shared, T0 + 1)).toEqual([]);
    });

    it('reads the last point and writes a further one when the shared start has grown', () => {
        const cast = shared;
        const soFar = (scenes: number) => 'A scene summary that runs to a full line of the story so far.\n'.repeat(scenes * 80);
        const scene = (n: number) => `${cast}${soFar(n)}<scene_blueprint>Scene ${n}</scene_blueprint>\n`;
        expect(points('writer', scene(1), T0)).toEqual([]);
        const first = cast.length + soFar(1).length;
        expect(points('writer', scene(2), T0 + 1)).toEqual([first]);
        // Scene 3 reads what scene 2 wrote and writes up to the end of what it shares with scene 2.
        const second = cast.length + soFar(2).length;
        expect(points('writer', scene(3), T0 + 2)).toEqual([first, second]);
        expect(points('writer', scene(4), T0 + 3)).toEqual([second, cast.length + soFar(3).length]);
    });

    it('stays ahead of the builder mark, and reads that mark back on a rewrite', () => {
        const mark = shared.length + 5000;
        const scene = (n: number) => `${shared}${'y'.repeat(4999)}\n<scene>${n}</scene>`;
        expect(points('writer', scene(1), T0, mark)).toEqual([]);
        // The same scene again shares everything up to the mark, which is sent by the caller.
        expect(points('writer', `${scene(1)} Rewrite it.`, T0 + 1, mark)).toEqual([]);
        // A shorter mark: the shared start reaches past it, so nothing is added before it.
        expect(points('other', scene(1), T0, shared.length)).toEqual([]);
        expect(points('other', scene(2), T0 + 1, shared.length)).toEqual([]);
        // A later call with a mark further on reads the earlier mark back.
        expect(points('other', scene(3), T0 + 2, mark + 20)).toEqual([shared.length, mark]);
    });
});
