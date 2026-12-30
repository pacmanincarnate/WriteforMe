/**
 * @module domain/continuity/epistemicSleepCycle
 * Neuro-symbolic sleep-cycle consolidation: 2-hop belief intersection search and
 * deductive / dissonance-rationalization inference via injected AI call.
 */

import { PROMPTS } from '@/prompts';
import { compareSceneCoordinates, isBeliefActiveAt } from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';
import { resolveEntityId } from './entityIds';
import { ensureEpistemicGraph } from './epistemicGraphSync';
import { resolveEntityDisplayName } from './epistemicGraphUtils';
import type {
    EpistemicBeliefEdge,
    EpistemicCallAIFn,
    EpistemicGraph,
    EpistemicProposition
} from './epistemicGraphTypes';

/** Finds 2-hop intersecting existing beliefs for newly acquired proposition IDs. */
export function findIntersectingBeliefsForConsolidation(
    epistemicGraph: EpistemicGraph | null | undefined,
    charId: string,
    newPropIds: string[] = [],
    sceneCoord = '1.1',
    storyState: ContinuityStoryState = {}
): Array<{
    newProp: EpistemicProposition;
    existingProp: EpistemicProposition;
    existingEdge: EpistemicBeliefEdge;
    sharedEntity: string | undefined;
}> {
    if (!epistemicGraph || !charId || !newPropIds.length) return [];
    const cleanChar = resolveEntityId(charId, storyState.cast);
    const props = epistemicGraph.propositions || {};
    const holds = Array.isArray(epistemicGraph.holds_belief_edges)
        ? epistemicGraph.holds_belief_edges
        : [];

    const activeEdges = holds.filter(
        (e) => e.holder_id === cleanChar && isBeliefActiveAt(e, sceneCoord, storyState)
    );
    const consolidatedPairs = new Set<string>();
    if (Array.isArray(epistemicGraph.cascade_log)) {
        for (const entry of epistemicGraph.cascade_log) {
            if (
                entry &&
                entry.type === 'SLEEP_CYCLE_CONSOLIDATION' &&
                Array.isArray(entry.source_prop_ids) &&
                entry.source_prop_ids.length >= 2
            ) {
                consolidatedPairs.add(
                    [String(entry.source_prop_ids[0]), String(entry.source_prop_ids[1])]
                        .sort()
                        .join('::')
                );
            }
        }
    }

    const intersections: Array<{
        newProp: EpistemicProposition;
        existingProp: EpistemicProposition;
        existingEdge: EpistemicBeliefEdge;
        sharedEntity: string | undefined;
        score: number;
    }> = [];

    newPropIds.forEach((newId) => {
        const pNew = props[newId];
        if (!pNew) return;
        const newEntities = [pNew.subject_id, pNew.object_id].filter(Boolean);

        activeEdges.forEach((edge) => {
            if (edge.proposition_id === newId) return;
            const pOld = props[edge.proposition_id];
            if (!pOld) return;

            const pairKey = [pOld.id, pNew.id].sort().join('::');
            if (consolidatedPairs.has(pairKey)) return;

            const hasEntityOverlap = newEntities.some(
                (ent) => ent === pOld.subject_id || ent === pOld.object_id
            );
            if (hasEntityOverlap) {
                const isRootProp =
                    pOld.predicate === 'HOLDS_ROOT_LIE' || pOld.predicate === 'NEEDS_TRUTH';
                let score = isRootProp ? 0 : 2;
                if (
                    pOld.secret_id ||
                    pNew.secret_id ||
                    pOld.predicate === 'INFERRED_TRUTH' ||
                    pOld.objective_truth !== pNew.objective_truth
                ) {
                    score += 1;
                }
                intersections.push({
                    newProp: pNew,
                    existingProp: pOld,
                    existingEdge: edge,
                    sharedEntity: newEntities.find(
                        (ent) => ent === pOld.subject_id || ent === pOld.object_id
                    ),
                    score
                });
            }
        });
    });

    intersections.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        const chargeDiff = (b.existingEdge.emotional_charge || 0) - (a.existingEdge.emotional_charge || 0);
        if (chargeDiff !== 0) return chargeDiff;
        return compareSceneCoordinates(
            b.existingEdge.acquired_at_scene || '0.0',
            a.existingEdge.acquired_at_scene || '0.0'
        );
    });

    return intersections.map(({ newProp, existingProp, existingEdge, sharedEntity }) => ({
        newProp,
        existingProp,
        existingEdge,
        sharedEntity
    }));
}

/** Runs 2-hop deductive consolidation or cognitive-dissonance rationalization via injected `callAIFn`. */
export async function runEpistemicSleepCycle(
    storyState: ContinuityStoryState = {},
    charId = '',
    newPropIds: string[] = [],
    sceneCoord = '1.1',
    callAIFn: EpistemicCallAIFn | null = null
): Promise<Record<string, unknown> | null> {
    if (!storyState || !charId || !newPropIds.length) return null;
    const graph = ensureEpistemicGraph(storyState);
    const cleanChar = resolveEntityId(charId, storyState.cast);

    const intersections = findIntersectingBeliefsForConsolidation(
        graph,
        cleanChar,
        newPropIds,
        sceneCoord,
        storyState
    );
    if (intersections.length === 0) return null;

    const coreLieProp = graph.propositions[`prop_core_lie_${cleanChar}`];
    const coreLieText = coreLieProp ? coreLieProp.claim_text : 'None';

    const pair = intersections[0];
    const charDisplayName = resolveEntityDisplayName(cleanChar, storyState);
    const sharedEntityDisplay = resolveEntityDisplayName(pair.sharedEntity, storyState);
    const sleepPrompt = `<character_name>${charDisplayName}</character_name>
<character_root_lie>${coreLieText}</character_root_lie>
<previously_held_belief>
  <claim>${pair.existingProp.claim_text}</claim>
  <stance>${pair.existingEdge.stance}</stance>
  <confidence>${pair.existingEdge.confidence}</confidence>
</previously_held_belief>
<newly_observed_fact>
  <claim>${pair.newProp.claim_text}</claim>
  <evidence>${pair.newProp.benign_behavioral_tell || 'Direct observation in scene'}</evidence>
</newly_observed_fact>
<shared_entity_anchor>${sharedEntityDisplay}</shared_entity_anchor>

<output_format_description>
Evaluate how ${charDisplayName} integrates <newly_observed_fact> with <previously_held_belief> across <shared_entity_anchor>, filtered through <character_root_lie>. Return strictly valid JSON starting with '{' and ending with '}':
{
  "operation": "DEDUCE_PROPOSITION" | "COGNITIVE_DISSONANCE_RATIONALIZATION",
  "deduced_claim": "Clear, character-voiced statement of the newly inferred belief or the protective rationalization",
  "stance": "SUSPECTS_TRUE" | "BELIEVES_TRUE" | "DOUBTS",
  "confidence": 0.45,
  "modality_rationalization": "Brief description of how the character's internal perspective frames this conclusion",
  "evidence_summary": "Connection between the shared entity anchor and the character's ongoing personal stakes"
}
</output_format_description>`;

    if (typeof callAIFn !== 'function') return null;

    try {
        const consolidationSysPrompt =
            (PROMPTS as Record<string, string | undefined>)?.epistemicConsolidationAgent ||
            "You are a master psychological dramatist and epistemic continuity analyst. Given a character's existing beliefs, their root psychological flaw/lie, and a newly acquired observation, determine whether they deduce a new truth or construct an organic psychological rationalization.";
        const rawOutput = await callAIFn(
            sleepPrompt,
            consolidationSysPrompt,
            false,
            'Epistemic Consolidation (Sleep Cycle)',
            'review'
        );
        let result: Record<string, unknown> | null = null;
        if (rawOutput) {
            const cleaned = rawOutput
                .replace(/^```json\s*/i, '')
                .replace(/^```\s*/i, '')
                .replace(/```\s*$/i, '')
                .trim();
            const firstB = cleaned.indexOf('{');
            const lastB = cleaned.lastIndexOf('}');
            if (firstB !== -1 && lastB !== -1) {
                result = JSON.parse(cleaned.substring(firstB, lastB + 1)) as Record<string, unknown>;
            }
        }
        if (result && result.deduced_claim) {
            if (result.operation === 'DEDUCE_PROPOSITION') {
                const deducedId = `prop_inferred_${cleanChar}_${Date.now()}`;
                graph.propositions[deducedId] = {
                    id: deducedId,
                    subject_id: cleanChar,
                    predicate: 'INFERRED_TRUTH',
                    object_id: pair.sharedEntity || 'entity_world',
                    claim_text: String(result.deduced_claim),
                    benign_behavioral_tell: 'Internalized deduction guiding future wariness.',
                    benign_cover_interpretation: 'Natural observant habit.',
                    objective_truth: 'UNRESOLVED',
                    world_valid_from_scene: sceneCoord,
                    world_valid_to_scene: null,
                    activation_context: ['INVESTIGATION', 'DECISION_MAKING'],
                    tell_seeded_scenes: []
                };
                graph.holds_belief_edges.push({
                    id: `hb_inferred_${cleanChar}_${Date.now()}`,
                    holder_id: cleanChar,
                    proposition_id: deducedId,
                    stance: String(result.stance || 'SUSPECTS_TRUE'),
                    confidence: Number(result.confidence || 0.45),
                    source_type: 'INFERRED',
                    source_agent_id: null,
                    acquired_at_scene: sceneCoord,
                    invalidated_at_scene: null,
                    emotional_charge: 0.7
                });
            }

            if (!Array.isArray(graph.cascade_log)) graph.cascade_log = [];
            graph.cascade_log.push({
                scene: sceneCoord,
                timestamp: Date.now(),
                type: 'SLEEP_CYCLE_CONSOLIDATION',
                character: cleanChar,
                source_prop_ids: [pair.existingProp.id, pair.newProp.id],
                operation: result.operation,
                claim: result.deduced_claim,
                rationalization: result.modality_rationalization
            });

            return result;
        }
    } catch (err) {
        console.warn('[Sleep Cycle] Consolidation pass skipped or failed:', err);
    }
    return null;
}
