/**
 * @module domain/story/storySequenceReindex
 * Sequence-to-act defaults, act number parsing, and immutable sequence insert/delete reindexing.
 */

import type { Story } from '@/types';

export const SEQUENCE_DEFAULT_FUNCTIONS: readonly string[] = [
    'Status Quo & Inciting Disruption',
    'Predicament, Resistance & Lock-In',
    'First Attempt & Early Friction',
    'Escalating Tests & Midpoint Shift',
    'Proactive Push & Counter-Pressure',
    'Compounding Fallout & Lowest Point',
    'Regroup, Renewed Resolve & Climax Threshold',
    'Climax & Resonant Resolution'
];

export const SEQUENCE_ACT_MAP: readonly number[] = [1, 1, 2, 2, 2, 2, 3, 3];

/**
 * Single source of truth for inferring a sequence's act when `parent_act` is absent.
 * Takes the 1-based sequence number; sequences beyond the 8-sequence model default to Act 3.
 */
export function actForSequence(seqNumber: number): number {
    return SEQUENCE_ACT_MAP[seqNumber - 1] || 3;
}

/** Parses and normalizes act numbers from integers, strings, or Roman numerals. */
export function parseActNumber(value: unknown, fallback = 1): number {
    if (typeof value === 'number' && !isNaN(value) && value > 0) return value;
    if (value === null || value === undefined) return fallback;
    const str = String(value).trim();
    if (!str) return fallback;
    const directNum = parseInt(str, 10);
    if (!isNaN(directNum) && directNum > 0 && String(directNum) === str) return directNum;
    const clean = str.toUpperCase().replace(/^ACT\s*/i, '').trim();
    if (/^(?:III\b|3\b)/.test(clean)) return 3;
    if (/^(?:II\b|2\b)/.test(clean)) return 2;
    if (/^(?:IV\b|4\b)/.test(clean)) return 4;
    if (/^(?:V\b|5\b)/.test(clean)) return 5;
    if (/^(?:I\b|1\b)/.test(clean)) return 1;
    const cleanNum = parseInt(clean, 10);
    if (!isNaN(cleanNum) && cleanNum > 0) return cleanNum;
    if (!isNaN(directNum) && directNum > 0) return directNum;
    return fallback;
}

/**
 * Reindexes sequences, scenes, beats, prose, and length-control maps immutably
 * when inserting a new sequence at `insertIdx`.
 */
export function reindexStoryForSequenceInsert<T extends Partial<Story> & Record<string, unknown>>(
    story: T,
    insertIdx: number,
    newSequence: Record<string, unknown>
): T {
    const original = (story.sequences || []) as Array<Record<string, unknown>>;
    if (!Number.isInteger(insertIdx) || insertIdx < 0 || insertIdx > original.length) {
        throw new Error('Invalid sequence insertion index.');
    }
    const sequences: Array<Record<string, unknown> & { parent_act: number }> = original.map((seq, idx) => ({
        ...seq,
        parent_act: parseActNumber(
            seq.parent_act != null ? seq.parent_act : actForSequence(idx + 1),
            actForSequence(idx + 1)
        )
    }));
    sequences.splice(insertIdx, 0, {
        ...newSequence,
        parent_act: parseActNumber(
            newSequence.parent_act != null ? newSequence.parent_act : actForSequence(insertIdx + 1),
            actForSequence(insertIdx + 1)
        )
    });

    const scenes: Record<string, unknown[]> = {};
    Object.entries((story.scenes || {}) as Record<string, Array<Record<string, unknown>>>).forEach(
        ([key, list]) => {
            const oldIdx = Number(key);
            const nextIdx = oldIdx >= insertIdx ? oldIdx + 1 : oldIdx;
            scenes[String(nextIdx)] = list.map((scene, sceneIdx) => ({
                ...scene,
                id: `${nextIdx + 1}.${sceneIdx + 1}`,
                number: `${nextIdx + 1}.${sceneIdx + 1}`,
                ...(scene.parent_sequence !== undefined ? { parent_sequence: nextIdx + 1 } : {})
            }));
        }
    );
    scenes[String(insertIdx)] = [];

    const rekey = (map: Record<string, unknown> | undefined) =>
        Object.fromEntries(
            Object.entries(map || {}).map(([key, value]) => {
                const match = /^(\d+)-(.*)$/.exec(key);
                if (!match) return [key, value];
                const oldIdx = Number(match[1]);
                return [`${oldIdx >= insertIdx ? oldIdx + 1 : oldIdx}-${match[2]}`, value];
            })
        );

    const nextLengthSequences: Record<string, unknown> = {};
    const lcSeqs = (story.length_control as { sequences?: Record<string, unknown> } | undefined)?.sequences;
    Object.entries(lcSeqs || {}).forEach(([key, value]) => {
        const oldIdx = Number(key);
        if (!Number.isInteger(oldIdx)) return;
        nextLengthSequences[String(oldIdx >= insertIdx ? oldIdx + 1 : oldIdx)] = value;
    });

    return {
        ...story,
        sequences: sequences.map((seq, idx) => ({ ...seq, number: idx + 1 })),
        scenes,
        beats: rekey(story.beats as Record<string, unknown> | undefined),
        prose: rekey(story.prose as Record<string, unknown> | undefined),
        ...(story.length_control
            ? { length_control: { ...story.length_control, sequences: nextLengthSequences } }
            : {})
    };
}

/**
 * Reindexes sequences, scenes, beats, prose, and length-control maps immutably
 * when removing a sequence at `deleteIdx`.
 */
export function reindexStoryForSequenceDelete<T extends Partial<Story> & Record<string, unknown>>(
    story: T,
    deleteIdx: number
): T {
    const original = (story.sequences || []) as Array<Record<string, unknown>>;
    if (!Number.isInteger(deleteIdx) || deleteIdx < 0 || deleteIdx >= original.length) {
        throw new Error('Invalid sequence deletion index.');
    }
    const sequences = original.map((seq, idx) => ({
        ...seq,
        parent_act: parseActNumber(seq.parent_act, actForSequence(idx + 1))
    }));
    sequences.splice(deleteIdx, 1);

    const scenes: Record<string, unknown[]> = {};
    Object.entries((story.scenes || {}) as Record<string, Array<Record<string, unknown>>>).forEach(
        ([key, list]) => {
            const oldIdx = Number(key);
            if (oldIdx === deleteIdx) return;
            const nextIdx = oldIdx > deleteIdx ? oldIdx - 1 : oldIdx;
            scenes[String(nextIdx)] = list.map((scene, sceneIdx) => ({
                ...scene,
                id: `${nextIdx + 1}.${sceneIdx + 1}`,
                number: `${nextIdx + 1}.${sceneIdx + 1}`,
                ...(scene.parent_sequence !== undefined ? { parent_sequence: nextIdx + 1 } : {})
            }));
        }
    );

    const rekey = (map: Record<string, unknown> | undefined) =>
        Object.fromEntries(
            Object.entries(map || {}).flatMap(([key, value]) => {
                const match = /^(\d+)-(.*)$/.exec(key);
                if (!match) return [[key, value]];
                const oldIdx = Number(match[1]);
                if (oldIdx === deleteIdx) return [];
                return [[`${oldIdx > deleteIdx ? oldIdx - 1 : oldIdx}-${match[2]}`, value]];
            })
        );

    const nextLengthSequences: Record<string, unknown> = {};
    const lcSeqs = (story.length_control as { sequences?: Record<string, unknown> } | undefined)?.sequences;
    Object.entries(lcSeqs || {}).forEach(([key, value]) => {
        const oldIdx = Number(key);
        if (!Number.isInteger(oldIdx) || oldIdx === deleteIdx) return;
        nextLengthSequences[String(oldIdx > deleteIdx ? oldIdx - 1 : oldIdx)] = value;
    });

    return {
        ...story,
        sequences: sequences.map((seq, idx) => ({ ...seq, number: idx + 1 })),
        scenes,
        beats: rekey(story.beats as Record<string, unknown> | undefined),
        prose: rekey(story.prose as Record<string, unknown> | undefined),
        ...(story.length_control
            ? { length_control: { ...story.length_control, sequences: nextLengthSequences } }
            : {})
    };
}

/** Predicate identifying deprecated Valence Shift / Emotional Arc ledger entries. */
export function isLegacyValenceEntry(e: Record<string, unknown> | null | undefined): boolean {
    return (
        !!e &&
        (e.category === 'Valence Shift' ||
            e.category === 'Emotional Arc' ||
            String(e.key || '').startsWith('Valence (') ||
            String(e.key || '').startsWith('Scene Emotional Trajectory'))
    );
}
