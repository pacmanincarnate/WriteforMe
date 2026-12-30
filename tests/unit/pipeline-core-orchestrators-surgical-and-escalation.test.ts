import { describe, expect, it, vi } from 'vitest';
import {
    applySurgicalEditsWithRetry,
    checkAndExecuteRSI,
    distillLore,
    repairBannedEntitiesWithAI,
    runAgentWithEscalation,
    runPostSceneMemoryUpdate,
    type PipelineStory
} from '@/pipeline';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import { buildConceptNameBankBlock } from '@/pipeline/nameBank';
import { DEFAULT_FEATURE_OPTIONS, useFeatureOptionsStore } from '@/stores';
import * as validation from '@/domain/validation';
import { makeTestContext } from './helpers/pipelineCoreContext';

// Wraps one validation helper in a spy (same behaviour) so a test can check what the pipeline passes to it.
vi.mock('@/domain/validation', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/domain/validation')>();
    return { ...actual, ensureActOutputCompleteness: vi.fn(actual.ensureActOutputCompleteness) };
});

describe('pipeline core orchestrators (Phase 6A)', () => {
    it('applySurgicalEditsWithRetry recovers missed needle on retry pass', async () => {
        const callAI = vi.fn(async () => {
            return `<edits><edit><original>The lantern flickered once.</original><rewritten>The lantern guttered in the draft.</rewritten></edit></edits>`;
        });
        const { ctx } = makeTestContext({ id: 's1' }, callAI);
        const badBlocks = `<edits><edit><original>Nonexistent line</original><rewritten>New line</rewritten></edit></edits>`;

        const report = await applySurgicalEditsWithRetry(ctx, {
            originalText: 'Mara stepped inside. The lantern flickered once. Rain lashed the glass.',
            blocksText: badBlocks,
            systemPrompt: 'sys',
            logName: 'Test Surgical',
            modelSize: 'review'
        });

        expect(callAI).toHaveBeenCalledTimes(1);
        expect(report.applied.length).toBe(1);
        expect(report.failed.length).toBe(0);
        expect(report.text).toContain('The lantern guttered in the draft.');
    });

    it('distillLore fast-path updates world_primer on short world bible', async () => {
        const callAI = vi.fn(async () => '# WORLD PRIMER\n\nClockwork guilds govern the delta.');
        const { ctx, getStorySnapshot } = makeTestContext({ id: 'story_lore' }, callAI);

        const result = await distillLore(ctx, 'The Clockwork Guilds govern every lock along the river delta.');

        expect(callAI).toHaveBeenCalledTimes(1);
        expect(result).toBe('# WORLD PRIMER\n\nClockwork guilds govern the delta.');
        expect(getStorySnapshot().world_primer).toBe('# WORLD PRIMER\n\nClockwork guilds govern the delta.');
    });

    it('repairBannedEntitiesWithAI parses valid XML replacements', async () => {
        const callAI = vi.fn(
            async () => '<replacements><replace old="Elena Vance" new="Hannah Mercer" /></replacements>'
        );
        const { ctx } = makeTestContext({ id: 'story_names', cast: [] }, callAI);

        const res = await repairBannedEntitiesWithAI(ctx, {
            violations: [
                {
                    name: 'Elena Vance',
                    categoryId: 'banned_names',
                    entityType: 'character',
                    severity: 'hard',
                    reason: 'Overused AI cliché name'
                }
            ],
            existingNames: ['Thomas Callahan'],
            storyContext: 'A quiet coastal town mystery.'
        });

        expect(res.renameMap['Elena Vance']).toBe('Hannah Mercer');
        expect(res.usedFallback).toBe(false);
    });

    it('repairBannedEntitiesWithAI offers bank names to the model and draws from the bank when it fails', async () => {
        const prompts: string[] = [];
        const callAI = vi.fn(async (prompt: string) => {
            prompts.push(prompt);
            return '<replacements><replace old="Elara Voss" new="Lyra Thorne" /></replacements>';
        });
        const { ctx } = makeTestContext({ id: 'story_bank', cast: [] }, callAI);

        const res = await repairBannedEntitiesWithAI(ctx, {
            violations: [
                { name: 'Elara Voss', categoryId: 'names_stock_full', entityType: 'character', severity: 'hard', reason: 'Stock name' }
            ],
            existingNames: ['Thomas Callahan'],
            storyContext: 'A Victorian London mystery.',
            story: { id: 'story_bank', concept: 'A Victorian London mystery.' }
        });

        expect(prompts[0]).toContain('<name_bank>');
        expect(res.usedFallback).toBe(true);
        const drawn = res.renameMap['Elara Voss'];
        expect(drawn.split(' ').length).toBeGreaterThanOrEqual(2);
        // Not one of the six fixed stand-ins: it came from the Victorian bank.
        expect(['Hannah Mercer', 'Thomas Callahan', 'Nadia Okafor', 'David Kowalski', 'Miriam Delgado', 'Samuel Lindqvist']).not.toContain(drawn);

        const again = await repairBannedEntitiesWithAI(ctx, {
            violations: [
                { name: 'Elara Voss', categoryId: 'names_stock_full', entityType: 'character', severity: 'hard', reason: 'Stock name' }
            ],
            existingNames: ['Thomas Callahan'],
            storyContext: 'A Victorian London mystery.',
            story: { id: 'story_bank', concept: 'A Victorian London mystery.' }
        });
        expect(again.renameMap['Elara Voss']).toBe(drawn);
    });

    it('buildConceptNameBankBlock follows the Real-Name Bank setting', async () => {
        const { ctx } = makeTestContext({ id: 'story_block', cast: [] }, vi.fn(async () => ''));
        const on = await buildConceptNameBankBlock(ctx, { story: { id: 'story_block' }, setting: 'A diner in Ohio' });
        expect(on).toMatch(/^<name_bank>[\s\S]*- Women: [\s\S]*- Men: [\s\S]*<\/name_bank>$/);

        const offCtx = { ...ctx, getSlopConfig: () => ({ ...DEFAULT_SLOP_CONFIG, enableNameBank: false }) };
        expect(await buildConceptNameBankBlock(offCtx, { story: { id: 'story_block' }, setting: 'A diner in Ohio' })).toBe('');
    });

    it('checkAndExecuteRSI surgically injects missing item and updates graph edges', async () => {
        const callAI = vi.fn(
            async () =>
                `<edits><edit><original>Nadia checked her coat pockets and stepped into the stairwell.</original><rewritten>Nadia checked her coat pockets, slipped the brass key inside, and stepped into the stairwell.</rewritten></edit></edits>`
        );
        const { ctx, getStorySnapshot } = makeTestContext(
            {
                id: 'story_rsi',
                sequences: [{ number: 1, title: 'Opening' }],
                scenes: {
                    '0': [{ title: 'Stairwell', characters_present: ['Nadia'] }]
                },
                prose: {
                    '0-0': {
                        final: 'Nadia checked her coat pockets and stepped into the stairwell. The bulb overhead buzzed.'
                    }
                },
                beats: {
                    '0-0': [{ description: 'Nadia enters the stairwell.' }]
                },
                continuity_ledger: []
            },
            callAI
        );

        const res = await checkAndExecuteRSI(
            ctx,
            'Nadia lacks [brass key] in Sequence 2',
            getStorySnapshot()
        );

        expect(res).not.toBeNull();
        expect(res?.item).toBe('brass key');
        const next = getStorySnapshot() as {
            prose: Record<string, { final: string }>;
            memory?: import('@/types').UnifiedStoryMemory;
        };
        expect(next.prose['0-0'].final).toContain('slipped the brass key inside');
        expect(next.memory?.version).toBe(1);
        expect(next.memory?.pinned_flags).toHaveLength(1);
        expect(next.memory?.pinned_flags[0].statement).toContain('Nadia picked up brass key');
        expect(
            Object.values(next.memory?.entities || {}).some(
                (e) => e.primitive === 'object' && e.canonical_name === 'brass key'
            )
        ).toBe(true);
    });

    it('runPostSceneMemoryUpdate merges JSON updates onto story state', async () => {
        const archivistJson = JSON.stringify({
            cast_updates: [
                {
                    name: 'Nadia Okafor',
                    append_story_events: 'Recovered the harbour ledger.'
                }
            ],
            character_state_updates: [
                {
                    name: 'Nadia Okafor',
                    physical_state: 'Dry coat, cold hands',
                    emotional_state: 'Alert',
                    unresolved_tension: 'Who tipped off the dockmaster?',
                    location: 'Eastgate Station'
                }
            ]
        });
        const callAI = vi.fn(async (_p: string, _s: string, _j?: boolean, label?: string) =>
            label === 'Archivist (1/2)' ? archivistJson : JSON.stringify({ continuity_handoff: [], emergent_canon: [] })
        );
        const initial: PipelineStory = {
            id: 'story_arch',
            cast: [{ id: 'C1', name: 'Nadia Okafor', role: 'Protagonist', details: {} }],
            lore: [],
            sequences: [{ number: 1, parent_act: 1, title: 'Arrival' }],
            scenes: {
                '0': [{ number: '1.1', title: 'Dockside', cast_names: ['Nadia Okafor'] }]
            },
            prose: {
                '0-0': { final: 'Nadia Okafor tucked the damp ledger under her arm.' }
            }
        };
        const { ctx } = makeTestContext(initial, callAI);

        const merged = await runPostSceneMemoryUpdate(ctx, initial, 0, 0);
        const charStates = merged.character_states as Record<
            string,
            { emotional_state: string; location: string }
        >;
        expect(charStates['Nadia Okafor'].emotional_state).toBe('Alert');
        expect(charStates['Nadia Okafor'].location).toBe('Eastgate Station');
    });

    it('runAgentWithEscalation does NOT inject stock boilerplate via ensureActOutputCompleteness for Act Agent', async () => {
        const spy = vi.mocked(validation.ensureActOutputCompleteness);
        spy.mockClear();
        const stop = new Error('stop after the first generation');
        let calls = 0;
        const callAI = vi.fn(async () => {
            calls++;
            if (calls > 1) throw stop;
            return '<acts><act><number>1</number><title>Low Tide</title></act></acts>';
        });
        const { ctx } = makeTestContext({ id: 'story_acts', writing_mode: 'novel', cast: [], lore: [] }, callAI);
        const context = {
            writing_mode: 'novel',
            slopConfig: { ...DEFAULT_SLOP_CONFIG, enableSlopAudit: false },
            cast: [],
            core_thematic_argument: 'Time sold is never bought back'
        };

        await runAgentWithEscalation(ctx, {
            tierName: 'Act Agent',
            generatorPromptFn: () => 'Plan the story acts.',
            systemPrompt: 'Act system prompt',
            parserFn: (raw) => ({ raw }),
            context
        }).catch(() => undefined);

        expect(spy).not.toHaveBeenCalled();
    }, 30000);

    it('runAgentWithEscalation retries review FAIL via surgical editor and passes on re-review', async () => {
        const proseV1 =
            'Mara crossed the bridge at dusk while rain hammered the iron railings.\n\n' +
            'The harbor bell tolled twice across the flat black water.';
        const proseEdit = `<edits><edit><original>The harbor bell tolled twice across the flat black water.</original><rewritten>The harbor bell tolled twice as Mara clutched the sealed dispatch to her ribs.</rewritten></edit></edits>`;

        let step = 0;
        const callAI = vi.fn(async (_prompt, _sys, _json, logName) => {
            step++;
            if (String(logName).startsWith('Writing Agent (Attempt 1')) {
                return `<prose_text>${proseV1}</prose_text>`;
            }
            if (String(logName).includes('Writing Agent Reviewer (Attempt 1/3)')) {
                return `<response><critique_analysis>Needs physical dispatch detail.</critique_analysis><issues><issue><severity>MAJOR</severity><category>CHOREOGRAPHY</category><description>Show the dispatch</description><location>harbor bell</location><fix_suggestion>Add dispatch action</fix_suggestion></issue></issues><status>FAIL</status><deviation_reasons><reason>Missing dispatch prop</reason></deviation_reasons></response>`;
            }
            if (String(logName).startsWith('Surgical Editor')) {
                return proseEdit;
            }
            if (String(logName).includes('Post-Surgical Pass 1/2')) {
                return `<response><critique_analysis>Cleanly fixed.</critique_analysis><issues></issues><status>PASS</status><deviation_reasons></deviation_reasons></response>`;
            }
            // Background lore extraction
            return '<extracted_lore>NONE</extracted_lore>';
        });

        const { ctx } = makeTestContext(
            {
                id: 'story_esc',
                writing_mode: 'novel',
                cast: [],
                lore: []
            },
            callAI
        );

        const res = await runAgentWithEscalation<{ prose: string }>(ctx, {
            tierName: 'Writing Agent',
            generatorPromptFn: () => 'Write the bridge crossing scene.',
            systemPrompt: 'Writer system prompt',
            reviewerSystemPrompt: 'Reviewer system prompt',
            reviewerPromptFn: (out) => `Review: ${out}`,
            parserFn: (raw) => {
                const m = raw.match(/<prose_text>([\s\S]*?)<\/prose_text>/i);
                return { prose: m ? m[1].trim() : raw };
            },
            context: {
                writing_mode: 'novel',
                slopConfig: { ...DEFAULT_SLOP_CONFIG, enableSlopAudit: false },
                cast: []
            }
        });

        expect(step).toBeGreaterThanOrEqual(4);
        expect(res.parsedData.prose).toContain('sealed dispatch to her ribs');
    });

    it('runAgentWithEscalation, with review set to Flag, logs a FAIL and accepts the draft with no editor call', async () => {
        const draft = 'Mara crossed the bridge at dusk while rain hammered the iron railings.';
        const callAI = vi.fn(async (_prompt, _sys, _json, logName) => {
            if (String(logName).startsWith('Writing Agent (Attempt 1')) return `<prose_text>${draft}</prose_text>`;
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Thin.</critique_analysis><issues></issues><status>FAIL</status><deviation_reasons><reason>Missing dispatch prop</reason></deviation_reasons></response>';
            }
            return '<extracted_lore>NONE</extracted_lore>';
        });
        const { ctx, toasts, validations } = makeTestContext({ id: 'story_flag', writing_mode: 'novel', cast: [], lore: [] }, callAI);
        useFeatureOptionsStore.setState({ options: { ...DEFAULT_FEATURE_OPTIONS, reviewFlagOnly: true } });
        try {
            const res = await runAgentWithEscalation<{ prose: string }>(ctx, {
                tierName: 'Writing Agent',
                generatorPromptFn: () => 'Write the bridge crossing scene.',
                systemPrompt: 'Writer system prompt',
                reviewerSystemPrompt: 'Reviewer system prompt',
                reviewerPromptFn: (out) => `Review: ${out}`,
                parserFn: (raw) => ({ prose: raw.match(/<prose_text>([\s\S]*?)<\/prose_text>/i)?.[1].trim() ?? raw }),
                context: { writing_mode: 'novel', slopConfig: { ...DEFAULT_SLOP_CONFIG, enableSlopAudit: false }, cast: [] }
            });
            expect(res.parsedData.prose).toBe(draft);
            const labels = callAI.mock.calls.map((call) => String(call[3]));
            expect(labels.filter((label) => label.startsWith('Writing Agent (Attempt'))).toHaveLength(1);
            expect(labels.some((label) => label.startsWith('Surgical Editor'))).toBe(false);
            expect(validations.some((v) => v.stageName.includes('Review Result') && !v.isPassed)).toBe(true);
            expect(toasts.map((t) => t.message)).toEqual(['Kept the scene as written. The check had a note']);
        } finally {
            useFeatureOptionsStore.setState({ options: DEFAULT_FEATURE_OPTIONS });
        }
    });

});
