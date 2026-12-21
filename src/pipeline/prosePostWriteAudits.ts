/**
 * @module pipeline/prosePostWriteAudits
 * Post-polish verification gates: Surgical AI-Slop & Banned-Words Editor and
 * Tier 4 Dedicated Continuity Auditor.
 */

import { isAudioDramaScriptText, normalizeAudioDramaScript } from '@/domain/audio';
import {
    buildUpcomingBoundaryGuardInfo,
    compileActiveState,
    runContinuityAuditor,
    type ContinuityStoryState
} from '@/domain/continuity';
import { formatSlopAuditForPrompt, scanTextForSlop } from '@/domain/slop';
import { getSurgicalPromptForMode, PROMPTS } from '@/prompts';
import { getFeatureOptions } from '@/stores';
import type { CastMember, SceneBlueprint, Sequence, SlopConfig, Story } from '@/types';
import { asArray, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { applySurgicalEditsWithRetry } from './surgicalPatch';

export async function runPostWriteAudits(args: {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    scene: Record<string, unknown>;
    scenesList: Array<Record<string, unknown>>;
    sequenceData: Record<string, unknown>;
    seq: number;
    s: number;
    autoP: boolean;
    activeCast: Array<Record<string, unknown>>;
    previousScene: Record<string, unknown> | null;
    previousSceneProseText: string | null;
    fullPreviousSceneProseText: string | null;
    enableReview: boolean;
    isAudioDramaStory: boolean;
    slopConfig: SlopConfig;
    bannedPhrases: string[];
    finalProseText: string;
}): Promise<{ finalProseText: string; safeBannedPhrases: string[] }> {
    const {
        ctx,
        storyToUse,
        scene,
        scenesList,
        sequenceData,
        seq,
        s,
        autoP,
        activeCast,
        previousScene,
        previousSceneProseText,
        fullPreviousSceneProseText,
        enableReview,
        isAudioDramaStory,
        slopConfig,
        bannedPhrases
    } = args;
    let finalProseText = args.finalProseText;

    // POST-WRITING SURGICAL BANNED-WORDS & AI-SLOP EDITOR
    const allStoryCharacters = [
        ...asArray<Record<string, unknown>>(storyToUse?.characters),
        ...asArray<Record<string, unknown>>(storyToUse?.cast),
        ...(activeCast || [])
    ];
    const activeNames = allStoryCharacters
        .flatMap((ch) => asString(ch.name).trim().split(/\s+/))
        .filter(Boolean);
    const safeBannedPhrases = bannedPhrases.filter(
        (bp) => !activeNames.some((an) => an.toLowerCase() === bp.toLowerCase())
    );
    const isAudioDramaScene = isAudioDramaStory || isAudioDramaScriptText(finalProseText);
    const slopAudit = scanTextForSlop(finalProseText, {
        slopConfig,
        customBannedPhrases: safeBannedPhrases,
        story: storyToUse as Partial<Story>,
        isAudioDrama: isAudioDramaScene
    });
    const slopGateTripped = Boolean(
        enableReview &&
            slopConfig?.enableSlopAudit !== false &&
            slopAudit?.summary?.shouldTriggerSurgicalGate
    );
    // Review set to Flag: the audit is logged and the Surgical Editor is not called.
    const reviewFlagOnly = getFeatureOptions().reviewFlagOnly;
    const shouldTriggerSlopSurgical = slopGateTripped && !reviewFlagOnly;

    if (shouldTriggerSlopSurgical && slopAudit) {
        const triggerSummary =
            slopAudit.summary.reasons.join(', ') ||
            `${slopAudit.summary.hardCount} hard, ${slopAudit.summary.closerCount} closer, ${slopAudit.summary.clusteredFlagCount} clustered`;
        ctx.showToast(
            `AI Slop Audit triggered (${triggerSummary}). Invoking Surgical Editor...`,
            'warning'
        );
        const auditLines = formatSlopAuditForPrompt(slopAudit, {
            maxItems: 18,
            includeSentences: true
        });
        const auditReasonList = auditLines.split('\n').filter(Boolean);
        ctx.logPipelineValidation(
            `Writing Agent AI Slop Gate (Sequence ${seq + 1}, Scene ${s + 1})`,
            false,
            auditReasonList,
            null,
            {
                tierName: 'Writing Agent',
                type: 'banned_words_gate',
                actionTaken: `Invoking Surgical Editor (AI Slop) for ${triggerSummary}`,
                errors: auditReasonList
            }
        );
        ctx.setLoadingStep('Surgical Editor: Cleaning AI slop & banned patterns in scene...');
        const surgicalPrompt = `
<original_text>
${finalProseText}
</original_text>

<banned_words_detected>
${auditLines}
</banned_words_detected>
`;
        const bannedWordsSysPrompt = getSurgicalPromptForMode(
            PROMPTS.surgicalEditorBannedWords,
            isAudioDramaScene
        );
        const surgicalRes = await ctx.callAI(
            surgicalPrompt,
            bannedWordsSysPrompt,
            false,
            'Surgical Editor (AI Slop)',
            'review'
        );
        const surgicalReport = await applySurgicalEditsWithRetry(ctx, {
            originalText: finalProseText,
            blocksText: surgicalRes,
            systemPrompt: bannedWordsSysPrompt,
            logName: 'Surgical Editor (AI Slop)',
            modelSize: 'review'
        });
        const patchedProse = isAudioDramaScene
            ? normalizeAudioDramaScript(surgicalReport.text)
            : surgicalReport.text;
        ctx.showToast(
            surgicalReport.summary,
            surgicalReport.failed.length
                ? 'warning'
                : surgicalReport.applied.length
                  ? 'success'
                  : 'info'
        );
        if (patchedProse && patchedProse !== finalProseText) {
            finalProseText = patchedProse;
            ctx.logPipelineValidation(
                `Writing Agent AI Slop Surgical Repair (Sequence ${seq + 1}, Scene ${s + 1})`,
                true,
                surgicalReport.summary,
                null,
                {
                    tierName: 'Writing Agent',
                    type: 'surgical_repair',
                    actionTaken: 'Prose cleaned of AI slop defects. Proceeding to Continuity Auditor.'
                }
            );
        } else {
            ctx.logPipelineValidation(
                `Writing Agent AI Slop Surgical Repair (Sequence ${seq + 1}, Scene ${s + 1})`,
                false,
                'Surgical editor could not apply replacements for flagged AI slop.',
                null,
                {
                    tierName: 'Writing Agent',
                    type: 'surgical_repair',
                    actionTaken: 'Proceeding with current prose to avoid pipeline stall.'
                }
            );
        }
    } else if (slopGateTripped && slopAudit) {
        ctx.logPipelineValidation(
            `Writing Agent AI Slop Gate (Sequence ${seq + 1}, Scene ${s + 1})`,
            false,
            formatSlopAuditForPrompt(slopAudit, { maxItems: 18, includeSentences: true }).split('\n').filter(Boolean),
            null,
            {
                tierName: 'Writing Agent',
                type: 'banned_words_gate',
                actionTaken: 'Flag only: the scene is kept as written.'
            }
        );
    } else {
        ctx.logPipelineValidation(
            `Writing Agent AI Slop Gate (Sequence ${seq + 1}, Scene ${s + 1})`,
            true,
            slopAudit
                ? `Passed (${slopAudit.summary.hardCount} hard, ${slopAudit.summary.closerCount} closer, ${slopAudit.summary.clusteredFlagCount} clustered flags, ${slopAudit.summary.flagCount} isolated flags).`
                : 'Passed.',
            null,
            {
                tierName: 'Writing Agent',
                type: 'banned_words_gate',
                actionTaken: 'AI Slop gate passed. Proceeding to Continuity Auditor.'
            }
        );
    }

    // TIER 4: DEDICATED CONTINUITY AUDITOR
    if (enableReview && finalProseText && finalProseText.length > 100) {
        try {
            ctx.setLoadingStep(
                'Continuity Auditor: Checking physical, spatial, and relational continuity against Active State...'
            );
            const activeStateForAudit = compileActiveState(
                storyToUse as ContinuityStoryState,
                scene as unknown as SceneBlueprint,
                activeCast as unknown as CastMember[],
                {
                    sequence: Number(sequenceData?.number || 1),
                    scene: s + 1,
                    act: asString(sequenceData?.parent_act),
                    includeRecentEvents: true,
                    previousScene: (previousScene as Record<string, unknown>) || null
                }
            );
            const upcomingBoundaryForAudit = buildUpcomingBoundaryGuardInfo({
                storyToUse: storyToUse as Partial<Story> & Record<string, unknown>,
                seq,
                s,
                scene: scene as unknown as SceneBlueprint,
                sequenceData: sequenceData as Sequence,
                scenesList: scenesList as unknown as SceneBlueprint[]
            }).auditSummary;
            const auditResult = await runContinuityAuditor({
                proseText: finalProseText,
                activeStateBlock: activeStateForAudit,
                scene: scene as unknown as SceneBlueprint,
                previousScene: (previousScene as unknown as SceneBlueprint) || null,
                previousSceneProseText:
                    fullPreviousSceneProseText || previousSceneProseText || '',
                upcomingBoundaryInfo: upcomingBoundaryForAudit,
                callAIFn: ctx.callAI,
                isAutopilot: autoP,
                isAudioDrama: isAudioDramaStory
            });
            if (auditResult && auditResult.status === 'PATCHED' && auditResult.prose && reviewFlagOnly) {
                ctx.logPipelineValidation(
                    `Continuity Auditor Gate (Sequence ${seq + 1}, Scene ${s + 1})`,
                    false,
                    `Found ${auditResult.patchesApplied} contradiction(s) against <active_state>.`,
                    null,
                    {
                        tierName: 'Continuity Auditor',
                        type: 'continuity_audit_flag',
                        actionTaken: 'Flag only: the scene is kept as written.'
                    }
                );
            } else if (auditResult && auditResult.status === 'PATCHED' && auditResult.prose) {
                finalProseText = auditResult.prose;
                ctx.logPipelineValidation(
                    `Continuity Auditor Surgical Patch (Sequence ${seq + 1}, Scene ${s + 1})`,
                    true,
                    `Applied ${auditResult.patchesApplied} surgical continuity patch(es) against <active_state>.`,
                    null,
                    {
                        tierName: 'Continuity Auditor',
                        type: 'continuity_patch',
                        actionTaken: `Surgically patched ${auditResult.patchesApplied} physical/relational continuity contradiction(s).`
                    }
                );
                ctx.showToast(
                    `Continuity Auditor applied ${auditResult.patchesApplied} surgical patch(es)`,
                    'info'
                );
            } else {
                ctx.logPipelineValidation(
                    `Continuity Auditor Gate (Sequence ${seq + 1}, Scene ${s + 1})`,
                    true,
                    'Draft strictly adheres to active state relational and physical ground truth.',
                    null,
                    {
                        tierName: 'Continuity Auditor',
                        type: 'continuity_audit_pass',
                        actionTaken:
                            'Active state ground truth validated. Proceeding to Archivist.'
                    }
                );
            }
        } catch (auditErr) {
            console.warn(
                '[writeSceneProse] Continuity Auditor pass warning, proceeding with current draft:',
                auditErr
            );
        }
    }

    return { finalProseText, safeBannedPhrases };
}
