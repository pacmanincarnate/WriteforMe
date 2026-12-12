import { describe, expect, it, vi } from 'vitest';
import {
    buildScenePlannerContinuityBlock,
    buildSequencePromptContext,
    compileActiveState,
    ensureEpistemicGraph
} from '@/domain/continuity';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import { buildRelationshipFrictionBlock } from '@/domain/story';
import type { CastMember, Story } from '@/types';
import {
    buildProseContext,
    buildStoryArcGeneratorPrompt,
    generateScenes,
    writeSceneProse,
    type CallAiFn,
    type PipelineRuntimeContext,
    type PipelineStory
} from '@/pipeline';
import { executeLocalTool } from '@/services/llm';

function countOccurrences(haystack: string, needle: string): number {
    if (!needle) return 0;
    return haystack.split(needle).length - 1;
}

function makeFixtureStory(): Story & PipelineStory {
    const story: Story & PipelineStory = {
        id: 'story_full_home_dedup',
        title: 'Full Home',
        concept: 'Two estranged siblings sort their late mother’s coastal house before auction.',
        heart_of_the_dilemma: 'Protecting family myths vs. admitting the house was mortgaged to cover old debts.',
        status_quo: 'Rain lashes the cedar porch at Grayling Point.',
        world_primer: 'Grayling Point sits on a tidal spit where winter storms cut the causeway.',
        story_so_far: 'Sequence 1: Nora arrived first and found the kitchen floorboards pried up.',
        style: {
            genre: 'Literary Family Drama',
            mood: 'Salt-damp and restrained'
        },
        cast: [
            {
                id: 'char_nora',
                name: 'Nora Halstead',
                role: 'Protagonist',
                corner_role: 'ANCHOR',
                core_flaw: 'FLAW_NORA_HOARDS_RECEIPTS',
                core_desire: 'DESIRE_NORA_SAVE_HOMESTEAD',
                vocal_cadence: 'CADENCE_NORA_CLIPPED_ACCOUNTANT',
                details: {
                    deep_profile: 'INTERVIEW_NORA_I_COUNT_EVERY_NAIL_TWICE_BEFORE_SLEEP'
                }
            },
            {
                id: 'char_caleb',
                name: 'Caleb Halstead',
                role: 'Co-Lead',
                corner_role: 'CATALYST',
                core_flaw: 'FLAW_CALEB_JOKES_PAST_GRIEF',
                core_desire: 'DESIRE_CALEB_SELL_AND_LEAVE',
                vocal_cadence: 'CADENCE_CALEB_WARM_DEFLECTING_DRAWL',
                details: {
                    deep_profile: 'INTERVIEW_CALEB_IF_YOU_LAUGH_FIRST_NOBODY_ASKS_ABOUT_THE_FIRE'
                }
            },
            {
                id: 'char_mira',
                name: 'Mira Solis',
                role: 'Supporting',
                corner_role: 'MIRROR',
                core_flaw: 'FLAW_MIRA_AVOIDS_CONFLICT',
                core_desire: 'DESIRE_MIRA_RECOVER_LETTERS',
                vocal_cadence: 'CADENCE_MIRA_SOFT_DELIBERATE',
                details: {
                    deep_profile: 'INTERVIEW_MIRA_THE_ATTIC_BOXES_WERE_NEVER_HERS'
                }
            }
        ],
        character_arcs: [
            {
                char_id: 'char_nora',
                corner_role: 'ANCHOR',
                description: 'Nora learns the house cannot be saved by bookkeeping.',
                lie_believed: 'Orderly ledgers prevent loss.',
                truth_needed: 'Grief cannot be balanced like a column.'
            },
            {
                char_id: 'char_caleb',
                corner_role: 'CATALYST',
                description: 'Caleb stops fleeing when Nora finally asks for help.',
                lie_believed: 'Distance keeps everyone safe.',
                truth_needed: 'Staying hurts less than vanishing.'
            }
        ],
        relationships: {
            'Nora Halstead->Caleb Halstead': {
                current: 'REL_DYNAMIC_NORA_CALEB_GUARDED_TRUCE',
                hidden_tension: 'HIDDEN_TENSION_NORA_CALEB_UNPAID_BOND',
                trust_level: 4
            }
        },
        secret_vault: [
            {
                id: 'sec_arson_bond',
                title: 'The Boatyard Lien',
                truth: 'SECRET_SENTINEL_CALEB_SIGNED_THE_FORGED_LIEN_IN_OCTOBER',
                public_cover_story: 'The bank lost the October paperwork.',
                status: 'hidden',
                reveal_anchor: { act_number: 3, sequence_number: 7 },
                cover_story: {
                    character_masks: {
                        'Caleb Halstead': {
                            public_interview_voice:
                                'PUBLIC_MASK_CALEB_JUST_A_CARPENTER_PASSING_THROUGH'
                        }
                    }
                }
            }
        ],
        acts: [
            {
                number: 1,
                title: 'Low Tide',
                act_mandate: 'Siblings inventory the house before the storm cuts the road.'
            }
        ],
        sequences: [
            {
                number: 1,
                parent_act: 1,
                title: 'The Kitchen Floor',
                description: 'Nora and Caleb clear the wet pantry.',
                sequence_objective: 'Nora and Caleb clear the wet pantry.',
                ending_hook: 'Saltwater seeps under the cellar door.'
            },
            {
                number: 2,
                parent_act: 1,
                title: 'The Cellar Lock',
                description: 'They pry open the rusted cellar latch together.',
                sequence_objective: 'They pry open the rusted cellar latch together.',
                starting_state: 'Both stand in the pantry listening to the tide.',
                ending_hook: 'The tin box inside holds two keys.'
            }
        ],
        scenes: {
            '0': [
                {
                    number: '1.1',
                    title: 'Pantry Threshold',
                    pov_character: 'Nora Halstead',
                    setting: 'Flooded Pantry',
                    characters_present: ['Nora Halstead', 'Caleb Halstead'],
                    scene_events: 'Nora measures the water line while Caleb jokes about the kettle.',
                    exit_conditions: 'EXIT_STATE_CELLAR_DOOR_UNLATCHED',
                    exit_hook: 'EXIT_STATE_CELLAR_DOOR_UNLATCHED'
                }
            ],
            '1': [
                {
                    number: '2.1',
                    title: 'Down the Steps',
                    pov_character: 'Nora Halstead',
                    setting: 'Cedar Cellar',
                    characters_present: ['Nora Halstead', 'Caleb Halstead'],
                    objective: 'Inspect the rusted tin box on the high shelf.',
                    scene_events: 'Nora holds the lantern while Caleb reaches the beam.',
                    entrance_conditions: 'Standing at the cellar threshold.'
                }
            ]
        },
        prose: {
            '0-0': {
                final: 'Nora knelt by the baseboard with a brass tape while Caleb leaned in the doorway.'
            }
        },
        story_memory: {
            acts: {},
            sequences: {},
            scenes: {
                '0-0': {
                    key: '0-0',
                    sceneNumber: '1.1',
                    seqIdx: 1,
                    sceneIdx: 1,
                    title: 'Pantry Threshold',
                    synopsis:
                        'Nora Halstead and Caleb Halstead argued over the pantry floorboards as saltwater rose.',
                    updatedAt: 1700000000000
                }
            }
        },
        continuity_ledger: [
            {
                id: 'cl_lantern',
                category: 'item',
                key: 'Brass Storm Lantern',
                value: 'Carried by Nora Halstead in the pantry.',
                source_scene: '1.1',
                valid_from_sequence: 1,
                status: 'active',
                related_entities: ['Nora Halstead']
            },
            {
                id: 'cl_future_seq',
                category: 'fact',
                key: 'Future Auction Deed',
                value: 'FUTURE_LEDGER_ENTRY_SEQ_5',
                source_scene: '5.1',
                valid_from_sequence: 5,
                status: 'active',
                related_entities: ['Nora Halstead']
            }
        ],
        character_states: {
            'Nora Halstead': {
                name: 'Nora Halstead',
                location: 'Cedar Cellar stairs',
                physical_state: 'Cold wet cuffs',
                emotional_state: 'Guarded focus',
                unresolved_tension: 'Wants the deed before Caleb leaves'
            },
            'Caleb Halstead': {
                name: 'Caleb Halstead',
                location: 'Cedar Cellar doorway',
                physical_state: 'Dry coat, muddy boots',
                emotional_state: 'Restless humor',
                unresolved_tension: 'Hiding the October bond'
            }
        }
    };

    const epGraph = ensureEpistemicGraph(story);
    epGraph.propositions.prop_public_tide = {
        id: 'prop_public_tide',
        subject_id: 'char_nora',
        predicate: 'OBSERVED',
        object_id: 'causeway_tide',
        claim_text: 'PUBLIC_PROP_CAUSEWAY_FLOODED_AT_NOON',
        benign_behavioral_tell: 'Checks watch',
        benign_cover_interpretation: 'Tide schedule',
        objective_truth: 'TRUE',
        world_valid_from_scene: '1.1',
        world_valid_to_scene: null,
        activation_context: [],
        tell_seeded_scenes: []
    };
    epGraph.propositions.prop_secret_lien = {
        id: 'prop_secret_lien',
        secret_id: 'sec_arson_bond',
        subject_id: 'char_caleb',
        predicate: 'SIGNED',
        object_id: 'boatyard_lien',
        claim_text: 'SECRET_PROP_CALEB_FORGED_THE_BOATYARD_LIEN',
        benign_behavioral_tell: 'Avoids desk drawer',
        benign_cover_interpretation: 'Dust allergy',
        objective_truth: 'TRUE',
        world_valid_from_scene: '1.1',
        world_valid_to_scene: null,
        activation_context: [],
        tell_seeded_scenes: []
    };

    return story;
}

function makeRuntimeContext(
    initialStory: PipelineStory,
    callAiImpl: CallAiFn
): PipelineRuntimeContext {
    let storyState: PipelineStory = { ...initialStory };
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
        getActiveStoryId: () => String(storyState.id || 'story_full_home_dedup'),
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
        getGraphManager: () => null,
        getEmbeddingService: () => null,
        getRagIndexRevision: () => ragRev,
        bumpRagIndexRevision: () => {
            ragRev += 1;
            return ragRev;
        },
        getLoreImportVersion: () => 0,
        retrieveContext: async () => [],
        callAI: callAiImpl
    };
}

describe('prompt single-injection deduplication (Task 4)', () => {
    it('1. Story Arc Planner emits each character core_flaw and core_desire at most once', () => {
        const story = makeFixtureStory();
        const prompt = buildStoryArcGeneratorPrompt({
            concept: String(story.concept),
            heartOfTheDilemma: String(story.heart_of_the_dilemma),
            arcLoreBlocks: '<world_primer>Grayling Point</world_primer>',
            pillarsBlock: '<synthesized_authorial_persona>Spare coastal prose</synthesized_authorial_persona>',
            style: story.style as Record<string, unknown>,
            statusQuo: String(story.status_quo),
            castList: (story.cast || []) as Array<CastMember & Record<string, unknown>>,
            authorNoteStory: story as Record<string, unknown>
        });

        expect(countOccurrences(prompt, 'FLAW_NORA_HOARDS_RECEIPTS')).toBe(1);
        expect(countOccurrences(prompt, 'DESIRE_NORA_SAVE_HOMESTEAD')).toBe(1);
        expect(countOccurrences(prompt, 'FLAW_CALEB_JOKES_PAST_GRIEF')).toBe(1);
        expect(countOccurrences(prompt, 'DESIRE_CALEB_SELL_AND_LEAVE')).toBe(1);
    });

    it('2. Sequence Planner scopes continuity_ledger by sequence/activeCast and avoids repeating corner_role in character_psychological_arcs', () => {
        const story = makeFixtureStory();
        const prompt = buildSequencePromptContext(
            story as Parameters<typeof buildSequencePromptContext>[0],
            story.relationships as Record<string, Record<string, unknown>>,
            story.acts as Array<Record<string, unknown>>,
            1,
            null
        );

        expect(prompt).not.toContain('<continuity_ledger>');
        expect(prompt).not.toContain('FUTURE_LEDGER_ENTRY_SEQ_5');
        expect(countOccurrences(prompt, '[Anchor]')).toBe(1);
        expect(countOccurrences(prompt, '[Catalyst]')).toBe(1);
    });

    it('3. Scene Blueprints Planner omits duplicate prior exit conditions, secret_id propositions, and identical Sequence Objective', async () => {
        const story = makeFixtureStory();
        const continuityBlock = buildScenePlannerContinuityBlock(
            story as Parameters<typeof buildScenePlannerContinuityBlock>[0],
            1,
            story.sequences?.[1] as Record<string, unknown>
        );
        expect(countOccurrences(continuityBlock, 'EXIT_STATE_CELLAR_DOOR_UNLATCHED')).toBe(1);

        let capturedPrompt = '';
        const callAI: CallAiFn = vi.fn(async (prompt, _sys, _j, logName) => {
            if (String(logName).includes('Review')) {
                return '<response><status>PASS</status><critique_analysis>Approved.</critique_analysis></response>';
            }
            if (!capturedPrompt) capturedPrompt = prompt;
            return `<response><scenes>
  <scene><scene_id>2.1</scene_id><title>Down the Steps</title><pov_character>Nora Halstead</pov_character><setting>Cedar Cellar</setting><characters_present>Nora Halstead, Caleb Halstead</characters_present><staging_and_atmosphere>Damp cedar shelves and a dripping stone wall.</staging_and_atmosphere><goal>Check the cellar shelf.</goal><scene_events>Nora checks the cedar shelf while Caleb holds the lantern steady above the damp floorboards.</scene_events><turning_point>Nora finds a loose slat.</turning_point><stakes_shift>Routine -> Curious</stakes_shift><exit_hook>She pries the slat up.</exit_hook></scene>
  <scene><scene_id>2.2</scene_id><title>Two Keys</title><pov_character>Caleb Halstead</pov_character><setting>Cedar Cellar</setting><characters_present>Nora Halstead, Caleb Halstead</characters_present><staging_and_atmosphere>Cold cellar corner beside the cistern.</staging_and_atmosphere><goal>Hide the spare key.</goal><scene_events>Caleb pockets one brass key before Nora turns around from the cistern grate with the lantern.</scene_events><turning_point>Nora notices his closed fist.</turning_point><stakes_shift>Curious -> Guarded</stakes_shift><exit_hook>Water drips onto the steps.</exit_hook></scene>
  <scene><scene_id>2.3</scene_id><title>Rising Water</title><pov_character>Nora Halstead</pov_character><setting>Cedar Cellar</setting><characters_present>Nora Halstead, Caleb Halstead</characters_present><staging_and_atmosphere>Flooding stone steps under cold lantern light.</staging_and_atmosphere><goal>Rescue the tin box.</goal><scene_events>Water reaches the bottom step as Nora wades toward the high shelf while Caleb braces the cellar door.</scene_events><turning_point>The latch slips in the wet.</turning_point><stakes_shift>Guarded -> Urgent</stakes_shift><exit_hook>A wave slams the outer grate.</exit_hook></scene>
  <scene><scene_id>2.4</scene_id><title>Lock Box</title><pov_character>Caleb Halstead</pov_character><setting>Cedar Cellar</setting><characters_present>Nora Halstead, Caleb Halstead</characters_present><staging_and_atmosphere>Upper landing above the flooded cellar.</staging_and_atmosphere><goal>Settle the handoff.</goal><scene_events>Caleb hands over the soaked tin box on the upper landing and bolts the cellar door shut behind them.</scene_events><turning_point>The lid clicks open.</turning_point><stakes_shift>Urgent -> Exposed</stakes_shift><exit_hook>The tide crest hits the seawall.</exit_hook></scene>
</scenes></response>`;
        });
        const ctx = makeRuntimeContext(story, callAI);
        await generateScenes(ctx, 1, story);

        expect(capturedPrompt).toContain('PUBLIC_PROP_CAUSEWAY_FLOODED_AT_NOON');
        expect(capturedPrompt).not.toContain('SECRET_PROP_CALEB_FORGED_THE_BOATYARD_LIEN');
        expect(capturedPrompt).not.toContain('Sequence Objective: They pry open the rusted cellar latch together.');
    });

    it('4. buildRelationshipFrictionBlock emits only existing relationships without synthesizing hidden_tension or default trust_level', () => {
        const story = makeFixtureStory();
        const cast = (story.cast || []) as Parameters<typeof buildRelationshipFrictionBlock>[0];
        const block = buildRelationshipFrictionBlock(cast, {
            'Nora Halstead->Caleb Halstead': {
                current: 'Guarded truce'
            }
        });

        expect(countOccurrences(block, '<pair ')).toBe(1);
        expect(block).toContain('source="Nora Halstead" target="Caleb Halstead"');
        expect(block).not.toContain('<hidden_tension>');
        expect(block).not.toContain('Unspoken emotional tension:');
        expect(block).not.toContain('<trust_level>');
    });

    it('5. Writing Prompt (buildProseContext) injects each field once, removes duplicate relationship/event blocks, and preserves Continuity Auditor chronology', () => {
        const story = makeFixtureStory();
        const seqObj = story.sequences?.[1] as Record<string, unknown>;
        const scene = story.scenes?.['1']?.[0] as Record<string, unknown>;
        const prevScene = story.scenes?.['0']?.[0] as Record<string, unknown>;
        const activeCast = (story.cast || []).slice(0, 2);

        type ProseParams = NonNullable<Parameters<typeof buildProseContext>[0]>;
        const prompt = buildProseContext({
            storyToUse: story as ProseParams['storyToUse'],
            scene: scene as ProseParams['scene'],
            sequenceData: seqObj as ProseParams['sequenceData'],
            s: 0,
            seq: 1,
            activeCast: activeCast as ProseParams['activeCast'],
            previousScene: prevScene as ProseParams['previousScene'],
            previousSceneProseText: 'Nora knelt by the baseboard.'
        });

        expect(countOccurrences(prompt, 'FLAW_NORA_HOARDS_RECEIPTS')).toBe(1);
        expect(countOccurrences(prompt, 'DESIRE_NORA_SAVE_HOMESTEAD')).toBe(1);
        expect(countOccurrences(prompt, 'CADENCE_NORA_CLIPPED_ACCOUNTANT')).toBe(0);
        expect(countOccurrences(prompt, 'INTERVIEW_NORA_I_COUNT_EVERY_NAIL_TWICE_BEFORE_SLEEP')).toBe(1);
        expect(countOccurrences(prompt, 'REL_DYNAMIC_NORA_CALEB_GUARDED_TRUCE')).toBe(1);
        expect(countOccurrences(prompt, 'HIDDEN_TENSION_NORA_CALEB_UNPAID_BOND')).toBe(1);

        expect(prompt).not.toContain('<relationship_friction_matrix>');
        expect(prompt).toContain('<character_dynamics>');
        expect(prompt).not.toContain('<recent_event_chronology>');
        expect(prompt).not.toContain('Lingering Exit Hook from Prior Scene:');

        const auditState = compileActiveState(
            story as Parameters<typeof compileActiveState>[0],
            scene,
            activeCast as Parameters<typeof compileActiveState>[2],
            { sequence: 2, scene: 1, includeRecentEvents: true }
        );
        expect(auditState).toContain('<recent_event_chronology>');
        expect(auditState).toContain(
            'Nora Halstead and Caleb Halstead argued over the pantry floorboards'
        );
    });

    it('6. lookup_character_dossier retrieves dossiers for both activeCast and off-scene cast without vocal_cadence', async () => {
        const story = makeFixtureStory();
        const activeCast = (story.cast || []).slice(0, 2);

        const onScene = (await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Nora Halstead' },
            { story: story as never, activeCast, sequenceData: { number: 2 }, sceneNumber: 1 }
        )) as { ok?: boolean; dossier?: Record<string, unknown> };
        expect(onScene.ok).toBe(true);
        expect(onScene.dossier?.name).toBe('Nora Halstead');
        expect(JSON.stringify(onScene)).not.toContain('vocal_cadence');

        const offScene = (await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Mira Solis' },
            { story: story as never, activeCast, sequenceData: { number: 2 }, sceneNumber: 1 }
        )) as { ok?: boolean; dossier?: Record<string, unknown> };
        expect(offScene.ok).toBe(true);
        expect(offScene.dossier?.name).toBe('Mira Solis');
        expect(JSON.stringify(offScene)).not.toContain('vocal_cadence');
    });

    it('7. Phase 4B Style Polish masks secret-vault phrases via sanitizeActiveCast + buildCanonicalInterviewsBlock', async () => {
        const story = makeFixtureStory();
        // Put the unrevealed secret inside Caleb's deep_profile and also verify mask replacement.
        const caleb = story.cast?.[1] as Record<string, unknown> & { details?: Record<string, unknown> };
        if (caleb?.details) {
            caleb.details.deep_profile =
                'PUBLIC_NOTE_BEFORE_SECRET. SECRET_SENTINEL_CALEB_SIGNED_THE_FORGED_LIEN_IN_OCTOBER.';
        }

        const longDraft = Array.from(
            { length: 45 },
            () => 'Nora held the brass lantern steady while saltwater lapped the lower cedar step.'
        ).join(' ');

        let capturedPolishPrompt = '';
        const callAI: CallAiFn = vi.fn(async (prompt, _sys, _json, label) => {
            if (String(label).includes('Style & Sensory Polish')) {
                capturedPolishPrompt = prompt;
                return `<polished_prose>${longDraft}</polished_prose>`;
            }
            return `<prose_text>${longDraft}</prose_text>`;
        });

        const ctx = makeRuntimeContext(story, callAI);
        await writeSceneProse(ctx, 1, 0, '', false, story);

        expect(capturedPolishPrompt).not.toBe('');
        expect(capturedPolishPrompt).not.toContain('SECRET_SENTINEL_CALEB_SIGNED_THE_FORGED_LIEN_IN_OCTOBER');
        expect(capturedPolishPrompt).toContain('PUBLIC_MASK_CALEB_JUST_A_CARPENTER_PASSING_THROUGH');
    });
});
