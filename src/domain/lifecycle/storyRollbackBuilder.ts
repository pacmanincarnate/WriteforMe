/**
 * @module domain/lifecycle/storyRollbackBuilder
 * Orchestrates stage-based story rollback using preservation and cleanup helpers.
 */

import { computePacingRanges } from '@/domain/story';
import { createEmptyStoryMemory, ensureEpistemicGraph, type ContinuityStoryState } from '@/domain/continuity';
import {
    migrateLegacyStoryToUnifiedMemory,
    resetMemoryToBaseline,
    type LegacyMigratableStory
} from '@/domain/memory';
import {
    cleanCastBoardForRollback,
    cleanRelationshipsForRollback,
    cleanScenesForProseRollback,
    cleanSequencesForRollback,
    isGeneratedCastMemberForStage,
    isPreservedPreWritingLoreItem,
    cleanPreservedCastMember,
    rebuildBaselineCharacterStates,
    resetLongformStateForRollback,
    resetSecretVaultForRollback,
    restorePreservedLoreItem
} from './rollbackPreservation';
import {
    STORY_RESET_STAGES,
    type RollbackCastMember,
    type RollbackLoreItem,
    type RollbackResult,
    type RollbackStoryState,
    type StoryResetStageKey
} from './rollbackStageConfig';

/** Builds a clean rolled-back copy of `sourceStory` for the specified reset stage. */
export function buildRolledBackStoryState<TStory extends RollbackStoryState>(
    sourceStory: TStory,
    stage: StoryResetStageKey
): RollbackResult<TStory> {
    if (!sourceStory || typeof sourceStory !== 'object') {
        throw new Error('Cannot reset an empty story object.');
    }
    if (!STORY_RESET_STAGES[stage]) {
        throw new Error(`Invalid story reset stage: ${String(stage)}`);
    }
    if (stage === 'tts') {
        return {
            nextStory: sourceStory,
            removedCharIds: [],
            removedCharNames: [],
            flags: {
                clearTtsOnly: true,
                clearProse: false,
                clearScenes: false,
                clearSequences: false,
                clearActs: false
            }
        };
    }

    const clearProse = true;
    const clearScenes = stage === 'scenes' || stage === 'sequences' || stage === 'acts';
    const clearSequences = stage === 'sequences' || stage === 'acts';
    const clearActs = stage === 'acts';

    const removedCharIds: string[] = [];
    const removedCharNames: string[] = [];
    const preservedCast: RollbackCastMember[] = [];

    const hadWritingProgress = Boolean(
        (sourceStory.prose && Object.keys(sourceStory.prose).length > 0) ||
            (typeof sourceStory.story_so_far === 'string' && sourceStory.story_so_far.trim().length > 0) ||
            (sourceStory.memory?.version === 1 &&
                (sourceStory.memory.state_slots.some((s) => s.created_coord !== '0.0') ||
                    sourceStory.memory.scene_handoffs.length > 0))
    );

    (Array.isArray(sourceStory.cast) ? (sourceStory.cast as RollbackCastMember[]) : []).forEach(
        (char) => {
            if (isGeneratedCastMemberForStage(char, stage, sourceStory)) {
                if (char?.id) removedCharIds.push(char.id);
                if (char?.name) removedCharNames.push(char.name);
            } else {
                preservedCast.push(
                    cleanPreservedCastMember(char, { sourceStory, hadWritingProgress })
                );
            }
        }
    );

    const preservedLore = (
        Array.isArray(sourceStory.lore) ? (sourceStory.lore as RollbackLoreItem[]) : []
    )
        .filter(isPreservedPreWritingLoreItem)
        .map((item) => restorePreservedLoreItem(item, sourceStory));

    const cleanedRelationships = cleanRelationshipsForRollback(
        sourceStory.relationships,
        preservedCast,
        clearActs
    );
    const resetVault = resetSecretVaultForRollback(sourceStory.secret_vault);
    const resetCharStates = rebuildBaselineCharacterStates(preservedCast);

    const nextScenes = clearScenes
        ? {}
        : cleanScenesForProseRollback(
              sourceStory.scenes,
              sourceStory.sequences,
              removedCharIds,
              removedCharNames
          );
    const nextLengthControl = clearScenes
        ? { sequences: {} }
        : sourceStory.length_control || { sequences: {} };

    const nextSequences = clearSequences
        ? []
        : cleanSequencesForRollback(sourceStory.sequences, clearScenes);

    const baselineRanges = computePacingRanges(sourceStory.target_word_count || 80000, 0);
    const seqPacingRange = (baselineRanges.scenes_per_sequence || {}) as {
        min?: number;
        max?: number;
        justification?: string;
    };
    const nextGenerationRanges = clearSequences
        ? {
              scenes_per_sequence: {
                  min: seqPacingRange.min ?? 4,
                  max: seqPacingRange.max ?? 12,
                  justification: seqPacingRange.justification ?? 'Baseline pacing range'
              }
          }
        : sourceStory.generation_ranges;

    const nextActs = clearActs
        ? []
        : Array.isArray(sourceStory.acts)
          ? sourceStory.acts
          : [];
    const nextThreadStatuses = clearActs
        ? []
        : Array.isArray(sourceStory.thread_statuses)
          ? sourceStory.thread_statuses
          : [];

    const nextUserEdited: Record<string, unknown> = { ...(sourceStory.user_edited || {}) };
    removedCharNames.forEach((name) => {
        if (!name) return;
        const nameLower = name.toLowerCase();
        delete nextUserEdited[`cast.${name}`];
        Object.keys(nextUserEdited).forEach((k) => {
            const kLower = k.toLowerCase();
            if (
                k.startsWith(`cast.${name}.`) ||
                kLower === `cast.${nameLower}` ||
                kLower.startsWith(`cast:${nameLower}:`)
            ) {
                delete nextUserEdited[k];
            }
        });
    });
    removedCharIds.forEach((id) => {
        if (!id) return;
        const idLower = id.toLowerCase();
        Object.keys(nextUserEdited).forEach((k) => {
            if (k.toLowerCase().startsWith(`cast:${idLower}:`)) {
                delete nextUserEdited[k];
            }
        });
    });

    const nextCastBoard = sourceStory.cast_board
        ? cleanCastBoardForRollback(sourceStory.cast_board, removedCharIds, removedCharNames)
        : undefined;
    const nextBookends =
        sourceStory.bookends !== undefined
            ? clearActs
                ? undefined
                : clearSequences
                  ? { ...sourceStory.bookends, spine: [] }
                  : sourceStory.bookends
            : undefined;
    const resetLongform = resetLongformStateForRollback(sourceStory);

    const draftResetStory = {
        ...sourceStory,
        ...resetLongform,
        cast: preservedCast,
        character_states: resetCharStates,
        lore: preservedLore,
        relationships: cleanedRelationships,
        secret_vault: resetVault,
        acts: nextActs,
        thread_statuses: nextThreadStatuses,
        sequences: nextSequences,
        ...(clearSequences ? { sequence_draft: undefined } : {}),
        generation_ranges: nextGenerationRanges,
        scenes: nextScenes,
        length_control: nextLengthControl,
        beats: {},
        prose: {},
        ...(sourceStory.performance_sheets !== undefined ? { performance_sheets: {} } : {}),
        ...(nextCastBoard !== undefined ? { cast_board: nextCastBoard } : {}),
        ...(sourceStory.bookends !== undefined ? { bookends: nextBookends } : {}),
        story_so_far: '',
        story_memory: createEmptyStoryMemory(),
        memory: resetMemoryToBaseline(
            sourceStory.memory?.version === 1
                ? sourceStory.memory
                : migrateLegacyStoryToUnifiedMemory({ ...sourceStory, lore: preservedLore } as LegacyMigratableStory),
            preservedCast
        ),
        editorial_harness: null,
        user_edited: nextUserEdited,
        epistemic_graph: null
    } as TStory;

    (draftResetStory as RollbackStoryState).epistemic_graph = ensureEpistemicGraph(
        draftResetStory as unknown as ContinuityStoryState
    );

    return {
        nextStory: draftResetStory,
        removedCharIds,
        removedCharNames,
        flags: { clearProse, clearScenes, clearSequences, clearActs }
    };
}
