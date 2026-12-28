/**
 * @module domain/editorial/stateGraphCompiler
 * Stage 1C unified NarrativeStateGraph compiler across acts, scenes, cast, GESM, vault, and lore.
 */

import { migrateLegacyStoryToUnifiedMemory, type LegacyMigratableStory } from '@/domain/memory';
import { getActiveClueDirectivesForScene, getSecretRevealDirectiveForScene } from '@/domain/story';
import type { UnifiedStoryMemory } from '@/types';
import { escapeHarnessXml, getDraftedStoryScenesList, type EditorialStoryInput } from './xmlNormalization';
import type { FullManuscriptTelemetryReport } from './nlpTelemetryTypes';

export interface SceneContract {
    id: string;
    proseKey: string;
    displayCoord: string;
    seqIdx: number;
    sceneIdx: number;
    actNum: number;
    seqNum: number;
    title: string;
    pov: string;
    wordCount: number;
    startWordOffset: number;
    endWordOffset: number;
    dramaticMode: string;
    narrativeLens: string;
    objective: string;
    hingeMoment: string;
    valueShift: {
        startValence: string;
        endValence: string;
        turningPointAnchor: string;
    };
    scheduledClues: unknown[];
    scheduledReveal: unknown;
}

export interface CausalGraphEdge {
    id: string;
    type: string;
    from_scene: string;
    from_anchor: string;
    to_scene: string;
    to_anchor: string;
    setup_element_id: string;
    word_distance: number;
    seeded?: boolean;
    description: string;
}

export interface NarrativeStateGraph {
    manuscriptId: string;
    totalWords: number;
    actsHierarchy: Array<{ id: string; number: number; title: string; description: string }>;
    sceneContracts: SceneContract[];
    causalEdges: CausalGraphEdge[];
    characterEntities: Array<{
        id: string;
        name: string;
        role: string;
        coreFlaw: string;
        coreDesire: string;
        vocalCadence: string;
        voiceSignatureContract: Record<string, number>;
        epistemicBeliefs: Array<{
            proposition_id: string;
            claim: string;
            stance: string;
            confidence: number;
            acquired_at_scene: string;
            invalidated_at_scene: string | null;
        }>;
    }>;
    propositionsList: Array<Record<string, unknown>>;
    beliefEdges: Array<Record<string, unknown>>;
    loreContracts: Array<{ id: string; topic: string; invariant: string }>;
    continuityLedgerItems: Array<{ id: string; category: string; name: string; state: string }>;
    threadsLedger: Array<{
        id: string;
        name: string;
        description: string;
        mentions: Array<{ sceneId: string; wordOffset: number }>;
        dormantWarning: boolean;
    }>;
    xml: string;
}

/** Compiles the unified `<NarrativeStateGraph>` across acts, scenes, cast, GESM, vault, and lore. */
export function compileNarrativeStateGraph(
    story: EditorialStoryInput | null | undefined,
    fullTelemetry: FullManuscriptTelemetryReport | null = null
): NarrativeStateGraph {
    const scenesList = fullTelemetry?.scenesList || getDraftedStoryScenesList(story);
    const characterCentroids = fullTelemetry?.characterCentroids || {};
    const totalWords = scenesList.reduce((acc, s) => acc + s.normalized.wordCount, 0);

    const actsHierarchy = (story?.acts || []).map((act, aIdx) => ({
        id: `act_${aIdx + 1}`,
        number: aIdx + 1,
        title: String(act.title || `Act ${aIdx + 1}`),
        description: String(act.description || '')
    }));

    const sceneContracts: SceneContract[] = scenesList.map((sc, idx) => {
        const sm = sc.sceneMeta || {};
        const valShift = (sm.value_shift || {
            start_state: sm.start_valence || 'Neutral',
            end_state: sm.end_valence || 'Shifted'
        }) as { start_state?: string; end_state?: string };
        const cluesForScene = getActiveClueDirectivesForScene(
            story as Record<string, unknown>,
            sc.seqNum,
            sc.sceneIdx + 1,
            sm
        );
        const revealForScene = getSecretRevealDirectiveForScene(
            story as Record<string, unknown>,
            sc.seqNum,
            sc.sceneIdx + 1,
            sm
        );

        return {
            id: sc.sceneId,
            proseKey: sc.proseKey,
            displayCoord: sc.displayCoord,
            seqIdx: sc.seqIdx,
            sceneIdx: sc.sceneIdx,
            actNum: sc.actNum,
            seqNum: sc.seqNum,
            title: sc.title,
            pov: sc.normalized.pov,
            wordCount: sc.normalized.wordCount,
            startWordOffset: sc.startWordOffset,
            endWordOffset: sc.endWordOffset,
            dramaticMode: String(
                sm.scene_type || (idx % 2 === 0 ? 'SCENE_PROACTIVE' : 'SEQUEL_REACTIVE')
            ),
            narrativeLens: String(sm.dominant_narrative_mode || 'BASELINE_NEUTRAL'),
            objective: String(sm.objective || sm.description || 'Advance sequence dramatic question'),
            hingeMoment: String(sm.the_hinge_moment || sm.exit_hook || ''),
            valueShift: {
                startValence: String(valShift.start_state || 'Baseline'),
                endValence: String(valShift.end_state || 'Transformed'),
                turningPointAnchor: `${sc.sceneId}:p${Math.max(1, Math.ceil(sc.normalized.paragraphs.length * 0.7))}`
            },
            scheduledClues: cluesForScene,
            scheduledReveal: revealForScene
        };
    });

    const causalEdges: CausalGraphEdge[] = [];
    for (let i = 0; i < sceneContracts.length - 1; i++) {
        const curr = sceneContracts[i];
        const next = sceneContracts[i + 1];
        const edgeType = String(next.dramaticMode).toUpperCase().includes('SEQUEL')
            ? 'CAUSAL_THEREFORE'
            : 'ANTAGONISTIC_BUT';
        causalEdges.push({
            id: `edge_${curr.id}_to_${next.id}`,
            type: edgeType,
            from_scene: curr.id,
            from_anchor: `${curr.id}:p${Math.max(1, scenesList[i].normalized.paragraphs.length)}`,
            to_scene: next.id,
            to_anchor: `${next.id}:p1`,
            setup_element_id: `transition_${curr.displayCoord}`,
            word_distance: next.startWordOffset - curr.startWordOffset,
            description: `${curr.title} -> ${next.title}`
        });
    }

    (story?.secret_vault || []).forEach((sec, sIdx) => {
        const revealAnchor = (sec.reveal_anchor || {}) as { sequence_number?: number };
        const revealSeq = Number(revealAnchor.sequence_number || 7);
        const payoffScene =
            sceneContracts.find((sc) => sc.seqNum === revealSeq) ||
            sceneContracts[sceneContracts.length - 1];
        const clueSchedule = (Array.isArray(sec.clue_schedule)
            ? sec.clue_schedule
            : []) as Array<Record<string, unknown>>;
        clueSchedule.forEach((clue, cIdx) => {
            const setupSeq = Number(clue.sequence_number || 1);
            const setupScene =
                sceneContracts.find((sc) => sc.seqNum === setupSeq) || sceneContracts[0];
            if (setupScene && payoffScene) {
                causalEdges.push({
                    id: `chekhov_secret_${sIdx}_clue_${cIdx}`,
                    type: 'CHEKHOV_SETUP_PAYOFF',
                    from_scene: setupScene.id,
                    from_anchor: `${setupScene.id}:p1`,
                    to_scene: payoffScene.id,
                    to_anchor: `${payoffScene.id}:p1`,
                    setup_element_id: String(sec.id || `secret_${sIdx + 1}`),
                    word_distance: Math.max(0, payoffScene.startWordOffset - setupScene.startWordOffset),
                    seeded: Boolean(clue.seeded_in_prose),
                    description: `Clue for "${String(sec.title || '')}": ${String(clue.behavioral_directive || '')}`
                });
            }
        });
    });

    const epistemicGraph = (story?.epistemic_graph || {
        propositions: [],
        holds_belief_edges: []
    }) as Record<string, unknown>;
    const propositionsList = (
        Array.isArray(epistemicGraph.propositions)
            ? epistemicGraph.propositions
            : Object.values((epistemicGraph.propositions || {}) as Record<string, unknown>)
    ) as Array<Record<string, unknown>>;
    const beliefEdges = (
        Array.isArray(epistemicGraph.holds_belief_edges) ? epistemicGraph.holds_belief_edges : []
    ) as Array<Record<string, unknown>>;

    const characterEntities = (story?.cast || []).map((c, cIdx) => {
        const charId = String(c.id || `char_${cIdx + 1}`);
        const arcObj =
            (story?.character_arcs || []).find(
                (a) => a.char_id === c.id || a.char_id === c.name
            ) || {};
        const voiceCentroid = characterCentroids[charId]?.centroid ||
            characterCentroids[String(c.name || '')]?.centroid || {
                avg_dialogue_turn_words: 11.5,
                contraction_rate: 0.06,
                question_ratio: 0.16,
                exclamation_ratio: 0.05,
                lexical_diversity: 0.72,
                latinate_ratio: 0.14,
                subordinate_clause_rate: 0.18,
                colloquial_marker_rate: 0.09
            };
        const charBeliefs = beliefEdges.filter(
            (b) => b.holder_id === c.id || b.holder_id === c.name
        );
        return {
            id: charId,
            name: String(c.name || `Character ${cIdx + 1}`),
            role: String(c.role || 'Cast'),
            coreFlaw: String(c.core_flaw || arcObj.lie_believed || ''),
            coreDesire: String(c.core_desire || arcObj.truth_needed || ''),
            vocalCadence: String(c.vocal_cadence || 'Distinctive cadence'),
            voiceSignatureContract: voiceCentroid,
            epistemicBeliefs: charBeliefs.map((b) => {
                const prop = propositionsList.find((p) => p.id === b.proposition_id);
                return {
                    proposition_id: String(b.proposition_id || ''),
                    claim: String(prop?.claim_text || b.proposition_id || ''),
                    stance: String(b.stance || 'BELIEVES_TRUE'),
                    confidence: Number(b.confidence ?? 0.85),
                    acquired_at_scene: String(b.acquired_at_scene || '1.1'),
                    invalidated_at_scene: (b.invalidated_at_scene as string | null) || null
                };
            })
        };
    });

    const mem: UnifiedStoryMemory =
        story?.memory?.version === 1
            ? story.memory
            : migrateLegacyStoryToUnifiedMemory({ ...(story || {}) } as LegacyMigratableStory);
    const loreContracts = mem.canon_entries
        .filter((c) => c.status === 'active')
        .slice(0, 30)
        .map((c) => ({
            id: c.id,
            topic: c.topic || c.category,
            invariant: c.statement.slice(0, 280)
        }));
    const continuityLedgerItems = [
        ...mem.state_slots
            .filter((s) => s.valid_until_coord === null && !s.hidden_from_context)
            .map((s) => ({
                id: s.id,
                category: 'state_slot',
                name: `${mem.entities[s.entity_id]?.canonical_name || s.entity_id}.${s.slot_key}`,
                state: s.detail_note ? `${s.value} (${s.detail_note})` : s.value
            })),
        ...mem.pinned_flags
            .filter((f) => f.resolved_at_coord === null)
            .map((f) => ({
                id: f.id,
                category: 'pinned_flag',
                name: mem.entities[f.entity_id]?.canonical_name || f.entity_id,
                state: f.statement
            }))
    ];

    const threadsLedger = (story?.threads || []).map((th, tIdx) => {
        const mentions: Array<{ sceneId: string; wordOffset: number }> = [];
        scenesList.forEach((sc) => {
            const scThreads = sc.sceneMeta?.threads || [];
            const mentionedInMeta =
                Array.isArray(scThreads) &&
                scThreads.some(
                    (t) =>
                        String(t).includes(String(th.id || '')) ||
                        String(t).includes(String(th.name || ''))
                );
            const nameTokens = String(th.name || '')
                .toLowerCase()
                .split(/\s+/)
                .filter((w) => w.length >= 4);
            const mentionedInProse =
                nameTokens.length > 0 &&
                nameTokens.some((tok) => sc.proseText.toLowerCase().includes(tok));
            if (mentionedInMeta || mentionedInProse) {
                mentions.push({ sceneId: sc.sceneId, wordOffset: sc.endWordOffset });
            }
        });
        return {
            id: String(th.id || `thread_${tIdx + 1}`),
            name: String(th.name || `Thread ${tIdx + 1}`),
            description: String(th.description || ''),
            mentions,
            dormantWarning: mentions.length === 0 && scenesList.length > 2
        };
    });

    const xml = `<NarrativeStateGraph manuscript_id="${escapeHarnessXml(story?.id || 'story_default')}" total_words="${totalWords}" scene_count="${sceneContracts.length}">
  <StructuralHierarchy>
${sceneContracts.map((sc) => `    <SceneContract id="${sc.id}" display_coord="${escapeHarnessXml(sc.displayCoord)}" title="${escapeHarnessXml(sc.title)}" pov="${escapeHarnessXml(sc.pov)}" mode="${escapeHarnessXml(sc.dramaticMode)}" words="${sc.wordCount}">\n      <Objective>${escapeHarnessXml(sc.objective)}</Objective>\n      <ValueShift start="${escapeHarnessXml(sc.valueShift.startValence)}" end="${escapeHarnessXml(sc.valueShift.endValence)}" turning_point_anchor="${sc.valueShift.turningPointAnchor}" />\n    </SceneContract>`).join('\n')}
  </StructuralHierarchy>
  <CausalAndSetupGraph>
${causalEdges.map((e) => `    <CausalEdge id="${escapeHarnessXml(e.id)}" type="${e.type}" from_scene="${e.from_scene}" to_scene="${e.to_scene}" word_distance="${e.word_distance}" />`).join('\n')}
  </CausalAndSetupGraph>
  <EntityStateRegistry>
${characterEntities.map((ce) => `    <CharacterEntity id="${escapeHarnessXml(ce.id)}" name="${escapeHarnessXml(ce.name)}" role="${escapeHarnessXml(ce.role)}">\n      <VoiceSignatureContract avg_turn_words="${ce.voiceSignatureContract.avg_dialogue_turn_words}" contraction_rate="${ce.voiceSignatureContract.contraction_rate}" question_ratio="${ce.voiceSignatureContract.question_ratio}" latinate_ratio="${ce.voiceSignatureContract.latinate_ratio}" />\n      <EpistemicLedger belief_count="${ce.epistemicBeliefs.length}" />\n    </CharacterEntity>`).join('\n')}
  </EntityStateRegistry>
  <LoreAndWorldContracts lore_count="${loreContracts.length}" story_state_count="${continuityLedgerItems.length}" />
  <ThematicAndMotifLedger core_thesis="${escapeHarnessXml(story?.core_thematic_argument || story?.themes || '')}" thread_count="${threadsLedger.length}" />
</NarrativeStateGraph>`;

    return {
        manuscriptId: String(story?.id || 'story_default'),
        totalWords,
        actsHierarchy,
        sceneContracts,
        causalEdges,
        characterEntities,
        propositionsList,
        beliefEdges,
        loreContracts,
        continuityLedgerItems,
        threadsLedger,
        xml
    };
}
