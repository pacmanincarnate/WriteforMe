/**
 * @module domain/editorial/stateGraphEvaluation
 * Stage 2B Ebbinghaus memory retention curve and Layer 0 Blind Reader / 5-axis divergence evaluator.
 */

import { PROMPTS } from '@/prompts';
import { extractTag, extractTagList } from '@/utils';
import { escapeHarnessXml, type DraftedStorySceneItem } from './xmlNormalization';
import type { EditorialCallAIFn, SceneTelemetryReport } from './nlpTelemetryTypes';
import type { NarrativeStateGraph, SceneContract } from './stateGraphCompiler';

export interface MemoryTraceEntry {
    id: string;
    type: 'PLOT_THREAD' | 'CHEKHOV_CLUE';
    label: string;
    fromScene?: string;
    toScene?: string;
    salience: number;
    wordsSinceLastReinforcement: number;
    evaporated: boolean;
}

export interface FrictionEventEntry {
    type: string;
    anchor: string;
    severity: string;
    readerThought: string;
}

export interface Layer0EvaluationReport {
    sceneId: string;
    displayCoord: string;
    beatWindowsCount: number;
    axisScores: Record<string, number>;
    dWeighted: number;
    dMax: number;
    dTotal: number;
    frictionEvents: FrictionEventEntry[];
    takeawaySummary: string;
    memoryTraces: MemoryTraceEntry[];
}

/** Computes Ebbinghaus reader memory retention `S(W)` for setups, clues, and threads. */
export function computeEbbinghausMemoryDecay(
    nsg: NarrativeStateGraph | null | undefined,
    currentWordOffset = 0
): MemoryTraceEntry[] {
    const lambda = 0.35;
    const memoryTraces: MemoryTraceEntry[] = [];

    (nsg?.threadsLedger || []).forEach((th) => {
        let sLast = 0.65;
        let lastWord = 0;
        (th.mentions || []).forEach((m) => {
            if (m.wordOffset <= currentWordOffset) {
                const deltaW = Math.max(0, m.wordOffset - lastWord);
                sLast = Math.min(1.0, sLast * Math.exp(-lambda * (deltaW / 10000)) + 0.3);
                lastWord = m.wordOffset;
            }
        });
        const finalDeltaW = Math.max(0, currentWordOffset - lastWord);
        const currentSalience = Number((sLast * Math.exp(-lambda * (finalDeltaW / 10000))).toFixed(3));
        memoryTraces.push({
            id: th.id,
            type: 'PLOT_THREAD',
            label: th.name,
            salience: currentSalience,
            wordsSinceLastReinforcement: finalDeltaW,
            evaporated: currentSalience < 0.22 && finalDeltaW > 8000
        });
    });

    (nsg?.causalEdges || [])
        .filter((e) => e.type === 'CHEKHOV_SETUP_PAYOFF')
        .forEach((edge) => {
            const fromSc = (nsg?.sceneContracts || []).find((s) => s.id === edge.from_scene);
            const toSc = (nsg?.sceneContracts || []).find((s) => s.id === edge.to_scene);
            const setupOffset = fromSc ? fromSc.endWordOffset : 0;
            const payoffOffset = toSc ? toSc.startWordOffset : currentWordOffset;
            const deltaW = Math.max(0, payoffOffset - setupOffset);
            const sInit = edge.seeded ? 0.8 : 0.35;
            const salienceAtPayoff = Number((sInit * Math.exp(-lambda * (deltaW / 10000))).toFixed(3));
            memoryTraces.push({
                id: edge.id,
                type: 'CHEKHOV_CLUE',
                label: edge.description,
                fromScene: edge.from_scene,
                toScene: edge.to_scene,
                salience: salienceAtPayoff,
                wordsSinceLastReinforcement: deltaW,
                evaporated: salienceAtPayoff < 0.22 || !edge.seeded
            });
        });

    return memoryTraces;
}

/** Runs Layer 0 Blind Reader simulation & 5-axis Intent-Execution Divergence scoring. */
export async function evaluateSceneLayer0AndDivergence(
    sceneContract: SceneContract,
    sceneItem: Pick<DraftedStorySceneItem, 'normalized' | 'proseText' | 'sceneId'>,
    nsg: NarrativeStateGraph | null | undefined,
    telemetry: Partial<SceneTelemetryReport> | null | undefined,
    callAIFn: EditorialCallAIFn | null = null,
    useLLM = true
): Promise<Layer0EvaluationReport> {
    const norm = sceneItem.normalized;
    const beatWindows: Array<{
        windowId: number;
        startAnchor: string;
        endAnchor: string;
        wordCount: number;
        text: string;
    }> = [];
    let currParas = [] as typeof norm.paragraphs;
    let currWords = 0;
    norm.paragraphs.forEach((p) => {
        currParas.push(p);
        currWords += p.wordCount;
        if (currWords >= 380) {
            beatWindows.push({
                windowId: beatWindows.length + 1,
                startAnchor: currParas[0].id,
                endAnchor: currParas[currParas.length - 1].id,
                wordCount: currWords,
                text: currParas.map((x) => x.text).join('\n\n')
            });
            currParas = [];
            currWords = 0;
        }
    });
    if (currParas.length > 0) {
        beatWindows.push({
            windowId: beatWindows.length + 1,
            startAnchor: currParas[0].id,
            endAnchor: currParas[currParas.length - 1].id,
            wordCount: currWords,
            text: currParas.map((x) => x.text).join('\n\n')
        });
    }

    const memoryTraces = computeEbbinghausMemoryDecay(nsg, sceneContract.endWordOffset);
    const frictionEvents: FrictionEventEntry[] = [];

    if ((telemetry?.whiteRoomSpans || []).length > 0) {
        (telemetry?.whiteRoomSpans || []).forEach((wr) => {
            frictionEvents.push({
                type: 'WHITE_ROOM_DISORIENTATION',
                anchor: wr.start_anchor,
                severity: 'MEDIUM',
                readerThought: `Physical environment and sensory grounding vanish for ${wr.word_span} words starting at ${wr.start_anchor}.`
            });
        });
    }
    if (
        sceneContract.valueShift.startValence === sceneContract.valueShift.endValence &&
        !String(sceneContract.dramaticMode).includes('SEQUEL')
    ) {
        frictionEvents.push({
            type: 'UNEARNED_CAPITULATION',
            anchor: sceneContract.valueShift.turningPointAnchor,
            severity: 'MEDIUM',
            readerThought: `Scene value state remains flat (${sceneContract.valueShift.startValence}); the dramatic hinge feels under-dramatized.`
        });
    }

    norm.paragraphs.forEach((p) => {
        p.sentences.forEach((s) => {
            if (
                s.speaker_ref &&
                /\b(?:i\s+feel\s+so\s+betrayed|you\s+know\s+as\s+well\s+as\s+i\s+do|as\s+you\s+know|i\s+am\s+afraid\s+because|my\s+secret\s+is)\b/i.test(
                    s.text
                )
            ) {
                frictionEvents.push({
                    type: 'SUBTEXT_UNDER_RENDERED',
                    anchor: s.id,
                    severity: 'HIGH',
                    readerThought: `Dialogue states subtext or known exposition directly on the nose at ${s.id}.`
                });
            }
        });
    });

    const axisScores: Record<string, number> = {
        d1_causal: frictionEvents.some((f) => f.type === 'UNEARNED_CAPITULATION') ? 0.34 : 0.12,
        d2_subtext: frictionEvents.some((f) => f.type === 'SUBTEXT_UNDER_RENDERED')
            ? 0.38
            : (telemetry?.hardSlopViolations?.length || 0) > 0 ||
                (telemetry?.closerViolations?.length || 0) > 0
              ? 0.31
              : (telemetry?.slopViolations?.length || 0) > 0
                ? 0.26
                : 0.14,
        d3_value_shift:
            sceneContract.valueShift.startValence === sceneContract.valueShift.endValence ? 0.32 : 0.11,
        d4_epistemic: (sceneContract.scheduledClues || []).length > 0 ? 0.24 : 0.1,
        d5_pacing:
            frictionEvents.some((f) => f.type === 'WHITE_ROOM_DISORIENTATION') ||
            (telemetry?.monotonousClusters?.length || 0) > 1
                ? 0.29
                : 0.12
    };
    if ((telemetry?.closerViolations || []).length > 0) {
        const cl = telemetry!.closerViolations![0];
        frictionEvents.push({
            type: 'SCENE_CLOSER_CLICHE',
            anchor: cl.anchor || `${sceneContract.id}:p${Math.max(1, norm.paragraphs.length)}`,
            severity: 'HIGH',
            readerThought: `Final sentences rely on a generic scene-closing tell ("${cl.phrase}") instead of grounded action or unresolved tension.`
        });
    }
    let takeawaySummary = `Reader followed ${sceneContract.pov} through "${sceneContract.title}" (${sceneContract.valueShift.startValence} -> ${sceneContract.valueShift.endValence}).`;

    if (useLLM && typeof callAIFn === 'function') {
        try {
            const windowsXml = beatWindows
                .map(
                    (w) =>
                        `<BeatWindow id="${w.windowId}" start_anchor="${w.startAnchor}" end_anchor="${w.endAnchor}">\n<![CDATA[${w.text}]]>\n</BeatWindow>`
                )
                .join('\n');
            const blindPrompt = `<SceneBeatWindows scene_id="${sceneContract.id}">\n${windowsXml}\n</SceneBeatWindows>\n<PriorReaderMemoryState>\n${memoryTraces.slice(0, 6).map((m) => `<MemoryTrace label="${escapeHarnessXml(m.label)}" salience="${m.salience}" />`).join('\n')}\n</PriorReaderMemoryState>\nExperience this scene cold as the BlindReaderAgent and emit <SceneReaderExperienceLog>.`;
            const blindRaw = await callAIFn(
                blindPrompt,
                PROMPTS.blindReaderAgent,
                false,
                `Editorial Harness: Layer 0 Blind Reader (${sceneContract.displayCoord})`,
                'review'
            );

            const fBlocks = extractTagList(blindRaw, 'ReaderFrictionEvent') || [];
            fBlocks.forEach((fb) => {
                const typeMatch = fb.match(/type="([^"]+)"/i);
                const anchorMatch = fb.match(/anchor="([^"]+)"/i);
                const sevMatch = fb.match(/severity="([^"]+)"/i);
                const thought =
                    extractTag(fb, 'ReaderThought') || fb.replace(/<[^>]+>/g, '').trim();
                if (thought) {
                    frictionEvents.push({
                        type: typeMatch ? typeMatch[1] : 'SUBTEXT_UNDER_RENDERED',
                        anchor: anchorMatch ? anchorMatch[1] : `${sceneContract.id}:p1`,
                        severity: sevMatch ? sevMatch[1] : 'MEDIUM',
                        readerThought: thought
                    });
                }
            });
            const parsedTakeaway = extractTag(blindRaw, 'TakeawaySummary') || '';
            if (parsedTakeaway) takeawaySummary = parsedTakeaway.trim();

            const compPrompt = `<AuthorIntent scene_id="${sceneContract.id}">
  <Objective>${escapeHarnessXml(sceneContract.objective)}</Objective>
  <PlannedValueShift start="${escapeHarnessXml(sceneContract.valueShift.startValence)}" end="${escapeHarnessXml(sceneContract.valueShift.endValence)}" />
  <ScheduledClues count="${(sceneContract.scheduledClues || []).length}" />
</AuthorIntent>
<SceneReaderExperienceLog>
${blindRaw}
</SceneReaderExperienceLog>
Compare <AuthorIntent> against <SceneReaderExperienceLog> and emit <IntentExecutionDivergenceReport>.`;
            const compRaw = await callAIFn(
                compPrompt,
                PROMPTS.intentExecutionComparatorAgent,
                false,
                `Editorial Harness: Intent-Execution Comparator (${sceneContract.displayCoord})`,
                'review'
            );
            const axisBlocks = extractTagList(compRaw, 'Axis') || [];
            axisBlocks.forEach((ab) => {
                const idMatch = ab.match(/id="([^"]+)"/i);
                const scoreMatch = ab.match(/score="([0-9.]+)"/i);
                if (idMatch && scoreMatch && axisScores[idMatch[1]] !== undefined) {
                    const val = parseFloat(scoreMatch[1]);
                    if (!isNaN(val)) axisScores[idMatch[1]] = Math.max(0, Math.min(1, val));
                }
            });
        } catch (err) {
            console.warn(
                `[Layer0BlindReader] Fallback to deterministic divergence on ${sceneContract.id}:`,
                err
            );
        }
    }

    const weights: Record<string, number> = {
        d1_causal: 0.25,
        d2_subtext: 0.2,
        d3_value_shift: 0.2,
        d4_epistemic: 0.2,
        d5_pacing: 0.15
    };
    const dWeighted = Object.entries(weights).reduce(
        (acc, [k, w]) => acc + (axisScores[k] || 0) * w,
        0
    );
    const dMax = Math.max(...Object.values(axisScores));
    const dTotal = Number(Math.max(0.0, Math.min(1.0, 0.65 * dWeighted + 0.35 * dMax)).toFixed(3));

    return {
        sceneId: sceneContract.id,
        displayCoord: sceneContract.displayCoord,
        beatWindowsCount: beatWindows.length,
        axisScores,
        dWeighted: Number(dWeighted.toFixed(3)),
        dMax: Number(dMax.toFixed(3)),
        dTotal,
        frictionEvents,
        takeawaySummary,
        memoryTraces
    };
}
