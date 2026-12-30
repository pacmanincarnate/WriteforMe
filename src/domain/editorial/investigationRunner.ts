/**
 * @module domain/editorial/investigationRunner
 * Stage 2C Autonomous Investigation dossier synthesis across NSG, telemetry, and Layer 0 logs.
 */

import { resolveEntityDisplayName } from '@/domain/continuity';
import { isAllowedPhrase } from './novelIgnore';
import type { EditorialStoryInput } from './xmlNormalization';
import type { FullManuscriptTelemetryReport, SlopViolationItem } from './nlpTelemetryTypes';
import type { NarrativeStateGraph } from './stateGraphCompiler';
import type { Layer0EvaluationReport } from './stateGraphEvaluation';
import { createHarnessInspectionTools } from './harnessInspectionTools';
import type { InvestigationDossier } from './tribunalTypes';

/** Quotes up to three phrases. "Shiver ran" is left out beside "shiver ran down". */
const quoted = (phrases: string[]): string =>
    [...new Set(phrases)]
        .filter((phrase, _, all) => !all.some((other) => other !== phrase && other.toLowerCase().includes(phrase.toLowerCase())))
        .slice(0, 3)
        .map((phrase) => `“${phrase.trim()}”`)
        .join(', ');

const FRICTION_SUMMARIES: Record<string, string> = {
    WHITE_ROOM_DISORIENTATION: 'The place drops out of view',
    UNEARNED_CAPITULATION: 'The scene ends where it began',
    SUBTEXT_UNDER_RENDERED: 'Says out loud what the scene should show',
    SCENE_CLOSER_CLICHE: 'Stock scene ending'
};

/** Synthesizes grounded `<InvestigationDossier>` packets from NSG, telemetry, and Layer 0 logs. */
export async function runAutonomousInvestigationStage(
    story: EditorialStoryInput | null | undefined,
    nsg: NarrativeStateGraph | null | undefined,
    fullTelemetry: FullManuscriptTelemetryReport | null | undefined,
    layer0Map: Record<string, Layer0EvaluationReport> | null | undefined,
    /** What the author never wants polished. */
    rules: Array<Record<string, unknown>> = []
) {
    const scenesList = fullTelemetry?.scenesList || [];
    const telemetryMap = fullTelemetry?.sceneTelemetryMap || {};
    const tools = createHarnessInspectionTools(story, nsg, fullTelemetry, layer0Map);
    const dossiers: InvestigationDossier[] = [];

    scenesList.forEach((sc) => {
        const scId = sc.sceneId;
        const tel = telemetryMap[scId];
        const l0 = layer0Map?.[scId];
        const contract = (nsg?.sceneContracts || []).find((c) => c.id === scId);

        const evaporatedClues = (l0?.memoryTraces || []).filter(
            (m) => m.type === 'CHEKHOV_CLUE' && m.toScene === scId && m.evaporated
        );
        if (evaporatedClues.length > 0) {
            const clue = evaporatedClues[0];
            const setupSc = scenesList.find((s) => s.sceneId === clue.fromScene) || sc;
            const setupPara = setupSc.normalized.paragraphs[0] || sc.normalized.paragraphs[0];
            if (setupPara) {
                dossiers.push({
                    id: `dos_macro_${setupSc.sceneId}_clue`,
                    hypothesisId: `hyp_macro_${setupSc.sceneId}`,
                    category: 'CAUSAL_OR_SETUP_DEFECT',
                    summary: `Easy to forget before it pays off: ${clue.label}`,
                    proposedWave: 'WAVE_1_MACRO',
                    sceneId: setupSc.sceneId,
                    displayCoord: setupSc.displayCoord,
                    startAnchor: setupPara.id,
                    endAnchor: setupPara.id,
                    rootCauseAnalysis: `Chekhov payoff in ${sc.displayCoord} ("${clue.label}") has low reader memory retention (salience=${clue.salience}). The upstream setup in ${setupSc.displayCoord} requires a tactile or behavioral clue anchor.`,
                    citedEvidence: [
                        {
                            sourceTool: 'get_epistemic_ledger',
                            anchor: setupPara.id,
                            verbatimQuote: setupPara.text
                        }
                    ],
                    proposedRemediation: `Weave a subtle, concrete sensory or behavioral setup for "${clue.label}" into ${setupPara.id} without breaking POV or spoiling the reveal.`,
                    layer0Divergence: l0?.dTotal || 0.35
                });
            }
        }

        if (l0 && (l0.dTotal >= 0.26 || l0.frictionEvents.length > 0)) {
            const primaryFriction = l0.frictionEvents[0];
            const targetAnchor =
                primaryFriction?.anchor || contract?.valueShift?.turningPointAnchor || `${scId}:p1`;
            const paraPrefix = targetAnchor.split(':s')[0];
            const targetPara =
                sc.normalized.paragraphs.find((p) => p.id === paraPrefix) ||
                sc.normalized.paragraphs[Math.min(1, sc.normalized.paragraphs.length - 1)] ||
                sc.normalized.paragraphs[0];
            if (targetPara) {
                dossiers.push({
                    id: `dos_meso_${scId}_${dossiers.length + 1}`,
                    hypothesisId: `hyp_meso_${scId}`,
                    category: primaryFriction?.type || 'SUBTEXT_OR_EARNEDNESS_DEFECT',
                    summary: FRICTION_SUMMARIES[primaryFriction?.type || ''] || 'A first-time reader may stumble here',
                    proposedWave: 'WAVE_2_MESO',
                    sceneId: scId,
                    displayCoord: sc.displayCoord,
                    startAnchor: targetPara.id,
                    endAnchor: targetPara.id,
                    rootCauseAnalysis: primaryFriction
                        ? `Layer 0 Reader Sandbox flagged ${primaryFriction.type} at ${primaryFriction.anchor} (Scene D_total=${l0.dTotal}): "${primaryFriction.readerThought}"`
                        : `Intent-Execution Divergence is elevated (D_total=${l0.dTotal}) across the scene's value shift (${contract?.valueShift?.startValence} -> ${contract?.valueShift?.endValence}).`,
                    citedEvidence: [
                        {
                            sourceTool: 'diff_intent_vs_naive_reader',
                            anchor: targetPara.id,
                            verbatimQuote: targetPara.text
                        }
                    ],
                    proposedRemediation: `Dramatize the interpersonal tension and value shift (${contract?.valueShift?.startValence} -> ${contract?.valueShift?.endValence}) through physical micro-actions, environmental friction, and subtextual dialogue in ${targetPara.id}.`,
                    layer0Divergence: l0.dTotal
                });
            }
        }

        Object.entries(tel?.characterVoiceMetrics || {}).forEach(([spkId, vMetric]) => {
            if ((vMetric.driftDistance || 0) > 1.35) {
                const spkPara = sc.normalized.paragraphs.find((p) =>
                    p.sentences.some((s) => s.speaker_ref === spkId)
                );
                if (spkPara) {
                    dossiers.push({
                        id: `dos_voice_${scId}_${spkId}`,
                        hypothesisId: `hyp_voice_${scId}`,
                        category: 'VOICE_DRIFT',
                        summary: `Does not sound like ${resolveEntityDisplayName(spkId, story as Parameters<typeof resolveEntityDisplayName>[1])}`,
                        proposedWave: 'WAVE_2_MESO',
                        sceneId: scId,
                        displayCoord: sc.displayCoord,
                        startAnchor: spkPara.id,
                        endAnchor: spkPara.id,
                        rootCauseAnalysis: `Character "${spkId}" exhibits stylometric voice drift D_self=${vMetric.driftDistance} (> 1.35 threshold) in ${sc.displayCoord}.`,
                        citedEvidence: [
                            {
                                sourceTool: 'extract_dialogue_slice',
                                anchor: spkPara.id,
                                verbatimQuote: spkPara.text
                            }
                        ],
                        proposedRemediation: `Adjust "${spkId}" dialogue cadence in ${spkPara.id} to match their 8D VoiceSignatureContract without altering plot meaning.`,
                        layer0Divergence: l0?.dTotal || 0.22
                    });
                }
            }
        });

        const slopParaMap = new Map<
            string,
            {
                para: (typeof sc.normalized.paragraphs)[number];
                priorityRank: number;
                items: SlopViolationItem[];
            }
        >();
        const addSlopToPara = (sv: SlopViolationItem, priorityRank: number): void => {
            if (isAllowedPhrase(sv.phrase, rules)) return;
            const paraId = sv.paragraphId || String(sv.anchor || `${scId}:p1`).split(':s')[0];
            const targetPara =
                sc.normalized.paragraphs.find((p) => p.id === paraId) ||
                sc.normalized.paragraphs[0];
            if (!targetPara) return;
            if (!slopParaMap.has(targetPara.id)) {
                slopParaMap.set(targetPara.id, { para: targetPara, priorityRank, items: [] });
            }
            const entry = slopParaMap.get(targetPara.id)!;
            entry.priorityRank = Math.min(entry.priorityRank, priorityRank);
            if (
                !entry.items.some(
                    (it) => it.phrase.toLowerCase() === String(sv.phrase || '').toLowerCase()
                )
            ) {
                entry.items.push(sv);
            }
        };

        (tel?.hardSlopViolations || []).forEach((sv) => addSlopToPara(sv, 1));
        (tel?.closerViolations || []).forEach((sv) => addSlopToPara(sv, 2));
        (tel?.slopViolations || []).forEach((sv) => {
            if (sv.severity !== 'hard' && !sv.isTrailingCloser) addSlopToPara(sv, 3);
        });

        const sortedSlopParas = Array.from(slopParaMap.values()).sort(
            (a, b) => a.priorityRank - b.priorityRank || b.items.length - a.items.length
        );
        sortedSlopParas.slice(0, 4).forEach((group) => {
            const hasCloser = group.items.some((it) => it.isTrailingCloser);
            const hasHard = group.items.some((it) => it.severity === 'hard');
            const phraseSummary = group.items
                .map((it) => `"${it.phrase}" [${it.category}]`)
                .join(', ');
            const cat = hasCloser ? 'SCENE_CLOSER_SLOP' : 'FORBIDDEN_SLOP_PHRASE';
            dossiers.push({
                id: `dos_micro_slop_${scId}_${group.para.id}_${dossiers.length + 1}`,
                hypothesisId: `hyp_micro_slop_${scId}_${group.para.id}`,
                category: cat,
                summary: `${hasCloser ? 'Stock scene ending' : 'Stock wording'}: ${quoted(group.items.map((it) => it.phrase))}`,
                proposedWave: 'WAVE_3_MICRO',
                sceneId: scId,
                displayCoord: sc.displayCoord,
                startAnchor: group.para.id,
                endAnchor: group.para.id,
                rootCauseAnalysis: hasCloser
                    ? `Scene-closing tell(s) detected in final sentences (${phraseSummary}) at ${group.para.id}.`
                    : `AI slop scanner detected ${hasHard ? 'hard defect(s)' : 'clustered cliché(s)'} (${phraseSummary}) at ${group.para.id}.`,
                citedEvidence: [
                    {
                        sourceTool: 'run_prose_telemetry',
                        anchor: group.items[0].anchor || group.para.id,
                        verbatimQuote: group.para.text
                    }
                ],
                proposedRemediation: hasCloser
                    ? `Replace the generic scene-closing tell(s) (${group.items.map((it) => `"${it.phrase}"`).join(', ')}) in ${group.para.id} with grounded physical action, concrete sensory detail, or unresolved tension.`
                    : `Replace ${group.items.map((it) => `"${it.phrase}"`).join(', ')} in ${group.para.id} with fresh, concrete, POV-grounded detail adhering to AuthorVoiceDNA.`,
                layer0Divergence: l0?.dTotal || (hasHard || hasCloser ? 0.25 : 0.18)
            });
        });

        const somaticTotal = (tel?.somaticCrutches || []).reduce((acc, c) => acc + (c.count || 0), 0);
        const repeatedSomatic =
            (tel?.somaticCrutches || []).find((c) => c.count >= 2) ||
            (somaticTotal >= 3 ? (tel?.somaticCrutches || [])[0] : null);
        if (repeatedSomatic && repeatedSomatic.anchors?.length > 0) {
            const targetAnchor = repeatedSomatic.anchors[repeatedSomatic.anchors.length - 1];
            const paraId = String(targetAnchor).split(':s')[0];
            const targetPara =
                sc.normalized.paragraphs.find((p) => p.id === paraId) || sc.normalized.paragraphs[0];
            if (targetPara && !slopParaMap.has(targetPara.id)) {
                dossiers.push({
                    id: `dos_micro_somatic_${scId}_${dossiers.length + 1}`,
                    hypothesisId: `hyp_micro_somatic_${scId}`,
                    category: 'SOMATIC_CRUTCH_CLUSTER',
                    summary: `Same body reaction again: ${repeatedSomatic.label.replace(' / ', ' or ')}`,
                    proposedWave: 'WAVE_3_MICRO',
                    sceneId: scId,
                    displayCoord: sc.displayCoord,
                    startAnchor: targetPara.id,
                    endAnchor: targetPara.id,
                    rootCauseAnalysis: `Repeated somatic cliché "${repeatedSomatic.label}" (${repeatedSomatic.count}x in scene; ${somaticTotal} total somatic crutch hits) at ${targetAnchor}.`,
                    citedEvidence: [
                        {
                            sourceTool: 'run_prose_telemetry',
                            anchor: targetAnchor,
                            verbatimQuote: targetPara.text
                        }
                    ],
                    proposedRemediation: `Replace the repeated "${repeatedSomatic.label}" crutch in ${targetPara.id} with an idiosyncratic physical behavior, environmental interaction, or vocal shift.`,
                    layer0Divergence: l0?.dTotal || 0.19
                });
            }
        }

        const nxbHits = (tel?.rhetoricalViolations || []).filter(
            (r) => r.categoryId === 'not_x_but_y'
        );
        const triHits = (tel?.rhetoricalViolations || []).filter((r) => r.categoryId === 'triad');
        const targetRhet = triHits[0] || (nxbHits.length >= 2 ? nxbHits[0] : null);
        if (targetRhet) {
            const paraId =
                targetRhet.paragraphId || String(targetRhet.anchor || '').split(':s')[0];
            const targetPara = sc.normalized.paragraphs.find((p) => p.id === paraId);
            if (targetPara && !slopParaMap.has(targetPara.id)) {
                dossiers.push({
                    id: `dos_micro_rhet_${scId}_${dossiers.length + 1}`,
                    hypothesisId: `hyp_micro_rhet_${scId}`,
                    category: 'RHETORICAL_SLOP',
                    summary: `Repeated sentence pattern: ${quoted([targetRhet.phrase])}`,
                    proposedWave: 'WAVE_3_MICRO',
                    sceneId: scId,
                    displayCoord: sc.displayCoord,
                    startAnchor: targetPara.id,
                    endAnchor: targetPara.id,
                    rootCauseAnalysis:
                        targetRhet.categoryId === 'triad'
                            ? `Repetitive 3-beat triad anaphora "${targetRhet.phrase}" detected at ${targetRhet.anchor}.`
                            : `Repeated "Not X, but Y" antithesis crutch (${nxbHits.length}x in scene, e.g. "${targetRhet.phrase}") at ${targetRhet.anchor}.`,
                    citedEvidence: [
                        {
                            sourceTool: 'run_prose_telemetry',
                            anchor: targetRhet.anchor,
                            verbatimQuote: targetPara.text
                        }
                    ],
                    proposedRemediation: `Restructure ${targetPara.id} to replace mechanical antithesis/triad symmetry with direct concrete statement or action.`,
                    layer0Divergence: l0?.dTotal || 0.17
                });
            }
        }

        if ((tel?.povHeadHops || []).length > 0) {
            const hh = tel!.povHeadHops[0];
            const paraId = hh.anchor.split(':s')[0];
            const targetPara =
                sc.normalized.paragraphs.find((p) => p.id === paraId) || sc.normalized.paragraphs[0];
            if (targetPara) {
                dossiers.push({
                    id: `dos_micro_pov_${scId}_${dossiers.length + 1}`,
                    hypothesisId: `hyp_micro_pov_${scId}`,
                    category: 'POV_HEAD_HOP',
                    summary: `Steps into the head of ${hh.non_pov_character}`,
                    proposedWave: 'WAVE_3_MICRO',
                    sceneId: scId,
                    displayCoord: sc.displayCoord,
                    startAnchor: targetPara.id,
                    endAnchor: targetPara.id,
                    rootCauseAnalysis: `POV Head-Hop violation at ${hh.anchor}: non-POV character "${hh.non_pov_character}" is given direct internal mental access in "${hh.pov_character}"'s close POV.`,
                    citedEvidence: [
                        {
                            sourceTool: 'run_prose_telemetry',
                            anchor: hh.anchor,
                            verbatimQuote: targetPara.text
                        }
                    ],
                    proposedRemediation: `Externalize "${hh.non_pov_character}"'s internal state in ${targetPara.id} into observable physical cues perceived through "${hh.pov_character}"'s lens.`,
                    layer0Divergence: l0?.dTotal || 0.25
                });
            }
        }

        if (
            (tel?.filterWordMatches || []).length >= 2 ||
            (tel?.lexicalEchoes || []).length > 0 ||
            (tel?.monotonousClusters || []).length > 0 ||
            (tel?.punctuationCollapse || []).length > 0 ||
            (tel?.questionFreeDialogue || []).length > 0
        ) {
            const targetEcho = (tel?.lexicalEchoes || [])[0];
            const targetMonotonous = (tel?.monotonousClusters || [])[0];
            const targetFilter = (tel?.filterWordMatches || [])[0];
            const targetPunct = (tel?.punctuationCollapse || [])[0];
            const targetQfd = (tel?.questionFreeDialogue || [])[0];

            const rawAnc =
                targetEcho?.second_anchor ||
                targetMonotonous?.start_anchor ||
                targetFilter?.anchor ||
                targetPunct?.anchor ||
                targetQfd?.anchor ||
                `${scId}:p1`;
            const paraId = rawAnc.split(':s')[0];
            const targetPara =
                sc.normalized.paragraphs.find((p) => p.id === paraId) || sc.normalized.paragraphs[0];
            if (targetPara) {
                const desc = targetEcho?.lemma
                    ? `High-salience lexical echo "${targetEcho.lemma}" (S_echo=${targetEcho.echo_salience_score}, distance=${targetEcho.token_distance} tokens)`
                    : targetMonotonous?.window_cv !== undefined
                      ? `Monotonous sentence rhythm cluster (5-sentence CV=${targetMonotonous.window_cv} < 0.22)`
                      : targetPunct?.categoryId === 'punctuation_collapse'
                        ? '500-word span lacks punctuation variety (no semicolon, colon, ellipsis, or question mark)'
                        : targetQfd?.categoryId === 'question_free_dialogue'
                          ? 'Dialogue scene contains no questions ("?") — characters are declaring without probing each other'
                          : `Elevated perceptual filter-word density (${tel?.filterWordDensityPer1k}/1k words, e.g. "${targetFilter?.verb}") inflating psychic distance (PD=${tel?.meanPsychicDistance})`;
                const summary = targetEcho?.lemma
                    ? `Repeated word: ${quoted([targetEcho.lemma])}`
                    : targetMonotonous?.window_cv !== undefined
                      ? 'Five sentences in a row with the same rhythm'
                      : targetPunct
                        ? 'A long stretch with nothing but commas and full stops'
                        : targetQfd
                          ? 'A conversation in which nobody asks anything'
                          : `Keeps the reader at a distance: ${quoted([targetFilter?.verb || ''])}`;
                dossiers.push({
                    id: `dos_micro_craft_${scId}_${dossiers.length + 1}`,
                    hypothesisId: `hyp_micro_craft_${scId}`,
                    category: 'CADENCE_OR_ECHO_DEFECT',
                    summary,
                    proposedWave: 'WAVE_3_MICRO',
                    sceneId: scId,
                    displayCoord: sc.displayCoord,
                    startAnchor: targetPara.id,
                    endAnchor: targetPara.id,
                    rootCauseAnalysis: desc,
                    citedEvidence: [
                        {
                            sourceTool: 'run_prose_telemetry',
                            anchor: targetPara.id,
                            verbatimQuote: targetPara.text
                        }
                    ],
                    proposedRemediation: `Polish syntax and diction in ${targetPara.id} to eliminate filter verbs/echoes and restore sentence rhythm variation while keeping plot and dialogue invariant.`,
                    layer0Divergence: l0?.dTotal || 0.16
                });
            }
        }
    });

    if (dossiers.length === 0 && scenesList.length > 0) {
        const sc0 = scenesList[0];
        const p0 = sc0.normalized.paragraphs[0];
        if (p0) {
            dossiers.push({
                id: `dos_micro_polish_${sc0.sceneId}`,
                hypothesisId: `hyp_micro_polish_${sc0.sceneId}`,
                category: 'CADENCE_OR_ECHO_DEFECT',
                summary: 'The opening paragraph could be sharper',
                proposedWave: 'WAVE_3_MICRO',
                sceneId: sc0.sceneId,
                displayCoord: sc0.displayCoord,
                startAnchor: p0.id,
                endAnchor: p0.id,
                rootCauseAnalysis: `Opening paragraph cadence and sensory immediacy audit in ${sc0.displayCoord} (baseline PD=${telemetryMap[sc0.sceneId]?.meanPsychicDistance || 2.1}).`,
                citedEvidence: [
                    { sourceTool: 'read_scene_span', anchor: p0.id, verbatimQuote: p0.text }
                ],
                proposedRemediation: `Sharpen sensory immediacy and syntactic cadence in ${p0.id} while strictly preserving all narrative facts and AuthorVoiceDNA.`,
                layer0Divergence: layer0Map?.[sc0.sceneId]?.dTotal || 0.15
            });
        }
    }

    return { dossiers, tools };
}
