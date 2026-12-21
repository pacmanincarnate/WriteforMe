import { describe, expect, it, vi } from 'vitest';
import {
    commitEpistemicSceneDeltas,
    ensureEpistemicGraph,
    selectActivePropositionsForPrompt,
    type ContinuityStoryState,
    type EpistemicGraph
} from '@/domain/continuity';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import {
    generateScenes,
    runPostSceneMemoryUpdate,
    type CallAiFn,
    type PipelineRuntimeContext,
    type PipelineStory
} from '@/pipeline';

function makeMinimalCtx(
    story: PipelineStory,
    callAI: CallAiFn
): PipelineRuntimeContext {
    let storyState: PipelineStory = { ...story };
    let ragStatus = 'idle';
    let isRebuildingRag = false;
    let ragRev = 0;
    let feedbackLedger: Record<string, string[]> = {};

    return {
        getStory: () => storyState,
        setStory: (updaterOrValue) => {
            storyState =
                typeof updaterOrValue === 'function'
                    ? updaterOrValue(storyState)
                    : updaterOrValue;
            return storyState;
        },
        getActiveStoryId: () => String(storyState.id || 'story_epistemic_invariants'),
        updateStoryById: async (_id, updaterOrPatch) => {
            storyState =
                typeof updaterOrPatch === 'function'
                    ? updaterOrPatch(storyState)
                    : { ...storyState, ...updaterOrPatch };
            return storyState;
        },
        getModelSettings: () => ({ apiProvider: 'gemini' }),
        getEffectiveModelConfig: () => ({
            provider: 'gemini',
            model: 'gemini-2.0-flash',
            isFallback: false
        }),
        getApiProvider: () => 'gemini',
        getEnableReview: () => false,
        getEnableNarrativeLenses: () => false,
        getSlopConfig: () => DEFAULT_SLOP_CONFIG,
        getBannedPhrases: () => [],
        getFeedbackLedger: () => feedbackLedger,
        setFeedbackLedger: (updater) => {
            feedbackLedger =
                typeof updater === 'function' ? updater(feedbackLedger) : updater;
        },
        setFailedReviewCritiques: vi.fn(),
        setInterventionState: vi.fn(),
        setLoading: vi.fn(),
        setLoadingStep: vi.fn(),
        setWorldPrimer: (primer) => {
            storyState = { ...storyState, world_primer: primer };
        },
        setRagStatus: (s) => {
            ragStatus = s;
        },
        getRagStatus: () => ragStatus,
        setIsRebuildingRag: (b) => {
            isRebuildingRag = b;
        },
        getIsRebuildingRag: () => isRebuildingRag,
        showToast: vi.fn(),
        logPipelineValidation: vi.fn(),
        logPipelineError: vi.fn(),
        getVectorStore: () => null,
        getEmbeddingService: () => null,
        getRagIndexRevision: () => ragRev,
        bumpRagIndexRevision: () => {
            ragRev += 1;
            return ragRev;
        },
        getLoreImportVersion: () => 0,
        callAI
    };
}

function buildStoryWithManyRootLiesAndEmergentFact(): PipelineStory & ContinuityStoryState {
    const cast = [
        { id: 'c_alice', name: 'Alice Vance', role: 'Protagonist', core_flaw: 'Distrust', core_desire: 'Truth' },
        { id: 'c_bob', name: 'Bob Mercer', role: 'Ally', core_flaw: 'Pride', core_desire: 'Respect' }
    ];
    const propositions: EpistemicGraph['propositions'] = {};
    for (let i = 0; i < 22; i++) {
        const isEven = i % 2 === 0;
        const propId = `prop_root_${i}`;
        propositions[propId] = {
            id: propId,
            subject_id: isEven ? 'c_bob' : 'c_alice',
            predicate: isEven ? 'HOLDS_ROOT_LIE' : 'NEEDS_TRUTH',
            object_id: 'entity_world',
            claim_text: `ROOT_LIE_OR_TRUTH_${i}`,
            benign_behavioral_tell: '',
            benign_cover_interpretation: '',
            objective_truth: 'TRUE',
            world_valid_from_scene: '0.0',
            world_valid_to_scene: null,
            activation_context: ['CHARACTER_ARC'],
            tell_seeded_scenes: []
        };
    }
    propositions.prop_emergent_vault_key = {
        id: 'prop_emergent_vault_key',
        subject_id: 'c_alice',
        predicate: 'ESTABLISHED_FACT',
        object_id: 'entity_world',
        claim_text: 'EMERGENT_FACT_ALICE_FOUND_THE_BRASS_VAULT_KEY',
        benign_behavioral_tell: 'Observed in scene',
        benign_cover_interpretation: 'Coincidence',
        objective_truth: 'TRUE',
        world_valid_from_scene: '3.2',
        world_valid_to_scene: null,
        activation_context: ['NARRATIVE_DEVELOPMENT'],
        tell_seeded_scenes: []
    };

    return {
        id: 'story_epistemic_invariants',
        title: 'The Brass Key',
        genre: 'Mystery',
        cast,
        lore: [],
        acts: [{ number: 1, title: 'Act 1', summary: 'Setup' }],
        sequences: [
            { number: 1, parent_act: 1, title: 'Seq 1', description: 'Opening', cast_names: ['Alice Vance'] },
            { number: 2, parent_act: 1, title: 'Seq 2', description: 'Investigation', cast_names: ['Alice Vance'] }
        ],
        scenes: {
            '0': [
                {
                    number: '1.1',
                    title: 'Cellar',
                    pov_character: 'Alice Vance',
                    cast_names: ['Alice Vance'],
                    setting: 'Archive'
                }
            ]
        },
        prose: {
            '0-0': { final: 'Alice Vance lifted the floorboards and found the brass vault key.' }
        },
        epistemic_graph: {
            version: 1,
            entities: {
                meta_reader: {
                    id: 'meta_reader',
                    name: 'The Reader',
                    type: 'meta_reader',
                    status: 'active',
                    attributes: {}
                },
                c_alice: {
                    id: 'c_alice',
                    name: 'Alice Vance',
                    type: 'character',
                    status: 'active',
                    attributes: {}
                },
                c_bob: {
                    id: 'c_bob',
                    name: 'Bob Mercer',
                    type: 'character',
                    status: 'active',
                    attributes: {}
                }
            },
            propositions,
            holds_belief_edges: [],
            second_order_edges: [],
            cascade_log: []
        }
    };
}

describe('Epistemic Single-Active-Edge Invariant & Scoped Proposition Selection', () => {
    it('ensureEpistemicGraph deduplicates multiple active holds_belief_edges for the same (holder_id, proposition_id)', () => {
        const storyState: ContinuityStoryState = {
            cast: [{ id: 'c_alice', name: 'Alice Vance' }],
            epistemic_graph: {
                version: 1,
                entities: {
                    c_alice: { id: 'c_alice', name: 'Alice Vance', type: 'character', status: 'active', attributes: {} }
                },
                propositions: {
                    prop_secret_truth: {
                        id: 'prop_secret_truth',
                        subject_id: 'c_alice',
                        predicate: 'ESTABLISHED_FACT',
                        object_id: 'entity_world',
                        claim_text: 'The ledger was forged',
                        benign_behavioral_tell: '',
                        benign_cover_interpretation: '',
                        objective_truth: 'TRUE',
                        world_valid_from_scene: '0.0',
                        world_valid_to_scene: null,
                        activation_context: [],
                        tell_seeded_scenes: []
                    }
                },
                holds_belief_edges: [
                    {
                        id: 'hb_old',
                        holder_id: 'c_alice',
                        proposition_id: 'prop_secret_truth',
                        stance: 'BELIEVES_FALSE',
                        confidence: 0.7,
                        source_type: 'DIRECT_OBSERVATION',
                        source_agent_id: null,
                        acquired_at_scene: '2.1',
                        invalidated_at_scene: null,
                        emotional_charge: 0.2
                    },
                    {
                        id: 'hb_new',
                        holder_id: 'c_alice',
                        proposition_id: 'prop_secret_truth',
                        stance: 'BELIEVES_TRUE',
                        confidence: 0.95,
                        source_type: 'DIRECT_OBSERVATION',
                        source_agent_id: null,
                        acquired_at_scene: '8.1',
                        invalidated_at_scene: null,
                        emotional_charge: 0.9
                    }
                ],
                second_order_edges: [],
                cascade_log: []
            }
        };

        const graph = ensureEpistemicGraph(storyState);
        const activeEdges = graph.holds_belief_edges.filter(
            (e) =>
                e.holder_id === 'c_alice' &&
                e.proposition_id === 'prop_secret_truth' &&
                !e.archived &&
                (e.invalidated_at_scene === null || e.invalidated_at_scene === undefined)
        );
        expect(activeEdges).toHaveLength(1);
        expect(activeEdges[0].id).toBe('hb_new');
        expect(activeEdges[0].stance).toBe('BELIEVES_TRUE');

        const oldEdge = graph.holds_belief_edges.find((e) => e.id === 'hb_old');
        expect(oldEdge?.invalidated_at_scene).toBe('8.1');
    });

    it('commitEpistemicSceneDeltas invalidates ALL prior active matching edges when transitioning belief', async () => {
        const storyState: ContinuityStoryState = {
            cast: [
                { id: 'char_alice', name: 'Alice Vance' },
                { id: 'char_liar', name: 'Victor Hale' }
            ],
            epistemic_graph: {
                version: 1,
                entities: {
                    char_alice: { id: 'char_alice', name: 'Alice Vance', type: 'character', status: 'active', attributes: {} },
                    char_liar: { id: 'char_liar', name: 'Victor Hale', type: 'character', status: 'active', attributes: {} }
                },
                propositions: {
                    prop_alibi: {
                        id: 'prop_alibi',
                        subject_id: 'char_liar',
                        predicate: 'ESTABLISHED_FACT',
                        object_id: 'entity_world',
                        claim_text: 'Victor was in Vienna',
                        benign_behavioral_tell: '',
                        benign_cover_interpretation: '',
                        objective_truth: 'FALSE',
                        world_valid_from_scene: '0.0',
                        world_valid_to_scene: null,
                        activation_context: [],
                        tell_seeded_scenes: []
                    }
                },
                holds_belief_edges: [
                    {
                        id: 'hb_dup_1',
                        holder_id: 'char_alice',
                        proposition_id: 'prop_alibi',
                        stance: 'BELIEVES_TRUE',
                        confidence: 0.6,
                        source_type: 'INFERRED',
                        source_agent_id: null,
                        acquired_at_scene: '1.1',
                        invalidated_at_scene: null,
                        emotional_charge: 0.1
                    },
                    {
                        id: 'hb_dup_2',
                        holder_id: 'char_alice',
                        proposition_id: 'prop_alibi',
                        stance: 'BELIEVES_TRUE',
                        confidence: 0.8,
                        source_type: 'TOLD_BY_AGENT',
                        source_agent_id: 'char_liar',
                        acquired_at_scene: '3.2',
                        invalidated_at_scene: null,
                        emotional_charge: 0.4
                    }
                ],
                second_order_edges: [],
                cascade_log: []
            }
        };

        // Call commitEpistemicSceneDeltas directly; note ensureEpistemicGraph runs inside it,
        // and we also want to verify commitEpistemicSceneDeltas itself invalidates all matching active edges.
        const graph = await commitEpistemicSceneDeltas(
            storyState,
            [
                {
                    operation: 'INVALIDATE',
                    holder_id: 'char_alice',
                    proposition_id: 'prop_alibi',
                    stance: 'BELIEVES_FALSE',
                    confidence: 0.95,
                    source_type: 'DIRECT_OBSERVATION'
                }
            ],
            '5.1',
            {}
        );

        const activeEdges = graph.holds_belief_edges.filter(
            (e) =>
                e.holder_id === 'char_alice' &&
                e.proposition_id === 'prop_alibi' &&
                !e.archived &&
                (e.invalidated_at_scene === null || e.invalidated_at_scene === undefined)
        );
        expect(activeEdges).toHaveLength(1);
        expect(activeEdges[0].stance).toBe('BELIEVES_FALSE');
        expect(activeEdges[0].acquired_at_scene).toBe('5.1');

        const dup1 = graph.holds_belief_edges.find((e) => e.id === 'hb_dup_1');
        const dup2 = graph.holds_belief_edges.find((e) => e.id === 'hb_dup_2');
        expect(dup1?.invalidated_at_scene).not.toBeNull();
        expect(dup2?.invalidated_at_scene).toBe('5.1');
    });

    it('selectActivePropositionsForPrompt prioritizes emergent facts over 16+ root lies/truths and scopes root items to activeCast', () => {
        const story = buildStoryWithManyRootLiesAndEmergentFact();
        const graph = ensureEpistemicGraph(story);
        // Add an inferred truth and a secret proposition to test ordering & excludeSecrets
        graph.propositions.prop_inferred = {
            id: 'prop_inferred',
            subject_id: 'c_bob',
            predicate: 'INFERRED_TRUTH',
            object_id: 'entity_world',
            claim_text: 'INFERRED_TRUTH_BOB_SUSPECTS_SABOTAGE',
            benign_behavioral_tell: '',
            benign_cover_interpretation: '',
            objective_truth: 'TRUE',
            world_valid_from_scene: '2.1',
            world_valid_to_scene: null,
            activation_context: [],
            tell_seeded_scenes: []
        };
        graph.propositions.prop_secret_hidden = {
            id: 'prop_secret_hidden',
            subject_id: 'c_alice',
            predicate: 'ESTABLISHED_FACT',
            object_id: 'entity_world',
            claim_text: 'SECRET_SHOULD_BE_EXCLUDED_WHEN_FLAGGED',
            benign_behavioral_tell: '',
            benign_cover_interpretation: '',
            objective_truth: 'TRUE',
            world_valid_from_scene: '4.1',
            world_valid_to_scene: null,
            secret_id: 'sec_1',
            activation_context: [],
            tell_seeded_scenes: []
        };

        const selected = selectActivePropositionsForPrompt(
            graph,
            [{ id: 'c_alice', name: 'Alice Vance' }],
            { limit: 10, includeRootLies: true, excludeSecrets: true }
        );

        expect(selected.length).toBeLessThanOrEqual(10);
        // Emergent propositions must appear first (even though 18 root lies/truths precede them in object insertion order)
        expect(selected[0].id).toBe('prop_emergent_vault_key');
        expect(selected[1].id).toBe('prop_inferred');
        // Secret excluded
        expect(selected.some((p) => p.id === 'prop_secret_hidden')).toBe(false);
        // Root lies/truths must be scoped ONLY to activeCast (c_alice -> odd indices; c_bob -> even indices must be excluded)
        const rootItems = selected.filter(
            (p) => p.predicate === 'HOLDS_ROOT_LIE' || p.predicate === 'NEEDS_TRUTH'
        );
        expect(rootItems.length).toBeGreaterThan(0);
        expect(rootItems.every((p) => p.subject_id === 'c_alice')).toBe(true);
    });

    it('runPostSceneMemoryUpdate includes emergent ESTABLISHED_FACT in <active_epistemic_propositions> when 16+ root lies/truths exist', async () => {
        const story = buildStoryWithManyRootLiesAndEmergentFact();
        let capturedPrompt = '';
        const callAI = vi.fn(async (prompt: string, _sys: string, _j?: boolean, label?: string) => {
            if (label === 'Archivist (1/2)') {
                capturedPrompt = prompt;
                return JSON.stringify({
                    scene_synopsis: 'Alice Vance recovered the brass vault key from beneath the archive floorboards.',
                    cast_updates: [],
                    new_characters: [],
                    character_state_updates: [],
                    epistemic_transitions: []
                });
            }
            return JSON.stringify({ continuity_handoff: [], emergent_canon: [] });
        });
        const ctx = makeMinimalCtx(story, callAI as unknown as Parameters<typeof makeMinimalCtx>[1]);

        await runPostSceneMemoryUpdate(ctx, story, 0, 0);

        expect(capturedPrompt).toContain('<active_epistemic_propositions>');
        expect(capturedPrompt).toContain('EMERGENT_FACT_ALICE_FOUND_THE_BRASS_VAULT_KEY');
    });

    it('generateScenes includes emergent ESTABLISHED_FACT in <what_characters_know_and_suspect> when 16+ root lies/truths exist', async () => {
        const story = buildStoryWithManyRootLiesAndEmergentFact();
        let capturedPrompt = '';
        const callAI = vi.fn(async (prompt: string, _sys: string, _j?: boolean, logName?: string) => {
            if (String(logName).includes('Review')) {
                return '<response><status>PASS</status><critique_analysis>Approved.</critique_analysis></response>';
            }
            if (!capturedPrompt) capturedPrompt = prompt;
            return `<response><scenes>
  <scene><scene_id>2.1</scene_id><title>Vault</title><pov_character>Alice Vance</pov_character><setting>Archive</setting><characters_present>Alice Vance</characters_present><staging_and_atmosphere>Dusty archive shelving and iron lamps.</staging_and_atmosphere><goal>Test the brass key.</goal><scene_events>Alice arrives at the archive vault, inspects the brass lock under the lantern, and tests the key against the inner bolt.</scene_events><turning_point>The bolt clicks open.</turning_point><stakes_shift>Locked out -> Inside the vault</stakes_shift><exit_hook>The heavy door swings inward.</exit_hook></scene>
  <scene><scene_id>2.2</scene_id><title>Lock</title><pov_character>Alice Vance</pov_character><setting>Archive</setting><characters_present>Alice Vance, Bob Mercer</characters_present><staging_and_atmosphere>Cold stone vault lined with tin boxes.</staging_and_atmosphere><goal>Open the tin box.</goal><scene_events>Alice steps inside the cold stone vault, pries open the rusted tin box, and uncovers the hidden harbor ledger.</scene_events><turning_point>She spots the altered date.</turning_point><stakes_shift>Uncertain -> Alarmed</stakes_shift><exit_hook>Footsteps echo on the stairs.</exit_hook></scene>
  <scene><scene_id>2.3</scene_id><title>Ledger</title><pov_character>Alice Vance</pov_character><setting>Archive</setting><characters_present>Alice Vance</characters_present><staging_and_atmosphere>Narrow reading alcove beside the archive grate.</staging_and_atmosphere><goal>Copy the ledger page.</goal><scene_events>Alice flattens the ledger on the slate sill, copies the altered figures onto her cuff, and hears the outer latch rattle.</scene_events><turning_point>Someone is coming down the hall.</turning_point><stakes_shift>Hidden -> Cornered</stakes_shift><exit_hook>The lantern flame flickers low.</exit_hook></scene>
  <scene><scene_id>2.4</scene_id><title>Exit</title><pov_character>Alice Vance</pov_character><setting>Archive</setting><characters_present>Alice Vance, Bob Mercer</characters_present><staging_and_atmosphere>Dark service stair behind the archive.</staging_and_atmosphere><goal>Escape before dawn.</goal><scene_events>Alice slips the ledger back into the tin box, locks the vault door cleanly, and climbs the service stair into the fog before dawn.</scene_events><turning_point>She clears the courtyard gate unseen.</turning_point><stakes_shift>Cornered -> Escaped with proof</stakes_shift><exit_hook>Harbor bells ring four.</exit_hook></scene>
</scenes></response>`;
        });
        const ctx = makeMinimalCtx(story, callAI as unknown as Parameters<typeof makeMinimalCtx>[1]);

        await generateScenes(ctx, 1, story);

        expect(capturedPrompt).toContain('<what_characters_know_and_suspect>');
        expect(capturedPrompt).toContain('EMERGENT_FACT_ALICE_FOUND_THE_BRASS_VAULT_KEY');
    });
});
