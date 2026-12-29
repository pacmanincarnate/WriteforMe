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
    scrubSecretFromText,
    type ContinuityStoryState
} from '@/domain/continuity';
import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { isStatusQuoTopic, resolveBlueprintEntities, walkPlaceParentChain } from '@/domain/memory';
import {
    formatSlopAuditForPrompt,
    groupSlopHits,
    normalizeSmartQuotesToAscii,
    scanTextForSlop,
    shouldAutoNormalizeSmartQuotes,
    slopFindings
} from '@/domain/slop';
import { getSurgicalPromptForMode, PROMPTS } from '@/prompts';
import { getFeatureOptions } from '@/stores';
import type { CastMember, SceneBlueprint, Sequence, SlopConfig, Story, UnifiedStoryMemory } from '@/types';
import { asArray, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { unrevealedSecretsAt } from './proseCastSanitization';
import { applySurgicalEditsWithRetry } from './surgicalPatch';

const contradictions = (count: number): string =>
    `${count === 1 ? 'One passage contradicts' : `${count} passages contradict`} what the story holds true.`;

function buildAuditorSettingCanonBlock(
    storyToUse: PipelineStory,
    scene: Record<string, unknown>,
    activeCast: Array<Record<string, unknown>>,
    seqNum: number
): string {
    const mem = storyToUse.memory as UnifiedStoryMemory | undefined;
    if (!mem || mem.version !== 1 || !Array.isArray(mem.canon_entries)) return '';
    const resolved = resolveBlueprintEntities(
        mem,
        asArray<CastMember>(storyToUse.cast).length > 0
            ? asArray<CastMember>(storyToUse.cast)
            : (activeCast as unknown as CastMember[]),
        scene as never
    );
    const placeIds = new Set(walkPlaceParentChain(mem, resolved.settingId));
    const nonStatusQuo = mem.canon_entries.filter(
        (c) => c && c.status === 'active' && !isStatusQuoTopic(c.topic)
    );
    const pool =
        nonStatusQuo.length > 0
            ? nonStatusQuo
            : mem.canon_entries.filter((c) => c && c.status === 'active' && c.authority === 'user_canon');
    const rankedCanon = pool
        .sort((a, b) => {
            const aHit = a.entity_ids.some((id) => id !== WORLD_SINGLETON_ID && placeIds.has(id)) ? 1 : 0;
            const bHit = b.entity_ids.some((id) => id !== WORLD_SINGLETON_ID && placeIds.has(id)) ? 1 : 0;
            if (aHit !== bHit) return bHit - aHit;
            if (a.authority !== b.authority) return a.authority === 'user_canon' ? -1 : 1;
            return (b.salience || 0) - (a.salience || 0);
        })
        .slice(0, 8);
    if (rankedCanon.length === 0) return '';
    const secrets = unrevealedSecretsAt(storyToUse as never, seqNum);
    const castNames = asArray<CastMember>(storyToUse.cast).map((c) => asString(c.name)).filter(Boolean);
    const lines: string[] = [];
    let used = 0;
    for (const c of rankedCanon) {
        const tag = c.authority === 'user_canon' ? 'Canon' : 'Established';
        let text = `- [${tag}: ${c.topic || c.category}] ${c.statement}`;
        for (const sec of secrets) {
            text = scrubSecretFromText(text, sec, { placeholder: '[Withheld until reveal]', ignoreWords: castNames });
        }
        if (used + text.length > 1800) break;
        lines.push(text);
        used += text.length + 1;
    }
    return lines.join('\n');
}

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
    const where = `(Sequence ${seq + 1}, Scene ${s + 1})`;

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
    // Review set to Flag: the audit is logged and the Surgical Editor is not called.
    const reviewFlagOnly = getFeatureOptions().reviewFlagOnly;
    // Straighten smart quotes deterministically in code before scanning so curly apostrophes
    // never trigger LLM surgical rewrites or crowd out real prose findings.
    if (
        enableReview &&
        !reviewFlagOnly &&
        shouldAutoNormalizeSmartQuotes(slopConfig)
    ) {
        finalProseText = normalizeSmartQuotesToAscii(finalProseText);
    }
    const slopAudit = scanTextForSlop(finalProseText, {
        slopConfig,
        customBannedPhrases: safeBannedPhrases,
        story: storyToUse as Partial<Story>,
        scene,
        isAudioDrama: isAudioDramaScene
    });
    const slopGateTripped = Boolean(
        enableReview &&
            slopConfig?.enableSlopAudit !== false &&
            slopAudit?.summary?.shouldTriggerSurgicalGate
    );
    const auditLines =
        slopGateTripped && slopAudit
            ? formatSlopAuditForPrompt(slopAudit, {
                  maxItems: 18,
                  includeSentences: true
              })
            : '';
    const shouldTriggerSlopSurgical = slopGateTripped && !reviewFlagOnly && Boolean(auditLines.trim());

    if (shouldTriggerSlopSurgical && slopAudit) {
        ctx.logPipelineValidation(`Slop Check ${where}`, false, slopFindings(slopAudit), null, {
            tierName: 'Writing Agent',
            actionTaken: 'It went back with these notes.'
        });
        ctx.setLoadingStep('Removing stock phrases');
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
        let patchedProse = isAudioDramaScene
            ? normalizeAudioDramaScript(surgicalReport.text)
            : surgicalReport.text;
        if (patchedProse && shouldAutoNormalizeSmartQuotes(slopConfig)) {
            patchedProse = normalizeSmartQuotesToAscii(patchedProse);
        }
        if (patchedProse && patchedProse !== finalProseText) {
            finalProseText = patchedProse;
            ctx.logPipelineValidation(`Slop Repair ${where}`, true, surgicalReport.summary, null, {
                tierName: 'Writing Agent'
            });
        } else {
            ctx.logPipelineValidation(`Slop Repair ${where}`, false, 'No repair fitted the text.', null, {
                tierName: 'Writing Agent',
                actionTaken: 'The scene is kept as written.'
            });
        }
    } else if (slopGateTripped && reviewFlagOnly && slopAudit) {
        ctx.logPipelineValidation(`Slop Check ${where}`, false, slopFindings(slopAudit), null, {
            tierName: 'Writing Agent',
            actionTaken: 'Checks are set to flag, so it was kept as written.'
        });
    } else {
        const minor = groupSlopHits(slopAudit).minor.length;
        ctx.logPipelineValidation(
            `Slop Check ${where}`,
            true,
            minor > 0 ? `Only small habits: ${minor}.` : 'Nothing found.',
            null,
            { tierName: 'Writing Agent' }
        );
    }

    // TIER 4: DEDICATED CONTINUITY AUDITOR
    if (enableReview && finalProseText && finalProseText.length > 100) {
        try {
            ctx.setLoadingStep('Checking facts, places and people');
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
            const settingCanonForAudit = buildAuditorSettingCanonBlock(
                storyToUse,
                scene,
                activeCast,
                Number(sequenceData?.number || 1)
            );
            const auditResult = await runContinuityAuditor({
                proseText: finalProseText,
                activeStateBlock: activeStateForAudit,
                settingCanonBlock: settingCanonForAudit,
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
                ctx.logPipelineValidation(`Continuity Check ${where}`, false, contradictions(auditResult.patchesApplied), null, {
                    tierName: 'Continuity Auditor',
                    actionTaken: 'Checks are set to flag, so it was kept as written.'
                });
            } else if (auditResult && auditResult.status === 'PATCHED' && auditResult.prose) {
                finalProseText = auditResult.prose;
                ctx.logPipelineValidation(
                    `Continuity Check ${where}`,
                    true,
                    `${contradictions(auditResult.patchesApplied)} Rewritten to agree.`,
                    null,
                    { tierName: 'Continuity Auditor' }
                );
            } else {
                ctx.logPipelineValidation(
                    `Continuity Check ${where}`,
                    true,
                    'The scene agrees with what the story holds true.',
                    null,
                    { tierName: 'Continuity Auditor' }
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
