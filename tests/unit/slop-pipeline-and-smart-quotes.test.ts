import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmptyUnifiedMemory } from '@/domain/memory';
import {
    DEFAULT_SLOP_CONFIG,
    buildStoryGrandfatherSet,
    formatSlopAuditForPrompt,
    normalizeSmartQuotesToAscii,
    scanTextForSlop,
    shouldAutoNormalizeSmartQuotes
} from '@/domain/slop';
import { analyzeProseQuality } from '@/domain/validation';
import { runPostWriteAudits } from '@/pipeline/prosePostWriteAudits';
import { runProseQualityPasses } from '@/pipeline/proseQualityPasses';
import { extractPostSceneMemoryDeltas } from '@/pipeline/postSceneExtraction';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { runDraftDiagnostics } from '@/services/llm/writingToolDraftDiagnostics';
import { useFeatureOptionsStore } from '@/stores';
import type { SlopConfig } from '@/types';

const smartQuotesHardConfig: SlopConfig = {
    ...DEFAULT_SLOP_CONFIG,
    categorySeverities: {
        ...DEFAULT_SLOP_CONFIG.categorySeverities,
        smart_quotes: 'hard'
    }
};

function makeAuditCtx(callAIImpl?: PipelineRuntimeContext['callAI']): PipelineRuntimeContext {
    return {
        callAI: callAIImpl || vi.fn(async () => '<audit_status>PASS</audit_status>'),
        setLoadingStep: vi.fn(),
        logPipelineValidation: vi.fn(),
        logPipelineError: vi.fn(),
        showToast: vi.fn(),
        getStory: vi.fn(),
        setStory: vi.fn(),
        getSlopConfig: () => smartQuotesHardConfig,
        getBannedPhrases: () => []
    } as unknown as PipelineRuntimeContext;
}

describe('Slop pipeline smart-quote normalization, grandfathering, and polish gating', () => {
    afterEach(() => {
        useFeatureOptionsStore.getState().setOption('reviewFlagOnly', false);
        useFeatureOptionsStore.getState().setOption('secretLeakCheck', 'fix');
        useFeatureOptionsStore.getState().setOption('deadCharacterCheck', 'fix');
        vi.restoreAllMocks();
    });

    it('normalizes curly quotes deterministically and excludes them from LLM prompts, diagnostics, and bannedMatches', () => {
        expect(shouldAutoNormalizeSmartQuotes(DEFAULT_SLOP_CONFIG)).toBe(false);
        expect(shouldAutoNormalizeSmartQuotes(smartQuotesHardConfig)).toBe(true);
        expect(normalizeSmartQuotesToAscii('“Don’t look back,” Hanae’s aunt said.')).toBe(
            '"Don\'t look back," Hanae\'s aunt said.'
        );

        const prose = '“Don’t look back,” Hanae’s aunt said. Hanae’s knuckles stung in the cold brine.';
        const audit = scanTextForSlop(prose, { slopConfig: smartQuotesHardConfig });
        expect(audit.hardHits.some((h) => h.categoryId === 'smart_quotes')).toBe(true);
        expect(formatSlopAuditForPrompt(audit)).toBe('');

        const diag = runDraftDiagnostics(prose, { slopConfig: smartQuotesHardConfig });
        expect(diag).not.toContain('"’"');
        expect(diag).not.toContain('"“"');

        const metrics = analyzeProseQuality(prose, [], { slopConfig: smartQuotesHardConfig });
        expect(metrics.bannedMatches).not.toContain('’');
        expect(metrics.bannedMatches).not.toContain('“');
        expect(metrics.bannedPhraseCount).toBe(0);
    });

    it('grandfathers epistemic_graph entities and current scene title props like ledger', () => {
        const story = {
            epistemic_graph: {
                entities: {
                    obj_george_ledger: {
                        id: 'obj_george_ledger',
                        name: 'ledger',
                        type: 'object',
                        attributes: { aliases: ['account book'] }
                    }
                }
            }
        };
        const gfFromGraph = buildStoryGrandfatherSet(story as never);
        expect(gfFromGraph.has('ledger')).toBe(true);

        const gfFromScene = buildStoryGrandfatherSet({}, { scene: { title: "The Ledger's Shadow" } });
        expect(gfFromScene.has('ledger')).toBe(true);
        expect(gfFromScene.has('the')).toBe(false);

        const hardVocabConfig: SlopConfig = {
            ...DEFAULT_SLOP_CONFIG,
            categorySeverities: {
                ...DEFAULT_SLOP_CONFIG.categorySeverities,
                wiki_vocabulary: 'hard'
            }
        };
        const report = scanTextForSlop('George tapped the ledger against his thigh.', {
            slopConfig: hardVocabConfig,
            scene: { title: "The Ledger's Shadow" }
        });
        expect(report.hardHits.some((h) => h.match.toLowerCase() === 'ledger')).toBe(false);
    });

    it('does not flag common English prepositions in echo_chamber density checks', () => {
        const prose =
            'She leaned against the wall and looked back through the mist. ' +
            'The wind pushed against her coat as she stepped back toward the gate. ' +
            'Cold rain pressed against her cheek and drove her back through the yard.';
        const report = scanTextForSlop(prose, { slopConfig: DEFAULT_SLOP_CONFIG });
        const echoWords = report.densityHits
            .filter((h) => h.categoryId === 'echo_chamber')
            .map((h) => h.match);
        expect(echoWords).not.toContain('against');
        expect(echoWords).not.toContain('back');
        expect(echoWords).not.toContain('through');
    });

    it('straightens smart quotes deterministically in runPostWriteAudits without calling Surgical Editor (AI Slop)', async () => {
        const callAI = vi.fn<PipelineRuntimeContext['callAI']>(
            async () => '<audit_status>PASS</audit_status>'
        );
        const ctx = makeAuditCtx(callAI);
        const story = { id: 's1', title: 'Test', cast: [] } as unknown as PipelineStory;

        const res = await runPostWriteAudits({
            ctx,
            storyToUse: story,
            scene: { title: 'Morning Steps' },
            scenesList: [],
            sequenceData: { number: 1, parent_act: 1 },
            seq: 0,
            s: 0,
            autoP: true,
            activeCast: [],
            previousScene: null,
            previousSceneProseText: null,
            fullPreviousSceneProseText: null,
            enableReview: true,
            isAudioDramaStory: false,
            slopConfig: smartQuotesHardConfig,
            bannedPhrases: [],
            finalProseText:
                '“The brine stings,” Hanae’s aunt muttered. Hanae’s brush scraped across the wet granite steps.'
        });

        expect(res.finalProseText).toBe(
            '"The brine stings," Hanae\'s aunt muttered. Hanae\'s brush scraped across the wet granite steps.'
        );
        const slopCalls = callAI.mock.calls.filter((c) =>
            String(c[3] || '').includes('Surgical Editor (AI Slop)')
        );
        expect(slopCalls).toHaveLength(0);
    });

    it('skips full-scene Phase 4B Polish when only smart quotes and minor density warnings exist', async () => {
        useFeatureOptionsStore.getState().setOption('secretLeakCheck', 'off');
        useFeatureOptionsStore.getState().setOption('deadCharacterCheck', 'off');
        const callAI = vi.fn(async () => '<polished_prose>Should not run.</polished_prose>');
        const ctx = makeAuditCtx(callAI);
        const story = { id: 's1', title: 'Test', cast: [], sequences: [{ number: 1 }] } as unknown as PipelineStory;
        // >200 chars, varied sentence lengths (rhythmVariance >= 5), low adverbs, curly quotes,
        // and one minor density hit (repeated content word "stone" x3) — no hard/closer/cluster defects.
        const cleanDraft = [
            'Hanae’s knees sank into the wet stone.',
            'Morning rain rattled against the cedar eaves and pooled in the cracks beside the old stone basin while the harbor bells rang in the distance.',
            '“Leave it,” Joan said.',
            'She set the iron bucket down on the cold stone and wiped salt from her palms before the ferry whistle crossed the valley.'
        ].join(' ');

        const res = await runProseQualityPasses({
            ctx,
            storyToUse: story,
            scene: { title: 'Morning Steps' },
            sequenceData: { number: 1, parent_act: 1 },
            seq: 0,
            s: 0,
            activeCast: [],
            narrativeModeObj: undefined,
            activeModeId: 'BASELINE_NEUTRAL',
            injectionPrompt: '',
            dInst: '',
            enableStylePolish: true,
            enableNarrativeLenses: false,
            isAudioDramaStory: false,
            slopConfig: smartQuotesHardConfig,
            bannedPhrases: [],
            finalProseText: cleanDraft
        });

        expect(callAI).not.toHaveBeenCalled();
        expect(res.prose).not.toMatch(/[“”‘’]/);
        expect(res.prose).toContain("Hanae's knees");
        expect(res.prose).toContain('"Leave it,"');
    });

    it('uses exact greedy temperature: 0 for Basalt Archivist JSON retries', async () => {
        const temps: Array<{ logName: string; temp: unknown }> = [];
        const callAI = vi.fn(
            async (
                _prompt: string,
                _sys: string,
                _isJson: boolean,
                logName: string,
                _role: string,
                extra?: { temperature?: number }
            ) => {
                temps.push({ logName, temp: extra?.temperature });
                if (logName.includes('JSON retry')) {
                    return JSON.stringify({
                        scene_handoff: ['Hanae stands on the steps.'],
                        character_updates: [],
                        relationship_deltas: [],
                        epistemic_deltas: []
                    });
                }
                return 'not valid json {{{';
            }
        );
        const ctx = {
            ...makeAuditCtx(callAI as unknown as PipelineRuntimeContext['callAI']),
            getEffectiveModelConfig: () => ({ provider: 'basalt', model: 'g4-moonlight', isFallback: false })
        } as unknown as PipelineRuntimeContext;

        await extractPostSceneMemoryDeltas({
            ctx,
            storyState: { id: 's1', title: 'Test', cast: [] } as unknown as PipelineStory,
            memory: createEmptyUnifiedMemory(),
            proseText: 'Hanae stood on the shrine steps.',
            scene: { title: 'Steps', number: '1.1' },
            activeCast: [],
            settingId: null,
            sceneCoord: '1.1',
            effectiveStoryDay: 1,
            isContinuous: false
        });

        const retryCalls = temps.filter((t) => t.logName.includes('JSON retry'));
        expect(retryCalls.length).toBeGreaterThanOrEqual(1);
        for (const rc of retryCalls) {
            expect(rc.temp).toBe(0);
        }
    });
});
