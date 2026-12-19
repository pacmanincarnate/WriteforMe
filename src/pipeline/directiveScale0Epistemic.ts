/**
 * @module pipeline/directiveScale0Epistemic
 * Directive Scale 0 epistemic graph handlers: ADD_PROPOSITION and MODIFY_EPISTEMIC_BELIEF.
 */

import {
    compareSceneCoordinates,
    ensureEpistemicGraph,
    normalizeEpistemicPropositionsMap,
    resolveEntityId,
    resolvePropositionMatch,
    type ContinuityStoryState,
    type EpistemicGraph
} from '@/domain/continuity';
import { asString, type PipelineStory } from './context';
import type {
    DirectiveActionHandlerResult,
    DirectiveActionParams
} from './directiveExecutorTypes';

export async function runScale0EpistemicAction(
    params: DirectiveActionParams
): Promise<DirectiveActionHandlerResult> {
    const { ctx, action, actionNum, totalActions, details, logMessage } = params;
    const story: PipelineStory = params.currentStory;
    let resultMessage: string;

    if (action.action_type === 'ADD_PROPOSITION') {
        const graph: EpistemicGraph = ensureEpistemicGraph(
            story as unknown as ContinuityStoryState
        );
        story.epistemic_graph = graph;
        const propId = details.id ? asString(details.id).trim() : `prop_${Date.now()}`;
        const objTruthRaw = asString(details.objective_truth);
        const objectiveTruth: 'TRUE' | 'FALSE' | 'UNRESOLVED' =
            objTruthRaw === 'TRUE' || objTruthRaw === 'FALSE' || objTruthRaw === 'UNRESOLVED'
                ? objTruthRaw
                : 'TRUE';
        const newProp = {
            id: propId,
            claim_text:
                asString(details.claim_text) ||
                action.description ||
                'Unspecified proposition',
            subject_id: resolveEntityId(asString(details.subject_id) || 'world', (story as unknown as ContinuityStoryState).cast),
            predicate: (asString(details.predicate) || 'FACT').toUpperCase().trim(),
            object_id: resolveEntityId(asString(details.object_id), (story as unknown as ContinuityStoryState).cast),
            objective_truth: objectiveTruth,
            world_valid_from_scene: asString(details.world_valid_from) || '0.0',
            world_valid_to_scene: details.world_valid_to
                ? asString(details.world_valid_to)
                : null
        };
        graph.propositions = normalizeEpistemicPropositionsMap(graph.propositions);
        graph.propositions[propId] = {
            ...(graph.propositions[propId] || {}),
            ...newProp
        };
        resultMessage = `Added proposition "${newProp.id}": "${newProp.claim_text}".`;
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else if (action.action_type === 'MODIFY_EPISTEMIC_BELIEF') {
        const graph: EpistemicGraph = ensureEpistemicGraph(
            story as unknown as ContinuityStoryState
        );
        story.epistemic_graph = graph;
        const lookupKey = asString(details.proposition_id || details.claim_text);
        const targetProp = resolvePropositionMatch(lookupKey, graph);
        if (!targetProp) {
            throw new Error(
                `Proposition matching "${lookupKey}" not found in epistemic graph.`
            );
        }
        const holderId = resolveEntityId(
            asString(details.holder_id || action.target_character_id) || 'meta_reader',
            (story as unknown as ContinuityStoryState).cast
        );
        const targetCoord = asString(details.target_scene || details.scene_coord) || '1.1';
        const stance = (asString(details.stance) || 'BELIEVES_TRUE').toUpperCase().trim();
        const parsedConf = Number(details.confidence);
        const conf =
            Number.isFinite(parsedConf) && details.confidence !== ''
                ? Math.max(0, Math.min(1, parsedConf))
                : 0.85;
        const srcType = asString(details.source_type) || 'INFERRED';
        const srcAgent = details.told_by ? resolveEntityId(asString(details.told_by), (story as unknown as ContinuityStoryState).cast) : null;

        const currentEdges = (graph.holds_belief_edges || []).map(
            (e) => {
                if (
                    e.holder_id === holderId &&
                    e.proposition_id === targetProp.id &&
                    (!e.invalidated_at_scene ||
                        compareSceneCoordinates(
                            e.invalidated_at_scene,
                            targetCoord,
                            story as unknown as ContinuityStoryState
                        ) > 0)
                ) {
                    return { ...e, invalidated_at_scene: targetCoord };
                }
                return e;
            }
        );

        if (stance !== 'UNAWARE') {
            currentEdges.push({
                id: `belief_${holderId}_${targetProp.id}_${Date.now()}`,
                holder_id: holderId,
                proposition_id: targetProp.id,
                stance,
                confidence: conf,
                source_type: srcType,
                source_agent_id: srcAgent,
                acquired_at_scene: targetCoord,
                invalidated_at_scene: null,
                emotional_charge: 0.5
            });
        }
        graph.holds_belief_edges = currentEdges;

        resultMessage = `Updated ${holderId} belief on "${targetProp.id}" to ${stance} (${Math.round(conf * 100)}%).`;
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else {
        return { handled: false, story };
    }

    return { handled: true, story, resultMessage };
}
