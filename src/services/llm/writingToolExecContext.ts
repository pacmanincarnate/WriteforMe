/**
 * @module services/llm/writingToolExecContext
 * Shared preamble for local tool execution: sequence position, scene-coordinate resolution,
 * unrevealed secret-vault filtering, and epistemic state sanitization.
 */

import {
    isSecretRevealedBefore,
    projectStoryBeforeCoord
} from '@/domain/lifecycle/temporalProjection';
import { safeEscapeRegex } from '@/utils';
import type {
    LocalToolContext,
    LocalToolSceneContext,
    LocalToolSecretEntry,
    LocalToolStoryContext
} from './writingToolDefinitions';

export interface LocalToolExecContext {
    context: LocalToolContext;
    story: LocalToolStoryContext;
    currentScene: LocalToolSceneContext;
    previousScene: LocalToolSceneContext | null;
    previousSceneProseText: string;
    currentSceneProseText: string;
    currentSceneCritique: string;
    activeCast: NonNullable<LocalToolContext['activeCast']>;
    characterStates: NonNullable<LocalToolStoryContext['character_states']>;
    currentSeqPos: number;
    resolvedCoord: string;
    unrevealedVaultSecrets: LocalToolSecretEntry[];
    sanitizeStateObj: (
        stateObj: Record<string, unknown>,
        charName: string,
        cId?: string
    ) => Record<string, unknown>;
}

export function buildLocalToolExecContext(context: LocalToolContext = {}): LocalToolExecContext {
    const {
        story: rawStory = {},
        currentScene = {},
        previousScene = null,
        previousSceneProseText = '',
        currentSceneProseText = '',
        currentSceneCritique = '',
        activeCast = []
    } = context;

    // Epistemic Sandboxing: Determine current sequence position and filter unrevealed secrets
    const currentSeqPos = Number(
        context.sequenceData?.number ||
            (currentScene?.number ? String(currentScene.number).split('.')[0] : 1) ||
            1
    );
    const resolvedCoord = (() => {
        if (typeof context.currentCoord === 'string' && context.currentCoord.trim()) {
            return context.currentCoord.trim();
        }
        const sceneNumStr =
            currentScene?.number !== undefined ? String(currentScene.number).trim() : '';
        if (sceneNumStr && sceneNumStr.includes('.')) {
            return sceneNumStr;
        }
        if (
            context.sequenceData?.number !== undefined ||
            context.sceneNumber !== undefined ||
            sceneNumStr
        ) {
            const seqPart = Number(
                context.sequenceData?.number || (sceneNumStr ? sceneNumStr.split('.')[0] : 1) || 1
            );
            const scenePart = Number(context.sceneNumber || sceneNumStr || 1);
            if (
                Number.isFinite(seqPart) &&
                Number.isFinite(scenePart) &&
                seqPart >= 1 &&
                scenePart >= 1
            ) {
                return `${seqPart}.${scenePart}`;
            }
        }
        return '';
    })();
    const story = (
        resolvedCoord
            ? projectStoryBeforeCoord(rawStory as Record<string, unknown>, resolvedCoord, {
                  mode: 'prose',
                  inclusiveCastTimeline: !context.forceFullRewrite
              })
            : rawStory
    ) as LocalToolStoryContext;
    const characterStates = story.character_states || {};
    const unrevealedVaultSecrets: LocalToolSecretEntry[] = Array.isArray(story.secret_vault)
        ? (story.secret_vault as LocalToolSecretEntry[]).filter(
              (sec) =>
                  !isSecretRevealedBefore(sec, resolvedCoord || `${currentSeqPos}.1`, story as never) &&
                  Number(sec.reveal_anchor?.sequence_number || 7) > currentSeqPos
          )
        : [];

    const sanitizeStateObj = (
        stateObj: Record<string, unknown>,
        charName: string,
        cId?: string
    ): Record<string, unknown> => {
        if (!stateObj || unrevealedVaultSecrets.length === 0) return stateObj;
        const cloned = { ...stateObj };
        unrevealedVaultSecrets.forEach((sec) => {
            const masks = sec.cover_story?.character_masks || {};
            const mask =
                masks[charName] ||
                (cId ? masks[cId] : undefined) ||
                (charName
                    ? Object.entries(masks).find(
                          ([k]) => k.toLowerCase() === String(charName).toLowerCase()
                      )?.[1]
                    : undefined);
            if (mask) {
                if (mask.apparent_flaw || mask.trait_mask) {
                    cloned.emotional_state = mask.apparent_flaw || mask.trait_mask;
                    cloned.unresolved_tension = mask.apparent_flaw || mask.trait_mask;
                }
                if (mask.public_interview_voice) {
                    cloned['canonical_interview_voice'] = mask.public_interview_voice;
                }
                if (mask.history_mask) {
                    cloned.history = mask.history_mask;
                }
            }
            if (sec.truth && sec.truth.length > 5) {
                const truthRegex = new RegExp(safeEscapeRegex(sec.truth), 'gi');
                if (typeof cloned['canonical_interview_voice'] === 'string') {
                    cloned['canonical_interview_voice'] = cloned['canonical_interview_voice'].replace(
                        truthRegex,
                        '[Private Personal Motivation]'
                    );
                }
                if (typeof cloned.emotional_state === 'string') {
                    cloned.emotional_state = cloned.emotional_state.replace(
                        truthRegex,
                        '[Guarded Tension]'
                    );
                }
                if (typeof cloned.unresolved_tension === 'string') {
                    cloned.unresolved_tension = cloned.unresolved_tension.replace(
                        truthRegex,
                        '[Guarded Tension]'
                    );
                }
            }
        });
        return cloned;
    };
    return {
        context,
        story,
        currentScene,
        previousScene,
        previousSceneProseText,
        currentSceneProseText,
        currentSceneCritique,
        activeCast,
        characterStates,
        currentSeqPos,
        resolvedCoord,
        unrevealedVaultSecrets,
        sanitizeStateObj
    };
}
