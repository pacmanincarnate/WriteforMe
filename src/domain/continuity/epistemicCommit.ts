/**
 * @module domain/continuity/epistemicCommit
 * Phase 4 GESM bi-temporal commit engine: rolls back scene deltas, applies new transitions,
 * cascades liar exposure, archives revealed secrets, and runs the sleep cycle.
 */

import { isHiddenThisBook } from '@/domain/series';
import { formOf, getRevealSeq } from '@/domain/story';
import {
    compareSceneCoordinates,
    isBeliefActiveAt,
    parseSceneCoordinates
} from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';
import { resolveEntityId } from './entityIds';
import { ensureEpistemicGraph } from './epistemicGraphSync';
import {
    archiveRevealedSecretBeliefs,
    cascadeInvalidateSourceAgent,
    resolvePropositionMatch,
    rollbackEpistemicStateForScene
} from './epistemicGraphTransitions';
import { runEpistemicSleepCycle } from './epistemicSleepCycle';
import { textTellsSecret } from './secretScrub';
import type {
    EpistemicBeliefEdge,
    EpistemicCallAIFn,
    EpistemicGraph
} from './epistemicGraphTypes';

/** Phase 4 GESM bi-temporal commit engine: rolls back scene deltas, applies new transitions, and runs consolidation. */
export async function commitEpistemicSceneDeltas(
    storyState: ContinuityStoryState = {},
    transitions: Array<Record<string, unknown>> = [],
    sceneCoord = '1.1',
    scene: Record<string, unknown> = {},
    callAIFn: EpistemicCallAIFn | null = null,
    options: { enableSleepCycleConsolidation?: boolean } = {}
): Promise<EpistemicGraph> {
    const graph = ensureEpistemicGraph(storyState);

    rollbackEpistemicStateForScene(graph, sceneCoord);

    const activeTransitions: Array<Record<string, unknown>> = Array.isArray(transitions)
        ? [...transitions]
        : [];
    const scheduledDeltas = Array.isArray(scene.target_epistemic_deltas)
        ? (scene.target_epistemic_deltas as Array<Record<string, unknown>>)
        : [];
    if (activeTransitions.length === 0 && scheduledDeltas.length > 0) {
        scheduledDeltas.forEach((d) => {
            activeTransitions.push({
                operation: d.operation || 'ELEVATE_SUSPICION',
                holder_id: d.holder || scene.pov_character || 'Protagonist',
                proposition_id: d.proposition_id || d.proposition,
                stance: d.to_stance || 'SUSPECTS_TRUE',
                confidence: Number(d.to_confidence || 0.45),
                source_type: 'DIRECT_OBSERVATION',
                evidence_summary: d.trigger_clue || 'Dramatized scene interaction'
            });
        });
    }

    const newlyAcquiredPropsByChar: Record<string, string[]> = {};
    const currentSeqNum = parseSceneCoordinates(sceneCoord, storyState).sequence || 1;
    const storyForm = formOf(storyState as Parameters<typeof formOf>[0]);
    const vaultList = Array.isArray(storyState.secret_vault)
        ? (storyState.secret_vault as Array<Record<string, unknown>>)
        : [];

    const revealedSecretIdsInScene = new Set<string>();
    const castNames = Array.isArray(storyState.cast)
        ? storyState.cast.map((c) => String(c?.name || '').trim()).filter(Boolean)
        : [];

    for (const t of activeTransitions) {
        const holderId = resolveEntityId(
            t.holder_id || scene.pov_character || 'Protagonist',
            storyState.cast,
            storyState.memory
        );
        let matchedProp = resolvePropositionMatch(
            t.proposition_id || t.new_claim_text,
            graph,
            vaultList
        );

        // Cross-character root-lie / truth-needed guard: never bind one character's private core lie/truth to another character.
        if (
            matchedProp &&
            (matchedProp.predicate === 'HOLDS_ROOT_LIE' || matchedProp.predicate === 'NEEDS_TRUTH') &&
            matchedProp.subject_id &&
            matchedProp.subject_id !== holderId
        ) {
            matchedProp = null;
        }

        let propId = matchedProp ? matchedProp.id : null;
        if (!propId && t.new_claim_text) {
            const rawObjectAnchor = t.object_id || t.anchor_entity || t.object_entity;
            const resolvedObjectId = rawObjectAnchor
                ? resolveEntityId(rawObjectAnchor, storyState.cast, storyState.memory)
                : storyState.memory?.entities?.world_main
                  ? 'world_main'
                  : 'entity_world';
            propId = `prop_emergent_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
            graph.propositions[propId] = {
                id: propId,
                subject_id: holderId,
                predicate: 'ESTABLISHED_FACT',
                object_id: resolvedObjectId,
                claim_text: String(t.new_claim_text),
                benign_behavioral_tell: 'Observable interaction established in scene prose.',
                benign_cover_interpretation: 'Natural narrative circumstance.',
                objective_truth: 'TRUE',
                world_valid_from_scene: sceneCoord,
                world_valid_to_scene: null,
                activation_context: ['NARRATIVE_DEVELOPMENT'],
                tell_seeded_scenes: []
            };
        }

        if (!propId) continue;

        let finalStance = String(t.stance || 'BELIEVES_TRUE');
        let finalConf = Number(t.confidence ?? (finalStance === 'BELIEVES_TRUE' ? 0.9 : 0.5));
        const vaultSec =
            matchedProp?.secret_id
                ? vaultList.find((s) => s && String(s.id || '') === matchedProp?.secret_id)
                : undefined;

        // Pre-reveal secret guard: non-knowers cannot acquire BELIEVES_TRUE on an unrevealed secret before its reveal sequence.
        if (
            matchedProp &&
            matchedProp.predicate === 'SECRET_TRUTH' &&
            vaultSec &&
            String(vaultSec.status || '').toLowerCase() !== 'revealed'
        ) {
            const heldForLater = isHiddenThisBook(
                vaultSec as Parameters<typeof isHiddenThisBook>[0],
                storyState as Parameters<typeof isHiddenThisBook>[1]
            );
            const revealSeq = getRevealSeq(vaultSec, storyForm);
            const isInitialKnower = graph.holds_belief_edges.some(
                (e) =>
                    e.holder_id === holderId &&
                    e.proposition_id === propId &&
                    e.acquired_at_scene === '0.0' &&
                    e.stance === 'BELIEVES_TRUE'
            );
            if ((heldForLater || revealSeq > currentSeqNum) && !isInitialKnower) {
                if (finalStance === 'BELIEVES_TRUE' || finalConf >= 0.8) {
                    finalStance = 'SUSPECTS_TRUE';
                    finalConf = Math.min(finalConf, 0.45);
                }
            }
        }

        const existingEdges = graph.holds_belief_edges.filter(
            (e) =>
                e.holder_id === holderId &&
                e.proposition_id === propId &&
                isBeliefActiveAt(e, sceneCoord, storyState)
        );
        existingEdges.forEach((e) => {
            e.invalidated_at_scene = sceneCoord;
        });
        const existingEdge = existingEdges.reduce<EpistemicBeliefEdge | undefined>((latest, e) => {
            if (!latest) return e;
            const cmp = compareSceneCoordinates(
                e.acquired_at_scene || '0.0',
                latest.acquired_at_scene || '0.0',
                storyState
            );
            return cmp >= 0 ? e : latest;
        }, undefined);

        const newEdge: EpistemicBeliefEdge = {
            id: `hb_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            holder_id: holderId,
            proposition_id: propId,
            stance: finalStance,
            confidence: finalConf,
            source_type: String(t.source_type || 'DIRECT_OBSERVATION'),
            source_agent_id: t.source_agent_id
                ? resolveEntityId(t.source_agent_id, storyState.cast, storyState.memory)
                : null,
            acquired_at_scene: sceneCoord,
            invalidated_at_scene: null,
            emotional_charge: Number(t.emotional_charge ?? 0.5)
        };
        graph.holds_belief_edges.push(newEdge);

        if (!newlyAcquiredPropsByChar[holderId]) newlyAcquiredPropsByChar[holderId] = [];
        newlyAcquiredPropsByChar[holderId].push(propId);

        if (
            t.exposed_liar_agent_id ||
            (t.operation === 'INVALIDATE' &&
                existingEdge &&
                existingEdge.source_type === 'TOLD_BY_AGENT' &&
                existingEdge.source_agent_id)
        ) {
            const liarId = String(t.exposed_liar_agent_id || existingEdge?.source_agent_id || '');
            cascadeInvalidateSourceAgent(graph, holderId, liarId, sceneCoord, storyState);
        }

        if (
            matchedProp &&
            matchedProp.secret_id &&
            finalStance === 'BELIEVES_TRUE' &&
            finalConf >= 0.85
        ) {
            archiveRevealedSecretBeliefs(graph, matchedProp.secret_id, sceneCoord);
            if (vaultSec) {
                const heldForLater = isHiddenThisBook(
                    vaultSec as Parameters<typeof isHiddenThisBook>[0],
                    storyState as Parameters<typeof isHiddenThisBook>[1]
                );
                const revealSeq = getRevealSeq(vaultSec, storyForm);
                if (!heldForLater && currentSeqNum >= revealSeq) {
                    vaultSec.status = 'revealed';
                    revealedSecretIdsInScene.add(matchedProp.secret_id);
                }
            }
        }
    }

    // Reconcile scheduled SECRET_TRUTH deltas and ensure POV witnesses of an on-page reveal gain BELIEVES_TRUE.
    const transitionTextBlob = activeTransitions
        .map((t) => `${String(t.new_claim_text || '')} ${String(t.evidence_summary || '')}`)
        .join('\n');
    for (const d of scheduledDeltas) {
        const op = String(d.operation || '').toUpperCase();
        const toStance = String(d.to_stance || '');
        if (op !== 'ACQUIRE' && toStance !== 'BELIEVES_TRUE') continue;
        const secretProp = resolvePropositionMatch(
            d.proposition_id || d.proposition,
            graph,
            vaultList
        );
        if (!secretProp || !secretProp.secret_id) continue;
        const vaultSec = vaultList.find((s) => s && String(s.id || '') === secretProp.secret_id);
        if (!vaultSec) continue;
        const heldForLater = isHiddenThisBook(
            vaultSec as Parameters<typeof isHiddenThisBook>[0],
            storyState as Parameters<typeof isHiddenThisBook>[1]
        );
        const revealSeq = getRevealSeq(vaultSec, storyForm);
        if (heldForLater || currentSeqNum < revealSeq) continue;

        const alreadyRevealed = String(vaultSec.status || '').toLowerCase() === 'revealed';
        const transitionTellsIt =
            transitionTextBlob.trim().length > 0 &&
            textTellsSecret(transitionTextBlob, String(vaultSec.truth || ''), castNames);
        if (!alreadyRevealed && !transitionTellsIt) continue;

        vaultSec.status = 'revealed';
        archiveRevealedSecretBeliefs(graph, secretProp.secret_id, sceneCoord);
        revealedSecretIdsInScene.add(secretProp.secret_id);

        const targetHolderId = resolveEntityId(
            d.holder || scene.pov_character || 'Protagonist',
            storyState.cast,
            storyState.memory
        );
        const hasActiveBelief = graph.holds_belief_edges.some(
            (e) =>
                e.holder_id === targetHolderId &&
                e.proposition_id === secretProp.id &&
                e.stance === 'BELIEVES_TRUE' &&
                isBeliefActiveAt(e, sceneCoord, storyState)
        );
        if (!hasActiveBelief) {
            graph.holds_belief_edges.push({
                id: `hb_sec_sync_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
                holder_id: targetHolderId,
                proposition_id: secretProp.id,
                stance: 'BELIEVES_TRUE',
                confidence: Number(d.to_confidence || 0.9),
                source_type: 'DIRECT_OBSERVATION',
                source_agent_id: null,
                acquired_at_scene: sceneCoord,
                invalidated_at_scene: null,
                emotional_charge: 0.7
            });
        }
    }

    if (scene.pov_character && revealedSecretIdsInScene.size > 0) {
        const povId = resolveEntityId(scene.pov_character, storyState.cast, storyState.memory);
        for (const secId of revealedSecretIdsInScene) {
            const secretProp =
                graph.propositions[`prop_${secId}_truth`] ||
                Object.values(graph.propositions).find((p) => p.secret_id === secId);
            if (!secretProp) continue;
            const povKnows = graph.holds_belief_edges.some(
                (e) =>
                    e.holder_id === povId &&
                    e.proposition_id === secretProp.id &&
                    e.stance === 'BELIEVES_TRUE' &&
                    isBeliefActiveAt(e, sceneCoord, storyState)
            );
            if (!povKnows) {
                graph.holds_belief_edges.push({
                    id: `hb_pov_rev_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
                    holder_id: povId,
                    proposition_id: secretProp.id,
                    stance: 'BELIEVES_TRUE',
                    confidence: 0.9,
                    source_type: 'DIRECT_OBSERVATION',
                    source_agent_id: null,
                    acquired_at_scene: sceneCoord,
                    invalidated_at_scene: null,
                    emotional_charge: 0.75
                });
            }
        }
    }

    const sleepEnabled = options.enableSleepCycleConsolidation === true;
    for (const [cId, propIds] of Object.entries(newlyAcquiredPropsByChar)) {
        const hasHighTensionSecret = propIds.some((pid) => {
            const p = graph.propositions[pid];
            if (!p?.secret_id) return false;
            return graph.holds_belief_edges.some(
                (e) =>
                    e.holder_id === cId &&
                    e.proposition_id === pid &&
                    e.acquired_at_scene === sceneCoord &&
                    Math.abs(e.emotional_charge || 0) >= 0.75
            );
        });
        if (sleepEnabled || hasHighTensionSecret) {
            await runEpistemicSleepCycle(storyState, cId, propIds, sceneCoord, callAIFn);
        }
    }

    storyState.epistemic_graph = graph;
    return graph;
}
