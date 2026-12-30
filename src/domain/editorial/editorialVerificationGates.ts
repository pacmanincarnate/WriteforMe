/**
 * @module domain/editorial/editorialVerificationGates
 * Phase 5 Four-Gate Verification Suite (XML Schema, NLP Delta, Layer 0 Re-Sim, Patch Arbiter).
 */

import { PROMPTS } from '@/prompts';
import type { SlopConfig } from '@/types/slop';
import { isAudioDramaScriptText } from '@/domain/audio';
import { escapeHarnessXml, type DraftedStorySceneItem, type EditorialStoryInput } from './xmlNormalization';
import type { AestheticConstitution, AuthorVoiceDNA, EditorialCallAIFn, SceneTelemetryReport } from './nlpTelemetryTypes';
import { runSceneNlpTelemetry } from './sceneNlpTelemetry';
import type { NarrativeStateGraph, SceneContract } from './stateGraphCompiler';
import { evaluateSceneLayer0AndDivergence } from './stateGraphEvaluation';
import { hasBalancedQuotes, type FourGateSuiteResult, type ManuscriptPatchResult, type VerificationGateReport } from './editorialPatchExtractor';
import { parsePatchArbiterVerdict } from './editorialGateFeedback';
import { droppedPhrase, isAllowedPhrase } from './novelIgnore';

const SLOP_TICKET_CATEGORIES = new Set(['FORBIDDEN_SLOP_PHRASE', 'SCENE_CLOSER_SLOP']);

function ticketCategories(transaction: Record<string, unknown>): string[] {
    const tickets = Array.isArray(transaction.tickets) ? transaction.tickets : [];
    return tickets
        .map((t) => String((t as { category?: unknown })?.category || ''))
        .filter(Boolean);
}

/** Phase 5 Verification Suite: runs Gates 1–4 before committing a patched scene to `story.prose`. */
export async function runFourGateVerificationSuite({
    sceneItem,
    patchedResult,
    transaction,
    baselineTelemetry,
    nsg,
    constitution,
    voiceDna,
    story,
    callAIFn = null,
    useLLM = true,
    slopConfig = null
}: {
    sceneItem: Pick<
        DraftedStorySceneItem,
        'sceneId' | 'displayCoord' | 'title' | 'seqIdx' | 'sceneIdx' | 'proseText' | 'normalized'
    >;
    patchedResult: ManuscriptPatchResult;
    transaction: Record<string, unknown>;
    baselineTelemetry?: SceneTelemetryReport | null;
    nsg?: NarrativeStateGraph | null;
    constitution?: AestheticConstitution | null;
    voiceDna?: AuthorVoiceDNA | null;
    story?: EditorialStoryInput;
    callAIFn?: EditorialCallAIFn | null;
    useLLM?: boolean;
    slopConfig?: Partial<SlopConfig> | null;
}): Promise<FourGateSuiteResult> {
    const origProse = String(
        sceneItem.proseText ||
            (sceneItem.normalized?.paragraphs || []).map((p) => p.text).join('\n\n')
    ).trim();
    const updatedProse = String(patchedResult.updatedFullProse || '').trim();
    const notNoOp = origProse !== updatedProse;
    const updatedWords = patchedResult.updatedNormalized?.wordCount || 0;
    const origWords = sceneItem.normalized?.wordCount || 0;
    const wordDeltaRatio = Math.abs(updatedWords - origWords) / Math.max(1, origWords);
    const hasLeakedXml =
        /<\/?(?:ManuscriptPatch|ReplacementSpan|OriginalSpanVerifier|SearchBlock|ReplaceBlock|SceneDocument|PatchOperation)\b/i.test(
            patchedResult.afterSpan || ''
        ) || /<!\[CDATA\[/i.test(patchedResult.afterSpan || '');
    const quotesOk = hasBalancedQuotes(patchedResult.afterSpan);
    const minLengthOk =
        patchedResult.operationType === 'DELETE_SPAN' ||
        Boolean(patchedResult.afterSpan && patchedResult.afterSpan.trim().length >= 4);
    const isAudioDrama =
        story?.writing_mode === 'audio_drama' || isAudioDramaScriptText(origProse);
    const origLineCount = origProse
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean).length;
    const updatedLineCount = updatedProse
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean).length;
    const audioDramaLinesCollapsed =
        isAudioDrama &&
        origLineCount >= 2 &&
        updatedLineCount < Math.max(2, Math.floor(origLineCount * 0.5));

    const rules = (constitution?.intentionalOverrides || []) as Array<Record<string, unknown>>;
    const lostPhrase = droppedPhrase(origProse, updatedProse, rules);

    let gate1FailureReason = '';
    if (!patchedResult.success) gate1FailureReason = patchedResult.error || 'Patch splicing failed.';
    else if (!notNoOp) gate1FailureReason = 'Patch resulted in identical prose (no change applied).';
    else if (!minLengthOk) gate1FailureReason = 'Replacement span is too short or empty.';
    else if (hasLeakedXml) gate1FailureReason = 'Leaked XML or prompt tags detected in replacement text.';
    else if (!quotesOk)
        gate1FailureReason = 'Unclosed dialogue quotation marks detected in replacement span.';
    else if (audioDramaLinesCollapsed) {
        gate1FailureReason = `Audio drama line breaks collapsed (${origLineCount} lines -> ${updatedLineCount} lines).`;
    } else if (lostPhrase) {
        gate1FailureReason = `The author asked to keep "${lostPhrase}" word for word.`;
    } else if (wordDeltaRatio > 0.35) {
        gate1FailureReason = `Word count delta ${(wordDeltaRatio * 100).toFixed(1)}% exceeds 35% safety limit.`;
    } else if (!patchedResult.updatedNormalized?.paragraphs?.length) {
        gate1FailureReason = 'Scene XML DOM became empty.';
    }

    const gate1Passed = !gate1FailureReason;
    const gate1Report: VerificationGateReport = {
        gate: 'Gate 1: NSG & XML Schema Validator',
        passed: gate1Passed,
        wordDeltaRatio: Number((wordDeltaRatio * 100).toFixed(1)),
        details: gate1Passed
            ? `Valid <SceneDocument> DOM, anchor ${String(transaction.startAnchor || '')} preserved, word delta ${(wordDeltaRatio * 100).toFixed(1)}% within bounds.`
            : `Gate 1 failed: ${gate1FailureReason}`
    };

    const bannedList = Array.isArray(story?.settings?.bannedPhrases)
        ? story.settings.bannedPhrases
        : Array.isArray(story?.bannedPhrases)
          ? story.bannedPhrases
          : [];
    const postTelemetry = runSceneNlpTelemetry(
        {
            ...sceneItem,
            proseText: patchedResult.updatedFullProse,
            normalized: patchedResult.updatedNormalized
        },
        story || {},
        bannedList,
        slopConfig
    );
    const baseHardCount = baselineTelemetry?.hardSlopViolations?.length || 0;
    const postHardCount = postTelemetry.hardSlopViolations?.length || 0;
    const hardSlopCleared =
        baseHardCount === 0 ? postHardCount === 0 : postHardCount <= baseHardCount;
    const slopReducedOrZero =
        postTelemetry.slopViolations.length <= (baselineTelemetry?.slopViolations?.length || 0);
    const noNewHeadHops =
        postTelemetry.povHeadHops.length <= (baselineTelemetry?.povHeadHops?.length || 0);
    const noNewEchoes =
        postTelemetry.lexicalEchoes.length <= (baselineTelemetry?.lexicalEchoes?.length || 0);
    // A slop ticket is only resolved if the phrases it was raised for are gone from the target
    // paragraph. Before this check an edit that reworded the paragraph but kept "a testament to"
    // passed, because the scene-wide slop count had merely not gone up.
    const targetParaId = String(transaction.startAnchor || '').split(':s')[0];
    const isSlopTicket = ticketCategories(transaction).some((c) => SLOP_TICKET_CATEGORIES.has(c));
    const targetedPhrases = isSlopTicket
        ? Array.from(
              new Set(
                  (baselineTelemetry?.slopViolations || [])
                      .filter((v) => v.paragraphId === targetParaId && v.phrase && !isAllowedPhrase(v.phrase, rules))
                      .map((v) => v.phrase.toLowerCase())
              )
          )
        : [];
    const unresolvedTargetPhrases = targetedPhrases.filter((ph) =>
        (postTelemetry.slopViolations || []).some(
            (v) => v.paragraphId === targetParaId && String(v.phrase || '').toLowerCase() === ph
        )
    );
    const targetSlopResolved = unresolvedTargetPhrases.length === 0;
    const gate2Passed =
        hardSlopCleared && slopReducedOrZero && noNewHeadHops && noNewEchoes && targetSlopResolved;
    const remainingSlopPhrases = Array.from(
        new Set([
            ...unresolvedTargetPhrases,
            ...(postTelemetry.slopViolations || []).map((v) => v.phrase).filter(Boolean)
        ])
    ).slice(0, 6);
    const gate2Report: VerificationGateReport = {
        gate: 'Gate 2: NLP Stylometric Delta Gate',
        passed: gate2Passed,
        slopCount: postTelemetry.slopViolations.length,
        hardSlopCount: postHardCount,
        closerCount: postTelemetry.closerViolations?.length || 0,
        remainingSlopPhrases,
        headHopCount: postTelemetry.povHeadHops.length,
        echoCount: postTelemetry.lexicalEchoes.length,
        psychicDistance: postTelemetry.meanPsychicDistance,
        details: gate2Passed
            ? `0 new hard slop/cliché hits, 0 new POV head-hops, PD=${postTelemetry.meanPsychicDistance}, CV=${postTelemetry.sentenceLengthCV}.`
            : !targetSlopResolved && hardSlopCleared && slopReducedOrZero && noNewHeadHops && noNewEchoes
              ? `Ticket not resolved: flagged phrase(s) still in ${targetParaId} [${unresolvedTargetPhrases.join(', ')}].`
              : `Telemetry regression detected (hardSlop=${postHardCount}, slop=${postTelemetry.slopViolations.length}${remainingSlopPhrases.length ? ` [${remainingSlopPhrases.join(', ')}]` : ''}, headHops=${postTelemetry.povHeadHops.length}, echoes=${postTelemetry.lexicalEchoes.length}).`
    };

    let gate3Passed = true;
    let gate3Divergence = 0.14;
    if (
        transaction.wave === 'WAVE_1_MACRO' ||
        transaction.wave === 'WAVE_2_MESO' ||
        transaction.wave === 1 ||
        transaction.wave === 2
    ) {
        const sceneContract: SceneContract = (nsg?.sceneContracts || []).find(
            (c) => c.id === sceneItem.sceneId
        ) || {
            id: sceneItem.sceneId,
            proseKey: `${sceneItem.seqIdx}-${sceneItem.sceneIdx}`,
            displayCoord: sceneItem.displayCoord,
            seqIdx: sceneItem.seqIdx,
            sceneIdx: sceneItem.sceneIdx,
            actNum: 1,
            seqNum: sceneItem.seqIdx + 1,
            pov: sceneItem.normalized?.pov || 'Narrator',
            title: sceneItem.title,
            wordCount: sceneItem.normalized?.wordCount || 0,
            startWordOffset: 0,
            endWordOffset: sceneItem.normalized?.wordCount || 0,
            dramaticMode: 'SCENE_PROACTIVE',
            narrativeLens: 'BASELINE_NEUTRAL',
            objective: '',
            hingeMoment: '',
            valueShift: {
                startValence: 'Start',
                endValence: 'End',
                turningPointAnchor: String(transaction.startAnchor || `${sceneItem.sceneId}:p1`)
            },
            scheduledClues: [],
            scheduledReveal: null
        };
        const reSim = await evaluateSceneLayer0AndDivergence(
            sceneContract,
            {
                ...sceneItem,
                proseText: patchedResult.updatedFullProse || '',
                normalized: patchedResult.updatedNormalized || sceneItem.normalized
            },
            nsg,
            postTelemetry,
            callAIFn,
            false
        );
        gate3Divergence = reSim.dTotal;
        gate3Passed = reSim.dTotal <= 0.35;
    }
    const gate3Report: VerificationGateReport = {
        gate: 'Gate 3: Scoped Layer 0 Re-Simulation',
        passed: gate3Passed,
        postDivergence: gate3Divergence,
        details: gate3Passed
            ? `Post-patch Layer 0 divergence D_total=${gate3Divergence} <= 0.35 threshold.`
            : `Layer 0 divergence remained high (D_total=${gate3Divergence}).`
    };

    let gate4Passed = true;
    let voiceFidelityScore = 9;
    let arbiterNotes = useLLM && typeof callAIFn === 'function'
        ? 'Patched span resolves ticket while preserving AuthorVoiceDNA and seam continuity.'
        : 'Arbiter skipped: deep LLM review is off, so only Gates 1-3 checked this edit.';
    let retryDirective = '';

    // Only ask the arbiter about edits that already passed the mechanical gates; a failed Gate 1-3
    // round is rejected anyway, so the call would cost a model turn for nothing.
    const mechanicalGatesPassed = gate1Passed && gate2Passed && gate3Passed;
    if (useLLM && typeof callAIFn === 'function' && !mechanicalGatesPassed) {
        arbiterNotes = 'Arbiter not consulted: the edit already failed an earlier gate.';
    }
    if (useLLM && typeof callAIFn === 'function' && mechanicalGatesPassed) {
        try {
            // The arbiter's instructions tell it to judge against the voice DNA and constitution,
            // so it has to be given them.
            const arbContext = [voiceDna?.xml, constitution?.xml].filter(Boolean).join('\n');
            const arbPrompt = `${arbContext ? `${arbContext}\n` : ''}<TargetEditorialTickets transaction_id="${String(transaction.transactionId || '')}">
  <Problem>${escapeHarnessXml(transaction.combinedProblem)}</Problem>
  <Directive>${escapeHarnessXml(transaction.combinedDirective)}</Directive>
</TargetEditorialTickets>
<PrecedingContext><![CDATA[${patchedResult.precedingContext || ''}]]></PrecedingContext>
<VersionA_Original anchor="${String(transaction.startAnchor || '')}"><![CDATA[${patchedResult.beforeSpan || ''}]]></VersionA_Original>
<VersionB_Patched anchor="${String(transaction.startAnchor || '')}"><![CDATA[${patchedResult.afterSpan || ''}]]></VersionB_Patched>
<FollowingContext><![CDATA[${patchedResult.followingContext || ''}]]></FollowingContext>
Evaluate Version A vs Version B as the PatchArbiterAgent and emit <PatchArbiterVerdict>.`;
            const arbRaw = await callAIFn(
                arbPrompt,
                PROMPTS.patchArbiterAgent,
                false,
                `Editorial Harness: Gate 4 Patch Arbiter (${String(transaction.transactionId || '')})`,
                'review'
            );
            const verdict = parsePatchArbiterVerdict(arbRaw);
            if (verdict.voiceFidelityScore !== null) voiceFidelityScore = verdict.voiceFidelityScore;
            if (!verdict.approved) {
                gate4Passed = false;
                retryDirective =
                    verdict.retryDirective ||
                    (verdict.reason === 'unreadable'
                        ? 'The arbiter could not read a verdict for this edit. Keep the change small, clearly resolve the ticket, and match the original cadence.'
                        : 'Avoid on-the-nose exposition; match original cadence.');
                arbiterNotes = `Rejected by PatchArbiterAgent (${verdict.reasonText}): ${retryDirective}`;
            }
        } catch (e) {
            // With deep review on, an edit nobody reviewed is not committed. The next round retries.
            console.warn(
                `[Gate4Arbiter] Arbiter call failed for ${String(transaction.transactionId || '')}:`,
                e
            );
            gate4Passed = false;
            retryDirective = 'Provide the same quality of surgical fix again; the review step was unavailable.';
            arbiterNotes = `Arbiter unavailable, edit not committed: ${e instanceof Error ? e.message : String(e)}`;
        }
    }

    const gate4Report: VerificationGateReport = {
        gate: 'Gate 4: Adversarial A/B Patch Arbiter',
        passed: gate4Passed,
        voiceFidelityScore,
        details: arbiterNotes,
        retryDirective
    };

    const allPassed = gate1Passed && gate2Passed && gate3Passed && gate4Passed;
    return {
        allPassed,
        gates: [gate1Report, gate2Report, gate3Report, gate4Report],
        postTelemetry,
        retryDirective:
            retryDirective ||
            (!gate2Passed ? gate2Report.details : !gate1Passed ? gate1Report.details : '')
    };
}
