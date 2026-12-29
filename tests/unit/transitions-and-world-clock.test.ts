import { describe, expect, it } from 'vitest';
import { buildSceneContinuityParts } from '@/domain/continuity/scenePlannerContext';
import { createEmptyUnifiedMemory } from '@/domain/memory';
import {
    extractSceneTransitionText,
    parseTransition,
    validateTransitionClock
} from '@/domain/memory/clockParser';
import { applyRevisedBlueprintFields, isBridgeMetaReasoning } from '@/pipeline/prosePreDraftSetup';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { PROMPTS } from '@/prompts';

describe('PR 3: scene transitions, bridge hardening, and world clock', () => {
    it('combines multi-field transition cues without shadowing day jumps in transition_jump', () => {
        const combined = extractSceneTransitionText({
            transition_from_prev: 'After the harbor meeting',
            transition_jump: 'The next morning'
        });
        expect(combined).toContain('The next morning');
        expect(combined).toContain('After the harbor meeting');
        expect(parseTransition(combined).dayDelta).toBe(1);

        expect(
            extractSceneTransitionText({
                opening_bridge: 'Immediately after the phone call'
            })
        ).toBe('Immediately after the phone call');
    });

    it('rolls story_day on non-continuous evening/night -> dawn/morning jumps and setting-embedded day jumps', () => {
        const nightToMorning = validateTransitionClock({
            prevClock: { story_day: 1, weekday: 2, time_of_day: 'night' },
            nextDay: 1,
            transitionText: 'After a restless sleep',
            settingText: 'Morning at the bakery counter',
            timelineMode: 'linear'
        });
        expect(nightToMorning.ok).toBe(true);
        expect(nightToMorning.effectiveStoryDay).toBe(2);
        expect(nightToMorning.effectiveWeekday).toBe(3);
        expect(nightToMorning.effectiveTimeOfDay).toBe('morning');

        const eveningToDawn = validateTransitionClock({
            prevClock: { story_day: 2, weekday: 3, time_of_day: 'evening' },
            nextDay: 2,
            transitionText: '',
            settingText: 'First light at the greenhouse',
            timelineMode: 'linear'
        });
        expect(eveningToDawn.ok).toBe(true);
        expect(eveningToDawn.effectiveStoryDay).toBe(3);
        expect(eveningToDawn.effectiveTimeOfDay).toBe('dawn');

        const settingDayJump = validateTransitionClock({
            prevClock: { story_day: 1, weekday: 1, time_of_day: 'afternoon' },
            nextDay: 1,
            transitionText: '',
            settingText: 'Two days later — the botanical archive',
            timelineMode: 'linear'
        });
        expect(settingDayJump.ok).toBe(true);
        expect(settingDayJump.effectiveStoryDay).toBe(3);
        expect(settingDayJump.effectiveWeekday).toBe(3);
    });

    it('blocks leaked Bridge CoT meta-reasoning and overly long transition_jump strings', () => {
        expect(
            isBridgeMetaReasoning(
                "I must reconcile the blueprint's time jump because it contradicts the previous scene."
            )
        ).toBe(true);
        expect(
            isBridgeMetaReasoning('Per the continuity audit, no bridge scene is needed here.')
        ).toBe(true);
        expect(isBridgeMetaReasoning('Ten minutes later across the courtyard.')).toBe(false);

        const scene: Record<string, unknown> = {
            setting: 'Old Harbor',
            transition_jump: 'Minutes later',
            entrance_conditions: 'Elena holds the brass key.',
            scene_events: 'Elena unlocks the boathouse.',
            objective: 'Inspect the skiff.'
        };
        let story: PipelineStory = { id: 's1', scenes: { '0': [scene] } };
        const ctx = {
            getStory: () => story,
            setStory: (updater: unknown) => {
                story =
                    typeof updater === 'function'
                        ? (updater as (p: PipelineStory) => PipelineStory)(story)
                        : (updater as PipelineStory);
                return story;
            }
        } as unknown as PipelineRuntimeContext;

        const verboseJump = Array.from({ length: 55 }, (_, i) => `word${i}`).join(' ');
        const updated = applyRevisedBlueprintFields({
            ctx,
            storyToUse: story,
            scene,
            seq: 0,
            s: 0,
            continuityResultXML: `<revised_blueprint>
              <setting>I must reconcile the blueprint's setting with the prior scene.</setting>
              <transition_jump>${verboseJump}</transition_jump>
              <entrance_conditions>Elena arrives carrying the wet ledger and brass key.</entrance_conditions>
            </revised_blueprint>`,
            initialSceneSetting: 'Old Harbor',
            initialSceneTransitionJump: 'Minutes later',
            initialSceneEntrance: 'Elena holds the brass key.',
            initialSceneEvents: 'Elena unlocks the boathouse.',
            initialSceneObj: 'Inspect the skiff.'
        });
        expect(updated.setting).toBe('Old Harbor');
        expect(updated.transition_jump).toBe('Minutes later');
        expect(updated.entrance_conditions).toBe(
            'Elena arrives carrying the wet ledger and brass key.'
        );
    });

    it('emits <already_staged_on_page> in <previous_sequence> when prior sequence has handoff or drafted prose', () => {
        const parts = buildSceneContinuityParts(
            {
                sequences: [
                    { number: 1, title: 'Opening', ending_hook: 'Nora locks the studio door.' },
                    { number: 2, title: 'Aftermath' }
                ],
                scenes: {
                    '0': [
                        {
                            number: '1.1',
                            title: 'Closing the Studio',
                            setting: 'Nora Studio',
                            exit_conditions: 'Nora holds the sealed portfolio outside on the rain-slick steps.',
                            exit_hook: 'A courier van pulls up to the curb.'
                        }
                    ]
                },
                prose: {
                    '0-0': { final: 'Nora pulled the brass latch shut and stepped into the drizzle.' }
                },
                memory: {
                    ...createEmptyUnifiedMemory(),
                    scene_handoffs: [
                        {
                            coord: '1.1',
                            story_day: 1,
                            bullets: ['Nora locked the studio door and pocketed the spare key.']
                        }
                    ],
                    world_clock: { story_day: 1, last_coord: '1.1' }
                }
            } as never,
            1
        );
        expect(parts.previousSequenceXml).toContain('<already_staged_on_page>');
        expect(parts.previousSequenceXml).toContain('Nora locked the studio door and pocketed the spare key.');
        expect(parts.previousSequenceXml).not.toContain('Terminal Exit Conditions');
    });

    it('declares drafted prose & tracked state precedence in Continuity Bridge and Continuity Auditor prompts', () => {
        expect(PROMPTS.continuityBridgeAgent).toContain('AUTHORITY HIERARCHY');
        expect(PROMPTS.continuityBridgeAgent).toContain('<custody_and_location_pre_diff>');
        expect(PROMPTS.continuityAuditor).toContain('SOURCE-OF-TRUTH PRECEDENCE');
        expect(PROMPTS.scenePlannerAgent).toContain('<already_staged_on_page>');
        expect(PROMPTS.scenePlannerAgent).toContain('NONE');
    });
});
