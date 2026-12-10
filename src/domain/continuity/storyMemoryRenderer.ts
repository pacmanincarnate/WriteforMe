/**
 * @module domain/continuity/storyMemoryRenderer
 * Deterministic `story.story_so_far` rendering from the Telescoping Pyramid StoryMemory.
 */

import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import {
    ensureStoryMemory,
    extractProseText,
    resolveSequenceParentAct,
    sanitizeScenePlotDelta
} from './storyMemoryCore';
import { isSequenceFullyDrafted } from './storyMemoryMutations';

/**
 * Deterministically renders `story.story_so_far` from the Telescoping Pyramid (`StoryMemory`):
 * - Completed Acts render as `[Act N — Title]: <summary>` (hiding child sequences/scenes).
 * - Completed Sequences in the active Act render as `[Sequence K — Title]: <summary>` (hiding child scenes).
 * - Drafted scenes in the currently in-progress Sequence render as concise `- Scene K.S (Title): <synopsis>` bullets.
 */
export function renderStorySoFar(memoryInput: unknown, story: Record<string, unknown>): string {
    const memory = ensureStoryMemory(memoryInput);
    const proseMap =
        story?.prose && typeof story.prose === 'object'
            ? (story.prose as Record<string, unknown>)
            : {};

    const draftedProseKeys = new Set<string>();
    Object.entries(proseMap).forEach(([key, val]) => {
        if (extractProseText(val)) {
            draftedProseKeys.add(key);
        }
    });

    if (draftedProseKeys.size === 0) {
        return '';
    }

    const actsArr = Array.isArray(story?.acts) ? (story.acts as Record<string, unknown>[]) : [];
    const sequencesArr = Array.isArray(story?.sequences)
        ? (story.sequences as Record<string, unknown>[])
        : [];

    const actTitleByNum = new Map<number, string>();
    actsArr.forEach((act, idx) => {
        const actNum = parseActNumber(act?.number != null ? act.number : idx + 1, idx + 1);
        const title = typeof act?.title === 'string' ? act.title.trim() : '';
        if (title) actTitleByNum.set(actNum, title);
    });

    // Collect all act numbers referenced by sequences, acts memory, or scene memory.
    const actSeqMap = new Map<number, number[]>();
    sequencesArr.forEach((seq, seqIdx) => {
        const actNum = resolveSequenceParentAct(seq, seqIdx, formOf(story));
        const arr = actSeqMap.get(actNum) || [];
        arr.push(seqIdx);
        actSeqMap.set(actNum, arr);
    });

    // Ensure scene entries whose sequence isn't in `sequencesArr` (e.g., partial fixtures) still render.
    const orphanSeqIndices = new Set<number>();
    Object.values(memory.scenes).forEach((sc) => {
        if (sc.seqIdx >= sequencesArr.length) {
            orphanSeqIndices.add(sc.seqIdx);
        }
    });
    orphanSeqIndices.forEach((seqIdx) => {
        const actNum = actForSequence(seqIdx + 1, formOf(story));
        const arr = actSeqMap.get(actNum) || [];
        if (!arr.includes(seqIdx)) {
            arr.push(seqIdx);
            actSeqMap.set(actNum, arr);
        }
    });

    Object.keys(memory.acts).forEach((k) => {
        const actNum = parseInt(k, 10);
        if (Number.isFinite(actNum) && !actSeqMap.has(actNum)) {
            actSeqMap.set(actNum, []);
        }
    });

    const sortedActNums = Array.from(actSeqMap.keys()).sort((a, b) => a - b);
    const sections: string[] = [];

    if (
        memory.manualBaseText &&
        Object.keys(memory.acts).length === 0 &&
        Object.keys(memory.sequences).length === 0
    ) {
        const cleanManual = sanitizeScenePlotDelta(memory.manualBaseText);
        if (cleanManual) sections.push(cleanManual);
    }

    for (const actNum of sortedActNums) {
        const actEntry = memory.acts[String(actNum)];
        if (actEntry?.summary) {
            const actTitle = actTitleByNum.get(actNum) || actEntry.title;
            const heading = actTitle ? `[Act ${actNum} — ${actTitle}]:` : `[Act ${actNum}]:`;
            sections.push(`${heading}\n${actEntry.summary.trim()}`);
            continue;
        }

        const seqIndices = (actSeqMap.get(actNum) || []).slice().sort((a, b) => a - b);
        for (const seqIdx of seqIndices) {
            const seqObj = sequencesArr[seqIdx];
            const seqNum = Number(seqObj?.number) || seqIdx + 1;
            const seqTitle = typeof seqObj?.title === 'string' ? seqObj.title.trim() : '';
            const seqEntry = memory.sequences[String(seqIdx)];

            if (seqEntry?.summary && isSequenceFullyDrafted(story, seqIdx)) {
                const resolvedTitle = seqTitle || seqEntry.title;
                const heading = resolvedTitle
                    ? `[Sequence ${seqNum} — ${resolvedTitle}]:`
                    : `[Sequence ${seqNum}]:`;
                sections.push(`${heading}\n${seqEntry.summary.trim()}`);
                continue;
            }

            const sceneEntries = Object.values(memory.scenes)
                .filter((sc) => {
                    if (sc.seqIdx !== seqIdx) return false;
                    return (
                        draftedProseKeys.has(sc.key) ||
                        draftedProseKeys.has(`${sc.seqIdx}-0-${sc.sceneIdx}`)
                    );
                })
                .sort((a, b) => a.sceneIdx - b.sceneIdx);

            if (sceneEntries.length > 0) {
                const heading = seqTitle
                    ? `[Sequence ${seqNum} — ${seqTitle} — Recent Scenes]:`
                    : `[Sequence ${seqNum} — Recent Scenes]:`;
                const bullets = sceneEntries.map(
                    (sc) => `- Scene ${sc.sceneNumber} (${sc.title}): ${sc.synopsis}`
                );
                sections.push(`${heading}\n${bullets.join('\n')}`);
            }
        }
    }

    if (sections.length === 0 && memory.manualBaseText) {
        return sanitizeScenePlotDelta(memory.manualBaseText);
    }

    return sections.join('\n\n').trim();
}
