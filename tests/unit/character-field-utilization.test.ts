// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CharacterCard, characterReaderSections } from '@/components';
import {
    buildSequencePromptContext,
    formatCanonicalWorldFactsForArchivist
} from '@/domain/continuity';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import { buildCharacterArcsBlock, sanitizeStoryContextForPosition } from '@/domain/story';
import {
    buildProseContext,
    generateScenes,
    sanitizeActiveCast,
    type CallAiFn,
    type PipelineRuntimeContext,
    type PipelineStory
} from '@/pipeline';
import type { Story } from '@/types';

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
        getActiveStoryId: () => String(storyState.id || 'story_field_util'),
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

function makeTestStory(): Story & PipelineStory {
    const story: Story & PipelineStory = {
        id: 'story_field_util',
        title: 'Harbor Ledger',
        concept: 'A harbor clerk uncovers a rigged salvage auction.',
        heart_of_the_dilemma: 'Loyalty to a mentor vs. exposing the rigged ledger.',
        status_quo: 'Fog settles over Pier Four.',
        world_primer: 'Pier Four is governed by the Tidewater Guild.',
        style: {
            genre: 'Literary Mystery',
            mood: 'Salt-damp and taut'
        },
        cast: [
            {
                id: 'c_mara',
                name: 'Mara Vance',
                role: 'Protagonist',
                corner_role: 'ANCHOR',
                core_flaw: 'Hoards every receipt before trusting anyone',
                core_desire: 'Keep the family chandlery solvent',
                vocal_cadence: 'Measured and clipped',
                why_it_makes_sense: 'Growing up broke taught her paper is safer than promises',
                what_it_costs_them: 'She pushes away anyone who offers help',
                way_of_living: 'Checks every manifest twice before dawn',
                why_it_is_appealing: 'Being self-reliant means nobody can pull the rug out',
                shared_outlook: 'Everyone on the pier is protecting a margin',
                why_they_are_tempting: 'Joining the guild pool promises effortless stability',
                the_hidden_trap: 'Isolation turns into complicity when silence buys peace',
                how_they_ended_up: 'Alone in a cold office with a stack of unpaid invoices',
                human_sympathy: 'She still leaves warm tea on the dock bench for the night watchman',
                the_wake_up_call: 'Watching an innocent deckhand take the fall for her silence',
                details: {
                    history: 'SENTINEL_HISTORY_MARA_SWORE_AT_FATHERS_GRAVE',
                    deep_profile: 'Prefers numbers to apologies.'
                }
            },
            {
                id: 'c_tobias',
                name: 'Tobias Wren',
                role: 'Deuteragonist',
                corner_role: 'CHALLENGER',
                core_flaw: 'Deflects guilt with charm',
                core_desire: 'Buy his way clear of the guild debt',
                vocal_cadence: 'Warm and unhurried',
                human_sympathy: 'Quietly pays his sister’s clinic bills out of his own cut'
            }
        ],
        character_arcs: [
            {
                char_id: 'c_mara',
                description: 'Learns that keeping quiet protects the wrong people.',
                lie_believed: 'If the books balance, nobody gets hurt.',
                truth_needed: 'TRUTH_NEEDED_MARA_ACCOUNTABILITY_REQUIRES_WITNESS',
                arc_catalyst: 'Finding the forged salvage stamp on her father’s old crate.',
                web_pressure: 'Tobias tempts her to sign off on the clean manifest.'
            },
            {
                char_id: 'c_tobias',
                description: 'Stops hiding behind charm when the debt comes due.',
                lie_believed: 'A smooth joke can delay any reckoning.',
                truth_needed: 'TRUTH_NEEDED_TOBIAS_OWN_THE_DEBT',
                arc_catalyst: 'The guild inspector impounds his sister’s ferry pass.',
                web_pressure: 'Forces Mara to choose between loyalty and proof.'
            }
        ],
        acts: [
            { number: 1, title: 'Act I', act_mandate: 'Establish Pier Four.' },
            { number: 2, title: 'Act II', act_mandate: 'Escalate the audit.' },
            { number: 3, title: 'Act III', act_mandate: 'Reckoning at the guild hall.' }
        ],
        sequences: Array.from({ length: 8 }, (_, idx) => ({
            number: idx + 1,
            parent_act: idx < 2 ? 1 : idx < 6 ? 2 : 3,
            title: `Sequence ${idx + 1}`,
            description: `Events of sequence ${idx + 1}.`,
            cast_names: ['Mara Vance', 'Tobias Wren']
        })),
        scenes: {
            '0': [
                {
                    scene_id: '1.1',
                    title: 'Morning Manifest',
                    pov_character: 'Mara Vance',
                    setting: 'Pier Four Office',
                    characters_present: ['Mara Vance', 'Tobias Wren'],
                    scene_events: 'Mara checks the morning manifest.',
                    goal: 'Verify cargo weights',
                    value_shift: 'Order -> Unease'
                }
            ]
        },
        relationships: {
            'Mara Vance->Tobias Wren': {
                current: 'Wary partnership',
                hidden_tension: 'Unpaid harbor bond'
            }
        },
        secret_vault: [
            {
                id: 'sec_rigged_auction',
                title: 'Rigged Salvage',
                truth: 'Tobias altered the harbor ballast ledger to sink the rival barge.',
                status: 'active',
                reveal_anchor: { act_number: 3, sequence_number: 7 },
                cover_story: {
                    character_masks: {}
                }
            }
        ]
    };
    return story;
}

describe('Task 2: Character Field Utilization & Epistemic Gating', () => {
    it('1. buildCharacterArcsBlock() includes Arc Catalyst when present and omits when empty', () => {
        const story = makeTestStory();
        const block = buildCharacterArcsBlock(story);
        expect(block).toContain('(Arc Catalyst: Finding the forged salvage stamp on her father’s old crate.)');
        expect(block).toContain('(Arc Catalyst: The guild inspector impounds his sister’s ferry pass.)');

        const storyWithoutCatalyst = {
            ...story,
            character_arcs: [
                {
                    char_id: 'c_mara',
                    description: 'Learns to speak up.',
                    lie_believed: 'Silence is safe.',
                    truth_needed: 'Truth matters.',
                    arc_catalyst: '',
                    web_pressure: ''
                }
            ]
        };
        const emptyBlock = buildCharacterArcsBlock(storyWithoutCatalyst);
        expect(emptyBlock).not.toContain('Arc Catalyst:');
    });

    it('2. buildSequencePromptContext() includes Why it is appealing, Why they are tempting, Human sympathy, and Arc Catalyst', () => {
        const story = makeTestStory();
        const prompt = buildSequencePromptContext(
            story as Parameters<typeof buildSequencePromptContext>[0],
            story.relationships as Record<string, Record<string, unknown>>,
            story.acts as Array<Record<string, unknown>>,
            1,
            null
        );

        expect(prompt).toContain('Why it is appealing: Being self-reliant means nobody can pull the rug out');
        expect(prompt).toContain('Why they are tempting: Joining the guild pool promises effortless stability');
        expect(prompt).toContain('Human sympathy: She still leaves warm tea on the dock bench for the night watchman');
        expect(prompt).toContain('Arc Catalyst: Finding the forged salvage stamp on her father’s old crate.');
    });

    it('3. generateScenes() includes Human Sympathy, Arc Catalyst, and Web Dynamic in <cast_roster>, excludes truth_needed for seq <= 6, and includes Realization / Truth for seq >= 7', async () => {
        const makeMockResponse = (seqNum: number) => `<response><scenes>
  <scene><scene_id>${seqNum}.1</scene_id><title>One</title><pov_character>Mara Vance</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Wet planks and harbor lanterns.</staging_and_atmosphere><goal>Inspect the crate.</goal><scene_events>Mara checks the crate at Pier Four while Tobias watches the harbor gate and asks about the manifest.</scene_events><turning_point>Mara spots the chipped wax seal.</turning_point><stakes_shift>Routine -> Suspicion</stakes_shift><exit_hook>A bell tolls from the mole.</exit_hook></scene>
  <scene><scene_id>${seqNum}.2</scene_id><title>Two</title><pov_character>Tobias Wren</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Narrow customs booth above the quay.</staging_and_atmosphere><goal>Stall the audit.</goal><scene_events>Tobias stalls the customs check with a story about the tide while Mara presses him for the second copy.</scene_events><turning_point>Tobias refuses to hand over the key.</turning_point><stakes_shift>Wary -> Guarded</stakes_shift><exit_hook>Rain drums on the tin roof.</exit_hook></scene>
  <scene><scene_id>${seqNum}.3</scene_id><title>Three</title><pov_character>Mara Vance</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Rising tide slapping the lower pilings.</staging_and_atmosphere><goal>Reach the barge.</goal><scene_events>Water rises across the lower steps as Mara reaches for the mooring line and Tobias warns her back.</scene_events><turning_point>The barge shifts against the pier.</turning_point><stakes_shift>Guarded -> Urgent</stakes_shift><exit_hook>A lantern swings overhead.</exit_hook></scene>
  <scene><scene_id>${seqNum}.4</scene_id><title>Four</title><pov_character>Tobias Wren</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Lockhouse desk cluttered with wet ledgers.</staging_and_atmosphere><goal>Lock the ledger.</goal><scene_events>The ledger is locked in the iron drawer before the harbor master arrives to inspect the night shift.</scene_events><turning_point>The drawer key jams in the lock.</turning_point><stakes_shift>Urgent -> Cornered</stakes_shift><exit_hook>Footsteps cross the outer bridge.</exit_hook></scene>
  <scene><scene_id>${seqNum}.5</scene_id><title>Five</title><pov_character>Mara Vance</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Wind-whipped pier end near the hawser post.</staging_and_atmosphere><goal>Save the line.</goal><scene_events>A frayed hawser rope snaps under strain as Mara catches the cleat and Tobias hauls the slack inward.</scene_events><turning_point>The cleat holds against the surge.</turning_point><stakes_shift>Cornered -> Steadied</stakes_shift>${seqNum === 7 ? '<knowledge_shifts><shift character="Mara Vance" about="sec_rigged_auction" change="LEARNS" trigger="Altered ballast ledger" /></knowledge_shifts>' : ''}<exit_hook>Fog rolls over the breakwater.</exit_hook></scene>
  <scene><scene_id>${seqNum}.6</scene_id><title>Six</title><pov_character>Tobias Wren</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Quiet quay as dawn breaks grey.</staging_and_atmosphere><goal>Part without breaking cover.</goal><scene_events>The harbor bell rings for the morning watch as Tobias pockets the broken key and Mara walks back toward the gate.</scene_events><turning_point>Neither speaks the real reason aloud.</turning_point><stakes_shift>Steadied -> Divided</stakes_shift><exit_hook>Dawn light hits the customs roof.</exit_hook></scene>
</scenes></response>`;

        // Sequence 6 (seqIdx = 5): truth_needed MUST be excluded
        const storySeq6 = makeTestStory();
        let capturedSeq6Prompt = '';
        const callAiSeq6: CallAiFn = vi.fn(async (prompt, _s, _j, logName) => {
            if (String(logName).includes('Review')) {
                return '<response><status>PASS</status><critique_analysis>Approved.</critique_analysis></response>';
            }
            if (!capturedSeq6Prompt) capturedSeq6Prompt = prompt;
            return makeMockResponse(6);
        });
        await generateScenes(makeRuntimeContext(storySeq6, callAiSeq6), 5, storySeq6);

        const rosterMatch6 = capturedSeq6Prompt.match(/<cast_roster>[\s\S]*?<\/cast_roster>/);
        expect(rosterMatch6).not.toBeNull();
        const roster6 = rosterMatch6![0];
        expect(roster6).toContain('Human Sympathy: She still leaves warm tea on the dock bench for the night watchman');
        expect(roster6).toContain('Arc Catalyst: Finding the forged salvage stamp on her father’s old crate.');
        expect(roster6).toContain('Web Dynamic: Tobias tempts her to sign off on the clean manifest.');
        expect(roster6).not.toContain('TRUTH_NEEDED_MARA_ACCOUNTABILITY_REQUIRES_WITNESS');
        expect(roster6).not.toContain('Realization / Truth:');

        // Sequence 7 (seqIdx = 6, Act III): Realization / Truth MUST be included
        const storySeq7 = makeTestStory();
        let capturedSeq7Prompt = '';
        const callAiSeq7: CallAiFn = vi.fn(async (prompt, _s, _j, logName) => {
            if (String(logName).includes('Review')) {
                return '<response><status>PASS</status><critique_analysis>Approved.</critique_analysis></response>';
            }
            if (!capturedSeq7Prompt) capturedSeq7Prompt = prompt;
            return makeMockResponse(7);
        });
        await generateScenes(makeRuntimeContext(storySeq7, callAiSeq7), 6, storySeq7);

        const rosterMatch7 = capturedSeq7Prompt.match(/<cast_roster>[\s\S]*?<\/cast_roster>/);
        expect(rosterMatch7).not.toBeNull();
        const roster7 = rosterMatch7![0];
        expect(roster7).toContain('Human Sympathy: She still leaves warm tea on the dock bench for the night watchman');
        expect(roster7).toContain('Arc Catalyst: Finding the forged salvage stamp on her father’s old crate.');
        expect(roster7).toContain('Web Dynamic: Tobias tempts her to sign off on the clean manifest.');
        expect(roster7).toContain('Realization / Truth: TRUTH_NEEDED_MARA_ACCOUNTABILITY_REQUIRES_WITNESS');
        expect(roster7).toContain('Realization / Truth: TRUTH_NEEDED_TOBIAS_OWN_THE_DEBT');
    });

    it('4. sanitizeStoryContextForPosition() scrubs unrevealed secret_vault truths from character_arcs', () => {
        const story = makeTestStory();
        story.character_arcs = [
            {
                char_id: 'c_mara',
                description: 'Learns that Tobias altered the harbor ballast ledger to sink the rival barge.',
                lie_believed: 'She refuses to believe Tobias altered the harbor ballast ledger to sink the rival barge.',
                truth_needed: 'Admit Tobias altered the harbor ballast ledger to sink the rival barge.',
                arc_catalyst: 'Finds proof Tobias altered the harbor ballast ledger to sink the rival barge.',
                web_pressure: 'Must confront how Tobias altered the harbor ballast ledger to sink the rival barge.'
            }
        ];

        const sanitizedBeforeReveal = sanitizeStoryContextForPosition(story, 1, 2);
        const arcsTextBefore = JSON.stringify(sanitizedBeforeReveal.character_arcs);
        expect(arcsTextBefore).not.toContain('altered the harbor ballast ledger');
        expect(arcsTextBefore).not.toContain('sink the rival barge');

        const sanitizedAtReveal = sanitizeStoryContextForPosition(story, 3, 7);
        const arcsTextAtReveal = JSON.stringify(sanitizedAtReveal.character_arcs);
        expect(arcsTextAtReveal).toContain('Tobias altered the harbor ballast ledger to sink the rival barge.');
    });

    it('5. buildProseContext() does NOT proactively inject truth_needed or details.history', () => {
        const story = makeTestStory();
        const scene = story.scenes?.['0']?.[0] as Record<string, unknown>;
        const seqObj = story.sequences?.[0] as Record<string, unknown>;
        const activeCast = story.cast || [];

        type ProseParams = NonNullable<Parameters<typeof buildProseContext>[0]>;
        const prosePrompt = buildProseContext({
            storyToUse: story as ProseParams['storyToUse'],
            scene: scene as ProseParams['scene'],
            sequenceData: seqObj as ProseParams['sequenceData'],
            s: 0,
            seq: 0,
            activeCast: activeCast as ProseParams['activeCast']
        });

        expect(prosePrompt).not.toContain('TRUTH_NEEDED_MARA_ACCOUNTABILITY_REQUIRES_WITNESS');
        expect(prosePrompt).not.toContain('TRUTH_NEEDED_TOBIAS_OWN_THE_DEBT');
        expect(prosePrompt).not.toContain('SENTINEL_HISTORY_MARA_SWORE_AT_FATHERS_GRAVE');
    });
});

describe('Task 3: details.appearance Utilization & Scrubbing', () => {
    let host: HTMLDivElement | null = null;
    let root: Root | null = null;

    afterEach(() => {
        if (root) {
            act(() => root!.unmount());
            root = null;
        }
        if (host) {
            host.remove();
            host = null;
        }
    });

    it('1. buildProseContext() emits <appearance> in <active_characters_profiles> when non-empty and omits when blank', () => {
        const story = makeTestStory();
        story.cast![0].details = {
            ...story.cast![0].details,
            appearance: 'Salt-bleached braid, crooked left collarbone, oilskin coat.'
        };
        story.cast![1].details = {
            ...story.cast![1].details,
            appearance: '   '
        };

        const scene = story.scenes?.['0']?.[0] as Record<string, unknown>;
        const seqObj = story.sequences?.[0] as Record<string, unknown>;
        type ProseParams = NonNullable<Parameters<typeof buildProseContext>[0]>;
        const prosePrompt = buildProseContext({
            storyToUse: story as ProseParams['storyToUse'],
            scene: scene as ProseParams['scene'],
            sequenceData: seqObj as ProseParams['sequenceData'],
            s: 0,
            seq: 0,
            activeCast: (story.cast || []) as ProseParams['activeCast']
        });

        const profilesMatch = prosePrompt.match(
            /<scene_cast>[\s\S]*?<\/scene_cast>/
        );
        expect(profilesMatch).not.toBeNull();
        const profilesXml = profilesMatch![0];
        expect(profilesXml).toContain(
            'Appearance: Salt-bleached braid, crooked left collarbone, oilskin coat.'
        );
        const appearanceMatches = profilesXml.match(/Appearance:/g) || [];
        expect(appearanceMatches).toHaveLength(1);
    });

    it('2. sanitizeActiveCast() scrubs unrevealed secret_vault truths from details.appearance', () => {
        const cast = [
            {
                id: 'c_tobias',
                name: 'Tobias Wren',
                details: {
                    appearance:
                        'Wears a brass signet ring; Tobias altered the harbor ballast ledger to sink the rival barge.'
                }
            }
        ];
        const unrevealed = [
            {
                id: 'sec_rigged_auction',
                title: 'Rigged Salvage',
                truth: 'Tobias altered the harbor ballast ledger to sink the rival barge.',
                status: 'active',
                reveal_anchor: { act_number: 3, sequence_number: 7 },
                cover_story: { character_masks: {} }
            }
        ];

        const sanitized = sanitizeActiveCast(
            cast,
            unrevealed as Parameters<typeof sanitizeActiveCast>[1]
        );
        const sanitizedAppearance = String(sanitized[0]?.details?.appearance || '');
        expect(sanitizedAppearance).toContain('Wears a brass signet ring');
        expect(sanitizedAppearance).not.toContain('altered the harbor ballast ledger');
        expect(sanitizedAppearance).not.toContain('sink the rival barge');
    });

    it('3. formatCanonicalWorldFactsForArchivist() prepends [Physical Canon] appearance and deduplicates against continuity_ledger', () => {
        const cast = [
            {
                id: 'c_mara',
                name: 'Mara Vance',
                details: {
                    appearance: 'Salt-bleached braid and oilskin coat.'
                }
            },
            {
                id: 'c_tobias',
                name: 'Tobias Wren',
                details: {
                    appearance: 'Silver pocket watch on a frayed chain.'
                }
            }
        ];

        const block = formatCanonicalWorldFactsForArchivist(
            {
                continuity_ledger: [
                    {
                        category: 'Appearance',
                        key: 'Tobias Wren Appearance',
                        value: 'Silver pocket watch on a frayed chain.',
                        persistence: 'permanent'
                    }
                ]
            },
            cast
        );

        expect(block).toContain(
            '- [Physical Canon] Mara Vance Appearance: Salt-bleached braid and oilskin coat.'
        );
        const tobiasMatches =
            block.match(/Silver pocket watch on a frayed chain\./g) || [];
        expect(tobiasMatches).toHaveLength(1);
    });

    it('4. CharacterCard renders Physical Appearance and wires onEdit("details.appearance", ...); characterReaderSections includes it in profile when non-empty', () => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        const onEdit = vi.fn();
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);

        const charWithAppearance = {
            id: 'c_mara',
            name: 'Mara Vance',
            role: 'Protagonist',
            core_desire: 'Keep the family chandlery solvent',
            core_flaw: 'Hoards every receipt',
            details: {
                appearance: 'Salt-bleached braid, crooked left collarbone, oilskin coat.',
                history: 'Grew up on Pier Four.'
            }
        };

        act(() => {
            root!.render(createElement(CharacterCard, { c: charWithAppearance, onEdit }));
        });

        expect(host.textContent).toContain('Physical Appearance');
        expect(host.textContent).toContain(
            'Salt-bleached braid, crooked left collarbone, oilskin coat.'
        );

        const editBtn = host.querySelector('[title="Edit Physical Appearance"]');
        expect(editBtn).not.toBeNull();
        act(() => {
            editBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        expect(onEdit).toHaveBeenCalledWith(
            'details.appearance',
            'Physical Appearance',
            'Salt-bleached braid, crooked left collarbone, oilskin coat.'
        );

        const sections = characterReaderSections(charWithAppearance);
        const profile = sections.find((s) => s.id === 'profile');
        expect(profile?.parts.some((p) => p.field === 'details.appearance')).toBe(true);

        const emptySections = characterReaderSections({
            ...charWithAppearance,
            details: { history: 'Grew up on Pier Four.' }
        });
        const emptyProfile = emptySections.find((s) => s.id === 'profile');
        expect(emptyProfile?.parts.some((p) => p.field === 'details.appearance')).toBe(false);
    });
});
