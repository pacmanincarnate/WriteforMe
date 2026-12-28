/**
 * @module pipeline/proseCommitAndArchive
 * Commits drafted scene prose, character states, secret-vault updates, and performance
 * sheets; runs Tier 6.4 Archivist, registers audio voices, merges cast/lore safely with
 * user-edit locks, syncs Story So Far, and saves to storyStore.
 */

import {
    getDeterministicVoiceSeed,
    isFullCastStory,
    parseAudioDramaScript,
    sceneAudioText,
    type AudioStoryLike,
    type PerformanceSheet
} from '@/domain/audio';
import { isCastFieldLocked } from '@/domain/cast';
import { isRevealDueThisBook } from '@/domain/series';
import {
    clueMatchesSceneCast,
    formOf,
    getRevealSeq,
    isSecretRevealScene,
    sceneStagesSecretReveal,
    type SceneWordTarget
} from '@/domain/story';
import type { ProseQualityAnalysis } from '@/domain/validation';
import { ensureAudioDramaVoicesRegistered } from '@/services/audio';
import { throwIfModelStopped } from '@/services/llm';
import { storyStore } from '@/services/storage';
import type { CastMember, SecretLeakRecord } from '@/types';
import {
    asArray,
    asNumber,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { runPostSceneMemoryUpdate } from './continuityPipeline';
import { reportStepDone } from './stepNotices';
import { syncStorySoFarAfterScene } from './storySoFar';

export async function commitAndArchiveSceneProse(args: {
    ctx: PipelineRuntimeContext;
    scene: Record<string, unknown>;
    scenesList: Array<Record<string, unknown>>;
    sequenceData: Record<string, unknown>;
    seq: number;
    s: number;
    sId: string;
    autoP: boolean;
    beats: unknown[];
    finalProseText: string;
    rawDraft: string;
    openCritique: string;
    targetSceneWords: number;
    sceneTarget: SceneWordTarget;
    injectedCanonIds?: string[];
    proseMetrics: ProseQualityAnalysis;
    performanceSheet: PerformanceSheet | null;
    secretLeaks?: SecretLeakRecord[];
}): Promise<PipelineStory> {
    const {
        ctx,
        scene,
        scenesList,
        sequenceData,
        seq,
        s,
        sId,
        autoP,
        beats,
        finalProseText,
        rawDraft,
        openCritique,
        targetSceneWords,
        sceneTarget,
        injectedCanonIds,
        proseMetrics,
        performanceSheet,
        secretLeaks
    } = args;

    // Checks above fail open, so a scene stopped part-way must not be archived as finished.
    throwIfModelStopped();
    ctx.setLoadingStep('Noting what changed in the story');
    const proseEntry: Record<string, unknown> = {
        final: finalProseText,
        target_words: targetSceneWords,
        pacing_register: sceneTarget?.register?.name || 'BALANCED',
        metrics: proseMetrics,
        failed: Boolean(openCritique),
        critique: openCritique,
        // Until the step below has read it, and for good if that step is stopped or fails.
        memory_stale: true
    };
    if (rawDraft && rawDraft !== finalProseText) {
        proseEntry.draft = rawDraft;
    }
    if (Array.isArray(injectedCanonIds) && injectedCanonIds.length > 0) {
        proseEntry.memory_canon_ids = injectedCanonIds;
    }
    if (Array.isArray(secretLeaks) && secretLeaks.length > 0) {
        proseEntry.secret_leaks = secretLeaks;
    }

    const currentSeqNumForVault = Number(sequenceData?.number || seq + 1 || 1);
    const currentSceneNumForVault = s + 1;
    const currentSceneCoordForVault = `${currentSeqNumForVault}.${currentSceneNumForVault}`;

    const preArchivistStory = ctx.setStory((prev) => {
        const nextCharStates = { ...asRecord(prev.character_states) };

        const prevForm = formOf(prev);
        const nextSecretVault = Array.isArray(prev.secret_vault)
            ? asArray<Record<string, unknown>>(prev.secret_vault).map((sec) => {
                  const sCopy = { ...sec };
                  const dueThisBook = isRevealDueThisBook(
                      sCopy as Parameters<typeof isRevealDueThisBook>[0],
                      asNumber(asRecord(prev.series).book_number, 0)
                  );
                  const stagedInScene =
                      getRevealSeq(sCopy, prevForm) === currentSeqNumForVault &&
                      sceneStagesSecretReveal(scene, sCopy);
                  if (
                      dueThisBook &&
                      (stagedInScene ||
                          isSecretRevealScene(
                              sCopy,
                              currentSeqNumForVault,
                              currentSceneNumForVault,
                              scene,
                              scenesList.length,
                              prevForm
                          ))
                  ) {
                      sCopy.status = 'revealed';
                      if (!sCopy.revealed_in_scene) {
                          sCopy.revealed_in_scene = currentSceneCoordForVault;
                      }
                  }
                  if (Array.isArray(sCopy.clue_schedule)) {
                      const prevCast = asArray<CastMember>(prev.cast);
                      const updatedSchedule = asArray<Record<string, unknown>>(
                          sCopy.clue_schedule
                      ).map((clue) => {
                          const explicitSceneNum = Number(clue.scene_number || 0);
                          const matchesScene =
                              explicitSceneNum > 0
                                  ? explicitSceneNum === currentSceneNumForVault
                                  : clueMatchesSceneCast(clue.behavioral_directive, prevCast, scene);
                          if (
                              Number(clue.sequence_number) === currentSeqNumForVault &&
                              matchesScene &&
                              !clue.seeded_in_prose
                          ) {
                              return {
                                  ...clue,
                                  seeded_in_prose: true,
                                  seeded_in_scene:
                                      asString(clue.seeded_in_scene) || currentSceneCoordForVault
                              };
                          }
                          return clue;
                      });
                      sCopy.clue_schedule = updatedSchedule;
                      if (
                          updatedSchedule.some((c) => Boolean(c.seeded_in_prose)) &&
                          sCopy.status === 'dormant'
                      ) {
                          sCopy.status = 'seeded';
                      }
                  }
                  return sCopy;
              })
            : [];

        const prevScenesMap = asRecord(prev.scenes);
        const prevSeqScenesRaw = asArray<Record<string, unknown>>(prevScenesMap[`${seq}`]);
        const prevSeqScenes = [...(prevSeqScenesRaw.length > 0 ? prevSeqScenesRaw : scenesList)];

        const nextBeats = { ...asRecord(prev.beats) };
        if (!nextBeats[sId] && beats && beats.length > 0) {
            nextBeats[sId] = beats;
        }

        return {
            ...prev,
            secret_vault: nextSecretVault,
            scenes: {
                ...prevScenesMap,
                [`${seq}`]: prevSeqScenes
            },
            beats: nextBeats,
            prose: {
                ...asRecord(prev.prose),
                [sId]: proseEntry
            },
            ...(performanceSheet
                ? {
                      performance_sheets: {
                          ...asRecord(prev.performance_sheets),
                          [sId]: performanceSheet
                      }
                  }
                : {}),
            character_states: nextCharStates
        };
    });

    // The text is saved: nothing is left behind if the rest is stopped.
    ctx.setGeneratingSceneDraft?.('');

    let archivedStory = await runPostSceneMemoryUpdate(ctx, preArchivistStory, seq, s);

    if (isFullCastStory(archivedStory) && finalProseText) {
        archivedStory = ensureAudioDramaVoicesRegistered(
            parseAudioDramaScript(sceneAudioText(archivedStory, seq, s, finalProseText)),
            archivedStory as AudioStoryLike
        ) as unknown as PipelineStory;
    }

    if (asString(archivedStory.writing_mode) === 'audio_drama' && finalProseText) {
        const draftedScriptChunks = parseAudioDramaScript(finalProseText);
        archivedStory = ensureAudioDramaVoicesRegistered(
            draftedScriptChunks,
            archivedStory as AudioStoryLike
        ) as unknown as PipelineStory;
    }

    const finalMergedProseStory = ctx.setStory((prev) => {
        const prevCast = asArray<Record<string, unknown>>(prev.cast);
        const archCast = asArray<Record<string, unknown>>(archivedStory.cast);
        const baseCast = archCast.length > 0 ? archCast : prevCast;

        const mergedCast: Record<string, unknown>[] = baseCast.map(
            (c, cIdx): Record<string, unknown> => {
            const cName = asString(c.name);
            const prevChar =
                prevCast.find((pc) => asString(pc.name) === cName) || prevCast[cIdx];
            const resolvedSeed =
                prevChar?.voice_seed ||
                c.voice_seed ||
                getDeterministicVoiceSeed({ name: cName }, prev as AudioStoryLike);
            const prevCastMember = prevChar as CastMember | undefined;
            const isRefTextEdited = prevCastMember
                ? isCastFieldLocked(prev, prevCastMember, 'reference_text', cIdx)
                : false;
            const resolvedRefText = isRefTextEdited
                ? asString(prevChar?.reference_text) || asString(c.reference_text)
                : asString(c.reference_text) || asString(prevChar?.reference_text);
            const roleLocked = prevCastMember
                ? isCastFieldLocked(prev, prevCastMember, 'role', cIdx)
                : false;
            const desireLocked = prevCastMember
                ? isCastFieldLocked(prev, prevCastMember, 'core_desire', cIdx)
                : false;
            const flawLocked = prevCastMember
                ? isCastFieldLocked(prev, prevCastMember, 'core_flaw', cIdx)
                : false;
            const cadenceLocked = prevCastMember
                ? isCastFieldLocked(prev, prevCastMember, 'vocal_cadence', cIdx)
                : false;
            const isCharEdited = Boolean(
                prevCastMember &&
                    (isCastFieldLocked(prev, prevCastMember, 'all', cIdx) ||
                        roleLocked ||
                        desireLocked ||
                        flawLocked ||
                        cadenceLocked ||
                        isRefTextEdited)
            );

            if (isCharEdited && prevChar) {
                const prevDetails = asRecord(prevChar.details);
                const archDetails = asRecord(c.details);
                const historyEntries = Array.isArray(archDetails.history_entries)
                    ? archDetails.history_entries
                    : Array.isArray(prevDetails.history_entries)
                      ? prevDetails.history_entries
                      : undefined;
                const storyEventEntries = Array.isArray(archDetails.story_event_entries)
                    ? archDetails.story_event_entries
                    : Array.isArray(prevDetails.story_event_entries)
                      ? prevDetails.story_event_entries
                      : undefined;
                return {
                    ...prevChar,
                    ...c,
                    role: roleLocked ? prevChar.role : c.role || prevChar.role,
                    core_desire: desireLocked
                        ? prevChar.core_desire
                        : c.core_desire || prevChar.core_desire,
                    core_flaw: flawLocked
                        ? prevChar.core_flaw
                        : c.core_flaw || prevChar.core_flaw,
                    vocal_cadence: cadenceLocked
                        ? prevChar.vocal_cadence
                        : c.vocal_cadence || prevChar.vocal_cadence,
                    voice_seed: resolvedSeed,
                    ...(resolvedRefText ? { reference_text: resolvedRefText } : {}),
                    details: {
                        ...archDetails,
                        ...prevDetails,
                        history: asString(archDetails.history) || asString(prevDetails.history),
                        story_events:
                            asString(archDetails.story_events) ||
                            asString(prevDetails.story_events),
                        ...(historyEntries ? { history_entries: historyEntries } : {}),
                        ...(storyEventEntries ? { story_event_entries: storyEventEntries } : {})
                    }
                };
            }
            return {
                ...(prevChar || {}),
                ...c,
                voice_seed: resolvedSeed,
                ...(resolvedRefText ? { reference_text: resolvedRefText } : {})
            };
        });

        prevCast.forEach((pc) => {
            const pcName = asString(pc.name);
            if (pc && pcName && !mergedCast.some((mc) => asString(mc.name) === pcName)) {
                mergedCast.push(pc);
            }
        });

        const archProseKey = `${seq}-${s}`;
        const archProseEntry = asOptionalRecord(asRecord(archivedStory.prose)[archProseKey]);
        const prevProseMap = asRecord(prev.prose);
        const mergedProse =
            archProseEntry?.final && prevProseMap[archProseKey]
                ? {
                      ...prevProseMap,
                      [archProseKey]: {
                          ...asRecord(prevProseMap[archProseKey]),
                          final: archProseEntry.final,
                          draft: archProseEntry.draft || archProseEntry.final,
                          memory_stale: archProseEntry.memory_stale
                      }
                  }
                : prevProseMap;

        return {
            ...prev,
            cast: mergedCast,
            prose: mergedProse,
            narrator_vocal_cadence:
                prev.narrator_vocal_cadence || archivedStory.narrator_vocal_cadence || '',
            narrator_voice_seed:
                prev.narrator_voice_seed ||
                archivedStory.narrator_voice_seed ||
                getDeterministicVoiceSeed('Narrator', prev as AudioStoryLike),
            narrator_reference_text:
                prev.narrator_reference_text || archivedStory.narrator_reference_text || '',
            character_states: {
                ...asRecord(prev.character_states),
                ...asRecord(archivedStory.character_states)
            },
            relationships: {
                ...asRecord(prev.relationships),
                ...asRecord(archivedStory.relationships)
            },
            ...(archivedStory.memory !== undefined ? { memory: archivedStory.memory } : {}),
            epistemic_graph: archivedStory.epistemic_graph || prev.epistemic_graph,
            secret_vault: (() => {
                const archVault = asArray<Record<string, unknown>>(archivedStory.secret_vault);
                const prevVault = asArray<Record<string, unknown>>(prev.secret_vault);
                const baseVault = archVault.length > 0 ? archVault : prevVault;
                return baseVault.map((sec) => {
                    const prevMatch = prevVault.find((ps) => ps && ps.id === sec.id);
                    if (
                        prevMatch &&
                        String(prevMatch.status || '').toLowerCase() === 'revealed' &&
                        String(sec.status || '').toLowerCase() !== 'revealed'
                    ) {
                        return { ...sec, status: 'revealed' };
                    }
                    return sec;
                });
            })(),
            story_memory: archivedStory.story_memory || prev.story_memory,
            story_so_far:
                archivedStory.story_so_far !== undefined
                    ? archivedStory.story_so_far
                    : prev.story_so_far,
            ...(archivedStory.open_threads !== undefined
                ? { open_threads: archivedStory.open_threads }
                : {}),
            ...(archivedStory.series !== undefined ? { series: archivedStory.series } : {}),
            ...(archivedStory.serial !== undefined ? { serial: archivedStory.serial } : {})
        };
    });

    const syncedProseStory = await syncStorySoFarAfterScene(ctx, finalMergedProseStory, seq, s, {
        isAutopilot: autoP
    });

    const mergedId = asString(syncedProseStory.id);
    if (mergedId) {
        try {
            await storyStore.saveStory(mergedId, syncedProseStory);
        } catch (saveErr) {
            console.warn('Failed saving written prose to store:', saveErr);
        }
    }

    if (!autoP) reportStepDone(ctx, `Scene ${seq + 1}.${s + 1} is written`, 'writer');
    return syncedProseStory;
}
