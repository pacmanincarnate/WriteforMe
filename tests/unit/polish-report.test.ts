/**
 * The Polish page in words: what the last pass found and why, and the author's "Never change"
 * rules, which used to be stored without ever being applied.
 */
import { describe, expect, it, vi } from 'vitest';
import {
    addNovelIgnoreRule,
    buildPolishReport,
    getNovelIgnoreRules,
    isExemptFromEdits,
    plainEditorialText,
    polishOutcome,
    sceneNotes,
    type PolishHarness
} from '@/domain/editorial';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline';
import { runAutonomousEditorialHarness } from '@/pipeline/editorialHarness';

const tx = (id: string, sceneId: string, paragraph: number, status: string, more: object = {}) => ({
    transactionId: id,
    sceneId,
    startAnchor: `${sceneId}:p${paragraph}`,
    status,
    verbatimOriginal: `Text of ${id}.`,
    tickets: [{ dossierId: `d_${id}`, category: 'FORBIDDEN_SLOP_PHRASE', summary: 'Stock wording: “a testament to”' }],
    ...more
});

const HARNESS: PolishHarness = {
    editPlan: {
        waves: [
            { transactions: [tx('late', 'sc_0_1', 2, 'PENDING')] },
            {
                transactions: [
                    tx('third', 'sc_0_0', 12, 'ROLLED_BACK', {
                        gateResults: [
                            { gate: 'Gate 1: NSG & XML Schema Validator', passed: true },
                            { gate: 'Gate 4: Adversarial A/B Patch Arbiter', passed: false }
                        ]
                    }),
                    tx('first', 'sc_0_0', 2, 'COMMITTED', { beforeSpan: 'Old words.', afterSpan: 'New words.' }),
                    tx('stale', 'sc_0_0', 3, 'SKIPPED_STALE', { tickets: [{ category: 'VOICE_DRIFT' }] })
                ]
            }
        ]
    },
    tribunalResult: {
        tribunalCases: [
            {
                dossierId: 'd_first',
                verdict: 'APPROVED_FOR_COMPILATION',
                isArgued: true,
                prosecutorArgument: 'The FORBIDDEN_SLOP_PHRASE at sc_0_0:p2 is dead weight.',
                defenseArgument: '',
                judicialRationale: 'It can go.'
            },
            {
                dossierId: 'd_small',
                verdict: 'VETOED_LOW_PRIORITY',
                prosecutorArgument: 'Grounded evidence at sc_0_1:p1 confirms RHETORICAL_SLOP.',
                ticket: { category: 'RHETORICAL_SLOP', sceneId: 'sc_0_1', startAnchor: 'sc_0_1:p1', verbatimOriginal: 'Not this, but that.' }
            },
            {
                dossierId: 'd_turned_down',
                verdict: 'VETOED_FALSE_POSITIVE',
                isArgued: true,
                judicialRationale: 'The echo at sc_0_1:p3 is on purpose.',
                ticket: { category: 'RHETORICAL_SLOP', sceneId: 'sc_0_1', startAnchor: 'sc_0_1:p3' }
            }
        ]
    }
};

describe('polish report', () => {
    const report = buildPolishReport(HARNESS, ['sc_0_0', 'sc_0_1']);

    it('lists edits and suggestions in reading order, across the waves they were made in', () => {
        expect(report.findings.map((finding) => [finding.id, finding.state])).toEqual([
            ['first', 'edited'],
            ['late', 'suggested']
        ]);
        expect(polishOutcome(report.findings)).toBe('1 edit made, 1 weak passage');
        expect(polishOutcome([])).toBe('Nothing to edit');
        expect(polishOutcome([], report.left)).toBe('No edits made');
    });

    it('shows both texts only for an edit that stands', () => {
        const [first, late] = report.findings;
        expect([first.before, first.after]).toEqual(['Old words.', 'New words.']);
        expect([late.before, late.after]).toEqual(['Text of late.', '']);
    });

    it('says in words why a text was left, and offers another try only where one can help', () => {
        expect(report.left.map((item) => [item.id, item.problem, item.why, item.canTry])).toEqual([
            // Stored before the summaries were written: the kind of problem names it.
            ['stale', 'Characters out of voice', 'The scene has changed since it was read.', false],
            ['third', 'Stock wording: “a testament to”', 'The edits were no better than your text.', true],
            ['d_small', 'Repeated sentence patterns', 'Too small to risk an edit.', false],
            ['d_turned_down', 'Repeated sentence patterns', 'The echo at paragraph 3 is on purpose.', false]
        ]);
    });

    it("gives the model's arguments without codes, and never the filled-in ones", () => {
        expect(report.findings[0].reasons).toEqual([
            { label: 'For', text: 'The forbidden slop phrase at paragraph 2 is dead weight.' },
            { label: 'Decision', text: 'It can go.' }
        ]);
        expect(plainEditorialText('<b>See</b> sc_1_2 and POV_HEAD_HOP')).toBe('See scene 2.3 and pov head hop');
    });

    it('names a problem once when the general and the exact name meet in one edit', () => {
        const both = tx('both', 'sc_0_0', 1, 'PENDING', {
            tickets: [{ summary: 'Stock scene ending' }, { summary: 'Stock scene ending: “nothing would ever be the same”' }]
        });
        const [finding] = buildPolishReport({ editPlan: { waves: [{ transactions: [both] }] } }, ['sc_0_0']).findings;
        expect(finding.problem).toBe('Stock scene ending: “nothing would ever be the same”');
    });

    it('is empty for a story that was never polished', () => {
        expect(buildPolishReport(undefined, [])).toEqual({ findings: [], left: [] });
    });

    it('mentions only what stands out in a scene', () => {
        expect(sceneNotes({ sentenceLengthCV: 0.5, filterWordDensityPer1k: 1, lexicalEchoes: [] })).toEqual([]);
        expect(sceneNotes({ sentenceLengthCV: 0.1, hardSlopViolations: [1], closerViolations: [1], lexicalEchoes: [1] })).toEqual([
            '2 stock phrases',
            '1 repeated word',
            'sentences all the same length'
        ]);
    });
});

describe('"Never change" rules', () => {
    const story = (): PipelineStory =>
        ({
            id: 'polish_rules',
            writing_mode: 'novel',
            cast: [{ id: 'c_elena', name: 'Elena Vance' }],
            acts: [{ number: 1, title: 'Low Tide' }],
            sequences: [{ number: 1, parent_act: 1, title: 'Pier' }],
            scenes: { '0': [{ number: '1.1', title: 'Lantern', pov_character: 'Elena Vance' }] },
            prose: {
                '0-0': {
                    final: "Elena crossed the damp cobblestones toward the harbor lantern.\n\nThe bell tolled, a testament to the town's patience.\n\nMarcus kept his hands in his coat and watched the water."
                }
            }
        }) as PipelineStory;

    async function polished(rule?: { rule_type: string; pattern: string }): Promise<string> {
        let current = rule ? (addNovelIgnoreRule(story() as Parameters<typeof addNovelIgnoreRule>[0], rule) as PipelineStory) : story();
        const ctx = {
            getStory: () => current,
            setStory: (update: PipelineStory | ((prev: PipelineStory) => PipelineStory)) => {
                current = typeof update === 'function' ? update(current) : update;
                return current;
            },
            showToast: vi.fn(),
            setLoading: vi.fn(),
            setLoadingStep: vi.fn(),
            getBannedPhrases: () => [],
            getSlopConfig: () => DEFAULT_SLOP_CONFIG,
            callAI: vi.fn()
        } as unknown as PipelineRuntimeContext;
        await runAutonomousEditorialHarness(ctx, { useLLM: false, scopeSceneId: 'ALL' });
        return String((current.prose as Record<string, { final?: string }>)['0-0'].final);
    }

    it('keeps an allowed phrase, an exempt scene and an ignored kind of problem', async () => {
        const [edited, phrase, scene, kind] = await Promise.all([
            polished(),
            polished({ rule_type: 'ALLOW_PHRASE', pattern: 'a testament to' }),
            polished({ rule_type: 'EXEMPT_SCENE', pattern: 'sc_0_0' }),
            polished({ rule_type: 'IGNORE_DEFECT_CLASS', pattern: 'FORBIDDEN_SLOP_PHRASE' })
        ]);
        expect(edited).not.toContain('a testament to');
        expect(phrase).toContain('a testament to');
        expect(scene).toBe(String((story().prose as Record<string, { final: string }>)['0-0'].final));
        expect(kind).toContain('a testament to');
    });

    it('takes a suggestion off the list as soon as a rule covers it', () => {
        const rules = [{ rule_type: 'EXEMPT_SCENE', pattern: 'sc_0_1' }];
        const ticket = { category: 'FORBIDDEN_SLOP_PHRASE', sceneId: 'sc_0_1' };
        const plan = { waves: [{ transactions: [tx('late', 'sc_0_1', 2, 'PENDING', { tickets: [ticket] })] }] };
        expect(buildPolishReport({ editPlan: plan }, []).findings).toHaveLength(1);
        const ruled = buildPolishReport({ editPlan: plan, constitution: { intentionalOverrides: rules } }, []);
        expect(ruled.findings).toEqual([]);
        expect(ruled.left[0]).toMatchObject({ id: 'late', why: 'You asked to leave this as it is.', canTry: false });
    });

    it('still honours rules stored before there was a page for them', () => {
        const problem = { category: 'VOICE_DRIFT', sceneId: 'sc_0_0', startAnchor: 'sc_0_0:p1' };
        expect(isExemptFromEdits(problem, [{ scope: 'GLOBAL', rule_type: 'VOICE_DRIFT' }])).toBe(true);
        expect(isExemptFromEdits(problem, [{ scope: 'sc_0_1', rule_type: 'ALL' }])).toBe(false);
        expect(isExemptFromEdits(problem, [{ rule_type: '', pattern: '' }])).toBe(false);
        expect(getNovelIgnoreRules({ editorial_harness: { novelignore: [{ rule_type: 'ALL' }] } })).toHaveLength(1);
    });
});
