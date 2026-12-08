/**
 * @module domain/audio/sequenceAudioPlan
 * Deterministic scene prose hashing for cache invalidation and deduplicated audio
 * stitching/export planning across sequences and stories.
 */

import type {
    AudioExportSlot,
    AudioStorageRecordLike,
    AudioStoryLike,
    SequenceAudioPlanItem,
    SequenceAudioPlanResult,
    StoryAudioExportPlan
} from './voiceProfileTypes';

/** Computes a deterministic hex FNV-1a digest of scene prose for audio cache invalidation. */
export function computeSceneProseHash(text: unknown): string {
    const str = String(text || '').trim();
    if (!str) return 'empty';
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16);
}

/** Builds a deduplicated audio stitching plan for one sequence from scene and sequence recordings. */
export function resolveSequenceAudioPlan(
    story: AudioStoryLike | null | undefined,
    sequenceIndex: number,
    sceneRecords: AudioStorageRecordLike[] = [],
    seqRecord: AudioStorageRecordLike | null = null
): SequenceAudioPlanResult {
    const safeSeq = Number(sequenceIndex);
    const seq = (story?.sequences || [])[safeSeq] || { number: safeSeq + 1, title: '' };
    const seqNum = Number(seq.number) || safeSeq + 1;
    const rawTitle = String(seq.title || `Sequence ${seqNum}`).trim();
    const seqTitle = rawTitle.replace(/^Sequence\s+\d+[:\s-]*/i, '').trim() || rawTitle;

    const rawScenes =
        (story?.scenes && (story.scenes[safeSeq] || story.scenes[String(safeSeq)])) || [];
    const sceneList = Array.isArray(rawScenes) ? rawScenes : [];
    const totalScenes = sceneList.length;

    const sceneMap = new Map<number, AudioStorageRecordLike>();
    (sceneRecords || []).forEach((rec) => {
        if (!rec || !rec.blob || Number(rec.seqIdx) !== safeSeq) return;
        const scIdx = Number(rec.sceneIdx);
        if (isNaN(scIdx) || scIdx < 0) return;
        if (totalScenes > 0 && scIdx >= totalScenes) return;
        sceneMap.set(scIdx, rec);
    });
    const validSceneIndices = Array.from(sceneMap.keys()).sort((a, b) => a - b);
    const sceneSet = new Set(validSceneIndices);

    const hasSeqBlob = Boolean(seqRecord && seqRecord.blob && Number(seqRecord.seqIdx ?? safeSeq) === safeSeq);
    const rawSeqIncluded =
        hasSeqBlob && Array.isArray(seqRecord?.includedSceneIndices) && seqRecord.includedSceneIndices.length > 0
            ? seqRecord.includedSceneIndices
            : hasSeqBlob && totalScenes > 0
              ? Array.from({ length: totalScenes }, (_, i) => i)
              : [];
    const seqCoveredIndices = Array.from(
        new Set(
            rawSeqIncluded
                .map(Number)
                .filter((i) => !isNaN(i) && i >= 0 && (totalScenes === 0 || i < totalScenes))
        )
    ).sort((a, b) => a - b);
    const seqSet = new Set(seqCoveredIndices);

    const everySeqSceneHasIndividual =
        seqCoveredIndices.length > 0 && seqCoveredIndices.every((i) => sceneSet.has(i));

    let items: SequenceAudioPlanItem[];
    let coveredSceneIndices: number[];
    let usedSequenceRecord: boolean;

    if (!hasSeqBlob || seqCoveredIndices.length === 0 || everySeqSceneHasIndividual) {
        items = validSceneIndices.map((scIdx, idx) => ({
            blob: sceneMap.get(scIdx)!.blob!,
            seqIdx: safeSeq,
            sceneIdx: scIdx,
            label: `Scene ${seqNum}.${scIdx + 1}`,
            pauseAfterMs: idx < validSceneIndices.length - 1 ? 2000 : null
        }));
        coveredSceneIndices = validSceneIndices;
        usedSequenceRecord = false;
    } else {
        const minSeqCovered = seqCoveredIndices[0];
        const nonOverlapping = validSceneIndices.filter((scIdx) => !seqSet.has(scIdx));
        const beforeSeq = nonOverlapping.filter((scIdx) => scIdx < minSeqCovered);
        const afterSeq = nonOverlapping.filter((scIdx) => scIdx >= minSeqCovered);

        const rawItems: Array<Omit<SequenceAudioPlanItem, 'pauseAfterMs'>> = [
            ...beforeSeq.map((scIdx) => ({
                blob: sceneMap.get(scIdx)!.blob!,
                seqIdx: safeSeq,
                sceneIdx: scIdx,
                label: `Scene ${seqNum}.${scIdx + 1}`
            })),
            {
                blob: seqRecord!.blob!,
                seqIdx: safeSeq,
                isSequenceBlob: true,
                coveredIndices: seqCoveredIndices,
                label: `Sequence ${seqNum}`
            },
            ...afterSeq.map((scIdx) => ({
                blob: sceneMap.get(scIdx)!.blob!,
                seqIdx: safeSeq,
                sceneIdx: scIdx,
                label: `Scene ${seqNum}.${scIdx + 1}`
            }))
        ];
        items = rawItems.map((it, idx) => ({
            ...it,
            pauseAfterMs: idx < rawItems.length - 1 ? 2000 : null
        }));
        coveredSceneIndices = Array.from(new Set([...seqCoveredIndices, ...validSceneIndices])).sort(
            (a, b) => a - b
        );
        usedSequenceRecord = true;
    }

    const coveredSet = new Set(coveredSceneIndices);
    let status: SequenceAudioPlanResult['status'];
    let missingIndices: number[] = [];
    let internalMissingIndices: number[] = [];
    let trailingMissingIndices: number[] = [];

    if (totalScenes === 0) {
        status = items.length > 0 ? 'complete' : 'none';
    } else if (coveredSceneIndices.length === 0) {
        status = 'none';
        missingIndices = Array.from({ length: totalScenes }, (_, i) => i);
        trailingMissingIndices = missingIndices;
    } else {
        missingIndices = Array.from({ length: totalScenes }, (_, i) => i).filter(
            (i) => !coveredSet.has(i)
        );
        const maxCovered = coveredSceneIndices[coveredSceneIndices.length - 1];
        internalMissingIndices = missingIndices.filter((i) => i < maxCovered);
        trailingMissingIndices = missingIndices.filter((i) => i >= maxCovered);
        if (missingIndices.length === 0) {
            status = 'complete';
        } else if (internalMissingIndices.length > 0) {
            status = 'missing_in_structure';
        } else {
            status = 'incomplete';
        }
    }

    return {
        seqIdx: safeSeq,
        seqNum,
        seqTitle,
        totalScenes,
        items,
        coveredSceneIndices,
        coveredSet,
        missingIndices,
        internalMissingIndices,
        trailingMissingIndices,
        status,
        usedSequenceRecord
    };
}

/** Formats missing audio slots across sequences into a concise summary string. */
export function formatMissingAudioSlotsSummary(
    missingSlots: AudioExportSlot[] | null | undefined,
    seqPlans: SequenceAudioPlanResult[] | null | undefined
): string {
    if (!missingSlots || missingSlots.length === 0) return '';
    const planBySeq = new Map((seqPlans || []).map((p) => [p.seqIdx, p]));
    const grouped = new Map<number, AudioExportSlot[]>();
    missingSlots.forEach((slot) => {
        if (!grouped.has(slot.seqIdx)) grouped.set(slot.seqIdx, []);
        grouped.get(slot.seqIdx)!.push(slot);
    });

    const parts: string[] = [];
    grouped.forEach((slotsForSeq, sIdx) => {
        const plan = planBySeq.get(sIdx);
        const seqNum = plan ? plan.seqNum : sIdx + 1;
        if (!plan || plan.totalScenes === 0 || slotsForSeq.length >= plan.totalScenes) {
            parts.push(
                plan && plan.totalScenes > 0
                    ? `Sequence ${seqNum} (all ${plan.totalScenes} scenes)`
                    : `Sequence ${seqNum}`
            );
        } else {
            const labels = slotsForSeq.map((s) => s.label);
            parts.push(labels.length === 1 ? `Scene ${labels[0]}` : `Scenes ${labels.join(', ')}`);
        }
    });

    if (parts.length <= 6) return parts.join('; ');
    return `${parts.slice(0, 6).join('; ')}, and ${parts.length - 6} more`;
}

/**
 * Builds the full-novel audio stitching plan across all sequences and scenes,
 * preventing scene duplication and distinguishing trailing gaps from structural gaps.
 */
export function buildStoryAudioExportPlan(
    story: AudioStoryLike | null | undefined,
    allSceneRecords: AudioStorageRecordLike[] = [],
    allSeqRecords: AudioStorageRecordLike[] = []
): StoryAudioExportPlan {
    const sequences = Array.isArray(story?.sequences) ? story.sequences : [];
    const sceneKeysMax = Object.keys(story?.scenes || {})
        .map((k) => Number(k) + 1)
        .filter((n) => !isNaN(n) && n > 0)
        .reduce((max, n) => Math.max(max, n), 0);
    const totalSeqs = Math.max(sequences.length, sceneKeysMax);

    const scenesBySeq = new Map<number, AudioStorageRecordLike[]>();
    (allSceneRecords || []).forEach((rec) => {
        if (!rec || !rec.blob) return;
        const sIdx = Number(rec.seqIdx);
        if (isNaN(sIdx) || sIdx < 0) return;
        if (!scenesBySeq.has(sIdx)) scenesBySeq.set(sIdx, []);
        scenesBySeq.get(sIdx)!.push(rec);
    });

    const seqRecordBySeq = new Map<number, AudioStorageRecordLike>();
    (allSeqRecords || []).forEach((rec) => {
        if (!rec || !rec.blob) return;
        const sIdx = Number(rec.seqIdx);
        if (!isNaN(sIdx) && sIdx >= 0) {
            seqRecordBySeq.set(sIdx, rec);
        }
    });

    const seqPlans: SequenceAudioPlanResult[] = [];
    for (let sIdx = 0; sIdx < totalSeqs; sIdx++) {
        seqPlans.push(
            resolveSequenceAudioPlan(
                story,
                sIdx,
                scenesBySeq.get(sIdx) || [],
                seqRecordBySeq.get(sIdx) || null
            )
        );
    }

    const slots: AudioExportSlot[] = [];
    seqPlans.forEach((p) => {
        if (p.totalScenes === 0) {
            slots.push({
                type: 'sequence',
                seqIdx: p.seqIdx,
                seqNum: p.seqNum,
                label: `Sequence ${p.seqNum}`,
                hasAudio: p.items.length > 0
            });
        } else {
            for (let scIdx = 0; scIdx < p.totalScenes; scIdx++) {
                slots.push({
                    type: 'scene',
                    seqIdx: p.seqIdx,
                    sceneIdx: scIdx,
                    seqNum: p.seqNum,
                    label: `${p.seqNum}.${scIdx + 1}`,
                    hasAudio: p.coveredSet.has(scIdx)
                });
            }
        }
    });

    const nonEmptyPlans = seqPlans.filter((p) => p.items.length > 0);
    const items: SequenceAudioPlanItem[] = [];
    nonEmptyPlans.forEach((p, planIdx) => {
        const isLastPlan = planIdx === nonEmptyPlans.length - 1;
        p.items.forEach((it, itemIdx) => {
            const isLastInPlan = itemIdx === p.items.length - 1;
            items.push({
                ...it,
                pauseAfterMs: isLastInPlan ? (isLastPlan ? null : 2500) : (it.pauseAfterMs ?? 2000)
            });
        });
    });

    let lastCoveredSlotIdx = -1;
    for (let i = slots.length - 1; i >= 0; i--) {
        if (slots[i].hasAudio) {
            lastCoveredSlotIdx = i;
            break;
        }
    }

    const missingBeforeLast =
        lastCoveredSlotIdx >= 0 ? slots.slice(0, lastCoveredSlotIdx).filter((s) => !s.hasAudio) : [];
    const missingAfterLast =
        lastCoveredSlotIdx >= 0 ? slots.slice(lastCoveredSlotIdx + 1).filter((s) => !s.hasAudio) : slots;

    let status: StoryAudioExportPlan['status'];
    if (items.length === 0) {
        status = 'none';
    } else if (missingBeforeLast.length > 0) {
        status = 'missing_in_structure';
    } else if (missingAfterLast.length > 0) {
        status = 'incomplete';
    } else {
        status = 'complete';
    }

    const totalOutlinedScenes = seqPlans.reduce((sum, p) => sum + p.totalScenes, 0);
    const coveredSceneCount = seqPlans.reduce((sum, p) => sum + p.coveredSceneIndices.length, 0);
    const coveredSeqCount = nonEmptyPlans.length;

    return {
        status,
        items,
        seqPlans,
        totalOutlinedScenes,
        coveredSceneCount,
        totalSeqs,
        coveredSeqCount,
        missingBeforeLast,
        missingAfterLast,
        missingBeforeSummary: formatMissingAudioSlotsSummary(missingBeforeLast, seqPlans),
        missingAfterSummary: formatMissingAudioSlotsSummary(missingAfterLast, seqPlans)
    };
}
