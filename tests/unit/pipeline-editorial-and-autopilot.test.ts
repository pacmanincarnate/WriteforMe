import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    handleAutopilot,
    revertAllHarnessTransactions,
    revertHarnessTransaction,
    runContinuousAutopilotStep,
    type CallAiFn,
    type PipelineStory
} from '@/pipeline';
import { storyStore } from '@/services/storage';
import { useSettingsStore } from '@/stores';
import { makeDirectiveTestContext } from './helpers/pipelineDirectiveFixtures';

describe('pipeline editorial harness & autopilot orchestrators (Phase 6D)', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
    });

    it('revertHarnessTransaction and revertAllHarnessTransactions take the edit out and leave the rest of the scene', async () => {
        const storyWithHarness: PipelineStory = {
            id: 's-revert',
            sequences: [{ id: 1, number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: {
                '0': [{ id: '1.1', number: '1.1', title: 'Dock' }]
            },
            prose: {
                '0-0': { final: 'Patched sentence A. Patched sentence B.' }
            },
            editorial_harness: {
                editPlan: {
                    waves: [
                        {
                            waveId: 3,
                            waveKey: 'WAVE_3_MICRO',
                            name: 'MICRO',
                            specialistAgent: 'MicroLineStylistAgent',
                            transactions: [
                                {
                                    transactionId: 'tx_1',
                                    wave: 'WAVE_3_MICRO',
                                    sceneId: 'seq1_sc1',
                                    proseKey: '0-0',
                                    displayCoord: '1.1',
                                    startAnchor: 'seq1_sc1:p1',
                                    endAnchor: 'seq1_sc1:p1',
                                    verbatimOriginal: 'Original sentence A.',
                                    priorityScore: 50,
                                    tickets: [],
                                    combinedDirective: 'Polish sentence A.',
                                    combinedProblem: 'Weak verb.',
                                    status: 'COMMITTED',
                                    gateResults: null,
                                    patchedXml: null,
                                    patchedProseSpan: null,
                                    beforeSpan: 'Original sentence A.',
                                    afterSpan: 'Patched sentence A.',
                                    beforeProse: 'Original sentence A. Patched sentence B.'
                                }
                            ]
                        }
                    ],
                    allTransactions: []
                }
            }
        };

        const harness = makeDirectiveTestContext(storyWithHarness, vi.fn(async () => ''));
        await revertHarnessTransaction(harness.ctx, 'tx_1');

        const afterSingle = (
            harness.getStorySnapshot().prose as Record<string, { final?: string }>
        )['0-0']?.final;
        expect(afterSingle).toBe('Original sentence A. Patched sentence B.');

        const all = makeDirectiveTestContext(storyWithHarness, vi.fn(async () => ''));
        await revertAllHarnessTransactions(all.ctx);
        const afterAll = (all.getStorySnapshot().prose as Record<string, { final?: string }>)['0-0']?.final;
        expect(afterAll).toBe('Original sentence A. Patched sentence B.');
    });

    it('handleAutopilot confirms startup and runContinuousAutopilotStep routes story arc & completion', async () => {
        const storyMissingArc: PipelineStory = {
            id: 's-auto',
            title: 'Harbor Ghost',
            concept: 'A diver finds a sunken radio station.',
            status_quo: 'Calm harbor town.',
            cast: [{ id: 'c1', name: 'Nora', role: 'Protagonist' }]
        };

        const callAI: CallAiFn = vi.fn(async (_p, _sys, _j, logName) => {
            if (String(logName).includes('Story Arc')) {
                return `<response>
                  <core_thematic_argument>Isolation cannot outrun memory.</core_thematic_argument>
                  <starting_value_state>Disconnected</starting_value_state>
                  <ending_value_state>Reconciled</ending_value_state>
                  <threads><thread><id>T1</id><name>Radio Signal</name><description>Unknown broadcast</description></thread></threads>
                  <character_arcs></character_arcs>
                </response>`;
            }
            return '{}';
        });

        useSettingsStore.setState({ apiProvider: 'gemini', apiKey: 'test-key' });
        const harness = makeDirectiveTestContext(storyMissingArc, callAI);
        await handleAutopilot(harness.ctx);
        expect(harness.getConfirmCalled()).toBe(true);
        expect(harness.getAutopilotFlag()).toBe(true);

        vi.spyOn(globalThis, 'setTimeout').mockImplementation(((cb: () => void) => {
            cb();
            return 0 as unknown as ReturnType<typeof setTimeout>;
        }) as typeof setTimeout);

        const progressed = await runContinuousAutopilotStep(harness.ctx);
        expect(progressed).toBe(true);
        expect(harness.getStorySnapshot().core_thematic_argument).toBe(
            'Isolation cannot outrun memory.'
        );
    });
});
