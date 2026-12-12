import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    executeDirectivePlan,
    reviewDirectiveConsistency,
    runDirectivePlanner,
    verifyAndArchiveDirectiveScene,
    type CallAiFn,
    type DirectivePlan,
    type PipelineStory
} from '@/pipeline';
import { storyStore } from '@/services/storage';
import { makeDirectiveTestContext } from './helpers/pipelineDirectiveFixtures';

describe('pipeline directive orchestrators (Phase 6D)', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
    });

    it('verifyAndArchiveDirectiveScene & reviewDirectiveConsistency validate and run Archivist', async () => {
        const story: PipelineStory = {
            id: 's-verify',
            title: 'Glass Harbor',
            sequences: [{ id: 1, number: 1, title: 'Harbor', parent_act: 1 }],
            scenes: {
                '0': [
                    {
                        id: '1.1',
                        number: '1.1',
                        title: 'Pier Seven',
                        pov_character: 'Mara',
                        setting: 'Pier',
                        objective: 'Recover the ledger'
                    },
                    {
                        id: '1.2',
                        number: '1.2',
                        title: 'Warehouse',
                        pov_character: 'Mara',
                        setting: 'Depot',
                        objective: 'Hide the cipher'
                    }
                ]
            },
            cast: [{ id: 'c1', name: 'Mara', role: 'Protagonist' }],
            prose: {
                '0-0': { final: 'Mara checked the wet rope by the lantern and kept moving.' },
                '0-1': { final: 'Mara bolted the iron door behind her before checking the ledger.' }
            },
            continuity_ledger: []
        };

        const callAI: CallAiFn = vi.fn(async (_prompt, _sys, _isJson, logName) => {
            if (logName === 'Directive Prose Reviewer') {
                return '<response><critique_analysis>Clean blueprint fidelity.</critique_analysis><issues></issues><status>PASS</status></response>';
            }
            if (logName === 'Directive Consistency Reviewer') {
                return '<response><critique_analysis>Both scenes maintain lantern continuity.</critique_analysis><issues></issues><status>PASS</status></response>';
            }
            if (String(logName).includes('Archivist')) {
                return JSON.stringify({
                    new_facts: [{ key: 'ledger_recovered', value: 'yes', category: 'Prop' }]
                });
            }
            return '{}';
        });

        const logs: Array<{ text: string; status: string }> = [];
        const logFn = (text: string, status = 'pending'): void => {
            logs.push({ text, status });
        };

        const harness = makeDirectiveTestContext(story, callAI, { enableReview: true });
        const verified = await verifyAndArchiveDirectiveScene(
            harness.ctx,
            harness.getStorySnapshot(),
            '0-0',
            logFn
        );

        expect(verified.review.status).toBe('PASS');
        expect(verified.review.issues).toHaveLength(0);
        expect(logs.some((l) => l.text.includes('[Verify] Scene 1.1: PASS'))).toBe(true);

        const consistency = await reviewDirectiveConsistency(
            harness.ctx,
            verified.story,
            ['0-0', '0-1'],
            'Keep the wet ledger prop consistent.',
            logFn
        );
        expect(consistency.status).toBe('PASS');
        expect(logs.some((l) => l.text.includes('Cross-scene consistency: PASS'))).toBe(true);
    });

    it('runDirectivePlanner scopes targets and parses XML plan actions', async () => {
        const story: PipelineStory = {
            id: 's-planner',
            title: 'Iron Tide',
            concept: 'An engineer uncovers a flooded vault.',
            acts: [{ number: 1, title: 'Act 1', act_mandate: 'Establish the leak.' }],
            sequences: [{ id: 1, number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: {
                '0': [
                    {
                        id: '1.1',
                        number: '1.1',
                        title: 'Pump Room',
                        pov_character: 'Vera',
                        objective: 'Seal Valve B'
                    }
                ]
            },
            cast: [{ id: 'c1', name: 'Vera', role: 'Protagonist' }],
            prose: {
                '0-0': { final: 'Vera leaned into the rusted wheel until the gauge dropped.' }
            }
        };

        const callAI: CallAiFn = vi.fn(async (_p, _sys, _j, logName) => {
            if (logName === 'Directive Scoper') {
                return `<response>
                  <scope_kind>local</scope_kind>
                  <needs_prose>true</needs_prose>
                  <target_scenes>
                    <scene><sequence_idx>0</sequence_idx><scene_idx>0</scene_idx><reason>Matches Scene 1.1</reason></scene>
                  </target_scenes>
                </response>`;
            }
            return `<response>
              <evaluation>Tighten the opening line in Scene 1.1.</evaluation>
              <scope_kind>local</scope_kind>
              <actions>
                <action>
                  <action_type>LINE_EDIT_PROSE</action_type>
                  <target_act_idx>0</target_act_idx>
                  <target_sequence_idx>0</target_sequence_idx>
                  <target_scene_idx>0</target_scene_idx>
                  <description>Replace rusted wheel phrasing</description>
                  <details>
                    <find_text>the rusted wheel</find_text>
                    <replace_text>the salt-seized wheel</replace_text>
                  </details>
                </action>
              </actions>
            </response>`;
        });

        const harness = makeDirectiveTestContext(story, callAI, {
            directiveInput: 'Make the wheel salt-seized.'
        });
        await runDirectivePlanner(harness.ctx);

        const plan = harness.getDirectivePlanSnapshot();
        expect(plan).not.toBeNull();
        expect(plan?.scope_kind).toBe('local');
        expect(plan?.actions).toHaveLength(1);
        expect(plan?.actions[0].action_type).toBe('LINE_EDIT_PROSE');
        expect(plan?.actions[0].details.find_text).toBe('the rusted wheel');
        expect(plan?.actions[0].details.replace_text).toBe('the salt-seized wheel');
        expect(harness.toasts.some((t) => t.variant === 'success')).toBe(true);
    });

    it('executeDirectivePlan records undo snapshot, applies edits, verifies, and updates plan results', async () => {
        const story: PipelineStory = {
            id: 's-exec',
            title: 'Old Title',
            sequences: [{ id: 1, number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: {
                '0': [
                    {
                        id: '1.1',
                        number: '1.1',
                        title: 'Harbor',
                        pov_character: 'Vera'
                    }
                ]
            },
            cast: [{ id: 'c1', name: 'Vera', role: 'Protagonist' }],
            prose: {
                '0-0': { final: 'Vera gripped the rusted wheel as cold spray soaked her coat.' }
            }
        };

        const callAI: CallAiFn = vi.fn(async (_p, _sys, _j, logName) => {
            if (logName === 'Directive Prose Reviewer') {
                return '<response><critique_analysis>Clean revision.</critique_analysis><issues></issues><status>PASS</status></response>';
            }
            return '{}';
        });

        const harness = makeDirectiveTestContext(story, callAI, { enableReview: true });
        const plan: DirectivePlan = {
            evaluation: 'Update title and edit line.',
            scope_kind: 'local',
            consistency_notes: '',
            actions: [
                {
                    action_type: 'MODIFY_STORY_METADATA',
                    target_act_idx: 0,
                    target_sequence_idx: 0,
                    target_scene_idx: 0,
                    target_character_id: null,
                    description: 'Retitle story',
                    details: { title: 'Salt Harbor' }
                },
                {
                    action_type: 'LINE_EDIT_PROSE',
                    target_act_idx: 0,
                    target_sequence_idx: 0,
                    target_scene_idx: 0,
                    target_character_id: null,
                    description: 'Update wheel phrasing',
                    details: {
                        find_text: 'the rusted wheel',
                        replace_text: 'the salt-seized wheel'
                    }
                }
            ]
        };
        harness.ctx.setDirectivePlan?.(plan);

        await executeDirectivePlan(harness.ctx, plan.actions);

        expect(harness.getUndoSnapshot()?.title).toBe('Old Title');
        expect(harness.getStorySnapshot().title).toBe('Salt Harbor');
        const updatedProse = (
            harness.getStorySnapshot().prose as Record<string, { final?: string }>
        )['0-0']?.final;
        expect(updatedProse).toContain('the salt-seized wheel');

        const updatedPlan = harness.getDirectivePlanSnapshot();
        expect(
            (updatedPlan?.actions[0].result as { status?: string } | undefined)?.status
        ).toBe('applied');
        expect(
            (
                updatedPlan?.actions[1].result as
                    | { status?: string; review?: { status?: string } }
                    | undefined
            )?.review?.status
        ).toBe('PASS');
    });

});
