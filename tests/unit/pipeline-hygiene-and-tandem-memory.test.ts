import { describe, expect, it, vi } from 'vitest';
import {
    countCharacterSceneAppearances,
    isWalkOnCharacter,
    shouldIncludeCharacterInterview
} from '@/domain/cast';
import { stripLeadingSceneHeader } from '@/domain/validation';
import { executeDirectivePlan } from '@/pipeline/directiveExecutor';
import { resolveDirectiveSceneIndex } from '@/domain/story';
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
        const capturedPrompts: string[] = [];
        const ctx = makeRuntimeContext({}, vi.fn(async (prompt: string, _sys: string, _j: boolean, logName: string) => {
            capturedPrompts.push(prompt);
            if (logName.includes('1/3')) {
                return '<response><genre_classification><primary_engine>Drama</primary_engine></genre_classification><heart_of_the_dilemma>Truth vs calm.</heart_of_the_dilemma></response>';
            }
            if (logName.includes('2/3')) {
                return '<response><character_briefs><brief><id>C1</id><name>A</name><role>Protagonist</role></brief><brief><id>C2</id><name>B</name><role>Foil</role></brief></character_briefs></response>';
            }
            return '<response><status_quo>22 Kirk Street sits quiet before dawn.</status_quo></response>';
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
        expect(capturedPrompts).toHaveLength(3);
        for (const p of capturedPrompts) {
            expect(p).toContain('<narration_lock>POV: Third Person, Close | Tense: Present Tense</narration_lock>');
        }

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
