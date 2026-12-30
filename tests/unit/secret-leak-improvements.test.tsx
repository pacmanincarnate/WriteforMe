/**
 * Regression tests grounded in the live "Uninvited Guests 12.21-5" log findings:
 * - applySurgicalEditsWithRetry must NOT retry 'edit makes no change' (which reverted fixes)
 * - secretScrub catches multi-clause core secrets without flagging trailing prop lists
 * - secretLeak reads cover_story.public_belief, sends planned clues/POV, respects series holding,
 *   drops clue_or_prop & blind-rejected false positives, keeps partial paragraph fixes, and rechecks
 * - sanitizeActiveCast scrubs summary, core_desire, core_flaw; Character Lines filters leaked lines
 * - SecretLeakBanner renders and executes Keep as intended / Reveal it in this sequence / Rewrite passage
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scrubSecretFromText, textTellsSecret } from '@/domain/continuity';
import {
    activeSecretLeaks,
    withSceneProseEdited,
    withSecretLeakDismissed,
    withSecretRevealMovedToSequence
} from '@/domain/story';
import { applySurgicalEditsWithRetry } from '@/pipeline/surgicalPatch';
import { sanitizeActiveCast } from '@/pipeline/proseCastSanitization';
import { gatherCharacterLines } from '@/pipeline/characterLinesPipeline';
import { checkSceneForSecretLeaks, unrevealedSecretsAt } from '@/pipeline/secretLeak';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline';
import { DEFAULT_FEATURE_OPTIONS, useFeatureOptionsStore } from '@/stores';
import type { Story } from '@/types';
import { SecretLeakBanner } from '@/views/writer/SecretLeakBanner';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
    useFeatureOptionsStore.setState({ options: { ...DEFAULT_FEATURE_OPTIONS } });
    vi.restoreAllMocks();
});

describe('surgicalPatch retry regression (Scene 2.4 bug)', () => {
    it('keeps a valid edit and never retries a no-op duplicate edit', async () => {
        const original = 'Greta reaches past him and wipes the shelf where it sat, then shuts the door.';
        const blocks = `<edits>
  <edit>
    <type>search_replace</type>
    <search>Greta reaches past him and wipes the shelf where it sat, then shuts the door.</search>
    <replace>Greta reaches past him and wipes the shelf where it sat, then shuts the door.</replace>
  </edit>
</edits>
<edits>
  <edit>
    <type>search_replace</type>
    <search>wipes the shelf where it sat</search>
    <replace>wipes a smudge she did not cause</replace>
  </edit>
</edits>`;
        const callAI = vi.fn(async () => {
            throw new Error('retry should never be called for edit makes no change');
        });
        const report = await applySurgicalEditsWithRetry(
            { callAI } as unknown as PipelineRuntimeContext,
            { originalText: original, blocksText: blocks, systemPrompt: 'sys', logName: 'Test', modelSize: 'review' }
        );
        expect(callAI).not.toHaveBeenCalled();
        expect(report.applied).toHaveLength(1);
        expect(report.failed).toEqual([
            expect.objectContaining({ reason: 'edit makes no change' })
        ]);
        expect(report.text).toContain('wipes a smudge she did not cause');
    });
});

describe('clause-aware secretScrub (Scene 2.2 & 2.5 findings)', () => {
    const snehaTruth =
        'Sneha keeps a private phone note titled "Dad" with forty-plus entries of pure observation and no feelings — the recliner, the coat in the mudroom since March, the pillow that moved twice, the second beer she never opened, "they stare at you, Dad." She has been reading her father instead of asking him for five years.';

    it('scrubs the core secret in Sneha-style interview prose while leaving the March coat prop untouched', () => {
        const interview =
            `She laughs softly. "I have a note on my phone called 'Dad' and it's forty-something entries long and it's all observations, no feelings." She bounces a heel.`;
        const out = scrubSecretFromText(interview, { truth: snehaTruth }, { placeholder: '[Private]', ignoreWords: ['Sneha'] });
        expect(out).not.toContain('forty-something');
        expect(out).toContain('She laughs softly.');
        expect(out).toContain('She bounces a heel.');
        expect(textTellsSecret(interview, snehaTruth, ['Sneha'])).toBe(true);
        expect(textTellsSecret('One March coat hanging there like a man waiting since March.', snehaTruth, ['Sneha'])).toBe(false);
    });

    it('scrubs summary, core_desire, and core_flaw and filters leaked Character Lines', async () => {
        useFeatureOptionsStore.setState({ options: { ...DEFAULT_FEATURE_OPTIONS, characterLines: 'all' } });
        const unrevealed = unrevealedSecretsAt({ secret_vault: [{ id: 'sec_2', status: 'hidden', truth: snehaTruth, reveal_anchor: { sequence_number: 6 } }] }, 2);
        const sanitized = sanitizeActiveCast(
            [
                {
                    id: 'c1',
                    name: 'Sneha',
                    summary: `Keeps a private phone note titled "Dad" with forty-plus entries of observation and no feelings.`,
                    core_desire: 'Wants to keep her phone note with forty-plus entries of pure observation hidden.',
                    core_flaw: 'Prefers observation notes on her phone with no feelings over asking directly.',
                    details: { deep_profile: 'Normal college sophomore.' }
                }
            ],
            unrevealed
        );
        expect(sanitized[0].summary).toBe('[Private Personal Motivation]');
        expect(sanitized[0].core_desire).toBe('[Private Personal Motivation]');

        const callAI = vi.fn(async (_p: string, _s: string, _j?: boolean, label?: string) =>
            String(label).includes('Sneha')
                ? `<wants>Test him.</wants>
<line>I have a note on my phone called Dad with forty-one entries of observation and no feelings.</line>
<line>You left the porch light on again.</line>`
                : `<wants>Stay quiet.</wants><line>Soup is warm.</line>`
        );
        const block = await gatherCharacterLines(
            { callAI, setLoadingStep: vi.fn() } as unknown as PipelineRuntimeContext,
            {
                story: { secret_vault: [{ status: 'hidden', truth: snehaTruth, reveal_anchor: { sequence_number: 6 } }] },
                scene: { pov_character: 'Darren' },
                seq: 1,
                s: 4,
                scenesInSequence: 6,
                sequenceNumber: 2,
                activeCast: [
                    { id: 'c0', name: 'Darren', details: { deep_profile: 'Tired foreman.' } },
                    { id: 'c1', name: 'Sneha', details: { deep_profile: 'Home from college.' } }
                ]
            }
        );
        expect(block).not.toContain('forty-one entries');
        expect(block).toContain('You left the porch light on again.');
    });
});

describe('secretLeak judge context, blind verification, and partial paragraph repair', () => {
    const p1 = 'The hall stayed quiet while rain ticked against the glass and the kettle hummed low in the kitchen, filling the house with ordinary warmth and steam.';
    const p2 = 'One March coat hung in the mudroom waiting beside the boots while Darren stared out at the empty driveway and set the porcelain cup beside the sink.';
    const p3 = 'Sneha whispered, "My thumb is on the secret note with forty-one entries about you." Darren stood frozen by the counter with his hand on the brass handle.';
    const p4 = 'Darlene waited behind the curtains across Foundry Street while the porch light burned bright over the cold steps and wet gravel outside the house.';
    const prose = [p1, p2, p3, p4].join('\n\n');

    const story: PipelineStory = {
        series: { book_number: 1 },
        secret_vault: [
            {
                id: 'sec_2',
                title: 'The Observation Log',
                status: 'hidden',
                truth: 'Sneha keeps a private phone note titled "Dad" with forty-plus entries.',
                cover_story: { public_belief: 'Sneha only keeps coursework notes on her phone.' },
                known_by_characters: ['Sneha'],
                reveal_anchor: { sequence_number: 6 },
                clue_schedule: [
                    { sequence_number: 2, behavioral_directive: 'She glances at her screen', benign_reason: 'Checking flight times' }
                ]
            },
            {
                id: 'sec_later',
                title: 'Next Book Secret',
                status: 'hidden',
                scope: 'series',
                reveal_book: 2,
                truth: 'Darren owes the city council twenty thousand dollars in unpaid back taxes.',
                reveal_anchor: { sequence_number: 1 }
            }
        ]
    };

    it('includes series secrets held for later books even if sequence_number <= current', () => {
        const active = unrevealedSecretsAt(story, 2);
        expect(active.map((s) => s.id)).toEqual(expect.arrayContaining(['sec_2', 'sec_later']));
    });

    it('passes cover_story.public_belief, planned_clues, and scene_pov; drops clue_or_prop & blind NONE hits', async () => {
        const callAI = vi.fn(async (prompt: string, _sys: string, _j?: boolean, label?: string) => {
            const lbl = String(label);
            if (lbl.endsWith(': Verify')) {
                return prompt.includes('March coat')
                    ? 'NONE'
                    : 'Confirms Sneha keeps a secret forty-one entry note about Darren.';
            }
            if (lbl.endsWith(': Recheck')) return 'NONE';
            if (lbl.endsWith(': Fix')) {
                expect(prompt).toContain('coursework notes');
                return `<passage n="1">Sneha whispered, "My thumb is on this screen." Darren stood frozen by the counter with his hand on the brass handle.</passage>`;
            }
            expect(prompt).toContain('<cover_story>Sneha only keeps coursework notes on her phone.</cover_story>');
            expect(prompt).toContain('<planned_clues>');
            expect(prompt).toContain('Checking flight times');
            expect(prompt).toContain('<scene_pov>');
            return `<leaks>
<leak><secret_id>sec_2</secret_id><severity>clue_or_prop</severity><quote>Darlene waited behind the curtains</quote><why>Prop.</why></leak>
<leak><secret_id>sec_2</secret_id><severity>spoiler</severity><quote>One March coat hung in the mudroom</quote><why>Prop in truth.</why></leak>
<leak><secret_id>sec_2</secret_id><severity>spoiler</severity><quote>My thumb is on the secret note with forty-one entries about you.</quote><why>States exact count.</why></leak>
</leaks>`;
        });

        const result = await checkSceneForSecretLeaks(
            { callAI } as unknown as PipelineRuntimeContext,
            { story, sequenceNumber: 2, prose, scene: { pov_character: 'Sneha' } }
        );
        expect(result.droppedHints).toBe(2);
        expect(result.leaks).toHaveLength(1);
        expect(result.fixed).toBe(true);
        expect(result.fixedCount).toBe(1);
        expect(result.prose).toContain('One March coat hung in the mudroom');
        expect(result.prose).not.toContain('forty-one entries');
    });

    it('keeps partial paragraph fixes when one paragraph repairs and another fails', async () => {
        const twoLeaksProse = [
            p1,
            'First secret confession: she keeps a secret phone note with forty-one entries hidden in her bag beside the brass kettle near the door.',
            'Second secret confession: Darren owes the city council twenty thousand dollars in unpaid back taxes hidden under the counter drawer.'
        ].join('\n\n');
        const callAI = vi.fn(async (_p: string, _s: string, _j?: boolean, label?: string) => {
            const lbl = String(label);
            if (lbl.endsWith(': Verify')) return 'Confirms a hidden secret fact.';
            if (lbl.endsWith(': Recheck')) return 'NONE';
            if (lbl.endsWith(': Fix Retry')) return '<passage n="1">UNCHANGED</passage>';
            if (lbl.endsWith(': Fix')) {
                return `<passage n="1">She tucked her phone into her bag beside the brass kettle near the door.</passage>
<passage n="2">UNCHANGED</passage>`;
            }
            return `<leaks>
<leak><secret_id>sec_2</secret_id><severity>spoiler</severity><quote>she keeps a secret phone note with forty-one entries</quote><why>Note.</why></leak>
<leak><secret_id>sec_later</secret_id><severity>spoiler</severity><quote>Darren owes the city council twenty thousand dollars</quote><why>Debt.</why></leak>
</leaks>`;
        });
        const result = await checkSceneForSecretLeaks(
            { callAI } as unknown as PipelineRuntimeContext,
            { story, sequenceNumber: 2, prose: twoLeaksProse }
        );
        expect(result.fixedCount).toBe(1);
        expect(result.fixed).toBe(false);
        expect(result.remainingLeaks).toHaveLength(1);
        expect(result.remainingLeaks[0].secretId).toBe('sec_later');
        expect(result.prose).not.toContain('forty-one entries');
        expect(result.prose).toContain('twenty thousand dollars');
    });
});

describe('secretLeakRecords and SecretLeakBanner', () => {
    it('dismisses leaks, moves reveal sequence, and clears leaks when prose is edited', () => {
        const base = {
            secret_vault: [{ id: 'sec_2', title: 'Log', reveal_anchor: { sequence_number: 6 } }],
            prose: {
                '1-4': {
                    final: 'Original prose.',
                    secret_leaks: [{ secretId: 'sec_2', secretTitle: 'Log', quote: 'forty-one entries', why: 'Too early.' }]
                }
            }
        };
        expect(activeSecretLeaks(base.prose['1-4'])).toHaveLength(1);
        const dismissed = withSecretLeakDismissed(base, '1-4', 'forty-one entries');
        expect(activeSecretLeaks(dismissed.prose['1-4'])).toHaveLength(0);

        const moved = withSecretRevealMovedToSequence(base, 'sec_2', 2, '1-4');
        expect(moved.secret_vault[0].reveal_anchor.sequence_number).toBe(2);
        expect(activeSecretLeaks(moved.prose['1-4'])).toHaveLength(0);

        const edited = withSceneProseEdited(base, '1-4', 'Updated prose.');
        expect((edited.prose['1-4'] as Record<string, unknown>).secret_leaks).toBeUndefined();
    });

    it('renders actions and handles Keep as intended / Reveal it in this sequence / Rewrite passage', async () => {
        let state = {
            id: 's1',
            secret_vault: [{ id: 'sec_2', title: 'Log', cover_story: { public_belief: 'Coursework only.' }, reveal_anchor: { sequence_number: 6 } }],
            prose: {
                '1-4': {
                    final: 'She glanced down at forty-one entries on her screen.',
                    secret_leaks: [{ secretId: 'sec_2', secretTitle: 'Log', quote: 'forty-one entries', why: 'Exposes count.' }]
                }
            }
        } as unknown as Story;
        const storyRef = { current: state };
        const setStory = vi.fn((updater: React.SetStateAction<Story>) => {
            state = typeof updater === 'function' ? updater(state) : updater;
        });
        const onSaveProse = vi.fn();
        const showToast = vi.fn();
        const handleRewritePassage = vi.fn(async () => ({
            ok: true as const,
            text: 'She glanced down at her screen.',
            start: 19,
            end: 36,
            original: 'forty-one entries',
            rewrite: ''
        }));

        const container = document.createElement('div');
        document.body.appendChild(container);
        const root: Root = createRoot(container);
        act(() => {
            root.render(
                <SecretLeakBanner
                    story={state}
                    proseEntry={state.prose!['1-4'] as Record<string, unknown>}
                    proseText={String((state.prose!['1-4'] as Record<string, unknown>).final)}
                    writerBeatKey="1-4"
                    selectedSequence={1}
                    selectedScene={4}
                    storyRef={storyRef}
                    setStory={setStory}
                    handleRewritePassage={handleRewritePassage}
                    onSaveProse={onSaveProse}
                    showToast={showToast}
                />
            );
        });
        expect(container.textContent).toContain('This may give a secret away too early');
        expect(container.textContent).toContain('forty-one entries');

        const buttons = Array.from(container.querySelectorAll('button'));
        await act(async () => {
            buttons.find((b) => b.textContent?.includes('Rewrite passage'))?.click();
        });
        expect(handleRewritePassage).toHaveBeenCalledWith(
            expect.objectContaining({
                seqIdx: 1,
                sceneIdx: 4,
                instruction: expect.stringContaining('Coursework only.')
            })
        );
        expect(onSaveProse).toHaveBeenCalledWith('She glanced down at her screen.');

        act(() => {
            buttons.find((b) => b.textContent?.includes('Reveal it in this sequence'))?.click();
        });
        expect((state.secret_vault![0] as { reveal_anchor: { sequence_number: number } }).reveal_anchor.sequence_number).toBe(2);

        act(() => root.unmount());
        container.remove();
    });
});
