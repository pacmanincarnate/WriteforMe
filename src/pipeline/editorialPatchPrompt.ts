/**
 * @module pipeline/editorialPatchPrompt
 * Wave agent prompt resolution and the editor patch prompt for one
 * transaction round. Shared by full runs and single runs.
 */

import { escapeHarnessXml, type DraftedStorySceneItem } from '@/domain/editorial';
import { PROMPTS } from '@/prompts';
import {
    HARNESS_MAX_ATTEMPTS,
    type ExtendedEditPlanTransaction,
    type HarnessAttemptHistoryEntry
} from './editorialHarnessTypes';

export function resolveWaveAgentPrompt(
    wave: { waveId?: unknown; waveKey?: unknown; name?: unknown },
    tx: { wave?: unknown }
): string {
    const wId = String(wave.waveId ?? '');
    const wKey = String(wave.waveKey ?? '');
    const txWave = String(tx.wave ?? '');
    const isWave1 =
        wId === '1' ||
        wId === 'WAVE_1_MACRO' ||
        wKey === 'WAVE_1_MACRO' ||
        txWave === 'WAVE_1_MACRO' ||
        txWave === '1';
    const isWave2 =
        wId === '2' ||
        wId === 'WAVE_2_MESO' ||
        wKey === 'WAVE_2_MESO' ||
        txWave === 'WAVE_2_MESO' ||
        txWave === '2';
    const agentPromptKey = isWave1
        ? 'macroStructuralArchitectAgent'
        : isWave2
          ? 'mesoSceneSurgeonAgent'
          : 'microLineStylistAgent';
    return PROMPTS[agentPromptKey] || PROMPTS.microLineStylistAgent;
}

/** Wraps text in CDATA, splitting any "]]>" inside it so prose can never close the section early. */
function cdata(text: unknown): string {
    return `<![CDATA[${String(text ?? '').replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;
}

/** Builds the editor prompt for one round of one transaction. Shared by full runs and single runs. */
export function buildEditorPatchPrompt({
    tx,
    sceneItem,
    voiceXml,
    constitutionXml,
    attempt,
    maxAttempts = HARNESS_MAX_ATTEMPTS,
    attemptHistory
}: {
    tx: ExtendedEditPlanTransaction;
    sceneItem: DraftedStorySceneItem;
    voiceXml: string;
    constitutionXml: string;
    attempt: number;
    maxAttempts?: number;
    attemptHistory: HarnessAttemptHistoryEntry[];
}): string {
    const startParaId = String(tx.startAnchor || '').split(':s')[0];
    const pList = sceneItem.normalized?.paragraphs || [];
    const pIdx = pList.findIndex((p) => p.id === startParaId);
    const prevParaText = pIdx > 0 ? pList[pIdx - 1]?.text || '' : '';
    const nextParaText = pIdx >= 0 && pIdx < pList.length - 1 ? pList[pIdx + 1]?.text || '' : '';

    let feedbackXml = '';
    if (attemptHistory.length > 0) {
        feedbackXml =
            `<FeedbackFromPriorRounds current_round="${attempt}" max_rounds="${maxAttempts}">\n` +
            attemptHistory
                .map(
                    (h) =>
                        `  <PriorAttempt round="${h.attempt}">\n    <RejectedSpan>${cdata(h.proposedSpan || '')}</RejectedSpan>\n    <FailureDiagnostic>${escapeHarnessXml(h.feedback?.diagnostic || '')}</FailureDiagnostic>\n    <RequiredCorrectionDirective>${escapeHarnessXml(h.feedback?.correction || '')}</RequiredCorrectionDirective>\n  </PriorAttempt>`
                )
                .join('\n') +
            `\n  <Round${attempt}Directive>Do NOT repeat or closely paraphrase any rejected replacement above. You MUST take a fundamentally fresh craft approach that satisfies the RequiredCorrectionDirective while strictly preserving <AuthorVoiceDNA>.</Round${attempt}Directive>\n</FeedbackFromPriorRounds>`;
    }

    return `${voiceXml}\n${constitutionXml}\n<TargetScene id="${tx.sceneId}">
  <PrecedingContext>${cdata(prevParaText)}</PrecedingContext>
  <AtomicEditTransaction id="${tx.transactionId}" wave="${tx.wave}" start_anchor="${tx.startAnchor}" end_anchor="${tx.endAnchor}">
    <Problem>${escapeHarnessXml(tx.combinedProblem)}</Problem>
    <SurgicalDirective>${escapeHarnessXml(tx.combinedDirective)}</SurgicalDirective>
    <OriginalSpanVerifier>${cdata(tx.verbatimOriginal)}</OriginalSpanVerifier>
  </AtomicEditTransaction>
  <FollowingContext>${cdata(nextParaText)}</FollowingContext>
</TargetScene>
${feedbackXml ? `${feedbackXml}\n` : ''}Emit a <ManuscriptPatchTransaction transaction_id="${tx.transactionId}" target_scene="${tx.sceneId}">
  <PatchOperation type="REPLACE_SPAN" start_anchor="${tx.startAnchor}" end_anchor="${tx.endAnchor}">
    <OriginalSpanVerifier>${cdata(tx.verbatimOriginal)}</OriginalSpanVerifier>
    <ReplacementSpan>
      <!-- Fresh revised prose resolving the ticket and satisfying Round ${attempt} feedback -->
    </ReplacementSpan>
  </PatchOperation>
</ManuscriptPatchTransaction>`;
}
