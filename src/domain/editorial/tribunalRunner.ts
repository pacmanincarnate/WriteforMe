/**
 * @module domain/editorial/tribunalRunner
 * Stage 2D Adversarial Tribunal rubric scoring and Phase 3 Three-Wave Edit Plan compiler.
 */

import { PROMPTS } from '@/prompts';
import { extractTag } from '@/utils';
import { normalizeIntentionalOverrides } from '@/domain/story';
import { escapeHarnessXml } from './xmlNormalization';
import type { AestheticConstitution, AuthorVoiceDNA, EditorialCallAIFn, FullManuscriptTelemetryReport } from './nlpTelemetryTypes';
import type { NarrativeStateGraph } from './stateGraphCompiler';
import type {
    CompiledThreeWaveEditPlan,
    EditPlanTransaction,
    EditorialTicket,
    EditorialWaveKey,
    InvestigationDossier,
    TribunalCase
} from './tribunalTypes';

/** Stage 2D Adversarial Editorial Tribunal scoring the 5-Axis Rubric across dossiers. */
export async function conveneAdversarialTribunal(
    dossiers: InvestigationDossier[],
    constitution?: Partial<AestheticConstitution> | null,
    _voiceDna?: AuthorVoiceDNA | null,
    _nsg?: NarrativeStateGraph | null,
    callAIFn: EditorialCallAIFn | null = null,
    useLLM = true
): Promise<{ tribunalCases: TribunalCase[]; verifiedTickets: EditorialTicket[] }> {
    void _voiceDna;
    void _nsg;
    const tribunalCases: TribunalCase[] = [];
    const verifiedTickets: EditorialTicket[] = [];
    const overrides = normalizeIntentionalOverrides(constitution?.intentionalOverrides) as Array<{
        scope?: string;
        rule_type?: string;
    }>;

    for (let i = 0; i < dossiers.length; i++) {
        const dos = dossiers[i];
        const isIgnored = overrides.some(
            (ov) =>
                (ov.scope === 'GLOBAL' || ov.scope === dos.sceneId || ov.scope === dos.startAnchor) &&
                (ov.rule_type === 'ALL' || dos.category.includes(String(ov.rule_type || '')))
        );

        let E =
            dos.citedEvidence && dos.citedEvidence.length > 0 && dos.citedEvidence[0].verbatimQuote
                ? 5
                : 3;
        let I = dos.proposedWave === 'WAVE_1_MACRO' ? 5 : dos.proposedWave === 'WAVE_2_MESO' ? 4 : 3;
        let D =
            (dos.layer0Divergence || 0) >= 0.35
                ? 5
                : (dos.layer0Divergence || 0) >= 0.22
                  ? 4
                  : 3;
        let C = isIgnored ? 1 : 5;
        let R = 4;
        let judgeVerdict = '';
        let judgeProblem = '';
        let judgeDirective = '';

        let prosecutorArg = `Grounded evidence at ${dos.startAnchor} confirms ${dos.category}: ${dos.rootCauseAnalysis}`;
        let defenseArg = isIgnored
            ? `Span ${dos.startAnchor} is explicitly protected by a .novelignore authorial override.`
            : `The passage in ${dos.displayCoord} carries established narrative context; any surgical edit must preserve the existing POV cadence and avoid over-explaining.`;
        let judicialRationale = isIgnored
            ? 'Constitutional Veto triggered: Span is protected by .novelignore.'
            : `Multi-layer evidence confirms a genuine craft/narrative defect at ${dos.startAnchor} that can be surgically repaired without voice flattening.`;

        if (useLLM && typeof callAIFn === 'function' && !isIgnored) {
            try {
                const tribPrompt = `<AestheticConstitutionSummary pov="${constitution?.narrativePOVContract?.globalType}" />\n<InvestigationDossier id="${dos.id}" category="${dos.category}" wave="${dos.proposedWave}" scene_id="${dos.sceneId}" start_anchor="${dos.startAnchor}" end_anchor="${dos.endAnchor}">\n  <RootCauseAnalysis>${escapeHarnessXml(dos.rootCauseAnalysis)}</RootCauseAnalysis>\n  <VerbatimQuote><![CDATA[${dos.citedEvidence?.[0]?.verbatimQuote || ''}]]></VerbatimQuote>\n  <ProposedRemediation>${escapeHarnessXml(dos.proposedRemediation)}</ProposedRemediation>\n</InvestigationDossier>\nDeliberate as Prosecutor, Defense, and ManagingEditorJudge and emit <TribunalDeliberationList>.`;
                const tribRaw = await callAIFn(
                    tribPrompt,
                    PROMPTS.editorialTribunalAgent,
                    false,
                    `Editorial Harness: Tribunal (${dos.id})`,
                    'review'
                );
                const pArg = extractTag(tribRaw, 'ProsecutorArgument') || '';
                const dArg = extractTag(tribRaw, 'DefenseArgument') || '';
                const jRat = extractTag(tribRaw, 'JudicialRationale') || '';
                if (pArg) prosecutorArg = pArg.trim();
                if (dArg) defenseArg = dArg.trim();
                if (jRat) judicialRationale = jRat.trim();

                const rubric = parseTribunalRubric(tribRaw);
                if (rubric) ({ E, I, D, C, R } = rubric);
                judgeVerdict = (tribRaw.match(
                    /<JudgeRuling[^>]*\bverdict=["'](APPROVED_FOR_COMPILATION|INFORMATIONAL_ONLY|VETOED_FALSE_POSITIVE|VETOED_LOW_PRIORITY)["']/i
                )?.[1] || '').toUpperCase();
                judgeProblem = (extractTag(tribRaw, 'ProblemStatement') || '').trim();
                judgeDirective = (extractTag(tribRaw, 'SurgicalDirective') || '').trim();
            } catch (e) {
                console.warn(`[Tribunal] Using deterministic rubric scoring for ${dos.id}:`, e);
            }
        }

        const priorityScore = Number(
            (5 * (1.5 * E + 1.5 * I + 1.2 * D + 0.8 * C + 1.0 * R - 6)).toFixed(1)
        );
        let verdict = 'APPROVED_FOR_COMPILATION';
        if (C <= 1 || E <= 2 || isIgnored) {
            verdict = 'VETOED_FALSE_POSITIVE';
        } else if (priorityScore < 35.0) {
            verdict = 'VETOED_LOW_PRIORITY';
        } else if (priorityScore < 45.0) {
            verdict = 'INFORMATIONAL_ONLY';
        }
        // The judge's own ruling can only make the outcome stricter: a judge who vetoes a case or
        // marks it informational is not overruled by scores that happen to add up to 45.
        if (
            verdict === 'APPROVED_FOR_COMPILATION' &&
            judgeVerdict &&
            judgeVerdict !== 'APPROVED_FOR_COMPILATION'
        ) {
            verdict = judgeVerdict;
        }

        const ticket: EditorialTicket = {
            id: `tkt_${i + 1}_${dos.sceneId}`,
            dossierId: dos.id,
            wave: dos.proposedWave,
            category: dos.category,
            sceneId: dos.sceneId,
            displayCoord: dos.displayCoord,
            startAnchor: dos.startAnchor,
            endAnchor: dos.endAnchor,
            verbatimOriginal: dos.citedEvidence?.[0]?.verbatimQuote || '',
            // The judge's ticket text is written for the editor and says what must be preserved;
            // the investigator's analysis is the fallback when the judge gave none.
            problemStatement: judgeProblem || dos.rootCauseAnalysis,
            surgicalDirective: judgeDirective || dos.proposedRemediation,
            rubricScores: { E, I, D, C, R },
            priorityScore,
            verdict
        };

        tribunalCases.push({
            dossierId: dos.id,
            prosecutorArgument: prosecutorArg,
            defenseArgument: defenseArg,
            judicialRationale,
            rubricScores: { E, I, D, C, R },
            priorityScore,
            verdict,
            ticket
        });

        if (verdict === 'APPROVED_FOR_COMPILATION') {
            verifiedTickets.push(ticket);
        }
    }

    return { tribunalCases, verifiedTickets };
}

/**
 * Reads the five tribunal rubric scores from <RubricScores>, in any attribute order and with
 * single or double quotes. The old pattern needed E, I, D, C, R in exactly that order, so a judge
 * that wrote them differently was silently replaced by the deterministic all-high scores.
 */
export function parseTribunalRubric(
    raw: unknown
): { E: number; I: number; D: number; C: number; R: number } | null {
    const tag = (typeof raw === 'string' ? raw : '').match(/<RubricScores\b[^>]*>/i)?.[0];
    if (!tag) return null;
    const read = (axis: string): number | null => {
        const m = tag.match(new RegExp(`\\b${axis}=["'](\\d+(?:\\.\\d+)?)["']`));
        return m ? Math.max(1, Math.min(5, Math.round(Number(m[1])))) : null;
    };
    const E = read('E');
    const I = read('I');
    const D = read('D');
    const C = read('C');
    const R = read('R');
    if (E === null || I === null || D === null || C === null || R === null) return null;
    return { E, I, D, C, R };
}

/** Phase 3 Compiler: merges overlapping paragraph tickets into Wave 1/2/3 transactions with 35% churn cap. */
export function compileThreeWaveEditPlan(
    verifiedTickets: EditorialTicket[],
    _nsg?: NarrativeStateGraph | null,
    fullTelemetry?: FullManuscriptTelemetryReport | null
): CompiledThreeWaveEditPlan {
    void _nsg;
    const sorted = [...(verifiedTickets || [])].sort((a, b) => b.priorityScore - a.priorityScore);
    const spanMap = new Map<string, EditPlanTransaction>();

    const waveRank: Record<EditorialWaveKey, number> = {
        WAVE_1_MACRO: 1,
        WAVE_2_MESO: 2,
        WAVE_3_MICRO: 3
    };
    sorted.forEach((tkt) => {
        const key = `${tkt.sceneId}::${tkt.startAnchor}`;
        if (!spanMap.has(key)) {
            spanMap.set(key, {
                transactionId: `tx_${tkt.wave.toLowerCase()}_${tkt.sceneId}_${spanMap.size + 1}`,
                wave: tkt.wave,
                sceneId: tkt.sceneId,
                displayCoord: tkt.displayCoord,
                startAnchor: tkt.startAnchor,
                endAnchor: tkt.endAnchor,
                verbatimOriginal: tkt.verbatimOriginal,
                priorityScore: tkt.priorityScore,
                tickets: [tkt],
                combinedDirective: tkt.surgicalDirective,
                combinedProblem: tkt.problemStatement,
                status: 'PENDING',
                gateResults: null,
                patchedXml: null,
                patchedProseSpan: null
            });
        } else {
            const existing = spanMap.get(key)!;
            existing.tickets.push(tkt);
            if ((waveRank[tkt.wave] || 3) < (waveRank[existing.wave] || 3)) {
                existing.wave = tkt.wave;
            }
            existing.priorityScore = Math.max(existing.priorityScore, tkt.priorityScore);
            if (!existing.combinedDirective.includes(tkt.surgicalDirective)) {
                existing.combinedDirective += ` ALSO: ${tkt.surgicalDirective}`;
                existing.combinedProblem += ` | ${tkt.problemStatement}`;
            }
        }
    });

    const allTransactions = Array.from(spanMap.values());
    const wave1 = allTransactions.filter((tx) => tx.wave === 'WAVE_1_MACRO');
    const wave2 = allTransactions.filter((tx) => tx.wave === 'WAVE_2_MESO');
    let wave3 = allTransactions.filter((tx) => tx.wave === 'WAVE_3_MICRO');

    const sceneParaCounts: Record<string, number> = {};
    (fullTelemetry?.scenesList || []).forEach((sc) => {
        sceneParaCounts[sc.sceneId] = Math.max(1, sc.normalized.paragraphs.length);
    });
    const sceneTouchedCount: Record<string, number> = {};
    wave1.concat(wave2).forEach((tx) => {
        sceneTouchedCount[tx.sceneId] = (sceneTouchedCount[tx.sceneId] || 0) + 1;
    });
    wave3 = wave3.filter((tx) => {
        const totalP = sceneParaCounts[tx.sceneId] || 10;
        const currentTouched = sceneTouchedCount[tx.sceneId] || 0;
        if ((currentTouched + 1) / totalP <= 0.35 || currentTouched === 0) {
            sceneTouchedCount[tx.sceneId] = currentTouched + 1;
            return true;
        }
        return false;
    });

    const xml = `<CompiledEditPlan total_transactions="${wave1.length + wave2.length + wave3.length}">
  <ExecutionWave wave_id="1" name="MACRO_AND_CAUSAL_WIRING" specialist_agent="MacroStructuralArchitectAgent" transaction_count="${wave1.length}">
${wave1.map((tx) => `    <AtomicEditTransaction id="${tx.transactionId}" scene_id="${tx.sceneId}" start_anchor="${tx.startAnchor}" end_anchor="${tx.endAnchor}" priority="${tx.priorityScore}">\n      <Directive>${escapeHarnessXml(tx.combinedDirective)}</Directive>\n    </AtomicEditTransaction>`).join('\n')}
  </ExecutionWave>
  <ExecutionWave wave_id="2" name="MESO_SCENE_SURGERY" specialist_agent="MesoSceneSurgeonAgent" transaction_count="${wave2.length}">
${wave2.map((tx) => `    <AtomicEditTransaction id="${tx.transactionId}" scene_id="${tx.sceneId}" start_anchor="${tx.startAnchor}" end_anchor="${tx.endAnchor}" priority="${tx.priorityScore}">\n      <Directive>${escapeHarnessXml(tx.combinedDirective)}</Directive>\n    </AtomicEditTransaction>`).join('\n')}
  </ExecutionWave>
  <ExecutionWave wave_id="3" name="MICRO_PROSE_POLISH" specialist_agent="MicroLineStylistAgent" transaction_count="${wave3.length}">
${wave3.map((tx) => `    <AtomicEditTransaction id="${tx.transactionId}" scene_id="${tx.sceneId}" start_anchor="${tx.startAnchor}" end_anchor="${tx.endAnchor}" priority="${tx.priorityScore}">\n      <Directive>${escapeHarnessXml(tx.combinedDirective)}</Directive>\n    </AtomicEditTransaction>`).join('\n')}
  </ExecutionWave>
</CompiledEditPlan>`;

    return {
        waves: [
            {
                waveId: 1,
                waveKey: 'WAVE_1_MACRO',
                name: 'MACRO_AND_CAUSAL_WIRING',
                specialistAgent: 'MacroStructuralArchitectAgent',
                transactions: wave1
            },
            {
                waveId: 2,
                waveKey: 'WAVE_2_MESO',
                name: 'MESO_SCENE_SURGERY',
                specialistAgent: 'MesoSceneSurgeonAgent',
                transactions: wave2
            },
            {
                waveId: 3,
                waveKey: 'WAVE_3_MICRO',
                name: 'MICRO_PROSE_POLISH',
                specialistAgent: 'MicroLineStylistAgent',
                transactions: wave3
            }
        ],
        allTransactions: [...wave1, ...wave2, ...wave3],
        xml
    };
}
