/**
 * @module domain/editorial/editorialPatchApplier
 * Phase 4 scene surgical patch splicing with paragraph/scene needle lookup and boundary spacing protection.
 */

import { isAudioDramaScriptText } from '@/domain/audio';
import { locateNeedle } from '@/domain/editing';
import {
    normalizePreservingNewlines,
    normalizeSceneToXml,
    type DraftedStorySceneItem,
    type EditorialStoryInput
} from './xmlNormalization';
import {
    buildDeterministicSurgicalRepair,
    extractEditorialPatchPayload,
    type GateFeedbackContext,
    type ManuscriptPatchResult
} from './editorialPatchExtractor';

/** Phase 4 Patch Applicator: splices a surgical patch into a scene with boundary spacing defense. */
export function applyManuscriptPatchToScene(
    sceneItem: Pick<DraftedStorySceneItem, 'sceneId' | 'seqIdx' | 'sceneIdx' | 'proseText' | 'normalized'>,
    transaction: Record<string, unknown>,
    rawPatchOutput: unknown,
    story: EditorialStoryInput = {},
    attempt = 1,
    priorFeedback: GateFeedbackContext | null = null
): ManuscriptPatchResult {
    const currentSceneProse = String(
        sceneItem.proseText ||
            (sceneItem.normalized?.paragraphs || []).map((p) => p.text).join('\n\n') ||
            ''
    ).trim();

    if (!currentSceneProse) {
        return { success: false, error: `Scene ${sceneItem.sceneId} has empty prose.` };
    }

    const payload = extractEditorialPatchPayload(rawPatchOutput, transaction);
    if (payload.hasLLMOutput && !payload.parseSuccess) {
        // The model answered but gave us nothing we can splice. Swapping in the regex repair here
        // would commit an edit the model never proposed, so fail the round and say why instead.
        return {
            success: false,
            unreadableReply: true,
            error: 'The editor reply had no usable <ReplacementSpan> (missing, empty, or malformed XML).'
        };
    }
    // Tickets quote the whole anchored paragraph; the model usually narrows that to the sentence it
    // rewrote, so its <OriginalSpanVerifier> is tried first and the ticket's quote is the fallback.
    const txVerbatim = String(transaction.verbatimOriginal || '').trim();
    const needle = (payload.originalSpanVerifier || txVerbatim).trim();
    const startParaId = String(transaction.startAnchor || '').split(':s')[0];
    const paragraphs = sceneItem.normalized?.paragraphs || [];
    const targetParaIdx = paragraphs.findIndex((p) => p.id === startParaId);
    const targetPara = targetParaIdx !== -1 ? paragraphs[targetParaIdx] : null;

    const patchSource: 'LLM_SURGICAL' | 'DETERMINISTIC_FALLBACK' = payload.parseSuccess
        ? 'LLM_SURGICAL'
        : 'DETERMINISTIC_FALLBACK';
    const replacementProse = payload.parseSuccess
        ? payload.replacementSpan
        : buildDeterministicSurgicalRepair(
              needle || (targetPara ? targetPara.text : currentSceneProse),
              transaction,
              attempt,
              priorFeedback
          );

    let updatedFullProse = currentSceneProse;
    let beforeSpan = needle || (targetPara ? targetPara.text : '');
    let afterSpan = replacementProse;
    let spliceSuccess = false;
    let matchVia = 'none';

    const isAudioDrama =
        story?.writing_mode === 'audio_drama' || isAudioDramaScriptText(currentSceneProse);
    const paraJoiner = isAudioDrama && !/\n\s*\n/.test(currentSceneProse) ? '\n' : '\n\n';

    const applyBoundarySpacing = (
        pre: string,
        after: string,
        post: string,
        opType: string
    ): { pre: string; after: string; post: string } => {
        let nextPre = pre;
        let nextPost = post;
        let cleanAfter = after;
        if (cleanAfter && cleanAfter.length > 0) {
            if (nextPre.length > 0) {
                if (/\n$/.test(nextPre)) {
                    cleanAfter = cleanAfter.replace(/^[ \t]+/, '');
                } else if (/\w$/.test(nextPre) && /^\w/.test(cleanAfter)) {
                    cleanAfter = ' ' + cleanAfter;
                } else if (
                    /[.!?]["'”’]?$/.test(nextPre) &&
                    !/\s$/.test(nextPre) &&
                    /^[A-Za-z"'“‘]/.test(cleanAfter)
                ) {
                    cleanAfter = ' ' + cleanAfter;
                } else if (
                    /[,;:]$/.test(nextPre) &&
                    !/\s$/.test(nextPre) &&
                    /^[A-Za-z0-9"'“‘]/.test(cleanAfter)
                ) {
                    cleanAfter = ' ' + cleanAfter;
                } else if (/[ \t]$/.test(nextPre) && /^[ \t]/.test(cleanAfter)) {
                    cleanAfter = cleanAfter.replace(/^[ \t]+/, '');
                }
            }
            if (nextPost.length > 0) {
                if (/^\n/.test(nextPost)) {
                    cleanAfter = cleanAfter.replace(/[ \t]+$/, '');
                } else if (/\w$/.test(cleanAfter) && /^\w/.test(nextPost)) {
                    cleanAfter = cleanAfter + ' ';
                } else if (
                    /[.!?]["'”’]?$/.test(cleanAfter) &&
                    !/^\s/.test(nextPost) &&
                    /^[A-Za-z"'“‘]/.test(nextPost)
                ) {
                    cleanAfter = cleanAfter + ' ';
                } else if (
                    /[,;:]$/.test(cleanAfter) &&
                    !/^\s/.test(nextPost) &&
                    /^[A-Za-z0-9"'“‘]/.test(nextPost)
                ) {
                    cleanAfter = cleanAfter + ' ';
                } else if (/[ \t]$/.test(cleanAfter) && /^[ \t]/.test(nextPost)) {
                    cleanAfter = cleanAfter.replace(/[ \t]+$/, '');
                }
            }
        } else if (opType === 'DELETE_SPAN' || cleanAfter === '') {
            if (nextPre.length > 0 && nextPost.length > 0) {
                if (/\w$/.test(nextPre) && /^\w/.test(nextPost)) {
                    nextPre = nextPre + ' ';
                } else if (/[ \t]$/.test(nextPre) && /^[ \t]/.test(nextPost)) {
                    nextPost = nextPost.replace(/^[ \t]+/, '');
                } else if (
                    /[.!?]["'”’]?$/.test(nextPre) &&
                    !/\s$/.test(nextPre) &&
                    /^[A-Za-z"'“‘]/.test(nextPost)
                ) {
                    nextPre = nextPre + ' ';
                }
            }
        }
        return { pre: nextPre, after: cleanAfter, post: nextPost };
    };

    if (targetPara && needle) {
        const paraMatch = locateNeedle(targetPara.text, needle, true);
        if (paraMatch) {
            beforeSpan = targetPara.text.slice(paraMatch.start, paraMatch.end);
            let rawAfter = payload.operationType === 'DELETE_SPAN' ? '' : replacementProse;
            if (payload.operationType === 'INSERT_AFTER') {
                rawAfter = beforeSpan + (isAudioDrama ? paraJoiner : ' ') + replacementProse;
            }

            const spaced = applyBoundarySpacing(
                targetPara.text.slice(0, paraMatch.start),
                rawAfter,
                targetPara.text.slice(paraMatch.end),
                payload.operationType
            );
            const updatedParaText = normalizePreservingNewlines(
                spaced.pre + spaced.after + spaced.post
            );
            afterSpan = spaced.after;

            const updatedParas = paragraphs.map((p, idx) =>
                idx === targetParaIdx ? updatedParaText : p.text
            );
            updatedFullProse = updatedParas.join(paraJoiner);
            spliceSuccess = true;
            matchVia = `para_needle_${paraMatch.via}`;
        }
    }

    if (!spliceSuccess && needle) {
        const sceneMatch = locateNeedle(currentSceneProse, needle, true);
        if (sceneMatch) {
            beforeSpan = currentSceneProse.slice(sceneMatch.start, sceneMatch.end);
            let rawAfter = payload.operationType === 'DELETE_SPAN' ? '' : replacementProse;
            if (payload.operationType === 'INSERT_AFTER') {
                rawAfter = beforeSpan + (isAudioDrama ? paraJoiner : ' ') + replacementProse;
            }

            const spaced = applyBoundarySpacing(
                currentSceneProse.slice(0, sceneMatch.start),
                rawAfter,
                currentSceneProse.slice(sceneMatch.end),
                payload.operationType
            );
            afterSpan = spaced.after;
            updatedFullProse = spaced.pre + spaced.after + spaced.post;
            spliceSuccess = true;
            matchVia = `scene_needle_${sceneMatch.via}`;
        }
    }

    if (!spliceSuccess && needle) {
        // Replacing the whole anchored paragraph here (the old behaviour) overwrote text nobody
        // reviewed: a sentence-sized rewrite could replace a five-sentence paragraph.
        const ticketSpanStillThere =
            Boolean(txVerbatim) && Boolean(locateNeedle(currentSceneProse, txVerbatim, true));
        if (needle !== txVerbatim && (ticketSpanStillThere || !txVerbatim)) {
            return {
                success: false,
                unreadableReply: true,
                error: 'The <OriginalSpanVerifier> in the editor reply does not match any text in the scene.'
            };
        }
        // The ticket's own span is gone: an earlier edit in this run, or the author, changed it.
        return {
            success: false,
            stale: true,
            error: `The target span is no longer in ${sceneItem.sceneId}; it changed after this edit was planned.`
        };
    }

    if (!spliceSuccess && targetPara) {
        beforeSpan = targetPara.text;
        afterSpan = payload.operationType === 'DELETE_SPAN' ? '' : replacementProse;
        const updatedParas = paragraphs
            .map((p, idx) => (idx === targetParaIdx ? afterSpan : p.text))
            .filter(Boolean);
        updatedFullProse = updatedParas.join(paraJoiner);
        spliceSuccess = true;
        matchVia = 'para_fallback';
    }

    if (!spliceSuccess) {
        return {
            success: false,
            error: `Could not locate anchor ${String(transaction.startAnchor || '')} or verbatim span in ${sceneItem.sceneId}`
        };
    }

    const pIdx = targetParaIdx !== -1 ? targetParaIdx : 0;
    const precedingContext = pIdx > 0 ? paragraphs[pIdx - 1]?.text || '' : '';
    const followingContext = pIdx < paragraphs.length - 1 ? paragraphs[pIdx + 1]?.text || '' : '';

    const updatedNormalized = normalizeSceneToXml(
        sceneItem.seqIdx,
        sceneItem.sceneIdx,
        updatedFullProse,
        story
    );

    return {
        success: true,
        patchSource,
        operationType: payload.operationType,
        matchedVia: matchVia,
        beforeSpan,
        afterSpan,
        updatedFullProse,
        updatedNormalized,
        precedingContext,
        followingContext
    };
}
