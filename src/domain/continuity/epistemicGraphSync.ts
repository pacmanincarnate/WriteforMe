/**
 * @module domain/continuity/epistemicGraphSync
 * Cast/arc/vault/ledger synchronization into the GESM graph with active-edge deduplication.
 */

import type { ContinuityStoryState } from './ledgerTypes';
import { normalizeEntityId, repairEntityIds, resolveEntityId } from './entityIds';
import {
    deduplicateActiveBeliefEdges,
    initEpistemicGraph,
    normalizeEpistemicGraphShape
} from './epistemicGraphUtils';
import type { EpistemicGraph } from './epistemicGraphTypes';

/** A proposition made from a secret or an arc says what that says now, also after the author edits it. */
function followSource(propositions: EpistemicGraph['propositions'], id: string, claim_text: string): void {
    const told = propositions[id];
    if (told && claim_text && told.claim_text !== claim_text) propositions[id] = { ...told, claim_text };
}

/** Synchronizes cast, character arcs, and secret vault entries into `epistemic_graph`. */
export function ensureEpistemicGraph(storyState: ContinuityStoryState = {}): EpistemicGraph {
    const graph = initEpistemicGraph(storyState);
    const entities = graph.entities || {};
    const propositions = graph.propositions || {};
    let holds = Array.isArray(graph.holds_belief_edges) ? graph.holds_belief_edges : [];
    let secondOrder = Array.isArray(graph.second_order_edges) ? graph.second_order_edges : [];

    if (!entities.meta_reader) {
        entities.meta_reader = {
            id: 'meta_reader',
            name: 'The Reader',
            type: 'meta_reader',
            status: 'active',
            attributes: { role: 'Audience Narrative Witness' }
        };
    }

    const castList = Array.isArray(storyState.cast) ? storyState.cast : [];
    castList.forEach((c) => {
        if (!c || !c.name) return;
        const cId = normalizeEntityId(c.id || c.name);
        if (!entities[cId]) {
            entities[cId] = {
                id: cId,
                name: c.name,
                type: 'character',
                role: c.role || 'Character',
                status: c.core_flaw || 'Active',
                attributes: {
                    core_flaw: c.core_flaw || '',
                    core_desire: c.core_desire || '',
                    vocal_cadence: c.vocal_cadence || '',
                    corner_role: c.corner_role || ''
                }
            };
        }
    });

    const toId = (rawIdOrName: unknown) => resolveEntityId(rawIdOrName, castList, storyState.memory);
    if (storyState.memory?.entities) {
        Object.values(storyState.memory.entities).forEach((memEnt) => {
            if (!memEnt || memEnt.merged_into_id || memEnt.primitive === 'character_ref') return;
            if (!entities[memEnt.id]) {
                entities[memEnt.id] = {
                    id: memEnt.id,
                    name: memEnt.canonical_name,
                    type: memEnt.primitive,
                    status: 'active',
                    attributes: { subtype: memEnt.subtype, aliases: memEnt.aliases }
                };
            }
        });
    }
    ({ holds, secondOrder } = repairEntityIds(
        { entities, propositions, holds, secondOrder, cascadeLog: graph.cascade_log },
        castList
    ));

    const arcs = Array.isArray(storyState.character_arcs)
        ? (storyState.character_arcs as Array<Record<string, unknown>>)
        : [];
    arcs.forEach((arc, aIdx) => {
        const charNameOrId =
            arc.char_id || arc.id || arc.character_name || castList[aIdx]?.name;
        if (!charNameOrId) return;
        const cId = toId(charNameOrId);
        const lieText = String(arc.lie_believed || arc.believed_truth || '').trim();
        const truthNeeded = String(arc.truth_needed || arc.revealed_truth || '').trim();

        if (lieText) {
            const propLieId = `prop_core_lie_${cId}`;
            followSource(propositions, propLieId, lieText);
            if (!propositions[propLieId]) {
                propositions[propLieId] = {
                    id: propLieId,
                    subject_id: cId,
                    predicate: 'HOLDS_ROOT_LIE',
                    object_id: cId,
                    claim_text: lieText,
                    benign_behavioral_tell: `Defensive emotional rationalization or avoidance regarding: "${lieText.slice(0, 80)}"`,
                    benign_cover_interpretation: 'Natural personal defensiveness and psychological habit.',
                    objective_truth: 'FALSE',
                    world_valid_from_scene: '0.0',
                    world_valid_to_scene: null,
                    activation_context: ['PSYCHOLOGICAL_CORE', 'DECISION_MAKING', 'INTERPERSONAL_CONFLICT'],
                    tell_seeded_scenes: []
                };
            }
            if (!holds.some((e) => e.holder_id === cId && e.proposition_id === propLieId)) {
                holds.push({
                    id: `hb_core_lie_${cId}`,
                    holder_id: cId,
                    proposition_id: propLieId,
                    stance: 'BELIEVES_TRUE',
                    confidence: 0.95,
                    source_type: 'CORE_LIE',
                    acquired_at_scene: '0.0',
                    invalidated_at_scene: null,
                    emotional_charge: -0.95
                });
            }
        }

        if (truthNeeded) {
            const propTruthId = `prop_truth_needed_${cId}`;
            followSource(propositions, propTruthId, truthNeeded);
            if (!propositions[propTruthId]) {
                propositions[propTruthId] = {
                    id: propTruthId,
                    subject_id: cId,
                    predicate: 'NEEDS_TRUTH',
                    object_id: cId,
                    claim_text: truthNeeded,
                    benign_behavioral_tell:
                        'Moments of uncharacteristic vulnerability, hesitation, or searching contemplation.',
                    benign_cover_interpretation: 'Quiet moment of introspective thought.',
                    objective_truth: 'TRUE',
                    world_valid_from_scene: '0.0',
                    world_valid_to_scene: null,
                    activation_context: ['ARC_TRANSFORMATION', 'CLIMAX_EPIPHANY'],
                    tell_seeded_scenes: []
                };
            }
        }
    });

    const vault = Array.isArray(storyState.secret_vault) ? storyState.secret_vault : [];
    vault.forEach((rawSec) => {
        const sec = rawSec as Record<string, unknown>;
        if (!sec || !sec.id) return;
        const sId = String(sec.id);
        const truthText = String(sec.truth || sec.description || sec.title || '');
        const rawCoverObj =
            typeof sec.cover_story === 'object' && sec.cover_story !== null
                ? (sec.cover_story as Record<string, unknown>)
                : null;
        const coverText =
            (typeof sec.cover_story === 'string' ? sec.cover_story.trim() : '') ||
            (typeof rawCoverObj?.public_belief === 'string'
                ? rawCoverObj.public_belief.trim()
                : '') ||
            (typeof sec.public_cover_story === 'string' ? sec.public_cover_story.trim() : '') ||
            'Standard baseline circumstances.';
        const knownChars = (
            Array.isArray(sec.known_by_characters)
                ? sec.known_by_characters
                : Array.isArray(sec.known_by)
                  ? sec.known_by
                  : []
        ) as unknown[];
        const knownIds = new Set(knownChars.map(toId));
        const primaryHolder = knownChars[0] ? toId(knownChars[0]) : 'entity_world';

        const propTruthId = `prop_${sId}_truth`;
        const propCoverId = `prop_${sId}_cover`;

        const clueSched = (sec.clue_schedule || sec.clues || []) as Array<Record<string, unknown>>;
        const firstClue = clueSched[0] || {};
        const tell = String(
            firstClue.behavioral_directive ||
                `Guarded physical demeanor, evasive glance, or change of subject regarding ${sec.title}.`
        );
        const coverReason = String(
            firstClue.benign_reason || coverText || 'Plausible situational stress or distraction.'
        );

        const introducedAtSeq = Number(sec.introduced_at_sequence || 0);
        const activationCoord =
            typeof sec.introduced_at_coord === 'string' && sec.introduced_at_coord.trim()
                ? sec.introduced_at_coord.trim()
                : Number.isFinite(introducedAtSeq) && introducedAtSeq > 1
                  ? `${Math.trunc(introducedAtSeq)}.1`
                  : '0.0';

        followSource(propositions, propTruthId, truthText);
        followSource(propositions, propCoverId, coverText);
        if (!propositions[propTruthId] && truthText) {
            propositions[propTruthId] = {
                id: propTruthId,
                subject_id: primaryHolder,
                predicate: 'SECRET_TRUTH',
                object_id: `sec_${sId}`,
                claim_text: truthText,
                benign_behavioral_tell: tell,
                benign_cover_interpretation: coverReason,
                objective_truth: sec.category === 'red_herring' ? 'FALSE' : 'TRUE',
                world_valid_from_scene: activationCoord,
                world_valid_to_scene: null,
                secret_id: sId,
                activation_context: ['INVESTIGATION', 'HIGH_STAKES_DIALOGUE', 'CONFRONTATION', 'REVELATION'],
                tell_seeded_scenes: []
            };
        }

        if (!propositions[propCoverId] && coverText) {
            propositions[propCoverId] = {
                id: propCoverId,
                subject_id: primaryHolder,
                predicate: 'PUBLIC_COVER',
                object_id: `sec_${sId}`,
                claim_text: coverText,
                benign_behavioral_tell: 'Normal everyday routine and public demeanor.',
                benign_cover_interpretation: 'Baseline reality accepted by the community.',
                objective_truth: 'FALSE',
                world_valid_from_scene: activationCoord,
                world_valid_to_scene: null,
                secret_id: sId,
                activation_context: ['BASELINE_STATUS_QUO'],
                tell_seeded_scenes: []
            };
        }

        knownChars.forEach((ch) => {
            const cId = toId(ch);
            if (!holds.some((e) => e.holder_id === cId && e.proposition_id === propTruthId)) {
                holds.push({
                    id: `hb_${sId}_truth_${cId}`,
                    holder_id: cId,
                    proposition_id: propTruthId,
                    stance: 'BELIEVES_TRUE',
                    confidence: 1.0,
                    source_type: 'DIRECT_OBSERVATION',
                    source_agent_id: null,
                    acquired_at_scene: activationCoord,
                    invalidated_at_scene: null,
                    emotional_charge: 0.85
                });
            }
        });

        const rawConcealed = (
            Array.isArray(sec.concealed_from_characters)
                ? sec.concealed_from_characters
                : Array.isArray(sec.concealed_from)
                  ? sec.concealed_from
                  : []
        ) as unknown[];
        const concealedChars =
            rawConcealed.length > 0
                ? rawConcealed
                : castList
                      .filter((c) => !knownIds.has(normalizeEntityId(c.id || c.name)))
                      .map((c) => c.id || c.name);
        concealedChars.forEach((ch) => {
            const cId = toId(ch);
            if (!holds.some((e) => e.holder_id === cId && e.proposition_id === propCoverId)) {
                holds.push({
                    id: `hb_${sId}_cover_${cId}`,
                    holder_id: cId,
                    proposition_id: propCoverId,
                    stance: 'BELIEVES_TRUE',
                    confidence: 0.85,
                    source_type: 'TOLD_BY_AGENT',
                    source_agent_id: primaryHolder,
                    acquired_at_scene: activationCoord,
                    invalidated_at_scene: null,
                    emotional_charge: -0.5
                });
            }
        });

        if (sec.reader_status === 'aware') {
            if (
                !holds.some((e) => e.holder_id === 'meta_reader' && e.proposition_id === propTruthId)
            ) {
                holds.push({
                    id: `hb_${sId}_reader_truth`,
                    holder_id: 'meta_reader',
                    proposition_id: propTruthId,
                    stance: 'BELIEVES_TRUE',
                    confidence: 1.0,
                    source_type: 'DIRECT_OBSERVATION',
                    source_agent_id: null,
                    acquired_at_scene: activationCoord,
                    invalidated_at_scene: null,
                    emotional_charge: 0.9
                });
            }
        }

        knownChars.forEach((kCh) => {
            const kId = toId(kCh);
            concealedChars.forEach((cCh) => {
                const cId = toId(cCh);
                if (
                    !secondOrder.some(
                        (so) =>
                            so.observer_id === kId &&
                            so.target_agent_id === cId &&
                            so.proposition_id === propTruthId
                    )
                ) {
                    secondOrder.push({
                        id: `sob_${sId}_${kId}_${cId}`,
                        observer_id: kId,
                        target_agent_id: cId,
                        proposition_id: propTruthId,
                        assumed_stance: 'UNAWARE',
                        acquired_at_scene: activationCoord,
                        invalidated_at_scene: null,
                        archived: false
                    });
                }
            });
        });
    });

    graph.entities = entities;
    graph.propositions = propositions;
    graph.holds_belief_edges = holds;
    graph.second_order_edges = secondOrder;
    normalizeEpistemicGraphShape(graph);
    deduplicateActiveBeliefEdges(graph, storyState);
    storyState.epistemic_graph = graph;
    return graph;
}
