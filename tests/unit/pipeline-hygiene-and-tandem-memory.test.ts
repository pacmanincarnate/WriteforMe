import { describe, expect, it, vi } from 'vitest';
import {
    countCharacterSceneAppearances,
    isWalkOnCharacter,
    shouldIncludeCharacterInterview
} from '@/domain/cast';
import {
    applyWorldUpdates,
    areNearDuplicateLedgerKeys,
    classifyFactPersistence,
    formatContinuityLedgerForPrompt
} from '@/domain/continuity';
import { stripLeadingSceneHeader } from '@/domain/validation';
import { runPostAcceptLore } from '@/pipeline/escalationAcceptance';
import { executeDirectivePlan } from '@/pipeline/directiveExecutor';
import { resolveDirectiveSceneIndex } from '@/pipeline/directiveSceneTarget';
import { sanitizeDuplicateNeighborAddress } from '@/pipeline/initStoryConceptAudit';
import { runTier01ConceptCall } from '@/pipeline/initStoryConceptPrompt';
import { buildProseContext } from '@/pipeline/proseContext';
import { runProseContinuityBridge } from '@/pipeline/proseContinuityBridge';
import {
    buildStoryVoiceBlocks,
    sanitizeConflictingTenseInDirective
} from '@/pipeline/proseVoiceBlocks';
import { buildWritingSystemPrompt, PROMPTS } from '@/prompts';
import { makeRuntimeContext } from './helpers/promptSingleInjectionFixtures';

describe('Workstream 1: System A Static Prefix Hygiene', () => {
    it('passes <narration_lock> in Tier 0.1 and strips conflicting tense & duplicate neighbor addresses', async () => {
        let capturedPrompt = '';
        const ctx = makeRuntimeContext({}, vi.fn(async (prompt: string) => {
            capturedPrompt = prompt;
            return '<response></response>';
        }) as never);

        await runTier01ConceptCall({
            ctx,
            newStoryId: 's_lock_1',
            baselineStory: { style: { pov: 'Third Person, Close', tense: 'Present Tense' } } as never,
            titleToUse: 'Lock Test',
            conceptToUse: 'A tight domestic drama.',
            authorNoteToUse: 'Keep scenes direct.',
            loreTextToUse: ''
        });
        expect(capturedPrompt).toContain('<narration_lock>POV: Third Person, Close | Tense: Present Tense</narration_lock>');

        const cleanedTense = sanitizeConflictingTenseInDirective(
            'Base configuration: close third limited on Darren, past tense, with the grammar tightening.',
            'Present Tense'
        );
        expect(cleanedTense.toLowerCase()).not.toContain('past tense');

        const voiceBlocks = buildStoryVoiceBlocks({
            style: {
                pov: 'Third Person, Close',
                tense: 'Present Tense',
                sensory_directive: 'Base configuration: close third limited, past tense, gritty lens.'
            } as never
        });
        expect(voiceBlocks.authorVoiceXml).toContain('Tense: Present Tense');
        expect(voiceBlocks.genreAndPacingXml.toLowerCase()).not.toContain('past tense');

        const cleanedAvoid = sanitizeDuplicateNeighborAddress(
            'Todd Reynolds, 45, next door at 22 Kirk Street, works nights.',
            '22 Kirk Street, an 1890s three-decker in Lowell.'
        );
        expect(cleanedAvoid).toBe('Todd Reynolds, 45, next door, works nights.');

        expect(PROMPTS.characterDevelopment).toContain('800–1,000 words');
        expect(PROMPTS.characterDevelopment).toContain('pre-Scene 1.1');
    });
});

describe('Workstream 2: Walk-On 2-Scene Interview Gate', () => {
    it('keeps walk-on character cards in <scene_cast> on Scene 1 and unlocks <character_interviews> on Scene 2', () => {
        const story = {
            style: { pov: 'Third Person, Close', tense: 'Present Tense' },
            cast: [
                {
                    id: 'c1',
                    name: 'Darren Walsh',
                    role: 'Protagonist',
                    corner_role: 'MAIN_CHARACTER',
                    tier01_cast: true,
                    details: { deep_profile: 'DARREN_INTERVIEW_CANARY' }
                },
                {
                    id: 'c_walk',
                    name: 'Cory Doucette',
                    role: 'Supporting Character',
                    summary: 'Runs the re-entry table at Lowell High.',
                    core_flaw: 'Blunt',
                    core_desire: 'Keep order',
                    spawned_dynamically: true,
                    details: { deep_profile: 'CORY_INTERVIEW_CANARY' }
                }
            ],
            scenes: {
                '0': [
                    { number: '1.1', title: 'Monday', pov_character: 'Darren Walsh', characters_present: ['Darren Walsh'] },
                    { number: '1.2', title: 'Tuesday', pov_character: 'Darren Walsh', characters_present: ['Darren Walsh', 'Cory Doucette'] },
                    { number: '1.3', title: 'Wednesday', pov_character: 'Darren Walsh', characters_present: ['Darren Walsh', 'Cory Doucette'] }
                ]
            }
        };

        expect(isWalkOnCharacter(story.cast[0])).toBe(false);
        expect(isWalkOnCharacter(story.cast[1])).toBe(true);
        expect(countCharacterSceneAppearances(story, story.cast[1], 0, 1)).toBe(1);
        expect(countCharacterSceneAppearances(story, story.cast[1], 0, 2)).toBe(2);
        expect(shouldIncludeCharacterInterview(story, story.cast[1], 0, 1)).toBe(false);
        expect(shouldIncludeCharacterInterview(story, story.cast[1], 0, 2)).toBe(true);

        const promptScene2 = buildProseContext({
            storyToUse: story as never,
            seq: 0,
            s: 1,
            scene: story.scenes['0'][1] as never,
            activeCast: story.cast as never
        });
        expect(promptScene2).toContain('Cory Doucette');
        expect(promptScene2).toContain('Runs the re-entry table');
        expect(promptScene2).toContain('DARREN_INTERVIEW_CANARY');
        expect(promptScene2).not.toContain('CORY_INTERVIEW_CANARY');

        const promptScene3 = buildProseContext({
            storyToUse: story as never,
            seq: 0,
            s: 2,
            scene: story.scenes['0'][2] as never,
            activeCast: story.cast as never
        });
        expect(promptScene3).toContain('CORY_INTERVIEW_CANARY');
    });
});

describe('Workstream 4: Tool Discipline & Header Stripper', () => {
    it('strips markdown/bold scene headers while preserving Audio Drama speaker lines', () => {
        expect(
            stripLeadingSceneHeader('**Scene 2.6: "Boots by the Mat"**\n\n---\n\nThe drizzle has thinned.', 'Boots by the Mat')
        ).toBe('The drizzle has thinned.');

        expect(
            stripLeadingSceneHeader('### Boots by the Mat\n\nThe drizzle has thinned.', 'Boots by the Mat')
        ).toBe('The drizzle has thinned.');

        const drama = 'Darren: [quietly] The line is clear.\nNarrator: He stands up.';
        expect(stripLeadingSceneHeader(drama, 'Knuckle in the Gap')).toBe(drama);

        const sys = buildWritingSystemPrompt({ isAudioDrama: false });
        expect(sys).toContain('Begin drafting directly when active cast, appearances, and lore are already provided');
        expect(PROMPTS.writingAgent.length).toBeLessThanOrEqual(8500);
    });
});

describe('Workstream 5: Multi-Action Directive Indexing & Bridge Cap', () => {
    it('resolves shifted scene targets after ADD_SCENE and caps bridge insertions at 1 per sequence', async () => {
        const seqScenes = [
            { id: '2.1', number: '2.1', title: 'Opening' },
            { id: '2.2', number: '2.2', title: 'Free End' },
            { id: '2.3', number: '2.3', title: 'Knuckle in the Gap' }
        ];
        const resolved = resolveDirectiveSceneIndex(
            seqScenes,
            { action_type: 'MODIFY_SCENE' } as never,
            { title: 'Knuckle in the Gap', setting: 'Crawlspace' },
            1,
            [{ type: 'add', at: 1 }]
        );
        expect(resolved).toBe(2);

        const story = {
            id: 'dir_test_1',
            acts: [{ number: 1, title: 'Act 1' }],
            sequences: [{ number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: {
                '0': [
                    { id: '1.1', number: '1.1', title: 'Scene A', setting: 'Kitchen', objective: 'Cook', scene_events: 'A' },
                    { id: '1.2', number: '1.2', title: 'Scene B', setting: 'Porch', objective: 'Leave', scene_events: 'B' }
                ]
            },
            prose: {}
        };
        const ctx = makeRuntimeContext(story as never, vi.fn(async () => '') as never);
        await executeDirectivePlan(ctx, [
            {
                action_type: 'ADD_SCENE',
                target_sequence_idx: 0,
                description: 'Insert bridge at index 1',
                details: { insert_at_idx: 1, title: 'Hallway', setting: 'Hall', objective: 'Walk' }
            } as never,
            {
                action_type: 'MODIFY_SCENE',
                target_sequence_idx: 0,
                target_scene_idx: 1, // stale pre-ADD index, but target_scene_title names Scene B
                description: 'Update Scene B',
                details: { target_scene_title: 'Scene B', setting: 'Front Steps' }
            } as never
        ]);
        const updatedScenes = (ctx.getStory().scenes as Record<string, Array<Record<string, unknown>>>)['0'];
        expect(updatedScenes[1].title).toBe('Hallway');
        expect(updatedScenes[2].title).toBe('Scene B');
        expect(updatedScenes[2].setting).toBe('Front Steps');

        // Bridge cap: 1 bridge already in sequence -> should NOT insert a second bridge
        let bridgeGeneratorCalled = false;
        const bridgeStory = {
            id: 'br_cap_1',
            story_so_far: 'Prior events.',
            cast: [{ name: 'Darren Walsh', role: 'Protagonist' }],
            sequences: [{ number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: {
                '0': [
                    { id: '1.1', number: '1.1', title: 'Start', is_bridge_scene: true, setting: 'Kitchen' },
                    { id: '1.2', number: '1.2', title: 'Next', is_bridge_scene: false, setting: 'Porch', objective: 'Step out', scene_events: 'Steps out.' }
                ]
            },
            prose: { '0-0': { final: 'Darren stood in the kitchen.' } }
        };
        const bridgeCtx = makeRuntimeContext(
            bridgeStory as never,
            vi.fn(async (_p: string, _s: string, _j: boolean, label: string) => {
                if (String(label).includes('Bridge Generator')) bridgeGeneratorCalled = true;
                return '<response><synopsis>Gap.</synopsis><narrative_gap_detected>true</narrative_gap_detected><gap_reasoning>Location jump.</gap_reasoning><revised_blueprint><setting>Kitchen to Porch</setting></revised_blueprint></response>';
            }) as never
        );
        const bridgeRes = await runProseContinuityBridge({
            ctx: bridgeCtx,
            storyToUse: bridgeStory as never,
            scenesList: bridgeStory.scenes['0'] as never,
            scene: bridgeStory.scenes['0'][1] as never,
            sequenceData: bridgeStory.sequences[0] as never,
            actData: null,
            sequencesArr: bridgeStory.sequences as never,
            scenesMap: bridgeStory.scenes as never,
            seq: 0,
            s: 1,
            autoP: true,
            isManualOrForceRewrite: false,
            initSceneLabel: '1.2',
            initSceneTitle: 'Next',
            initialSceneSetting: 'Porch',
            initialSceneTransitionJump: '',
            initialSceneEntrance: '',
            initialSceneEvents: 'Steps out.',
            initialSceneObj: 'Step out',
            allNarrativeModes: {}
        });
        expect(bridgeGeneratorCalled).toBe(false);
        expect(bridgeRes.scenesList.length).toBe(2);
        expect(bridgeRes.scene.setting).toBe('Kitchen to Porch');
    });
});

describe('Workstream 6: Tandem Memory, Lore Filtering & Ledger Bounds', () => {
    it('deduplicates near-duplicate ledger keys, gates Place facts by setting, and caps scene ledger output', async () => {
        expect(
            areNearDuplicateLedgerKeys('Darren Desk Photo of Kayla', 'Kayla Photo at Eight on Desk', 'Darren', '')
        ).toBe(true);
        expect(classifyFactPersistence('Object', 'Wine Bottle', 'twenty-dollar Price Chopper bottle')).toBe('sequence');

        const updated = applyWorldUpdates(
            {
                cast: [],
                lore: [],
                relationships: {},
                continuity_ledger: [
                    {
                        key: 'Darren Desk Photo of Kayla',
                        value: 'Photo of Kayla at eight on his desk.',
                        category: 'Object',
                        persistence: 'permanent',
                        valid_from_sequence: 1,
                        valid_from_scene: 1,
                        status: 'active'
                    }
                ]
            },
            {
                continuity_facts: [
                    {
                        category: 'Object',
                        key: 'Kayla Photo at Eight on Desk',
                        detail: 'Duplicate photo wording.',
                        persistence: 'permanent'
                    }
                ]
            },
            [],
            1,
            '1.2'
        );
        expect(updated.continuity_ledger?.length).toBe(1);

        // Location-gating & protagonist free-text protection + 24-line cap
        const manyEntries = Array.from({ length: 30 }, (_, i) => ({
            key: `Agreement Item ${i + 1}`,
            value: `Darren agreed to term ${i + 1}`,
            category: 'Agreement',
            entity_id: 'Darren Walsh',
            persistence: 'permanent',
            valid_from_sequence: 1,
            valid_from_scene: 1,
            created_at: 1000 + i,
            status: 'active'
        }));
        const formatted = formatContinuityLedgerForPrompt(
            {
                cast: [{ id: 'c1', name: 'Darren Walsh', role: 'Protagonist' }],
                continuity_ledger: [
                    {
                        key: 'Lowell High Office Layout',
                        value: 'Darren keeps a backwards chair in his office.',
                        category: 'Place',
                        persistence: 'permanent',
                        valid_from_sequence: 1,
                        valid_from_scene: 1,
                        status: 'active'
                    },
                    {
                        key: 'Unrelated Note Mentioning Darren',
                        value: 'Darren drove past the canal on Tuesday.',
                        category: 'Fact',
                        persistence: 'permanent',
                        valid_from_sequence: 1,
                        valid_from_scene: 1,
                        status: 'active'
                    },
                    ...manyEntries
                ]
            },
            {
                sequence: 1,
                scene: 2,
                sceneObj: {
                    pov_character: 'Darren Walsh',
                    setting: '22 Kirk Street Basement Den',
                    characters_present: ['Darren Walsh']
                }
            }
        );
        expect(formatted).not.toContain('Lowell High Office Layout');
        expect(formatted).not.toContain('Unrelated Note Mentioning Darren');
        const bulletCount = formatted.split('\n').filter((l) => l.startsWith('- ')).length;
        expect(bulletCount).toBeLessThanOrEqual(24);

        // runPostAcceptLore skips Scene Agent
        const loreCtx = makeRuntimeContext({}, vi.fn(async () => '') as never);
        await runPostAcceptLore(loreCtx, '<scenes>...</scenes>', 1, 1, 'Scene Agent');
        expect(loreCtx.callAI).not.toHaveBeenCalled();
    });
});
