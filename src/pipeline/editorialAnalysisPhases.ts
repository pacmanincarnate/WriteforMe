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
    runAutonomousInvestigationStage,
    runFullManuscriptNlpTelemetry,
    type AestheticConstitution,
    type AuthorVoiceDNA,
    type CompiledThreeWaveEditPlan,
    type DraftedStorySceneItem,
    type EditorialStoryInput,
    type FullManuscriptTelemetryReport,
    type InvestigationDossier,
    type Layer0EvaluationReport,
    type NarrativeStateGraph
} from '@/domain/editorial';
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
        ctx.setEditorialHarnessPhase?.(
            'Phase 1: Compiling Aesthetic Constitution, Voice DNA & Narrative State Graph...'
        );
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 5,
            elementType: 'editorial',
            title: 'Autonomous Editorial Harness',
            itemIndex: 1,
            itemTotal: 5,
            subStep: 'Phase 1: Voice DNA & Narrative State Graph',
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Editorial Harness Phase 1: Voice DNA & NSG...');
        ctx.setEditorialHarnessProgress?.(15);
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
        ctx.setEditorialHarnessPhase?.(
            'Phase 2A–2B: Running Deterministic NLP Telemetry & Layer 0 Blind Reader Simulation...'
        );
        ctx.setLoadingStep('Editorial Harness Phase 2B: Layer 0 Blind Reader...');
        ctx.setEditorialHarnessProgress?.(35);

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
                startedAt: Date.now(),
                title: sc.title || sc.displayCoord || 'Editorial Review',
                sceneLabel: sc.displayCoord,
                itemIndex: i + 1,
                itemTotal: targetScenes.length,
                subStep: 'Phase 2B: Layer 0 Blind Reader'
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
        ctx.setEditorialHarnessPhase?.(
            'Phase 2C: Running 11-Tool Autonomous Investigation...'
        );
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 5,
            elementType: 'editorial',
            title: 'Autonomous Editorial Harness',
            itemIndex: 3,
            itemTotal: 5,
            subStep: 'Phase 2C: 11-Tool Autonomous Investigation',
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Editorial Harness Phase 2C: 11-Tool Investigation...');
        ctx.setEditorialHarnessProgress?.(50);

        const invRes = await runAutonomousInvestigationStage(
            workingStory as unknown as EditorialStoryInput,
            nsg,
            fullTelemetry,
            layer0Map,
            callAIIfEnabled,
            useLLM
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
        ctx.setEditorialHarnessPhase?.(
            'Phase 2D: Convening Adversarial Editorial Tribunal (Prosecutor vs. Defense -> Judge)...'
        );
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 5,
            elementType: 'editorial',
            title: 'Autonomous Editorial Harness',
            itemIndex: 4,
            itemTotal: 5,
            subStep: 'Phase 2D: Adversarial Editorial Tribunal',
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Editorial Harness Phase 2D: Adversarial Tribunal...');
        ctx.setEditorialHarnessProgress?.(65);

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
        tribunalResult = {
            ...convened,
            dismissedCount
        };
        appendHarnessLog(
            'Phase 2D',
            `Tribunal adjudicated ${convened.tribunalCases?.length || 0} dossier(s): ${convened.verifiedTickets?.length || 0} verified ticket(s) queued (Priority >= 35), ${dismissedCount} dismissed/vetoed.`,
            'success'
        );

        // Phase 3: 3-Wave Edit Plan Compiler
        ctx.setEditorialHarnessPhase?.(
            'Phase 3: Compiling Dependency-Ordered 3-Wave Edit Plan...'
        );
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 5,
            elementType: 'editorial',
            title: 'Autonomous Editorial Harness',
            itemIndex: 5,
            itemTotal: 5,
            subStep: 'Phase 3: 3-Wave Edit Plan Compiler',
            startedAt: Date.now()
        });
        ctx.setLoadingStep('Editorial Harness Phase 3: 3-Wave Edit Plan Compiler...');
        ctx.setEditorialHarnessProgress?.(75);

        editPlan = compileThreeWaveEditPlan(convened.verifiedTickets || [], nsg, fullTelemetry);
        appendHarnessLog(
            'Phase 3',
            `Compiled <CompiledEditPlan> (${editPlan.allTransactions?.length || 0} atomic transaction(s): Wave 1 Macro=${editPlan.waves[0]?.transactions?.length || 0}, Wave 2 Meso=${editPlan.waves[1]?.transactions?.length || 0}, Wave 3 Micro=${editPlan.waves[2]?.transactions?.length || 0}).`,
            'success'
        );
    }

    return { constitution, fullTelemetry, voiceDna, nsg, layer0Map, dossiers, tribunalResult, editPlan };
}
