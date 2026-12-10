/**
 * @module pipeline/proseDraftingPrep
 * Step 2 drafting preparation: system prompt assembly, RAG lore retrieval, scene recall,
 * rolling dialogue pacing metrics, dynamic banned phrases, opt-in character lines, and
 * the cache-friendly getProseContext builder.
 */

import { resolveNarrativeModeId, type NarrativeModeDefinition } from '@/config';
import { extractDialogueStats } from '@/domain/audio';
import { sceneThreadIds } from '@/domain/continuity';
import {
    buildLengthMandateBlock,
    computeSceneWordTarget,
    getSceneActiveCast,
    insertTargetWordCount,
    parseActNumber,
    type ActiveCastMember
} from '@/domain/story';
import { getDynamicBannedPhrases } from '@/domain/validation';
import { PROMPTS, stripNarrativeLensSchemaLine } from '@/prompts';
import type { Act, LoreItem, SceneBlueprint, Sequence, Story } from '@/types';
import { asArray, asOptionalRecord, asRecord, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { gatherCharacterLines } from './characterLinesPipeline';
import { buildProseContext, type ProseContextCastMember } from './proseContext';
import { recallEarlierScenes } from './sceneRecall';

export async function prepareWritingDraftContext(args: {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    scene: Record<string, unknown>;
    scenesList: Array<Record<string, unknown>>;
    sequenceData: Record<string, unknown>;
    actData: Record<string, unknown> | null;
    seq: number;
    s: number;
    previousScene: Record<string, unknown> | null;
    previousSceneProseText: string | null;
    existingProseText: string;
    existingCritique: string;
    forceFullRewrite: boolean;
    mutableCast: Array<Record<string, unknown>>;
    activeCast: Array<ActiveCastMember & Record<string, unknown>>;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
    enableNarrativeLenses: boolean;
    dInst: string;
}) {
    const {
        ctx,
        storyToUse,
        scene,
        scenesList,
        sequenceData,
        actData,
        seq,
        s,
        previousScene,
        previousSceneProseText,
        existingProseText,
        existingCritique,
        forceFullRewrite,
        mutableCast,
        activeCast,
        allNarrativeModes,
        enableNarrativeLenses,
        dInst
    } = args;
    // STEP 2: Full-Scene Drafting (One Pass)
    ctx.setLoadingStep('Drafting Scene: Writing full scene prose...');

    const activeModeId = resolveNarrativeModeId(
        asString(scene.dominant_narrative_mode) || 'BASELINE_NEUTRAL',
        allNarrativeModes
    );
    const narrativeModeObj =
        allNarrativeModes[activeModeId] || allNarrativeModes.BASELINE_NEUTRAL;
    const injectionPrompt = enableNarrativeLenses ? narrativeModeObj?.prompt || '' : '';

    const isAudioDramaStory = asString(storyToUse.writing_mode) === 'audio_drama';
    let basePrompt = isAudioDramaStory ? PROMPTS.audioDramaWritingAgent : PROMPTS.writingAgent;
    if (!enableNarrativeLenses) {
        basePrompt = stripNarrativeLensSchemaLine(basePrompt);
    }
    const failedReviewCritiques = ctx.getFailedReviewCritiques?.() || [];
    const dynamicStyleText =
        failedReviewCritiques.length > 0
            ? `=== DYNAMIC STYLE WARNINGS FROM PREVIOUS BEAT FAILURES ===\nAvoid these specific issues highlighted in recent reviews:\n${failedReviewCritiques.map((crit) => `- ${crit}`).join('\n')}\n`
            : '';
    basePrompt = basePrompt.replace('[DYNAMIC_STYLE_WARNINGS]', () => dynamicStyleText);
    const sceneTarget = computeSceneWordTarget(
        storyToUse as unknown as Partial<Story> & Record<string, unknown>,
        seq,
        s
    );
    const targetSceneWords = sceneTarget.targetWords;
    const lengthMandateBlock = buildLengthMandateBlock(sceneTarget, {
        isAudioDrama: isAudioDramaStory
    });
    basePrompt = insertTargetWordCount(basePrompt, 1, targetSceneWords);
    const finalWritingSystemPrompt = basePrompt;

    const sceneQuery =
        `Scene Action: ${asString(scene.title)} — ${asString(scene.objective || scene.goal)} ${asString(scene.scene_events)} ${asString(scene.setting)}`.trim();
    const ragLoreDocs = await ctx.retrieveContext(
        sceneQuery,
        0.65,
        (meta) =>
            !meta.valid_from_act ||
            Number(meta.valid_from_act) <= Number(sequenceData.parent_act || 1),
        asArray<LoreItem>(storyToUse.lore)
    );
    const loreContext =
        ragLoreDocs.length > 0
            ? ragLoreDocs
                  .map((d) => `### ${asString(asRecord(d.metadata).topic)}\n${d.text}`)
                  .join('\n\n')
            : 'No specific relevant world lore found for this moment.';

    const recalledScenes = await recallEarlierScenes(ctx, {
        story: storyToUse as unknown as PipelineStory,
        seqIdx: seq,
        query: sceneQuery,
        cast: activeCast.map((c) => asString(c.name)).filter(Boolean),
        threads: sceneThreadIds(scene)
    });

    const dynamicExclusions = [
        ...activeCast.map((c) => c.name),
        ...asArray<Record<string, unknown>>(storyToUse.lore)
            .map((l) => asString(l.topic || l.keyword))
            .filter(Boolean)
    ];
    let recentProseCombined = '';
    let scenesFound = 0;
    const rollingDialogueStats: Array<{
        id: string;
        wordCount: number;
        dialogueWords: number;
        density: number;
    }> = [];
    for (let bSeq = seq; bSeq >= 0; bSeq--) {
        const seqScenes = asArray(asRecord(storyToUse.scenes)[`${bSeq}`]);
        for (let bSc = bSeq === seq ? s - 1 : seqScenes.length - 1; bSc >= 0; bSc--) {
            const scProse =
                asRecord(storyToUse.prose)[`${bSeq}-${bSc}`] ||
                asRecord(storyToUse.prose)[`${bSeq}-0-${bSc}`];
            if (scProse) {
                const scRec = asOptionalRecord(scProse);
                const proseText =
                    typeof scProse === 'string'
                        ? scProse
                        : asString(scRec?.final || scRec?.prose || scRec?.draft);
                recentProseCombined += ` ${proseText}`;
                if (rollingDialogueStats.length < 3) {
                    const dStats = extractDialogueStats(proseText, {
                        isAudioDrama: isAudioDramaStory
                    });
                    rollingDialogueStats.push({
                        id: `Sequence ${bSeq + 1} Scene ${bSc + 1}`,
                        wordCount: dStats.totalWords,
                        dialogueWords: dStats.dialogueWords,
                        density: dStats.dialogueRatio
                    });
                }
                scenesFound++;
            }
            if (scenesFound >= 3) break;
        }
        if (scenesFound >= 3) break;
    }

    let priorWords = 0;
    let priorDialogue = 0;
    rollingDialogueStats.forEach((ps) => {
        priorWords += ps.wordCount || 0;
        priorDialogue += ps.dialogueWords || 0;
    });
    const priorDensity = priorWords > 0 ? priorDialogue / priorWords : 0.25;
    let targetPacingMode: string | null = 'BALANCED';
    if (isAudioDramaStory) {
        targetPacingMode = null;
    } else if (priorDensity > 0.4) {
        targetPacingMode = 'PHYSICAL_IMMEDIACY';
    } else if (priorDensity < 0.15 && priorWords > 0) {
        targetPacingMode = 'CONVERSATIONAL_COLLISION';
    }

    const dynamicBannedList = getDynamicBannedPhrases(recentProseCombined, dynamicExclusions);

    // Characters write their own lines (opt-in): asked once, for a fresh draft only. A revision
    // keeps the dialogue it already has.
    let characterLinesBlock = '';
    if (forceFullRewrite || !existingProseText) {
        characterLinesBlock = await gatherCharacterLines(ctx, {
            story: storyToUse as never,
            scene,
            seq,
            s,
            scenesInSequence: scenesList.length,
            sequenceNumber: Number(sequenceData.number || seq + 1 || 1),
            activeCast: activeCast as unknown as ProseContextCastMember[]
        });
    }

    const getProseContext = () => {
        const liveStory = ctx.getStory() || storyToUse;
        const liveScenesMap = asRecord(liveStory.scenes);
        const liveSeqScenes = asArray<Record<string, unknown>>(
            liveScenesMap[`${seq}`] ||
                liveScenesMap[`${seq}-0`] ||
                liveScenesMap[`0-${seq}`] ||
                liveScenesMap['0-0']
        );
        const liveScene = liveSeqScenes[s] || scene;
        const liveSequenceData = asArray<Record<string, unknown>>(liveStory.sequences)[seq] || sequenceData;
        const liveActData = liveStory.acts
            ? asArray<Record<string, unknown>>(liveStory.acts).find(
                  (a) =>
                      parseActNumber(a.number) ===
                      parseActNumber(liveSequenceData.parent_act || 1)
              ) || null
            : actData;
        const liveActiveCast = getSceneActiveCast(
            liveScene as SceneBlueprint & Record<string, unknown>,
            asArray<ActiveCastMember>(liveStory.cast || mutableCast)
        );
        return (
            buildProseContext({
                storyToUse: liveStory,
                scene: liveScene as SceneBlueprint & Record<string, unknown>,
                sequenceData: liveSequenceData as Sequence & Record<string, unknown>,
                s,
                seq,
                actData: liveActData as (Act & Record<string, unknown>) | null,
                activeCast: (liveActiveCast.length > 0
                    ? liveActiveCast
                    : activeCast) as unknown as ProseContextCastMember[],
                loreContext,
                recalledScenes,
                previousScene: previousScene as (SceneBlueprint & Record<string, unknown>) | null,
                previousSceneProseText,
                enableNarrativeLenses,
                activeModeId,
                narrativeModeObj: narrativeModeObj as unknown as Record<string, unknown>,
                injectionPrompt,
                dInst,
                rollingDialogueStats,
                existingProseText: forceFullRewrite ? '' : existingProseText,
                existingCritique: forceFullRewrite ? '' : existingCritique,
                forceFullRewrite,
                characterLinesBlock
            }) +
            (dynamicBannedList.length > 0
                ? `
<dynamic_banned_phrases>
CRITICAL DIRECTIVE: The following phrases have been heavily overused in the previous recent scenes. You are STRICTLY FORBIDDEN from using any of these exact phrases in this scene:
${dynamicBannedList.map((p) => `- ${p}`).join('\n')}
</dynamic_banned_phrases>
`
                : '')
        );
    };
    return {
        activeModeId,
        narrativeModeObj,
        injectionPrompt,
        isAudioDramaStory,
        sceneTarget,
        targetSceneWords,
        lengthMandateBlock,
        finalWritingSystemPrompt,
        rollingDialogueStats,
        targetPacingMode,
        getProseContext
    };
}
