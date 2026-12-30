/**
 * @module pipeline/editorialAnalysisPhases
 * Phases 1-3 of the Autonomous Editorial Harness: Voice DNA & NSG compilation,
 * Layer 0 Blind Reader simulation, 11-Tool Investigation, Adversarial Tribunal,
 * and the 3-Wave Edit Plan compiler. Extracted from runAutonomousEditorialHarness.
 */

import {
    compileAestheticConstitution,
    compileNarrativeStateGraph,
    compileThreeWaveEditPlan,
    conveneAdversarialTribunal,
    evaluateSceneLayer0AndDivergence,
    extractAuthorVoiceDNA,
    keepEarlierEdits,
    runAutonomousInvestigationStage,
    runFullManuscriptNlpTelemetry,
    type AestheticConstitution,
    type AuthorVoiceDNA,
    type CompiledThreeWaveEditPlan,
    type DraftedStorySceneItem,
    type EarlierPass,
    type EditorialStoryInput,
    type FullManuscriptTelemetryReport,
    type InvestigationDossier,
    type Layer0EvaluationReport,
    type NarrativeStateGraph
} from '@/domain/editorial';
import { VIEW_LABELS } from '@/config';
import { normalizeIntentionalOverrides } from '@/domain/story';
import {
    asOptionalRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { type EditorialHarnessState } from './editorialHarnessTypes';

export interface EditorialAnalysisParams {
    ctx: PipelineRuntimeContext;
    workingStory: PipelineStory;
    allDrafted: DraftedStorySceneItem[];
    scopeSceneId: string;
    useLLM: boolean;
    bannedPhrases: string[];
    slopConfig: ReturnType<PipelineRuntimeContext['getSlopConfig']>;
    workingHarness: Record<string, unknown>;
    appendHarnessLog: (phase: string, message: string, status?: string) => void;
    mode: 'full_pipeline' | 'review_only' | 'execute_plan';
}

export interface EditorialAnalysisResult {
    constitution: AestheticConstitution | null;
    fullTelemetry: FullManuscriptTelemetryReport | undefined;
    voiceDna: AuthorVoiceDNA | undefined;
    nsg: NarrativeStateGraph | undefined;
    layer0Map: Record<string, Layer0EvaluationReport>;
    dossiers: InvestigationDossier[];
    tribunalResult: EditorialHarnessState['tribunalResult'];
    editPlan: CompiledThreeWaveEditPlan | null;
}

/** Runs the analysis half of the harness; in execute_plan mode with a stored plan this passes through. */
export async function runEditorialAnalysisPhases({
    ctx,
    workingStory,
    allDrafted,
    scopeSceneId,
    useLLM,
    bannedPhrases,
    slopConfig,
    workingHarness,
    appendHarnessLog,
    mode
}: EditorialAnalysisParams): Promise<EditorialAnalysisResult> {
    const callAIIfEnabled = useLLM ? ctx.callAI : null;

    const customOverrides = normalizeIntentionalOverrides(
        workingHarness.customConstitutionOverrides ||
            asOptionalRecord(workingHarness.constitution)?.intentionalOverrides ||
            workingHarness.novelignore
    );

    let constitution: AestheticConstitution | null = workingHarness.constitution
        ? ({
              ...(workingHarness.constitution as AestheticConstitution),
              intentionalOverrides: normalizeIntentionalOverrides(
                  (workingHarness.constitution as AestheticConstitution).intentionalOverrides
              )
          } as AestheticConstitution)
        : null;
    let fullTelemetry = workingHarness.fullTelemetry as
        | FullManuscriptTelemetryReport
        | undefined;
    let voiceDna = workingHarness.voiceDna as AuthorVoiceDNA | undefined;
    let nsg = workingHarness.nsg as NarrativeStateGraph | undefined;
    let layer0Map = (workingHarness.layer0Map || {}) as Record<string, Layer0EvaluationReport>;
    let dossiers = (workingHarness.dossiers || []) as InvestigationDossier[];
    let tribunalResult = (workingHarness.tribunalResult || null) as EditorialHarnessState['tribunalResult'];
    let editPlan = (workingHarness.editPlan || null) as CompiledThreeWaveEditPlan | null;

    if (mode !== 'execute_plan' || !editPlan) {
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 5,
            elementType: 'editorial',
            isReview: mode === 'review_only',
            title: VIEW_LABELS.editorial,
            itemIndex: 1,
            itemTotal: 5,
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Learning how the story sounds');
        appendHarnessLog(
            'Phase 1',
            `Normalizing ${allDrafted.length} drafted scene(s) into canonical XML with <p> and <s> coordinates...`,
            'running'
        );

        constitution = compileAestheticConstitution(
            workingStory as unknown as EditorialStoryInput,
            customOverrides
        );
        fullTelemetry = runFullManuscriptNlpTelemetry(
            workingStory as unknown as EditorialStoryInput,
            bannedPhrases,
            slopConfig
        );
        voiceDna = await extractAuthorVoiceDNA(
            workingStory as unknown as EditorialStoryInput,
            fullTelemetry,
            callAIIfEnabled,
            bannedPhrases
        );
        nsg = compileNarrativeStateGraph(
            workingStory as unknown as EditorialStoryInput,
            fullTelemetry
        );

        appendHarnessLog(
            'Phase 1',
            `Compiled <AuthorVoiceDNA> (Sentence Mean: ${voiceDna.syntacticCadence?.meanWords}w, CV: ${voiceDna.syntacticCadence?.coeffOfVariation}, Psychic Distance: ${voiceDna.perceptualProfile?.baselinePsychicDistance}) and <NarrativeStateGraph> (${nsg.sceneContracts?.length || 0} scene contracts, ${nsg.threadsLedger?.length || 0} plot threads).`,
            'success'
        );

        // Phase 2A & 2B: Layer 0 Blind Reader Simulation
        ctx.setLoadingStep('Reading it as a first-time reader');

        const targetScenes =
            scopeSceneId && scopeSceneId !== 'ALL'
                ? allDrafted.filter(
                      (s) =>
                          s.sceneId === scopeSceneId ||
                          s.proseKey === scopeSceneId ||
                          s.displayCoord === scopeSceneId
                  )
                : allDrafted;

        layer0Map = { ...((workingHarness.layer0Map || {}) as Record<string, Layer0EvaluationReport>) };
        for (let i = 0; i < targetScenes.length; i++) {
            const sc = targetScenes[i];
            ctx.setActivePipelineWork?.({
                mode: 'novel',
                phase: 5,
                elementType: 'editorial',
                isReview: mode === 'review_only',
                startedAt: Date.now(),
                title: sc.title || sc.displayCoord || 'Editorial Review',
                sceneLabel: sc.displayCoord,
                itemIndex: i + 1,
                itemTotal: targetScenes.length
            });
            const scTelemetry = fullTelemetry.sceneTelemetryMap[sc.sceneId];
            const scContract = (nsg.sceneContracts || []).find(
                (c) => c.id === sc.sceneId
            ) || {
                id: sc.sceneId,
                proseKey: sc.proseKey,
                displayCoord: sc.displayCoord,
                seqIdx: sc.seqIdx,
                sceneIdx: sc.sceneIdx,
                actNum: 1,
                seqNum: sc.seqIdx + 1,
                pov: sc.normalized.pov,
                title: sc.title,
                wordCount: sc.normalized.wordCount,
                startWordOffset: 0,
                endWordOffset: sc.endWordOffset || sc.normalized.wordCount,
                dramaticMode: 'SCENE_PROACTIVE',
                narrativeLens: 'BASELINE_NEUTRAL',
                objective: asString(sc.sceneMeta?.objective) || 'Advance sequence dramatic question',
                hingeMoment: asString(sc.sceneMeta?.the_hinge_moment),
                valueShift: {
                    startValence: 'Baseline',
                    endValence: 'Transformed',
                    turningPointAnchor: `${sc.sceneId}:p1`
                },
                scheduledClues: [],
                scheduledReveal: null
            };
            const l0 = await evaluateSceneLayer0AndDivergence(
                scContract,
                sc,
                nsg,
                scTelemetry,
                callAIIfEnabled,
                useLLM
            );
            layer0Map[sc.sceneId] = l0;
        }

        const l0Values = Object.values(layer0Map);
        const meanDivergence =
            l0Values.length > 0
                ? Number(
                      (
                          l0Values.reduce(
                              (sum, r) => sum + (r.dTotal ?? 0),
                              0
                          ) / l0Values.length
                      ).toFixed(3)
                  )
                : 0;
        appendHarnessLog(
            'Phase 2B',
            `Completed Layer 0 Blind Reader Sandbox across ${targetScenes.length} scene(s). Mean 5-Axis Intent-vs-Execution Divergence D_total = ${meanDivergence}.`,
            'success'
        );

        // Phase 2C: 11-Tool Autonomous Investigation
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 5,
            elementType: 'editorial',
            isReview: mode === 'review_only',
            title: VIEW_LABELS.editorial,
            itemIndex: 3,
            itemTotal: 5,
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Looking into the weak spots');

        const invRes = await runAutonomousInvestigationStage(
            workingStory as unknown as EditorialStoryInput,
            nsg,
            fullTelemetry,
            layer0Map,
            customOverrides
        );
        const allDossiers = invRes?.dossiers || [];
        dossiers =
            scopeSceneId && scopeSceneId !== 'ALL'
                ? allDossiers.filter(
                      (d) => d.sceneId === scopeSceneId || d.displayCoord === scopeSceneId
                  )
                : allDossiers;

        appendHarnessLog(
            'Phase 2C',
            `Compiled ${dossiers.length} <InvestigationDossier> evidence packet(s) using the 11 read-only XML inspection tools.`,
            'success'
        );

        // Phase 2D: Adversarial Editorial Tribunal
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 5,
            elementType: 'editorial',
            isReview: mode === 'review_only',
            title: VIEW_LABELS.editorial,
            itemIndex: 4,
            itemTotal: 5,
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Weighing the criticism');

        const convened = await conveneAdversarialTribunal(
            dossiers,
            constitution,
            voiceDna,
            nsg,
            callAIIfEnabled,
            useLLM
        );
        const dismissedCount = Math.max(
            0,
            (convened.tribunalCases?.length || 0) - (convened.verifiedTickets?.length || 0)
        );
        appendHarnessLog(
            'Phase 2D',
            `Tribunal adjudicated ${convened.tribunalCases?.length || 0} dossier(s): ${convened.verifiedTickets?.length || 0} verified ticket(s) queued (Priority >= 35), ${dismissedCount} dismissed/vetoed.`,
            'success'
        );

        // Phase 3: 3-Wave Edit Plan Compiler
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 5,
            elementType: 'editorial',
            isReview: mode === 'review_only',
            title: VIEW_LABELS.editorial,
            itemIndex: 5,
            itemTotal: 5,
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Listing the edits');

        const newPlan = compileThreeWaveEditPlan(convened.verifiedTickets || [], nsg, fullTelemetry);
        appendHarnessLog(
            'Phase 3',
            `Compiled <CompiledEditPlan> (${newPlan.allTransactions?.length || 0} atomic transaction(s): Wave 1 Macro=${newPlan.waves[0]?.transactions?.length || 0}, Wave 2 Meso=${newPlan.waves[1]?.transactions?.length || 0}, Wave 3 Micro=${newPlan.waves[2]?.transactions?.length || 0}).`,
            'success'
        );
        const kept = keepEarlierEdits(
            newPlan,
            convened.tribunalCases || [],
            workingHarness as EarlierPass,
            new Set(targetScenes.map((scene) => scene.sceneId)),
            (sceneId) => allDrafted.find((scene) => scene.sceneId === sceneId)?.proseText ?? null
        );
        editPlan = kept.plan;
        tribunalResult = { ...convened, dismissedCount, tribunalCases: kept.cases };
    }

    return { constitution, fullTelemetry, voiceDna, nsg, layer0Map, dossiers, tribunalResult, editPlan };
}
