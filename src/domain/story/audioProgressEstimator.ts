/**
 * @module domain/story/audioProgressEstimator
 * Audio Production Control Center progress estimator and recent story artifact selectors.
 */

import type { CastMember, Story } from '@/types';
import { TTS_PIPELINE_TIERS } from '@/config';
import { AUDIO_PRODUCTION_STAGE_ORDER } from './progressFormatters';

/**
 * Computes Audio Production Control Center progress, per-sequence audio matrix,
 * voice casting coverage, and 5-stage live status for Audio Autopilot.
 */
export function computeAudioProductionEstimate(
    story: (Partial<Story> & Record<string, unknown>) | null | undefined,
    availableSceneAudioMap: Record<string, Record<string, unknown>> = {},
    getSceneAudioStatus: ((sq: number, scIdx: number) => { status?: string } | null) | null = null,
    audioAutopilotProgress: Record<string, unknown> | null = null,
    audioDramaSettings: Record<string, unknown> | null = null,
    isAudioAutopilotRunning = false
): Record<string, unknown> {
    const tiers = Array.isArray(TTS_PIPELINE_TIERS) ? TTS_PIPELINE_TIERS : [];
    const activeTier =
        tiers.find((t) => t.id === audioDramaSettings?.backend) ||
        tiers[Number(audioDramaSettings?.pipelineTier)] ||
        { shortLabel: 'Hybrid Breeze 2 & Drama-3' };
    const backendLabel =
        (audioAutopilotProgress?.backendLabel as string | undefined) ||
        activeTier.shortLabel ||
        'Hybrid Breeze 2 & Drama-3';

    const cast =
        Array.isArray(story?.cast) && story!.cast!.length > 0
            ? story!.cast!
            : Array.isArray(story?.characters)
              ? story!.characters!
              : [];
    const voicedCastCount = cast.filter((c) => Boolean(c && (c.vocal_cadence || c.voice_seed))).length;
    const narratorReady = Boolean(story?.narrator_vocal_cadence);

    const seqs = Array.isArray(story?.sequences) ? story!.sequences! : [];
    const scenesMap = (story?.scenes || {}) as Record<string, Array<Record<string, unknown>>>;
    const proseMap = (story?.prose || {}) as Record<string, unknown>;
    const errorIds = new Set<string>(
        Array.isArray(audioAutopilotProgress?.errorSceneIds)
            ? (audioAutopilotProgress!.errorSceneIds as string[])
            : []
    );

    const seqGroups: Array<Record<string, unknown>> = [];
    let totalDrafted = 0;
    let readyCount = 0;
    let staleCount = 0;
    let pendingCount = 0;
    let errorCount = 0;
    let totalDurationSec = 0;
    let totalSizeBytes = 0;
    let nextAudioScene: Record<string, unknown> | null = null;
    let latestSavedAudio: Record<string, unknown> | null = null;

    const extractProse = (sq: number, scIdx: number): string => {
        const raw = proseMap[`${sq}-${scIdx}`];
        if (!raw) return '';
        const rec = typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
        const str = typeof raw === 'string' ? raw : rec?.final || rec?.draft || rec?.text || rec?.content || '';
        return typeof str === 'string' ? str.trim() : '';
    };

    seqs.forEach((seqObj, sq) => {
        const rawScenes = scenesMap[`${sq}`] || scenesMap[sq] || [];
        const sceneList = Array.isArray(rawScenes) ? rawScenes : [];
        const draftedScenes: Array<Record<string, unknown>> = [];

        sceneList.forEach((sc, scIdx) => {
            const proseText = extractProse(sq, scIdx);
            if (!proseText) return;
            totalDrafted++;
            const sId = `${sq}-${scIdx}`;
            const meta = availableSceneAudioMap?.[sId] || null;

            let rawStatus = 'none';
            if (typeof getSceneAudioStatus === 'function') {
                rawStatus = getSceneAudioStatus(sq, scIdx)?.status || 'none';
            } else if (meta) {
                rawStatus = 'ready';
            }

            const isCurrentlyRendering = Boolean(
                isAudioAutopilotRunning &&
                    audioAutopilotProgress?.currentSeqIdx === sq &&
                    audioAutopilotProgress?.currentSceneIdx === scIdx
            );

            let status = rawStatus === 'ready' ? 'ready' : rawStatus === 'stale' ? 'stale' : 'pending';
            if (isCurrentlyRendering) {
                status = 'rendering';
            } else if (errorIds.has(sId) && status !== 'ready') {
                status = 'error';
            }

            if (status === 'ready') readyCount++;
            else if (status === 'stale') staleCount++;
            else if (status === 'error') errorCount++;
            else if (status === 'pending') pendingCount++;

            if (meta) {
                totalDurationSec += Number(meta.durationSec) || 0;
                totalSizeBytes += Number(meta.sizeBytes) || 0;
                const updatedAt = Number(meta.updatedAt) || 0;
                if (!latestSavedAudio || updatedAt >= (Number(latestSavedAudio.updatedAt) || 0)) {
                    latestSavedAudio = {
                        seqIdx: sq,
                        sceneIdx: scIdx,
                        label: `${seqObj?.number || sq + 1}.${scIdx + 1}`,
                        seqTitle: seqObj?.title || `Sequence ${sq + 1}`,
                        sceneTitle: sc?.title || `Scene ${scIdx + 1}`,
                        durationSec: Number(meta.durationSec) || 0,
                        sizeBytes: Number(meta.sizeBytes) || 0,
                        cueCount: Number(meta.cueCount) || 0,
                        updatedAt
                    };
                }
            }

            const sceneItem: Record<string, unknown> = {
                seqIdx: sq,
                sceneIdx: scIdx,
                label: `${seqObj?.number || sq + 1}.${scIdx + 1}`,
                title: sc?.title || `Scene ${scIdx + 1}`,
                seqTitle: seqObj?.title || `Sequence ${sq + 1}`,
                status,
                durationSec: Number(meta?.durationSec) || 0,
                sizeBytes: Number(meta?.sizeBytes) || 0,
                cueCount: Number(meta?.cueCount) || 0,
                updatedAt: Number(meta?.updatedAt) || 0
            };
            draftedScenes.push(sceneItem);

            if (!nextAudioScene && (status === 'stale' || status === 'pending')) {
                nextAudioScene = sceneItem;
            }
        });

        if (draftedScenes.length > 0) {
            seqGroups.push({
                seqIdx: sq,
                number: seqObj?.number || sq + 1,
                title: seqObj?.title || `Sequence ${sq + 1}`,
                scenes: draftedScenes
            });
        }
    });

    let fractionalActive = 0;
    if (
        isAudioAutopilotRunning &&
        audioAutopilotProgress?.currentSeqIdx !== null &&
        audioAutopilotProgress?.currentSeqIdx !== undefined &&
        audioAutopilotProgress?.currentSceneIdx !== null &&
        audioAutopilotProgress?.currentSceneIdx !== undefined
    ) {
        const curSq = Number(audioAutopilotProgress.currentSeqIdx);
        const curSc = Number(audioAutopilotProgress.currentSceneIdx);
        const activeKey = `${curSq}-${curSc}`;
        const activeRawStatus =
            typeof getSceneAudioStatus === 'function'
                ? getSceneAudioStatus(curSq, curSc)?.status
                : availableSceneAudioMap?.[activeKey]
                  ? 'ready'
                  : 'none';
        if (activeRawStatus !== 'ready') {
            fractionalActive = Math.max(
                0,
                Math.min(0.99, (Number(audioAutopilotProgress.stagePct) || 0) / 100)
            );
        }
    }

    const overallPct =
        totalDrafted > 0
            ? Math.min(100, Math.round(((readyCount + fractionalActive) / totalDrafted) * 100))
            : 0;

    const stages: Record<string, string> = {};
    const allAudioComplete = totalDrafted > 0 && readyCount === totalDrafted && staleCount === 0;
    const activeStageId = (audioAutopilotProgress?.activeStageId as string | null) || null;

    if (isAudioAutopilotRunning && activeStageId) {
        if (activeStageId === 'done') {
            AUDIO_PRODUCTION_STAGE_ORDER.forEach((id) => {
                stages[id] = 'done';
            });
        } else {
            const activeIdx = AUDIO_PRODUCTION_STAGE_ORDER.indexOf(activeStageId);
            AUDIO_PRODUCTION_STAGE_ORDER.forEach((id, idx) => {
                if (activeIdx === -1) stages[id] = 'standby';
                else if (idx < activeIdx) stages[id] = 'done';
                else if (idx === activeIdx) stages[id] = 'active';
                else stages[id] = 'pending';
            });
        }
    } else if (allAudioComplete) {
        AUDIO_PRODUCTION_STAGE_ORDER.forEach((id) => {
            stages[id] = 'done';
        });
    } else {
        AUDIO_PRODUCTION_STAGE_ORDER.forEach((id) => {
            stages[id] = 'standby';
        });
        if (voicedCastCount > 0 || narratorReady) stages.casting = 'done';
        if (readyCount > 0) stages.archiving = 'in_progress';
    }

    return {
        overallPct,
        totalDrafted,
        readyCount,
        staleCount,
        pendingCount,
        errorCount,
        totalDurationSec,
        totalSizeBytes,
        sequences: seqGroups,
        backendLabel,
        castCount: cast.length,
        voicedCastCount,
        narratorReady,
        nextAudioScene,
        latestSavedAudio,
        stages,
        allAudioComplete
    };
}

export interface RecentStoryArtifacts {
    latestProse: {
        seqIdx: number;
        sceneIdx: number;
        seqNumber: number;
        seqTitle: string;
        sceneTitle: string;
        text: string;
        wordCount: number;
    } | null;
    latestCharacter: CastMember | null;
    latestSequence: Record<string, unknown> | null;
    totalCharacters: number;
    totalSequences: number;
    totalActs: number;
}

/** Extracts newest prose, character, and sequence artifacts for Live Progress widgets. */
export function getRecentStoryArtifacts(
    story: (Partial<Story> & Record<string, unknown>) | null | undefined
): RecentStoryArtifacts {
    if (!story || typeof story !== 'object') {
        return {
            latestProse: null,
            latestCharacter: null,
            latestSequence: null,
            totalCharacters: 0,
            totalSequences: 0,
            totalActs: 0
        };
    }

    let latestProse: RecentStoryArtifacts['latestProse'] = null;
    const sequences = story.sequences || [];
    const scenesObj = (story.scenes || {}) as Record<string, Array<Record<string, unknown>>>;
    const proseObj = (story.prose || {}) as Record<string, unknown>;

    for (let seqIdx = sequences.length - 1; seqIdx >= 0; seqIdx--) {
        const scenes = scenesObj[`${seqIdx}`] || scenesObj[seqIdx] || [];
        for (let scnIdx = scenes.length - 1; scnIdx >= 0; scnIdx--) {
            const sId = `${seqIdx}-${scnIdx}`;
            const p = proseObj[sId] as Record<string, unknown> | string | undefined;
            const text =
                (p && typeof p === 'object'
                    ? String(p.final || p.draft || '')
                    : typeof p === 'string'
                      ? p
                      : '') || '';
            if (text && text.trim().length > 0) {
                const scn = scenes[scnIdx] || {};
                latestProse = {
                    seqIdx,
                    sceneIdx: scnIdx,
                    seqNumber: sequences[seqIdx]?.number || seqIdx + 1,
                    seqTitle: sequences[seqIdx]?.title || `Sequence ${seqIdx + 1}`,
                    sceneTitle: String(scn.title || `Scene ${scnIdx + 1}`),
                    text: text.trim(),
                    wordCount: text.trim().split(/\s+/).filter(Boolean).length
                };
                break;
            }
        }
        if (latestProse) break;
    }

    const chars = Array.isArray(story.cast) ? story.cast : [];
    const latestCharacter = chars.length > 0 ? chars[chars.length - 1] : null;

    let latestSequence: Record<string, unknown> | null = null;
    if (sequences.length > 0) {
        const latestSeqIdx = sequences.length - 1;
        const rawLatestSeq = sequences[latestSeqIdx];
        const seqScenesArr =
            scenesObj[`${latestSeqIdx}`] || scenesObj[latestSeqIdx] || rawLatestSeq?.scenes || [];
        latestSequence = {
            ...rawLatestSeq,
            seqIdx: latestSeqIdx,
            plannedScenesCount: Array.isArray(seqScenesArr) ? seqScenesArr.length : 0
        };
    }

    return {
        latestProse,
        latestCharacter,
        latestSequence,
        totalCharacters: chars.length,
        totalSequences: sequences.length,
        totalActs: (story.acts || []).length
    };
}
