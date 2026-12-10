/**
 * @module pipeline/proseQualityPasses
 * Post-draft quality passes: Phase 4B Style & Sensory Polish, Repeated Phrase Watch
 * (flag mode), Secret Leak Check, and Dead Character Check.
 */

import { type NarrativeModeDefinition } from '@/config';
import { getSequenceScenesList } from '@/domain/continuity';
import { formatSlopAuditForPrompt, phraseHabitsFound, scanTextForSlop } from '@/domain/slop';
import { contentDialXml, formatSceneCraftXml, formOf } from '@/domain/story';
import { PROMPTS } from '@/prompts';
import { getFeatureOptions } from '@/stores';
import type { SlopConfig, Story } from '@/types';
import { extractTag } from '@/utils';
import { asArray, asOptionalRecord, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { checkSceneForTheDead } from './deadCheck';
import {
    buildCanonicalInterviewsBlock,
    phraseHabitInputs,
    sanitizeActiveCast,
    unrevealedSecretsAt,
    type ProseContextCastMember,
    type ProseContextStoryInput
} from './proseContext';
import { checkSceneForSecretLeaks } from './secretLeak';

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
}): Promise<string> {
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

    // PHASE 4B: Style & Sensory Polish Pass
    if (enableStylePolish && finalProseText && finalProseText.length > 200 && !isAudioDramaStory) {
        try {
            const draftWordCount = finalProseText.split(/\s+/).length;
            const minAllowedWords = Math.round(draftWordCount * 0.9);
            const maxAllowedWords = Math.round(draftWordCount * 1.1);

            ctx.setLoadingStep(
                'Style & Sensory Polish: Elevating sentence melody, texture & voice...'
            );
            const prePolishSlopAudit =
                slopConfig?.enableSlopAudit !== false
                    ? scanTextForSlop(finalProseText, {
                          slopConfig,
                          customBannedPhrases: bannedPhrases,
                          story: storyToUse as Partial<Story>,
                          isAudioDrama: false
                      })
                    : null;
            const prePolishSlopBlock = prePolishSlopAudit?.summary?.hasActionableItems
                ? `<detected_slop_audit>\nThe following AI-slop defects, scene-closing tells, or clustered cliché patterns were detected in the draft below. Resolve hard defects and trailing scene-closers completely, and rework repeated fallbacks naturally:\n${formatSlopAuditForPrompt(prePolishSlopAudit, { maxItems: 12, includeSentences: true })}\n</detected_slop_audit>\n\n`
                : '';

            const polishSeqNum = Number(sequenceData?.number || seq + 1) || 1;
            const sanitizedPolishCast = sanitizeActiveCast(
                activeCast as unknown as ProseContextCastMember[],
                unrevealedSecretsAt(
                    storyToUse as unknown as ProseContextStoryInput,
                    polishSeqNum
                )
            );
            const canonicalInterviews = buildCanonicalInterviewsBlock(sanitizedPolishCast, {
                includeSheets: false,
                includeMandate: false,
                includeVocalCadence: true
            });

            const modeRec = narrativeModeObj as unknown as Record<string, unknown>;
            const modeName = asString(modeRec?.name);
            const modeCategory = asString(modeRec?.category);
            const vsObj = asOptionalRecord(scene.value_shift);
            const polishSequences = asArray<Record<string, unknown>>(storyToUse.sequences);
            const polishSeqScenes = getSequenceScenesList(
                storyToUse as Record<string, unknown>,
                seq
            );
            const polishActAndSeqXml = formatSceneCraftXml(
                formOf(storyToUse),
                seq,
                polishSequences,
                sequenceData,
                polishSeqScenes.length > 0
                    ? { sceneIndex: s, totalScenes: polishSeqScenes.length }
                    : undefined
            );

            // The voices are the same scene after scene, so they open the prompt and stay cached.
            const polishPrompt = `
${canonicalInterviews}
${polishActAndSeqXml}

${
    enableNarrativeLenses && narrativeModeObj
        ? `<active_scene_narrative_style>
- Style Identifier: ${activeModeId}${modeCategory ? `\n- Category: ${modeCategory}` : ''}
- Style Overview: ${narrativeModeObj.context || 'Dynamic stylistic lens'}
- Stylistic Cadence & Pacing Directives:
${injectionPrompt || narrativeModeObj.prompt || 'Balance pacing and interiority.'}
</active_scene_narrative_style>\n\n`
        : ''
}<scene_blueprint>
Setting: ${asString(scene.setting || scene.setting_anchor) || 'Established in scene'}
${enableNarrativeLenses ? `Dominant Narrative Style: ${activeModeId}${modeName ? ` (${modeName})` : ''}\n` : ''}${scene.atmospheric_overview ? `Atmospheric Overview (World-Building Reservoir): ${asString(scene.atmospheric_overview)}\n` : `Sensory Palette (3 Tangible Anchors): ${asString(scene.sensory_palette) || 'Tangible acoustic, physical, and lighting textures'}\n`}${scene.scene_events ? `Scene Events & Plot Points (MUST be dramatized):\n${asString(scene.scene_events)}\n` : ''}Micro-Conflict & Tactic: ${asString(scene.micro_conflict_and_tactic) || 'Immediate obstacle and character tactic'}
Character Voice Directives: ${asString(scene.character_voice_directives) || 'Distinct speech rhythm and psychological defenses'}
Scene Pacing Tempo: ${asString(scene.scene_pacing_tempo) || 'Melodic sentence rhythm alternating short clauses with rich complex sentences'}
Value Shift: ${asString(scene.start_valence || vsObj?.start_state) || 'Start'} -> ${asString(scene.end_valence || vsObj?.end_state) || 'End'}
</scene_blueprint>

${contentDialXml(storyToUse.content_dial)}${prePolishSlopBlock}<draft_prose>
${finalProseText}
</draft_prose>
${
    dInst
        ? `
<directive_requirement>
CRITICAL: The draft above was generated to satisfy this specific directive instruction:
"${dInst}"
You MUST strictly preserve all story decisions, character actions, tone adjustments, and additions made to fulfill this directive. DO NOT revert or smooth away these changes during your polish pass.
</directive_requirement>
`
        : ''
}
Refine and elevate this scene draft according to your editorial mandates. Preserve ALL plot events and maintain pacing discipline. The polished scene MUST remain close to the draft length (target envelope: ${minAllowedWords.toLocaleString()} to ${maxAllowedWords.toLocaleString()} words; baseline: ~${draftWordCount.toLocaleString()} words). DO NOT inflate the text with speculative philosophizing, unprompted backstory, or redundant padding. Return ONLY the polished prose enclosed within <polished_prose> and </polished_prose> tags.
`;
            const polishOutput = await ctx.callAI(
                polishPrompt,
                PROMPTS.styleAndSensoryPolish,
                false,
                'Style & Sensory Polish Agent (Phase 4B)',
                'prose'
            );
            const extractedPolished = extractTag(polishOutput, 'polished_prose');
            if (extractedPolished && extractedPolished.trim().length > 50) {
                const polishedWordCount = extractedPolished.trim().split(/\s+/).length;
                if (
                    polishedWordCount >= minAllowedWords &&
                    polishedWordCount <= Math.round(draftWordCount * 1.15)
                ) {
                    finalProseText = extractedPolished.trim();
                    ctx.logPipelineValidation(
                        `Style & Sensory Polish Pass (Sequence ${seq + 1}, Scene ${s + 1})`,
                        true,
                        `Prose polished successfully (${draftWordCount}w -> ${polishedWordCount}w).`,
                        null,
                        {
                            tierName: 'Style & Sensory Polish Agent',
                            type: 'prose_polish',
                            actionTaken: 'Polished prose committed within length envelope.'
                        }
                    );
                } else {
                    ctx.logPipelineValidation(
                        `Style & Sensory Polish Pass (Sequence ${seq + 1}, Scene ${s + 1})`,
                        false,
                        `Polish pass bypassed: length (${polishedWordCount}w) violated length clamp vs draft (${draftWordCount}w).`,
                        null,
                        {
                            tierName: 'Style & Sensory Polish Agent',
                            type: 'length_clamp_reject',
                            actionTaken: 'Preserved original draft text to prevent bloat.'
                        }
                    );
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
                [`Wording the recent scenes keep reusing: ${habits}`],
                null,
                {
                    tierName: 'Repeated Phrase Watch',
                    type: 'phrase_habits',
                    actionTaken: 'Flag only: the writer was not told to avoid them.'
                }
            );
        }
    }

    // SECRET LEAK CHECK: a second reader looks for an unrevealed secret told in other words.
    if (finalProseText) {
        const leakCheck = await checkSceneForSecretLeaks(ctx, {
            story: storyToUse as PipelineStory,
            sequenceNumber: Number(sequenceData?.number || seq + 1),
            prose: finalProseText,
            isAudioDrama: isAudioDramaStory,
            label: `Secret Leak Check (Sequence ${seq + 1}, Scene ${s + 1})`
        });
        if (leakCheck.leaks.length > 0) {
            finalProseText = leakCheck.prose;
            ctx.logPipelineValidation(
                `Secret Leak Check (Sequence ${seq + 1}, Scene ${s + 1})`,
                leakCheck.fixed,
                leakCheck.leaks.map((leak) => `"${leak.quote}"${leak.why ? `: ${leak.why}` : ''}`),
                null,
                {
                    tierName: 'Secret Leak Judge',
                    type: 'secret_leak',
                    actionTaken: leakCheck.fixed
                        ? 'Rewrote the passages that gave a secret away.'
                        : leakCheck.flagOnly
                          ? 'Flag only: the scene is kept as written.'
                          : 'Could not rewrite them; the scene is kept as written.'
                }
            );
            if (!leakCheck.fixed) {
                ctx.showToast(
                    `Sequence ${seq + 1}, Scene ${s + 1} may give away a secret before its reveal.`,
                    'warning',
                    { goTo: 'logs' }
                );
            }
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
                [`Named in ${deadCheck.flagged} paragraph(s): ${deadCheck.named.join(', ')}`],
                null,
                {
                    tierName: 'Dead Character Check',
                    type: 'dead_character',
                    actionTaken: fixedAll
                        ? `Rewrote ${deadCheck.rewritten} paragraph(s) that had the dead alive.`
                        : deadCheck.flagOnly
                          ? 'Flag only: the scene is kept as written.'
                          : 'The paragraphs agree with the record, or could not be rewritten; the scene is kept as written.'
                }
            );
            if (deadCheck.flagOnly) {
                ctx.showToast(
                    `Sequence ${seq + 1}, Scene ${s + 1} names ${deadCheck.named.join(', ')}, who the story holds dead.`,
                    'warning',
                    { goTo: 'logs' }
                );
            }
        }
    }

    return finalProseText;
}
