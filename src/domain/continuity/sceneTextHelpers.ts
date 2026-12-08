/**
 * @module domain/continuity/sceneTextHelpers
 * Shared scene/sequence text helpers: prose tail extraction, sequence scene resolution,
 * and present-cast formatting.
 */

import type { Story } from '@/types';
import { cleanCharacterNames } from './characterNames';

/** Extracts the trailing `wordLimit` words of a prose string or entry object. */
export function extractProseTextTail(proseEntry: unknown, wordLimit = 350): string {
    let text = '';
    if (typeof proseEntry === 'string') text = proseEntry;
    else if (proseEntry && typeof proseEntry === 'object') {
        const p = proseEntry as Record<string, unknown>;
        text = String(p.final || p.prose || p.draft || '');
    }
    text = String(text || '').trim();
    if (!text) return '';
    const words = text.split(/\s+/);
    if (words.length <= wordLimit) return text;
    return '...' + words.slice(-wordLimit).join(' ');
}

/** Resolves a sequence's scenes array across legacy (`0-0`, `seq-0`) and canonical keys. */
export function getSequenceScenesList(
    storyObj: Partial<Story> | Record<string, unknown> = {},
    targetSeqIdx = 0
): Array<Record<string, unknown>> {
    const scenesMap = (storyObj?.scenes || {}) as Record<
        string,
        Array<Record<string, unknown>> | undefined
    >;
    return (
        scenesMap[`${targetSeqIdx}`] ||
        scenesMap[`${targetSeqIdx}-0`] ||
        scenesMap[`0-${targetSeqIdx}`] ||
        (targetSeqIdx === 0 ? scenesMap['0-0'] : undefined) ||
        []
    );
}

/** Formats present cast names for a scene object while filtering placeholder tokens. */
export function formatSceneCharactersList(scene: Record<string, unknown> | null | undefined = {}): string {
    if (!scene) return '';
    const toCleanList = cleanCharacterNames;
    const pres = toCleanList(scene.characters_present);
    return pres.join(', ');
}