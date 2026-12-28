/**
 * @module domain/continuity/epistemicFocalization
 * Phase 1 focalized subgraph projection and Phase 2 epistemic asymmetry / dramatic irony
 * compilation into surface directives and POV stances.
 */

import { getActiveClueDirectivesForScene, getSecretRevealDirectiveForScene } from '@/domain/story';
import {
    compareSceneCoordinates,
    isBeliefActiveAt,
    parseSceneCoordinates
} from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';
import { resolveEntityId } from './entityIds';
import { ensureEpistemicGraph } from './epistemicGraphSync';
import { resolveEntityDisplayName } from './epistemicGraphUtils';
import { resolvePropositionMatch } from './epistemicGraphTransitions';
import type {
    CompiledEpistemicResult,
    EpistemicBeliefEdge,
    EpistemicGraph,
    EpistemicProposition,
    EpistemicSecondOrderEdge,
    FocalizedSubgraphProjection
} from './epistemicGraphTypes';

/** Phase 1 GESM projection: filters propositions and beliefs relevant to the scene's POV and partners. */
export function projectFocalizedSubgraph(
    storyState: ContinuityStoryState = {},
    {
        povCharId = '',
        partnerCharIds = [],
        sceneEntityIds = [],
        sceneCoord = '1.1',
        strictBefore = false
    }: {
        povCharId?: string;
        partnerCharIds?: string[];
        sceneEntityIds?: string[];
        sceneCoord?: string;
        strictBefore?: boolean;
    } = {}
): FocalizedSubgraphProjection {
    const graph = ensureEpistemicGraph(storyState);
    const cleanPov = resolveEntityId(povCharId, storyState.cast);
    const cleanPartners = (partnerCharIds || []).map((p) => resolveEntityId(p, storyState.cast));
    const allSceneEntities = new Set([
        cleanPov,
        ...cleanPartners,
        ...(sceneEntityIds || []).map((e) => resolveEntityId(e, storyState.cast))
    ]);

    const holds = Array.isArray(graph.holds_belief_edges) ? graph.holds_belief_edges : [];
    const secondOrder = Array.isArray(graph.second_order_edges) ? graph.second_order_edges : [];
    const propositions = graph.propositions || {};

    const relevantProps: EpistemicProposition[] = [];
    Object.values(propositions).forEach((p) => {
        const fromCoord = p.world_valid_from_scene || '0.0';
        const fromCmp = compareSceneCoordinates(fromCoord, sceneCoord, storyState);
        if (strictBefore ? (fromCoord !== '0.0' && fromCmp >= 0) : fromCmp > 0) {
            return;
        }
        if (p.world_valid_to_scene) {
            const toCmp = compareSceneCoordinates(p.world_valid_to_scene, sceneCoord, storyState);
            if (strictBefore ? toCmp < 0 : toCmp <= 0) {
                return;
            }
        }

        const isEntityMatch =
            allSceneEntities.has(p.subject_id) || allSceneEntities.has(p.object_id);
        const isSecret = Boolean(p.secret_id);
        const isCoreLie =
            Boolean(p.id && p.id.startsWith('prop_core_lie_')) &&
            allSceneEntities.has(p.subject_id);

        if (isEntityMatch || isSecret || isCoreLie) {
            relevantProps.push(p);
        }
    });

    const povBeliefs: Record<string, EpistemicBeliefEdge> = {};
    const partnerBeliefs: Record<string, Record<string, EpistemicBeliefEdge>> = {};
    const readerBeliefs: Record<string, EpistemicBeliefEdge> = {};

    holds.forEach((edge) => {
        if (!isBeliefActiveAt(edge, sceneCoord, storyState, strictBefore)) return;
        const pId = edge.proposition_id;

        if (edge.holder_id === cleanPov) {
            povBeliefs[pId] = edge;
        } else if (cleanPartners.includes(edge.holder_id)) {
            if (!partnerBeliefs[edge.holder_id]) partnerBeliefs[edge.holder_id] = {};
            partnerBeliefs[edge.holder_id][pId] = edge;
        } else if (edge.holder_id === 'meta_reader') {
            readerBeliefs[pId] = edge;
        }
    });

    const secondOrderMap: Record<string, EpistemicSecondOrderEdge> = {};
    secondOrder.forEach((so) => {
        if (!isBeliefActiveAt(so, sceneCoord, storyState, strictBefore)) return;
        if (so.observer_id === cleanPov || cleanPartners.includes(so.observer_id)) {
            const key = `${so.observer_id}->${so.target_agent_id}:${so.proposition_id}`;
            secondOrderMap[key] = so;
        }
    });

    return {
        cleanPov,
        cleanPartners,
        sceneCoord,
        propositions: relevantProps,
        povBeliefs,
        partnerBeliefs,
        readerBeliefs,
        secondOrder: secondOrderMap
    };
}

/** Phase 2 GESM compiler: converts epistemic asymmetry into externalized surface directives & POV stances. */
export function compileEpistemicAsymmetryAndIrony(
    projection: FocalizedSubgraphProjection | null | undefined,
    scene: Record<string, unknown> = {},
    storyState: ContinuityStoryState = {},
    sceneCoord = '1.1',
    options: { proseMode?: boolean; povMode?: 'first' | 'close_third' | 'omniscient' } = {}
): CompiledEpistemicResult {
    if (!projection || !Array.isArray(projection.propositions)) {
        return { tension_vectors: [], directives_block: '', active_state_snippet: '' };
    }

    const { cleanPov, cleanPartners, propositions, povBeliefs, partnerBeliefs, readerBeliefs } =
        projection;

    const declaredFriction = String(scene.epistemic_friction_level || '').toUpperCase();
    const sceneType = String(scene.scene_type || '').toUpperCase();
    const narrativeMode = String(scene.dominant_narrative_mode || '').toUpperCase();

    let frictionLevel = declaredFriction || 'MODERATE';
    if (!declaredFriction) {
        if (
            narrativeMode.includes('SUSPENSE') ||
            narrativeMode.includes('CONFRONTATION') ||
            narrativeMode.includes('MYSTERY') ||
            narrativeMode.includes('ACTION') ||
            narrativeMode.includes('COVER_AND_BLUFF') ||
            narrativeMode.includes('SOCIAL_INTRIGUE') ||
            narrativeMode.includes('EMOTIONAL_RUPTURE') ||
            narrativeMode.includes('VERBAL_SPARRING')
        ) {
            frictionLevel = 'HIGH';
        } else if (
            narrativeMode.includes('ROMANCE') ||
            narrativeMode.includes('INTIMACY') ||
            narrativeMode.includes('REFLECTION') ||
            narrativeMode.includes('BONDING') ||
            narrativeMode.includes('RELATIONAL') ||
            narrativeMode.includes('SLICE_OF_LIFE') ||
            narrativeMode.includes('MONTAGE') ||
            sceneType === 'REACTIVE'
        ) {
            frictionLevel = 'LOW';
        }
    }

    const scheduledDeltas = (
        Array.isArray(scene.target_epistemic_deltas) ? scene.target_epistemic_deltas : []
    ) as Array<Record<string, unknown>>;
    const contractPropIds = new Set(
        scheduledDeltas.map((d) => String(d.proposition_id || d.proposition || '')).filter(Boolean)
    );

    interface ClassifiedItem {
        prop: EpistemicProposition;
        povStance: string;
        povConf: number;
        partnerStance: string;
        primaryPartnerId: string | null;
        readerStance: string;
        objTruth: string;
        tensionVector: string | null;
        narrativeRole: string;
        salienceScore: number;
        isContractDelta: boolean;
    }

    const classifiedItems: ClassifiedItem[] = [];

    propositions.forEach((prop) => {
        const pId = prop.id;
        const objTruth = prop.objective_truth || 'UNRESOLVED';
        const povEdge = povBeliefs[pId];
        const povStance = povEdge ? povEdge.stance : 'UNAWARE';
        const povConf = povEdge ? povEdge.confidence || 0 : 0;

        const readerEdge = readerBeliefs[pId];
        const readerStance = readerEdge ? readerEdge.stance : 'UNAWARE';

        let primaryPartnerId = cleanPartners[0] || null;
        let partnerEdge: EpistemicBeliefEdge | null = null;
        for (const ptId of cleanPartners) {
            if (partnerBeliefs[ptId] && partnerBeliefs[ptId][pId]) {
                primaryPartnerId = ptId;
                partnerEdge = partnerBeliefs[ptId][pId];
                break;
            }
        }
        const partnerStance = partnerEdge ? partnerEdge.stance : 'UNAWARE';

        let tensionVector: string | null = null;
        let narrativeRole = '';

        const povKnowsTruth =
            (povStance === 'BELIEVES_TRUE' && objTruth === 'TRUE') ||
            (povStance === 'BELIEVES_FALSE' && objTruth === 'FALSE');
        const partnerKnowsTruth =
            (partnerStance === 'BELIEVES_TRUE' && objTruth === 'TRUE') ||
            (partnerStance === 'BELIEVES_FALSE' && objTruth === 'FALSE');
        const readerKnowsTruth =
            (readerStance === 'BELIEVES_TRUE' && objTruth === 'TRUE') ||
            (readerStance === 'BELIEVES_FALSE' && objTruth === 'FALSE');

        if (povStance !== partnerStance && partnerKnowsTruth && !povKnowsTruth) {
            tensionVector = 'DECEPTION_WITHHOLDING';
            narrativeRole =
                'Partner knows the objective truth and is withholding it; portray externalized behavioral tells without leaking the secret.';
        } else if (
            povStance !== partnerStance &&
            !povKnowsTruth &&
            !partnerKnowsTruth &&
            partnerStance !== 'UNAWARE' &&
            povStance !== 'UNAWARE'
        ) {
            tensionVector = 'COLLISION_OF_DELUSIONS';
            narrativeRole =
                'Both characters operate on incompatible false assumptions; dialogue should talk past each other without resolving.';
        } else if (readerKnowsTruth && !povKnowsTruth) {
            tensionVector = 'DRAMATIC_IRONY';
            narrativeRole =
                'The reader knows the danger/truth that the POV is blind to; linger on tangible sensory details whose ominous weight the reader recognizes.';
        } else if (!readerKnowsTruth && !povKnowsTruth && objTruth !== 'UNRESOLVED') {
            tensionVector = 'PURE_MYSTERY';
            narrativeRole =
                'Neither the POV nor the reader knows the truth; plant subtle physical clues with a plausible everyday explanation.';
        }

        const isContractDelta =
            contractPropIds.has(pId) ||
            (Boolean(prop.secret_id) && contractPropIds.has(prop.secret_id!));
        const emotionalCharge = Math.abs(povEdge?.emotional_charge || 0.5);
        const salienceScore =
            (isContractDelta ? 100 : 0) + emotionalCharge * 10 + (tensionVector ? 5 : 0) + povConf;

        if (
            frictionLevel === 'LOW' &&
            !isContractDelta &&
            (!prop.activation_context || !prop.activation_context.includes('PSYCHOLOGICAL_CORE'))
        ) {
            return;
        }

        classifiedItems.push({
            prop,
            povStance,
            povConf,
            partnerStance,
            primaryPartnerId,
            readerStance,
            objTruth,
            tensionVector,
            narrativeRole,
            salienceScore,
            isContractDelta
        });
    });

    classifiedItems.sort((a, b) => b.salienceScore - a.salienceScore);
    const topItems = classifiedItems.slice(0, 5);

    const directiveLines: string[] = [];
    const activeStateBeliefLines: string[] = [];
    const povDisplayName = resolveEntityDisplayName(cleanPov, storyState);
    const handledSecretIds = new Set<string>();

    const { proseMode = false, povMode = 'close_third' } = options;

    const describeProseModality = (stance: string, conf: number): string => {
        const pct = Math.round((conf || 0) * 100);
        if (proseMode) {
            if (stance === 'BELIEVES_TRUE' && conf >= 0.8) {
                return povMode === 'omniscient'
                    ? `Accepted as settled fact by ${povDisplayName}`
                    : `Settled certainty (frame as accepted reality for ${povDisplayName})`;
            }
            if (stance === 'BELIEVES_TRUE' || stance === 'SUSPECTS_TRUE') {
                return 'Emerging suspicion (express through attentive observation and measured questioning)';
            }
            if (stance === 'DOUBTS') {
                return 'Active skepticism (frame with guarded reservation)';
            }
            if (stance === 'BELIEVES_FALSE') {
                return 'Contrary assumption (acts naturally on the premise that this is untrue)';
            }
            return `Current stance: ${stance.toLowerCase().replace(/_/g, ' ')}`;
        }
        if (stance === 'BELIEVES_TRUE' && conf >= 0.8) {
            return `Firm Conviction (${pct}% confidence — frame as accepted reality within ${povDisplayName}'s perspective)`;
        }
        if (stance === 'BELIEVES_TRUE' || stance === 'SUSPECTS_TRUE') {
            return `Emerging Suspicion (${pct}% confidence — express through attentive observation, measured questioning, and subtextual testing)`;
        }
        if (stance === 'DOUBTS') {
            return `Active Skepticism (${pct}% confidence — frame with guarded reservation and second-guessing)`;
        }
        if (stance === 'BELIEVES_FALSE') {
            return `Contrary Assumption (${pct}% confidence — act naturally on the premise that this claim is untrue)`;
        }
        return `Active Stance: ${stance} (${pct}% confidence)`;
    };

    topItems.forEach((item) => {
        const p = item.prop;
        const partnerDisplayName = resolveEntityDisplayName(
            item.primaryPartnerId || 'partner',
            storyState
        );

        if (item.povStance !== 'UNAWARE') {
            activeStateBeliefLines.push(
                proseMode
                    ? `- ${povDisplayName}: "${p.claim_text}" (${describeProseModality(item.povStance, item.povConf)})`
                    : `- [${povDisplayName}'s Epistemic Stance]: "${p.claim_text}" | Modality: ${describeProseModality(item.povStance, item.povConf)}`
            );
        }

        if (item.tensionVector === 'DECEPTION_WITHHOLDING') {
            const seededScenes = (Array.isArray(p.tell_seeded_scenes) ? p.tell_seeded_scenes : []).filter(
                (sc) => compareSceneCoordinates(sc, sceneCoord, storyState) < 0
            );
            const alreadyUsedRecently = seededScenes.slice(-2).includes(sceneCoord);

            if (!alreadyUsedRecently && p.benign_behavioral_tell) {
                const cleanTell = String(p.benign_behavioral_tell).trim().replace(/\.+$/, '');
                const cleanCover = String(
                    p.benign_cover_interpretation || 'routine situational distraction'
                )
                    .trim()
                    .replace(/\.+$/, '');
                directiveLines.push(
                    proseMode
                        ? `- Observable behavior: When this topic surfaces, ${partnerDisplayName} shows a small outward tell ("${cleanTell}"), which reads on the surface as "${cleanCover}."`
                        : `- OBSERVABLE SURFACE BEHAVIOR: When interaction touches on this subject, portray ${partnerDisplayName} exhibiting concrete outward behavior: "${cleanTell}." Anchor ${povDisplayName}'s immediate interpretation in the everyday explanation: "${cleanCover}."`
                );
                if (p.secret_id) handledSecretIds.add(p.secret_id);
            }
        } else if (item.tensionVector === 'DRAMATIC_IRONY') {
            directiveLines.push(
                proseMode
                    ? `- Dramatic irony: Ground the moment in concrete details the reader recognizes, while keeping ${povDisplayName}'s perspective unalarmed.`
                    : `- DRAMATIC IRONY FOCUS: Ground the interaction in concrete physical and environmental details whose weight the audience recognizes, while keeping ${povDisplayName}'s internal narration authentically anchored in their immediate, unalarmed perspective.`
            );
        } else if (item.tensionVector === 'COLLISION_OF_DELUSIONS') {
            directiveLines.push(
                proseMode
                    ? `- Crossed assumptions: ${povDisplayName} and ${partnerDisplayName} speak from incompatible premises without resolving the gap.`
                    : `- SUBTEXTUAL MISALIGNMENT: Dramatize ${povDisplayName} and ${partnerDisplayName} speaking from incompatible unspoken premises, allowing the friction of their mismatched assumptions to play out naturally in dialogue.`
            );
        }
    });

    if (scheduledDeltas.length > 0) {
        const graphRef = storyState.epistemic_graph as EpistemicGraph | undefined;
        scheduledDeltas.forEach((d) => {
            const holderDisplay = resolveEntityDisplayName(d.holder || cleanPov, storyState);
            const matchedProp = resolvePropositionMatch(
                d.proposition_id || d.proposition,
                graphRef
            );
            if (matchedProp && matchedProp.secret_id) handledSecretIds.add(matchedProp.secret_id);
            const targetConf = Number(d.to_confidence || 0.45);
            const targetPct = Math.round(targetConf * 100);
            const isFullReveal =
                targetConf >= 0.8 || d.operation === 'ACQUIRE' || d.to_stance === 'BELIEVES_TRUE';

            let propDescription = String(
                d.proposition_id || d.proposition || 'the active situation'
            );
            if (matchedProp) {
                if (matchedProp.predicate === 'SECRET_TRUTH' && !isFullReveal) {
                    const coverProp = graphRef?.propositions?.[`prop_${matchedProp.secret_id}_cover`];
                    const subjectName = resolveEntityDisplayName(matchedProp.subject_id, storyState);
                    propDescription =
                        coverProp && coverProp.claim_text
                            ? `the accepted account ("${coverProp.claim_text.replace(/\.+$/, '')}") involving ${subjectName}`
                            : `${subjectName}'s concealed motives`;
                } else {
                    propDescription = `"${matchedProp.claim_text.replace(/\.+$/, '')}"`;
                }
            }

            const trig = String(
                d.trigger_clue || 'Observed concrete physical evidence or conversational shift'
            )
                .trim()
                .replace(/\.+$/, '');
            const targetModality = isFullReveal
                ? 'Dramatize a decisive, on-page realization supported by direct evidence.'
                : proseMode
                  ? `Advance ${holderDisplay} to tentative suspicion grounded strictly in the observable trigger without naming the unrevealed secret.`
                  : `Advance ${holderDisplay} to tentative suspicion (${targetPct}% confidence) grounded strictly in the observable trigger without naming or deducing the unrevealed secret.`;
            directiveLines.push(
                proseMode
                    ? `- Shifting awareness: ${holderDisplay} begins questioning ${propDescription} because of "${trig}." ${targetModality}`
                    : `- SCHEDULED EPISTEMIC SHIFT: Transition ${holderDisplay}'s stance regarding ${propDescription} toward ${d.to_stance || 'SUSPECTS_TRUE'} (${targetPct}% confidence) via trigger: "${trig}." ${targetModality}`
            );
        });
    }

    const parsedCoordObj = parseSceneCoordinates(sceneCoord, storyState);
    const curSeqNum = parsedCoordObj.sequence || 1;
    const curScnNum = parsedCoordObj.scene || 1;
    const extraClues = getActiveClueDirectivesForScene(storyState, curSeqNum, curScnNum, scene);
    extraClues.forEach((cl) => {
        if (cl.secret_id && handledSecretIds.has(cl.secret_id)) return;
        if (cl.secret_id) handledSecretIds.add(cl.secret_id);
        directiveLines.push(
            proseMode
                ? `- Subtle detail to weave in: "${cl.directive}" (context: ${cl.reason || 'natural moment in the scene'}).`
                : `- OBSERVABLE CLUE DIRECTIVE: Weave the following physical or conversational detail organically into the scene: "${cl.directive}" (Contextual grounding: ${cl.reason || 'Natural situational moment'}).`
        );
    });
    const revDir = getSecretRevealDirectiveForScene(storyState, curSeqNum, curScnNum, scene);
    if (revDir && (!revDir.secret_id || !handledSecretIds.has(revDir.secret_id))) {
        directiveLines.push(
            proseMode
                ? `- Key revelation for this scene ("${revDir.title || 'Core Truth'}"): ${revDir.truth} (triggered by: ${revDir.trigger_condition}). Dramatize the immediate human reaction across the people present.`
                : `- MANDATORY REVELATION EVENT: Dramatize the on-page revelation of "${revDir.title || 'Core Truth'}": ${revDir.truth} (Trigger condition: ${revDir.trigger_condition}). Portray the immediate emotional and interpersonal reckoning across participating characters.`
        );
    }

    const directivesBlock =
        directiveLines.length > 0
            ? proseMode
                ? `<subtext_and_clues>\n${directiveLines.join('\n')}\n</subtext_and_clues>`
                : `<epistemic_tension_and_behavioral_directives>\n${directiveLines.join('\n')}\n</epistemic_tension_and_behavioral_directives>`
            : '';

    const activeStateSnippet =
        activeStateBeliefLines.length > 0
            ? proseMode
                ? `<pov_knowledge>\n${activeStateBeliefLines.join('\n')}\n</pov_knowledge>`
                : `<focalized_epistemic_projection>\n${activeStateBeliefLines.join('\n')}\n</focalized_epistemic_projection>`
            : '';

    return {
        frictionLevel,
        topItems: topItems as unknown as Array<Record<string, unknown>>,
        directivesBlock,
        activeStateSnippet
    };
}
