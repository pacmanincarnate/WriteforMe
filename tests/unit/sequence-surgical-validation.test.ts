import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STORY_FORM } from '@/config';
import { applyStructuralEdits } from '@/domain/editing/surgicalEditApplier';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import { parseSequencesXML } from '@/domain/story';
import { normalizeSequenceOutputFormatting, validateStructuralOutput } from '@/domain/validation';
import type { CallAiFn, PipelineRuntimeContext, PipelineStory } from '@/pipeline';
import { runAgentWithEscalation } from '@/pipeline/escalation';
import { logStore, storyStore } from '@/services/storage';

function makeMinimalCtx(initialStory: PipelineStory, callAI: CallAiFn): PipelineRuntimeContext {
    let storyState = { ...initialStory };
    let feedbackLedger: Record<string, string[]> = {};
    return {
        getStory: () => storyState,
        setStory: (u) => {
            storyState = typeof u === 'function' ? u(storyState) : u;
            return storyState;
        },
        getActiveStoryId: () => String(storyState.id || 's_seq_surg'),
        updateStoryById: async (_id, u) => {
            storyState = typeof u === 'function' ? u(storyState) : { ...storyState, ...u };
            return storyState;
        },
        getModelSettings: () => ({ apiProvider: 'gemini' }),
        getEffectiveModelConfig: () => ({ provider: 'gemini', model: 'gemini-2.0-flash', isFallback: false }),
        getApiProvider: () => 'gemini',
        getEnableReview: () => true,
        getEnableNarrativeLenses: () => false,
        getSlopConfig: () => DEFAULT_SLOP_CONFIG,
        getBannedPhrases: () => [],
        getFeedbackLedger: () => feedbackLedger,
        setFeedbackLedger: (u) => {
            feedbackLedger = typeof u === 'function' ? u(feedbackLedger) : u;
        },
        setFailedReviewCritiques: vi.fn(),
        setInterventionState: vi.fn(),
        setLoading: vi.fn(),
        setLoadingStep: vi.fn(),
        setWorldPrimer: vi.fn(),
        setRagStatus: vi.fn(),
        getRagStatus: () => 'idle',
        setIsRebuildingRag: vi.fn(),
        getIsRebuildingRag: () => false,
        showToast: vi.fn(),
        logPipelineValidation: vi.fn(),
        logPipelineError: vi.fn(),
        getVectorStore: () => null,
        getGraphManager: () => null,
        getEmbeddingService: () => null,
        getRagIndexRevision: () => 0,
        bumpRagIndexRevision: () => 1,
        getLoreImportVersion: () => 0,
        retrieveContext: async () => [],
        callAI
    };
}

function makeRichSequenceXml(num: number, act: number, extra = ''): string {
    return `<sequence>
      <number>${num}</number>
      <parent_act>${act}</parent_act>
      <title>Sequence ${num}</title>
      <sequence_function>Function ${num}</sequence_function>
      <dramatic_question>Can Mara secure the manifest in Sequence ${num}?</dramatic_question>
      <sequence_objective>Slip past the harbor patrol.</sequence_objective>
      <starting_state>Mara waits at the canal gate.</starting_state>
      <canonical_locations><location>Outer Breakwater</location></canonical_locations>
      <description>Mara tests a quiet approach along the canal wall, only to discover the guild doubled its watch. She improvises a distraction that buys time at the cost of exposing her informant.${extra}</description>
      <thread_storylines>
        <thread_storyline>
          <thread_id>T1</thread_id>
          <storyline_advancement>Manifest search narrows to Berth 4.</storyline_advancement>
          <weaving_interaction>Alerts Dov along T2, closing safe docks.</weaving_interaction>
        </thread_storyline>
      </thread_storylines>
      <opposition_move>Dov seals the eastern chain gate off-stage.</opposition_move>
      <setups_and_payoffs>
        <plant><target_id>sec_1</target_id><detail>Fresh paint on Buoy Seven.</detail><benign_cover>Routine harbor upkeep.</benign_cover></plant>
      </setups_and_payoffs>
      <relationship_shifts>
        <shift><source_id>Mara</source_id><target_id>Dov</target_id><target_dynamic>Wary pursuit</target_dynamic><catalyst>Lantern signal</catalyst></shift>
      </relationship_shifts>
      <characters_in_focus><character>Mara</character></characters_in_focus>
      <four_corner_movement>Challenger pressure tests Mara's solitary control.</four_corner_movement>
      <sequence_climax>Mara escapes with the torn tally sheet.</sequence_climax>
      <ending_hook>Alarm bells ring across the canal as Mara ducks into the drydock.</ending_hook>
      <next_sequence_boundary_guard>Reserve the drydock confrontation for the next sequence.</next_sequence_boundary_guard>
    </sequence>`;
}

describe('Sequence parsing, non-fabricating formatting, secret-leak gate & surgical repair', () => {
    const threads = [{ id: 'T1', name: 'Vault Break' }];

    beforeEach(() => {
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
        vi.spyOn(logStore, 'saveLogs').mockResolvedValue(undefined);
    });

    it('parses new bridge fields and auto-derives threads_advanced from thread_storylines', () => {
        const xml = `<response><sequences>${makeRichSequenceXml(1, 1)}</sequences></response>`;
        const parsed = parseSequencesXML(xml, DEFAULT_STORY_FORM, { from: 1, to: 1 });
        expect(parsed).toHaveLength(1);
        expect(parsed[0].canonical_locations).toEqual(['Outer Breakwater']);
        expect(parsed[0].opposition_move).toContain('eastern chain gate');
        expect(parsed[0].setups_and_payoffs[0]).toMatchObject({
            kind: 'plant',
            target_id: 'sec_1',
            benign_cover: 'Routine harbor upkeep.'
        });
        expect(parsed[0].relationship_shifts[0]).toMatchObject({
            from: 'Mara',
            to: 'Dov',
            target_dynamic: 'Wary pursuit'
        });
        expect(parsed[0].threads_advanced).toEqual(['T1']);
    });

    it('heals unclosed tags via normalizeSequenceOutputFormatting without fabricating missing sequences', () => {
        const truncated = `<response><sequences>${makeRichSequenceXml(1, 1)}<sequence><number>2</number><parent_act>1</parent_act><description>Cut off mid-sentence`;
        const report = normalizeSequenceOutputFormatting(truncated);
        expect(report.repaired).toBe(true);
        expect(report.rawOutput).toContain('</description>');
        expect(report.rawOutput).toContain('</sequence>');
        expect(report.rawOutput).not.toContain('<number>3</number>');

        const parsed = parseSequencesXML(report.rawOutput, DEFAULT_STORY_FORM, { from: 1, to: 2 });
        const check = validateStructuralOutput('Sequence Agent', { sequences: parsed }, {
            form: DEFAULT_STORY_FORM,
            sequence_batch: { from: 1, to: 2 },
            threads,
            enforceRichSequenceSchema: true
        });
        expect(check.valid).toBe(false);
        expect(check.errors.some((e) => e.includes('Sequence 2'))).toBe(true);
    });

    it('catches exact and reworded pre-reveal secret leaks while exempting locked sequence stubs', () => {
        const xml = `<response><sequences>
          <sequence><number>1</number><parent_act>1</parent_act><title>Locked Intro</title></sequence>
          ${makeRichSequenceXml(2, 1, ' Hidden bullion was stashed inside Buoy Seven by Dov.')}
        </sequences></response>`;
        const parsed = parseSequencesXML(xml, DEFAULT_STORY_FORM, { from: 1, to: 2 });
        const check = validateStructuralOutput('Sequence Agent', { sequences: parsed }, {
            form: DEFAULT_STORY_FORM,
            sequence_batch: { from: 1, to: 2 },
            threads,
            enforceRichSequenceSchema: true,
            locked_sequence_numbers: [1],
            cast: [{ name: 'Dov' }, { name: 'Mara' }],
            secret_vault: [
                {
                    id: 'sec_1',
                    title: 'Buoy Gold',
                    truth: 'Dov stashed the bullion inside Buoy Seven',
                    status: 'hidden',
                    reveal_anchor: { act_number: 2, sequence_number: 4 }
                }
            ]
        });
        expect(check.valid).toBe(false);
        expect(check.errors.some((e) => e.includes('Sequence 2') && e.includes('Buoy Gold'))).toBe(true);
        expect(check.errors.some((e) => e.includes('Sequence 1'))).toBe(false);
    });

    it('routes a leaky Sequence 2 through Surgical Editor with story_context without regenerating Sequence 1', async () => {
        const badDraft = `<response><sequences>${makeRichSequenceXml(1, 1)}${makeRichSequenceXml(2, 1, ' SECRET_GOLD_LEAK_CANARY.')}</sequences></response>`;
        const fixedSeq2 = makeRichSequenceXml(2, 1, ' Repaired without leaks.');
        let surgicalPromptSeen = '';

        const callAI: CallAiFn = vi.fn(async (prompt, _sys, _json, logName) => {
            const label = String(logName);
            if (label.startsWith('Sequence Agent (Attempt 1')) return badDraft;
            if (label.startsWith('Surgical Editor (Sequence Agent)')) {
                surgicalPromptSeen = prompt;
                return `<edits><structural_edit><action>replace</action><target_tag>sequence</target_tag><target_identifier_tag>number</target_identifier_tag><target_identifier_value>2</target_identifier_value><new_content>${fixedSeq2}</new_content></structural_edit></edits>`;
            }
            if (label.includes('Reviewer')) {
                return '<response><critique_analysis>Clean repair.</critique_analysis><status>PASS</status></response>';
            }
            return '';
        });

        const patchCheck = applyStructuralEdits(badDraft, `<edits><structural_edit><action>replace</action><target_tag>sequence</target_tag><target_identifier_tag>number</target_identifier_tag><target_identifier_value>2</target_identifier_value><new_content>${fixedSeq2}</new_content></structural_edit></edits>`);
        expect(patchCheck.failed).toHaveLength(0);

        const ctx = makeMinimalCtx({ id: 's_seq_surg', threads }, callAI);
        const result = await runAgentWithEscalation(ctx, {
            tierName: 'Sequence Agent',
            context: {
                form: DEFAULT_STORY_FORM,
                sequence_batch: { from: 1, to: 2 },
                threads,
                enforceRichSequenceSchema: true,
                secret_vault: [
                    {
                        id: 'sec_1',
                        title: 'Buoy Gold',
                        truth: 'SECRET_GOLD_LEAK_CANARY',
                        status: 'hidden',
                        reveal_anchor: { act_number: 2, sequence_number: 4 }
                    }
                ]
            },
            generatorPromptFn: () => 'SEQ_GEN_PROMPT',
            systemPrompt: 'SEQ_SYS',
            reviewerSystemPrompt: 'SEQ_REV_SYS',
            reviewerPromptFn: (g) => `REV:${g}`,
            surgicalContextFn: () => 'SHARED_SEQ_CONTEXT_FOR_SURGICAL',
            parserFn: (t) => ({ sequences: parseSequencesXML(t, DEFAULT_STORY_FORM, { from: 1, to: 2 }) })
        });

        expect(surgicalPromptSeen.startsWith('SHARED_SEQ_CONTEXT_FOR_SURGICAL')).toBe(true);
        expect(surgicalPromptSeen).toContain('SHARED_SEQ_CONTEXT_FOR_SURGICAL');
        expect(result.parsedData.sequences).toHaveLength(2);
        expect(result.parsedData.sequences[1].description).toContain('Repaired without leaks.');
        expect(
            vi.mocked(callAI).mock.calls.filter((c) => String(c[3]).startsWith('Sequence Agent (Attempt'))
        ).toHaveLength(1);
    });
});
