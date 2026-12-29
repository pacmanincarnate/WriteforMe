/**
 * @module pipeline/proseQualityPasses
 * Post-draft quality passes: Phase 4B Style & Sensory Polish, Repeated Phrase Watch
 * (flag mode), Secret Leak Check, and Dead Character Check.
 */

import { formatWriterStoryPositionXml, type NarrativeModeDefinition } from '@/config';
import {
    compileActiveState,
    getSequenceScenesList,
    type ContinuityStoryState
} from '@/domain/continuity';
import {
    formatSlopAuditForPrompt,
    normalizeSmartQuotesToAscii,
    phraseHabitsFound,
    scanTextForSlop,
    shouldAutoNormalizeSmartQuotes
} from '@/domain/slop';
import { formOf, getRevealSeq, sceneCraftFor, storySequenceCount } from '@/domain/story';
import { isHiddenThisBook } from '@/domain/series/secrets';
import { analyzeProseQuality, stripLeadingSceneHeader } from '@/domain/validation';
import { PROMPTS } from '@/prompts';
import { getFeatureOptions } from '@/stores';
import type { CastMember, SecretEntry, SecretLeakRecord, SlopConfig, Story } from '@/types';
import { extractTag } from '@/utils';
import { asArray, asOptionalRecord, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { checkSceneForTheDead } from './deadCheck';
import {
    buildStoryVoiceBlocks,
    phraseHabitInputs,
    sanitizeActiveCast,
    unrevealedSecretsAt,
    type ProseContextCastMember,
    type ProseContextStoryInput
} from './proseContext';
import { checkSceneForSecretLeaks, toSecretLeakRecords } from './secretLeak';

export interface ProseQualityPassesResult {
    prose: string;
    secretLeaks: SecretLeakRecord[];
}

export async function runProseQualityPasses(args: {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    scene: Record<string, unknown>;
    sequenceData: Record<string, unknown>;
    seq: number;
    s: number;
    activeCast: Array<Record<string, unknown>>;
    narrativeModeObj: NarrativeModeDefinition | undefined;
    activeModeId: string;
    injectionPrompt: string;
    dInst: string;
    enableStylePolish: boolean;
    enableNarrativeLenses: boolean;
    isAudioDramaStory: boolean;
    slopConfig: SlopConfig;
    bannedPhrases: string[];
    finalProseText: string;
}): Promise<ProseQualityPassesResult> {
    const {
        ctx,
        storyToUse,
        scene,
        sequenceData,
        seq,
        s,
        activeCast,
        narrativeModeObj,
        activeModeId,
        injectionPrompt,
        dInst,
        enableStylePolish,
        enableNarrativeLenses,
        isAudioDramaStory,
        slopConfig,
        bannedPhrases
    } = args;
    let finalProseText = args.finalProseText;
    let secretLeaks: SecretLeakRecord[] = [];

    // SECRET LEAK CHECK runs before Style & Sensory Polish so polish does not spend tokens on
    // spoiled wording and smooths any rewritten paragraph naturally.
    if (finalProseText) {
        const leakSeqNum = Number(sequenceData?.number || seq + 1);
        const leakLabel = `Secret Leak Check (Sequence ${seq + 1}, Scene ${s + 1})`;
        const leakCheck = await checkSceneForSecretLeaks(ctx, {
            story: storyToUse as PipelineStory,
            sequenceNumber: leakSeqNum,
            prose: finalProseText,
            scene,
            isAudioDrama: isAudioDramaStory,
            label: leakLabel
        });
        if (leakCheck.leaks.length > 0) {
            finalProseText = leakCheck.prose;
            secretLeaks = toSecretLeakRecords(leakCheck.remainingLeaks);
            ctx.logPipelineValidation(
                leakLabel,
                leakCheck.fixed,
                leakCheck.leaks.map((leak) => `"${leak.quote}"${leak.why ? `: ${leak.why}` : ''}`),
                null,
                {
                    tierName: 'Secret Leak Judge',
                    type: 'secret_leak',
                    actionTaken: leakCheck.fixed
                        ? 'Rewrote the passages that gave a secret away.'
                        : leakCheck.fixedCount > 0 && leakCheck.remainingLeaks.length > 0
                          ? `Passages rewritten: ${leakCheck.fixedCount}. Still to look at: ${leakCheck.remainingLeaks.length}.`
                          : leakCheck.flagOnly
                            ? 'Checks are set to flag, so it was kept as written.'
                            : 'Could not rewrite them; the scene is kept as written.'
                }
            );
            if (leakCheck.remainingLeaks.length > 0) {
                const uniqueIds = [...new Set(leakCheck.remainingLeaks.map((l) => l.secretId))];
                const vault = asArray<SecretEntry>(storyToUse.secret_vault);
                const firstLeak = leakCheck.remainingLeaks[0];
                const firstName = firstLeak.secretTitle || firstLeak.secretId || 'a secret';
                const firstSecret = vault.find((sec) => asString(sec?.id) === firstLeak.secretId);
                const whenText =
                    firstSecret && isHiddenThisBook(firstSecret, storyToUse as Partial<Story>)
                        ? ' (held for a later book)'
                        : firstSecret
                          ? ` before Sequence ${getRevealSeq(firstSecret as Record<string, unknown>, formOf(storyToUse))}`
                          : ' before its reveal';
                const message =
                    uniqueIds.length === 1
                        ? `Scene ${seq + 1}.${s + 1} may give away “${firstName}”${whenText}`
                        : `Scene ${seq + 1}.${s + 1} may give away ${uniqueIds.length} secrets too early`;
                ctx.showToast(message, 'warning', { goTo: 'writer' });
            }
        }
    }

    // PHASE 4B: Style & Sensory Polish Pass (gated when draft already passes slop & rhythm checks)
    if (enableStylePolish && finalProseText && finalProseText.length > 200 && !isAudioDramaStory) {
        try {
            const autoFixSmartQuotes = shouldAutoNormalizeSmartQuotes(slopConfig);
            if (autoFixSmartQuotes) {
                finalProseText = normalizeSmartQuotesToAscii(finalProseText);
            }

            const draftWordCount = finalProseText.split(/\s+/).length;
            const minAllowedWords = Math.round(draftWordCount * 0.9);
            const maxAllowedWords = Math.round(draftWordCount * 1.1);

            const prePolishSlopAudit =
                slopConfig?.enableSlopAudit !== false
                    ? scanTextForSlop(finalProseText, {
                          slopConfig,
                          customBannedPhrases: bannedPhrases,
                          story: storyToUse as Partial<Story>,
                          scene,
                          isAudioDrama: false
                      })
                    : null;
            const prePolishMetrics = analyzeProseQuality(finalProseText, bannedPhrases, {
                slopConfig,
                story: storyToUse as Partial<Story>,
                scene,
                isAudioDrama: false
            });
            // Gate full-scene polish on real surgical-level slop defects (hard hits, closers,
            // clustered flags, excess rhetorical patterns) rather than minor single-word density notes.
            const needsStylePolish =
                Boolean(dInst?.trim()) ||
                Boolean(prePolishSlopAudit?.summary?.shouldTriggerSurgicalGate) ||
                prePolishMetrics.adverbDensity > 1.2 ||
                (prePolishMetrics.wordCount >= 120 && prePolishMetrics.rhythmVariance < 5.0);

            if (!needsStylePolish) {
                ctx.logPipelineValidation(
                    `Style Polish Check (Sequence ${seq + 1}, Scene ${s + 1})`,
                    true,
                    'The text needed no polish.',
                    null,
                    { tierName: 'Style & Sensory Polish Agent' }
                );
            } else {
                ctx.setLoadingStep('Polishing the style');
                const formattedSlopLines = prePolishSlopAudit?.summary?.shouldTriggerSurgicalGate
                    ? formatSlopAuditForPrompt(prePolishSlopAudit, { maxItems: 12, includeSentences: true })
                    : '';
                const prePolishSlopBlock = formattedSlopLines
                    ? `<detected_slop_audit>\nThe following AI-slop defects, scene-closing tells, or clustered cliché patterns were detected in the draft below. Resolve hard defects and trailing scene-closers completely, and rework repeated fallbacks naturally:\n${formattedSlopLines}\n</detected_slop_audit>\n\n`
                    : '';

                const polishSeqNum = Number(sequenceData?.number || seq + 1) || 1;
                const sanitizedPolishCast = sanitizeActiveCast(
                    activeCast as unknown as ProseContextCastMember[],
                    unrevealedSecretsAt(
                        storyToUse as unknown as ProseContextStoryInput,
                        polishSeqNum
                    )
                );
                const storyVoice = buildStoryVoiceBlocks(storyToUse as unknown as ProseContextStoryInput);
                const storyStateXml = compileActiveState(
                    storyToUse as unknown as ContinuityStoryState,
                    scene,
                    sanitizedPolishCast as unknown as Array<CastMember | string>,
                    {
                        sequence: polishSeqNum,
                        scene: s + 1,
                        act: sequenceData?.parent_act,
                        includeRecentEvents: false,
                        proseMode: true,
                        povMode: storyVoice.povMode,
                        povName: asString(scene.pov_character)
                    }
                ).trim();

            const modeRec = narrativeModeObj as unknown as Record<string, unknown>;
            const modeName = asString(modeRec?.name);
            const vsObj = asOptionalRecord(scene.value_shift);
            const polishSequences = asArray<Record<string, unknown>>(storyToUse.sequences);
            const polishSeqScenes = getSequenceScenesList(
                storyToUse as Record<string, unknown>,
                seq
            );
            const polishForm = formOf(storyToUse);
            const polishCraft = sceneCraftFor(polishForm, seq, polishSequences, sequenceData);
            const polishStoryPositionXml = formatWriterStoryPositionXml(
                polishCraft.act,
                polishCraft.sequence,
                {
                    sceneIndex: s,
                    totalScenes: polishSeqScenes.length,
                    totalSequences: polishSequences.length || storySequenceCount(storyToUse),
                    formLabel: polishForm.name
                }
            );
            const polishLensPrompt = (injectionPrompt || narrativeModeObj?.prompt || '').trim();
            const polishSceneStyleXml =
                enableNarrativeLenses &&
                activeModeId !== 'BASELINE_NEUTRAL' &&
                narrativeModeObj &&
                polishLensPrompt
                    ? `<scene_style name="${modeName || activeModeId}">\n${polishLensPrompt}\n</scene_style>\n\n`
                    : '';

            // Voice & story blocks open the prompt so providers can share prefixes cleanly.
            const polishPrompt = `${storyVoice.authorVoiceXml}

${storyVoice.genreAndPacingXml}
${storyVoice.storyBoundariesXml ? `\n${storyVoice.storyBoundariesXml}\n` : ''}
${storyStateXml ? `${storyStateXml}\n` : ''}${polishStoryPositionXml}

${polishSceneStyleXml}<scene_brief>
Setting: ${asString(scene.setting || scene.setting_anchor) || 'Established in scene'}
${scene.atmospheric_overview ? `Atmosphere: ${asString(scene.atmospheric_overview)}\n` : `Sensory Anchors: ${asString(scene.sensory_palette) || 'Tangible acoustic, physical, and lighting textures'}\n`}${scene.scene_events ? `Key Events:\n${asString(scene.scene_events)}\n` : ''}Immediate Friction: ${asString(scene.micro_conflict_and_tactic) || 'Immediate obstacle and character tactic'}
Voice Notes: ${asString(scene.character_voice_directives) || 'Distinct speech rhythm and psychological defenses'}
Scene Tempo: ${asString(scene.scene_pacing_tempo) || 'Natural rhythm matching the scene'}
Emotional Shift: ${asString(scene.start_valence || vsObj?.start_state) || 'Start'} -> ${asString(scene.end_valence || vsObj?.end_state) || 'End'}
</scene_brief>

${prePolishSlopBlock}<draft_prose>
${finalProseText}
</draft_prose>
${
    dInst
        ? `
<user_directive>
CRITICAL: The draft above was generated to satisfy this specific instruction:
"${dInst}"
Preserve all story decisions, character actions, tone adjustments, and additions made to fulfill this directive.
</user_directive>
`
        : ''
}
${
    asString(storyToUse.author_note).trim()
        ? `\nAuthor's Priority Mandate (preserve and honor): ${asString(storyToUse.author_note).replace(/\s+/g, ' ').trim()}\n`
        : ''
}Refine and elevate this scene draft while honoring <author_voice>, <story_boundaries> (especially <author_note> when present), and preserving ALL plot events. The polished scene MUST remain close to the draft length (target envelope: ${minAllowedWords.toLocaleString()} to ${maxAllowedWords.toLocaleString()} words; baseline: ~${draftWordCount.toLocaleString()} words). Return ONLY the polished prose enclosed within <polished_prose> and </polished_prose> tags.
`;
            const polishOutput = await ctx.callAI(
                polishPrompt,
                PROMPTS.styleAndSensoryPolish,
                false,
                'Style & Sensory Polish Agent (Phase 4B)',
                'prose'
            );
            const extractedPolishedRaw = extractTag(polishOutput, 'polished_prose');
            const extractedPolished = extractedPolishedRaw
                ? stripLeadingSceneHeader(extractedPolishedRaw, asString(scene.title))
                : '';
            if (extractedPolished && extractedPolished.trim().length > 50) {
                const polishedWordCount = extractedPolished.trim().split(/\s+/).length;
                if (
                    polishedWordCount >= minAllowedWords &&
                    polishedWordCount <= Math.round(draftWordCount * 1.15)
                ) {
                    finalProseText = autoFixSmartQuotes
                        ? normalizeSmartQuotesToAscii(extractedPolished.trim())
                        : extractedPolished.trim();
                    ctx.logPipelineValidation(
                        `Style Polish Check (Sequence ${seq + 1}, Scene ${s + 1})`,
                        true,
                        `Polished. ${draftWordCount.toLocaleString()} words became ${polishedWordCount.toLocaleString()}.`,
                        null,
                        { tierName: 'Style & Sensory Polish Agent' }
                    );
                } else {
                    ctx.logPipelineValidation(
                        `Style Polish Check (Sequence ${seq + 1}, Scene ${s + 1})`,
                        false,
                        `The polished version came back with ${polishedWordCount.toLocaleString()} words in place of ${draftWordCount.toLocaleString()}.`,
                        null,
                        {
                            tierName: 'Style & Sensory Polish Agent',
                            actionTaken: 'The scene is kept as it was before.'
                        }
                    );
                }
            }
            }
        } catch (polishErr) {
            console.warn(
                '[writeSceneProse] Style & sensory polish pass warning, continuing with draft:',
                polishErr
            );
        }
    }

    // REPEATED PHRASE WATCH, set to Flag: name the habits in the log; the writer was not told.
    if (finalProseText && getFeatureOptions().phraseHabitWatch === 'flag') {
        const habits = phraseHabitsFound(...phraseHabitInputs(storyToUse as ProseContextStoryInput, seq, s));
        if (habits) {
            ctx.logPipelineValidation(
                `Repeated Phrase Watch (Sequence ${seq + 1}, Scene ${s + 1})`,
                false,
                [`The recent scenes keep using: ${habits}`],
                null,
                {
                    tierName: 'Repeated Phrase Watch',
                    type: 'phrase_habits',
                    actionTaken: 'Checks are set to flag, so the writer was not told.'
                }
            );
        }
    }

    // DEAD CHARACTER CHECK: in code first; a model call only when the scene names the dead.
    if (finalProseText) {
        const deadLabel = `Dead Character Check (Sequence ${seq + 1}, Scene ${s + 1})`;
        const deadCheck = await checkSceneForTheDead(ctx, {
            story: storyToUse as never,
            scene,
            prose: finalProseText,
            label: deadLabel
        });
        if (deadCheck.named.length > 0) {
            finalProseText = deadCheck.prose;
            const fixedAll = deadCheck.rewritten > 0;
            ctx.logPipelineValidation(
                deadLabel,
                !deadCheck.flagOnly,
                [`${deadCheck.named.join(', ')} ${deadCheck.named.length === 1 ? 'is' : 'are'} dead, and the scene has them in it.`],
                null,
                {
                    tierName: 'Dead Character Check',
                    type: 'dead_character',
                    actionTaken: fixedAll
                        ? `Paragraphs rewritten: ${deadCheck.rewritten}.`
                        : deadCheck.flagOnly
                          ? 'Checks are set to flag, so it was kept as written.'
                          : 'The paragraphs agree with that, or could not be rewritten, so the scene is kept as written.'
                }
            );
            if (deadCheck.flagOnly) {
                ctx.showToast(
                    `Scene ${seq + 1}.${s + 1} has ${deadCheck.named.join(', ')} in it, dead by then`,
                    'warning',
                    { goTo: 'logs' }
                );
            }
        }
    }

    return { prose: finalProseText, secretLeaks };
}
