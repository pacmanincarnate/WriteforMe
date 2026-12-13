import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bankStoryForm } from '@/config';
import { applyStructuralEdits } from '@/domain/editing/surgicalEditApplier';
import { DEFAULT_SLOP_CONFIG } from '@/domain/slop';
import { validateStructuralOutput } from '@/domain/validation';
import { parseActsXmlFromResponse } from '@/pipeline/actsXmlParser';
import { runAgentWithEscalation } from '@/pipeline/escalation';
import type { CallAiFn, PipelineRuntimeContext, PipelineStory } from '@/pipeline';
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
        getActiveStoryId: () => String(storyState.id || 's_surg'),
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

function makeFullActXml(num: number, extra = ''): string {
    return `<act>
      <number>${num}</number>
      <title>Act ${num}</title>
      <act_mandate>
        - **THEMATIC &amp; STRUCTURAL FUNCTION:** Act ${num} develops the central dilemma through concrete choices.
        - **DRAMATIC ARC &amp; PACING CURVES:** Act ${num} escalates cleanly through its assigned sequences.
        - **THREAD PROGRESSION &amp; CONVERGENCE:** T1 and T2 collide under rising pressure.
        - **CHARACTER &amp; PSYCHOLOGICAL JOURNEY:** Mara tests her defensive habit against real stakes.
        - **ANTICIPATED ISSUES &amp; CRITICAL CONSTRAINTS:** Preserve spatial continuity and secret boundaries.
      </act_mandate>
      <opposition_and_counterpressure>Dov tightens the harbor blockade off-screen.</opposition_and_counterpressure>
      <world_building_developments>Floodgate District checkpoints activate.${extra}</world_building_developments>
      <knots>
        <knot><threads_involved>T1, T2</threads_involved><collision>Raid collides with patrol.</collision><irreversible_cost>Safe house burned.</irreversible_cost></knot>
        <knot><threads_involved>T1</threads_involved><collision>Dock ledger stolen.</collision><irreversible_cost>Informant exposed.</irreversible_cost></knot>
      </knots>
      <setups_and_payoffs>
        <plant><target_id>sec_1</target_id><detail>Fresh paint on buoy seven.</detail></plant>
      </setups_and_payoffs>
      <relationship_shifts>
        <shift><source_id>Mara</source_id><target_id>Dov</target_id><target_dynamic>Open pursuit</target_dynamic><catalyst>Chain cut</catalyst></shift>
      </relationship_shifts>
      <act_end_handoff>
        <point_of_no_return>Mara crosses the breakwater.</point_of_no_return>
        <thread_positions>
          <thread_position><thread_id>T1</thread_id><state>Active</state></thread_position>
          <thread_position><thread_id>T2</thread_id><state>Escalating</state></thread_position>
        </thread_positions>
      </act_end_handoff>
    </act>`;
}

describe('Act validation gate & context-aware surgical repair', () => {
    const threads = [
        { id: 'T1', name: 'Vault Break' },
        { id: 'T2', name: 'Harbor Watch' }
    ];

    beforeEach(() => {
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
        vi.spyOn(logStore, 'saveLogs').mockResolvedValue(undefined);
    });

    it('flags missing headings, missing knots/payoffs/handoff threads, wrong act count, and premature secret leaks', () => {
        const leakyXml = `<response><acts>
          <act>
            <number>1</number><title>Act I</title>
            <act_mandate>- **THEMATIC &amp; STRUCTURAL FUNCTION:** Only one heading and leaks SECRET_GOLD_IN_BUOY_SEVEN early.</act_mandate>
          </act>
        </acts></response>`;
        const parsed = parseActsXmlFromResponse(leakyXml, threads);
        const res = validateStructuralOutput('Act Agent', parsed, {
            form: bankStoryForm('kishotenketsu'),
            threads,
            enforceRichActSchema: true,
            secret_vault: [
                {
                    id: 's1',
                    title: 'Buoy Gold',
                    truth: 'SECRET_GOLD_IN_BUOY_SEVEN',
                    status: 'hidden',
                    reveal_anchor: { act_number: 4, sequence_number: 4 }
                }
            ]
        });

        expect(res.valid).toBe(false);
        expect(res.errors.some((e) => e.includes('4 acts'))).toBe(true);
        expect(res.errors.some((e) => e.includes('Act 1') && e.includes('heading'))).toBe(true);
        expect(res.errors.some((e) => e.includes('Buoy Gold'))).toBe(true);
    });

    it('applyStructuralEdits supports attributes on <act> and insert_after to append a missing final act', () => {
        const twoActs = `<response><acts><act number="1"><number>1</number><title>One</title></act><act><number>2</number><title>Two</title></act></acts></response>`;
        const patch = `<edits>
          <structural_edit>
            <action>replace</action>
            <target_tag>act</target_tag>
            <target_identifier_tag>number</target_identifier_tag>
            <target_identifier_value>1</target_identifier_value>
            <new_content><act><number>1</number><title>One Patched</title></act></new_content>
          </structural_edit>
          <structural_edit>
            <action>insert_after</action>
            <target_tag>act</target_tag>
            <target_identifier_tag>number</target_identifier_tag>
            <target_identifier_value>2</target_identifier_value>
            <new_content><act><number>3</number><title>Three Inserted</title></act></new_content>
          </structural_edit>
        </edits>`;
        const report = applyStructuralEdits(twoActs, patch);
        expect(report.failed).toHaveLength(0);
        expect(report.text).toContain('<title>One Patched</title>');
        expect(report.text).toContain('<title>Three Inserted</title>');
    });

    it('routes a defective Act 2 through Surgical Editor with story_context and passes review without regenerating Act 1/3', async () => {
        const badDraft = `<response><acts>${makeFullActXml(1)}<act><number>2</number><title>Weak Act 2</title><act_mandate>- **THEMATIC &amp; STRUCTURAL FUNCTION:** Too short.</act_mandate></act>${makeFullActXml(3)}</acts></response>`;
        const fixedAct2 = makeFullActXml(2, ' Repaired surgically.');
        let surgicalPromptSeen = '';

        const callAI: CallAiFn = vi.fn(async (prompt, _sys, _json, logName) => {
            const label = String(logName);
            if (label.startsWith('Act Agent (Attempt 1')) return badDraft;
            if (label.startsWith('Surgical Editor (Act Agent)')) {
                surgicalPromptSeen = prompt;
                return `<edits><structural_edit><action>replace</action><target_tag>act</target_tag><target_identifier_tag>number</target_identifier_tag><target_identifier_value>2</target_identifier_value><new_content>${fixedAct2}</new_content></structural_edit></edits>`;
            }
            if (label.includes('Reviewer')) {
                return '<response><critique_analysis>Strong repair.</critique_analysis><status>PASS</status></response>';
            }
            return '';
        });

        const ctx = makeMinimalCtx({ id: 's_surg', threads }, callAI);
        const result = await runAgentWithEscalation(ctx, {
            tierName: 'Act Agent',
            context: { threads, enforceRichActSchema: true },
            generatorPromptFn: () => 'GEN_PROMPT',
            systemPrompt: 'ACT_SYS',
            reviewerSystemPrompt: 'REV_SYS',
            reviewerPromptFn: (g) => `REV:${g}`,
            surgicalContextFn: () => 'SHARED_ACT_CONTEXT_FOR_SURGICAL',
            parserFn: (t) => parseActsXmlFromResponse(t, threads)
        });

        expect(surgicalPromptSeen.startsWith('SHARED_ACT_CONTEXT_FOR_SURGICAL')).toBe(true);
        expect(surgicalPromptSeen).toContain('SHARED_ACT_CONTEXT_FOR_SURGICAL');
        expect(result.parsedData.acts).toHaveLength(3);
        expect(result.parsedData.acts[1].world_building_developments).toContain('Repaired surgically.');
        expect(
            vi.mocked(callAI).mock.calls.filter((c) => String(c[3]).startsWith('Act Agent (Attempt'))
        ).toHaveLength(1);
    });
});
