/**
 * @module pipeline/surgicalPatch
 * Orchestrated surgical patch application, automated retry recovery,
 * prose blueprint surgical patching, and manual AI-Slop cleaning.
 */

import { isAudioDramaScriptText, normalizeAudioDramaScript } from '@/domain/audio';
import {
    applySurgicalEditsDetailed,
    computeChangeRatio,
    editSummary,
    LargeChangeError,
    SURGICAL_MAX_CHANGE_RATIO,
    type AppliedSurgicalEdit,
    type SurgicalEditReport
} from '@/domain/editing';
import {
    formatSlopAuditForPrompt,
    groupSlopHits,
    normalizeSmartQuotesToAscii,
    reportOfGroup,
    scanTextForSlop,
    shouldAutoNormalizeSmartQuotes,
    type SlopHitGroup
} from '@/domain/slop';
import { getSurgicalPromptForMode, PROMPTS } from '@/prompts';
import { storyStore } from '@/services/storage';
import type { Story } from '@/types';
import { escapeXml, problemInWords } from '@/utils';
import {
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { markRestorePoint } from './restorePoint';

export interface FailedEditRetryItem {
    index: number;
    type: string;
    needle: string;
    reason: string;
    requestedEdit?: Record<string, unknown>;
}

export interface RetryFailedSurgicalEditsParams {
    currentText: string;
    failed: FailedEditRetryItem[];
    systemPrompt: string;
    logName: string;
    modelSize: string;
}

export interface ApplySurgicalEditsWithRetryParams {
    originalText: string;
    blocksText: string;
    systemPrompt: string;
    logName: string;
    modelSize: string;
}

export interface ApplySurgicalProsePatchParams {
    story: PipelineStory;
    sequenceIndex: number;
    sceneIdx: number;
    instructions: string;
    allowLargeChange?: boolean;
    logName?: string;
}

export interface ApplySurgicalProsePatchResult {
    story: PipelineStory;
    appliedEdits: AppliedSurgicalEdit[];
    message: string;
}

/** Re-issues unmatched surgical edit needles once against the current text snapshot. */
export async function retryFailedSurgicalEdits(
    ctx: PipelineRuntimeContext,
    {
        currentText,
        failed,
        systemPrompt,
        logName,
        modelSize
    }: RetryFailedSurgicalEditsParams
): Promise<SurgicalEditReport> {
    if (!failed.length) return applySurgicalEditsDetailed(currentText, '');
    const retryPrompt = `<original_text>
${currentText}
</original_text>

<failed_edits>
${failed
    .map(
        (edit) =>
            `<edit><type>${escapeXml(edit.type)}</type><needle>${escapeXml(edit.needle)}</needle><requested_edit>${escapeXml(JSON.stringify(edit.requestedEdit || {}))}</requested_edit></edit>`
    )
    .join('\n')}
</failed_edits>

These did not match; re-issue them quoting the text exactly as it appears in <original_text>.
Return one edit per failure, in listed order, preserving the requested replacement or insertion. Do not re-issue edits that already applied. Output only <edits> blocks.`;
    const output = await ctx.callAI(retryPrompt, systemPrompt, false, `${logName} Retry`, modelSize);
    return applySurgicalEditsDetailed(currentText, asString(output));
}

/** Applies `<edits>` surgical blocks with a single automatic retry pass for failed matches. */
export async function applySurgicalEditsWithRetry(
    ctx: PipelineRuntimeContext,
    {
        originalText,
        blocksText,
        systemPrompt,
        logName,
        modelSize
    }: ApplySurgicalEditsWithRetryParams
): Promise<SurgicalEditReport> {
    const report = applySurgicalEditsDetailed(originalText, blocksText);
    const retryable = report.failed.filter((edit) => edit.reason === 'needle not found');
    const nonRetryable = report.failed.filter((edit) => edit.reason !== 'needle not found');
    if (retryable.length > 0) {
        try {
            const retry = await retryFailedSurgicalEdits(ctx, {
                currentText: report.text,
                failed: retryable.map((edit) => ({
                    ...edit,
                    requestedEdit: report.edits.find((item) => item.index === edit.index)
                })),
                systemPrompt,
                logName,
                modelSize
            });
            const offset = report.edits.length;
            const omitted = retryable.slice(retry.edits.length);
            report.text = retry.text;
            report.edits.push(
                ...retry.edits.map((edit) => ({ ...edit, index: Number(edit.index || 0) + offset }))
            );
            report.applied.push(...retry.applied.map((edit) => ({ ...edit, index: edit.index + offset })));
            report.failed = [
                ...retry.failed.map((edit) => ({ ...edit, index: edit.index + offset })),
                ...omitted,
                ...nonRetryable
            ];
        } catch (err) {
            console.warn(`[${logName}] Surgical retry failed:`, err);
        }
    }
    report.summary = editSummary(report.applied.length, report.failed.length);
    console.log(`[${logName}] ${report.summary}`);
    return report;
}

/** Applies targeted surgical edits to existing scene prose based on instructions. */
export async function applySurgicalProsePatch(
    ctx: PipelineRuntimeContext,
    {
        story,
        sequenceIndex,
        sceneIdx,
        instructions,
        allowLargeChange,
        logName = 'Surgical Prose Editor'
    }: ApplySurgicalProsePatchParams
): Promise<ApplySurgicalProsePatchResult> {
    const sId = `${sequenceIndex}-${sceneIdx}`;
    const proseMap = asRecord(story.prose);
    const proseObj = asRecord(proseMap[sId]);
    const currentProse = asString(proseObj.final);
    if (!currentProse.trim()) {
        throw new Error(
            `Scene ${sequenceIndex + 1}.${sceneIdx + 1} has no text yet`
        );
    }

    const patchPrompt = `<original_text>
${currentProse}
</original_text>

<surgical_instructions>
${instructions}
</surgical_instructions>

BEGIN SURGICAL PROSE EDIT`;
    const isAudioMode =
        asString(story.writing_mode) === 'audio_drama' || isAudioDramaScriptText(currentProse);
    const surgicalSysPrompt = getSurgicalPromptForMode(PROMPTS.surgicalProseEditor, isAudioMode);
    const patchOutput = await ctx.callAI(patchPrompt, surgicalSysPrompt, false, logName, 'review');
    const report = await applySurgicalEditsWithRetry(ctx, {
        originalText: currentProse,
        blocksText: patchOutput,
        systemPrompt: surgicalSysPrompt,
        logName,
        modelSize: 'review'
    });
    if (!report.applied.length) {
        throw new Error('No edit fitted the text of the scene');
    }
    const changeRatio = computeChangeRatio(currentProse, report.text);
    if (changeRatio > SURGICAL_MAX_CHANGE_RATIO && allowLargeChange !== true) {
        throw new LargeChangeError(changeRatio);
    }
    let finalText = report.text;
    if (asString(story.writing_mode) === 'audio_drama' || isAudioDramaScriptText(finalText)) {
        finalText = normalizeAudioDramaScript(finalText);
    }
    const updatedProse: Record<string, unknown> = { ...proseObj, final: finalText };
    delete updatedProse.stale;
    return {
        story: { ...story, prose: { ...proseMap, [sId]: updatedProse } },
        appliedEdits: report.applied,
        message: report.summary
    };
}

/** Repairs what the slop audit found in one scene: the hits that count, or the smaller notes. */
export async function handleRunManualSlopClean(
    ctx: PipelineRuntimeContext,
    sequenceIndex: number,
    sceneIdx: number,
    group: SlopHitGroup = 'main'
): Promise<void> {
    if (ctx.getIsRunningManualSlopClean?.()) return;
    const story = ctx.getStory();
    const sId = `${sequenceIndex}-${sceneIdx}`;
    const proseObj = asOptionalRecord(asRecord(story.prose)[sId]);
    const currentProse = asString(proseObj?.final) || asString(proseObj?.draft);
    if (!currentProse.trim()) {
        ctx.showToast('This scene has no text yet', 'warning');
        return;
    }

    await markRestorePoint(ctx, `Before fixing slop in Scene ${sequenceIndex + 1}.${sceneIdx + 1}`, story);
    ctx.setIsRunningManualSlopClean?.(true);
    try {
        const slopConfig = ctx.getSlopConfig();
        const scenesForSeq = asRecord(story.scenes)[String(sequenceIndex)];
        const sceneRecord = Array.isArray(scenesForSeq)
            ? asOptionalRecord(scenesForSeq[sceneIdx])
            : undefined;
        const isAudioMode =
            asString(story.writing_mode) === 'audio_drama' || isAudioDramaScriptText(currentProse);
        const autoFixSmartQuotes = group === 'main' && shouldAutoNormalizeSmartQuotes(slopConfig);
        const workingProse = autoFixSmartQuotes
            ? normalizeSmartQuotesToAscii(currentProse)
            : currentProse;
        const quotesNormalized = workingProse !== currentProse;

        const audit = scanTextForSlop(workingProse, {
            slopConfig,
            customBannedPhrases: ctx.getBannedPhrases(),
            story: story as Partial<Story>,
            scene: sceneRecord || null,
            isAudioDrama: isAudioMode
        });
        const hits = groupSlopHits(audit)[group];
        const auditLines =
            hits.length > 0
                ? formatSlopAuditForPrompt(reportOfGroup(audit, group), {
                      maxItems: Math.max(20, hits.length),
                      includeSentences: true
                  })
                : '';
        if (hits.length === 0 || !auditLines.trim()) {
            if (quotesNormalized) {
                const updatedStory = ctx.setStory((prev) => {
                    const prevProseMap = asRecord(prev.prose);
                    const prevEntry = asRecord(prevProseMap[sId]);
                    return {
                        ...prev,
                        prose: {
                            ...prevProseMap,
                            [sId]: {
                                ...prevEntry,
                                final: workingProse,
                                draft:
                                    prevEntry.draft && !prevEntry.final ? workingProse : prevEntry.draft,
                                slop_cleaned_at: Date.now()
                            }
                        }
                    };
                });
                const updatedId = asString(updatedStory?.id);
                if (updatedId) {
                    await storyStore.saveStory(updatedId, updatedStory);
                }
                ctx.showToast('Straightened curly quotes', 'success');
                return;
            }
            ctx.showToast('Nothing to fix in this scene', 'success');
            return;
        }
        const surgicalPrompt = `\n<original_text>\n${workingProse}\n</original_text>\n\n<banned_words_detected>\n${auditLines}\n</banned_words_detected>\n`;
        const sysPrompt = getSurgicalPromptForMode(PROMPTS.surgicalEditorBannedWords, isAudioMode);
        const surgicalRes = await ctx.callAI(
            surgicalPrompt,
            sysPrompt,
            false,
            'Surgical Editor (AI Slop - Manual Clean)',
            'review'
        );
        const report = await applySurgicalEditsWithRetry(ctx, {
            originalText: workingProse,
            blocksText: surgicalRes,
            systemPrompt: sysPrompt,
            logName: 'Surgical Editor (AI Slop - Manual Clean)',
            modelSize: 'review'
        });
        let cleanedText = isAudioMode ? normalizeAudioDramaScript(report.text) : report.text;
        if (cleanedText && autoFixSmartQuotes) {
            cleanedText = normalizeSmartQuotesToAscii(cleanedText);
        }
        if (cleanedText && cleanedText !== currentProse) {
            const updatedStory = ctx.setStory((prev) => {
                const prevProseMap = asRecord(prev.prose);
                const prevEntry = asRecord(prevProseMap[sId]);
                return {
                    ...prev,
                    prose: {
                        ...prevProseMap,
                        [sId]: {
                            ...prevEntry,
                            final: cleanedText,
                            draft:
                                prevEntry.draft && !prevEntry.final ? cleanedText : prevEntry.draft,
                            slop_cleaned_at: Date.now()
                        }
                    }
                };
            });
            const updatedId = asString(updatedStory?.id);
            if (updatedId) {
                await storyStore.saveStory(updatedId, updatedStory);
            }
            const fixed = report.applied.length;
            ctx.showToast(`${fixed} ${fixed === 1 ? 'passage' : 'passages'} rewritten`, 'success');
        } else {
            ctx.showToast('Nothing was changed: no rewrite fitted the text', 'info');
        }
    } catch (err) {
        ctx.showToast(`The text was not fixed: ${problemInWords(err)}`, 'error');
    } finally {
        ctx.setIsRunningManualSlopClean?.(false);
    }
}
