/**
 * @module domain/lifecycle/temporalProjection
 * Non-destructive point-in-time ("step back in time") projection engine.
 * Projects a story's mutable runtime state strictly prior to `targetCoord` (`< targetCoord`),
 * ensuring Scene Planning (Sequence K), Prose Drafting (Scene K.S), and Author's Desk tools
 * never observe future scenes or `targetCoord`'s own stale prior-draft mutations.
 */

import {
    compareSceneCoordinates,
    parseSceneCoordinates
} from '@/domain/continuity/ledgerCoordinates';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import {
    isClueSeededBefore,
    isSecretRevealedBefore
} from '@/domain/continuity/secretTimeline';
import { renderStorySoFarBefore } from '@/domain/continuity/storyMemoryRenderer';
import type {
    CastMember,
    Relationship,
    SecretEntry,
    StoryMemory,
    StoryMemorySceneEntry
} from '@/types';
import {
    isSceneKeyStrictlyBefore,
    projectCastBeforeCoord,
    projectCharacterStatesBeforeCoord,
    projectRelationshipsBeforeCoord,
    type TemporalProjectionMode,
    type TemporalProjectionOptions
} from './temporalEntityProjectors';

export { isClueSeededBefore, isSecretRevealedBefore } from '@/domain/continuity/secretTimeline';
export {
    extractRelationshipHistoryCoord,
    projectCastBeforeCoord,
    projectCharacterStatesBeforeCoord,
    projectRelationshipsBeforeCoord,
    type TemporalProjectionMode,
    type TemporalProjectionOptions
} from './temporalEntityProjectors';

/** Projects `secret_vault` strictly prior to `targetCoord`. */
export function projectSecretVaultBeforeCoord(
    vault: ReadonlyArray<SecretEntry | Record<string, unknown>> | null | undefined,
    targetCoord: unknown,
    storyState: ContinuityStoryState = {}
): SecretEntry[] {
    if (!Array.isArray(vault)) return [];
    return vault.map((raw) => {
        if (!raw || typeof raw !== 'object') return raw as SecretEntry;
        const sec = raw as SecretEntry & Record<string, unknown>;
        const revealedBefore = isSecretRevealedBefore(sec, targetCoord, storyState);
        const projectedSchedule = Array.isArray(sec.clue_schedule)
            ? (sec.clue_schedule as Array<Record<string, unknown>>).map((clue) => {
                  const seededBefore = isClueSeededBefore(clue, targetCoord, storyState);
                  const nextClue: Record<string, unknown> = {
                      ...clue,
                      seeded_in_prose: seededBefore
                  };
                  if (!seededBefore) delete nextClue.seeded_in_scene;
                  return nextClue;
              })
            : sec.clue_schedule;

        let nextStatus = typeof sec.status === 'string' ? sec.status : 'dormant';
        if (revealedBefore) {
            nextStatus = 'revealed';
        } else if (nextStatus === 'revealed' || nextStatus === 'seeded') {
            const anySeeded =
                Array.isArray(projectedSchedule) &&
                (projectedSchedule as Array<Record<string, unknown>>).some((c) =>
                    Boolean(c?.seeded_in_prose)
                );
            nextStatus = anySeeded ? 'seeded' : 'dormant';
        }

        const projected: SecretEntry & Record<string, unknown> = {
            ...sec,
            status: nextStatus,
            ...(projectedSchedule !== undefined ? { clue_schedule: projectedSchedule } : {})
        };
        if (!revealedBefore) delete projected.revealed_in_scene;
        return projected;
    });
}

/**
 * Projects an entire story object strictly before `targetCoord` (`< targetCoord`) without
 * mutating the source story. Used by Scene Planner (`mode: 'scene_plan'`, `targetCoord = "K.1"`),
 * Prose Drafting / Review (`mode: 'prose'`, `targetCoord = "K.S"`), and Author's Desk tools.
 */
export function projectStoryBeforeCoord<TStory extends Record<string, unknown>>(
    story: TStory,
    targetCoord: unknown,
    opts: TemporalProjectionOptions = {}
): TStory {
    if (!story || typeof story !== 'object') return story;
    const mode: TemporalProjectionMode = opts.mode || 'prose';
    const contStory = story as unknown as ContinuityStoryState;
    const target = parseSceneCoordinates(targetCoord, contStory);
    const cutoffSeqIdx = Math.max(0, target.sequence - 1);
    const cutoffSceneIdx = mode === 'scene_plan' ? 0 : Math.max(0, target.scene - 1);

    const rawCast = Array.isArray(story.cast) ? (story.cast as CastMember[]) : [];
    const projectedCast = projectCastBeforeCoord(rawCast, targetCoord, story, opts);
    const keptNamesLower = new Set(
        projectedCast.map((c) => String(c?.name || '').trim().toLowerCase()).filter(Boolean)
    );
    const removedCastNames = rawCast
        .map((c) => String(c?.name || '').trim())
        .filter((n) => n && !keptNamesLower.has(n.toLowerCase()));
    const projectedCharStates = projectCharacterStatesBeforeCoord(story, targetCoord, projectedCast);
    const projectedRels = projectRelationshipsBeforeCoord(
        story.relationships as Record<string, Relationship> | undefined,
        targetCoord,
        removedCastNames,
        contStory
    );
    const projectedVault = projectSecretVaultBeforeCoord(
        story.secret_vault as SecretEntry[] | undefined,
        targetCoord,
        contStory
    );
    const projectedStorySoFar = renderStorySoFarBefore(story.story_memory, story, {
        seqIdx: cutoffSeqIdx,
        sceneIdx: cutoffSceneIdx
    });

    const rawProse =
        story.prose && typeof story.prose === 'object'
            ? (story.prose as Record<string, unknown>)
            : undefined;
    let projectedProse: Record<string, unknown> | undefined = rawProse;
    if (rawProse) {
        projectedProse = {};
        for (const [key, val] of Object.entries(rawProse)) {
            if (isSceneKeyStrictlyBefore(key, cutoffSeqIdx, cutoffSceneIdx)) {
                projectedProse[key] = val;
            }
        }
    }

    const rawStoryMem =
        story.story_memory && typeof story.story_memory === 'object'
            ? (story.story_memory as StoryMemory)
            : undefined;
    let projectedStoryMem: StoryMemory | undefined = rawStoryMem;
    if (rawStoryMem) {
        const filteredScenes: Record<string, StoryMemorySceneEntry> = {};
        for (const [k, sc] of Object.entries(rawStoryMem.scenes || {})) {
            if (!sc) continue;
            const hasSceneCoord = typeof sc.sceneNumber === 'string' && sc.sceneNumber.includes('.');
            const isPrior = hasSceneCoord
                ? compareSceneCoordinates(sc.sceneNumber, targetCoord, contStory) < 0
                : sc.seqIdx < cutoffSeqIdx ||
                  (sc.seqIdx === cutoffSeqIdx && sc.sceneIdx < cutoffSceneIdx);
            if (isPrior) {
                filteredScenes[k] = sc;
            }
        }
        projectedStoryMem = { ...rawStoryMem, scenes: filteredScenes };
    }

    let projectedSequences = story.sequences;
    if (mode === 'scene_plan' && Array.isArray(story.sequences)) {
        projectedSequences = (story.sequences as Array<Record<string, unknown>>).map((seq, idx) => {
            if (!seq || typeof seq !== 'object') return seq;
            const shouldStrip =
                idx === cutoffSeqIdx || (Boolean(opts.stripFutureSequenceScenes) && idx > cutoffSeqIdx);
            if (!shouldStrip || !('scenes' in seq)) return seq;
            const copy = { ...seq };
            delete copy.scenes;
            return copy;
        });
    }

    return {
        ...story,
        cast: projectedCast,
        character_states: projectedCharStates,
        relationships: projectedRels,
        secret_vault: projectedVault,
        story_so_far: projectedStorySoFar,
        ...(projectedProse !== undefined ? { prose: projectedProse } : {}),
        ...(projectedStoryMem !== undefined ? { story_memory: projectedStoryMem } : {}),
        ...(projectedSequences !== story.sequences ? { sequences: projectedSequences } : {})
    };
}
