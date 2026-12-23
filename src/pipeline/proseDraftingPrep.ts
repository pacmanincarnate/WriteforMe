/**
 * @module pipeline/proseDraftingPrep
 * Step 2 drafting preparation: system prompt assembly, RAG lore retrieval, scene recall,
 * rolling dialogue pacing metrics, dynamic banned phrases, opt-in character lines, and
 * the cache-friendly getProseContext builder.
 */

import { resolveNarrativeModeId, type NarrativeModeDefinition } from '@/config';
import { extractDialogueStats } from '@/domain/audio';
import { compareSceneCoordinates, sceneThreadIds } from '@/domain/continuity';
import { projectStoryBeforeCoord } from '@/domain/lifecycle/temporalProjection';
import { buildOverusedWordingBlock, recentScenePassages } from '@/domain/slop';
import {
    buildLengthMandateBlock,
    computeSceneWordTarget,
    getSceneActiveCast,
    parseActNumber,
    type ActiveCastMember
} from '@/domain/story';
import { PROMPTS, stripNarrativeLensSchemaLine } from '@/prompts';
import type { Act, SceneBlueprint, Sequence, Story } from '@/types';
import { asArray, asOptionalRecord, asRecord, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { gatherCharacterLines } from './characterLinesPipeline';
import { buildProseContext, type ProseContextCastMember } from './proseContext';
import { resolveSceneDialogueProfile } from './proseDialoguePacing';
import { assembleSceneMemoryContext, getStoryMemoryForRead } from './sceneMemoryAssembly';
import { recallEarlierScenes } from './sceneRecall';
import { getFeatureOptions } from '@/stores/useFeatureOptionsStore';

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
    const recentReviewNotes =
        failedReviewCritiques.length > 0
            ? `Avoid repeating these issues flagged in recent reviews:\n${failedReviewCritiques
                  .map((crit) => `- ${crit}`)
                  .join('\n')}`
            : '';
    const sceneTarget = computeSceneWordTarget(
        storyToUse as unknown as Partial<Story> & Record<string, unknown>,
        seq,
        s
    );
    const targetSceneWords = sceneTarget.targetWords;
    const lengthMandateBlock = buildLengthMandateBlock(sceneTarget, {
        isAudioDrama: isAudioDramaStory
    });
    const finalWritingSystemPrompt = basePrompt;

    const seqNum = Number(sequenceData.number || seq + 1 || 1);
    const sceneCoord = `${seqNum}.${s + 1}`;
    const projectedStory = projectStoryBeforeCoord(
        storyToUse as Record<string, unknown>,
        sceneCoord,
        { mode: 'prose' }
    ) as PipelineStory;

    const sceneQuery =
        `Scene Action: ${asString(scene.title)} — ${asString(scene.objective || scene.goal)} ${asString(scene.scene_events)} ${asString(scene.setting)}`.trim();
    const assembledMemory = await assembleSceneMemoryContext({
        ctx,
        story: projectedStory,
        scene: scene as SceneBlueprint & Record<string, unknown>,
        sequenceData,
        previousScene: previousScene as (SceneBlueprint & Record<string, unknown>) | null,
        seqIdx: seq,
        sceneIdx: s
    });
    const loreContext = assembledMemory.relevantLoreContent;

    const recalledScenes = await recallEarlierScenes(ctx, {
        story: projectedStory as unknown as PipelineStory,
        seqIdx: seq,
        query: sceneQuery,
        cast: activeCast.map((c) => asString(c.name)).filter(Boolean),
        threads: sceneThreadIds(scene)
    });

    const readMemory = getStoryMemoryForRead(projectedStory);
    const isPriorCoord = (coord: string | undefined): boolean =>
        !coord ||
        coord === '0.0' ||
        compareSceneCoordinates(coord, sceneCoord, projectedStory as never) < 0;
    const dynamicExclusions = [
        ...activeCast.map((c) => c.name),
        ...Object.values(readMemory.entities)
            .filter((e) => !e.merged_into_id && e.primitive !== 'world' && isPriorCoord(e.created_coord))
            .map((e) => e.canonical_name),
        ...readMemory.canon_entries
            .filter((c) => c.status === 'active' && c.topic && isPriorCoord(c.valid_from_coord || c.created_coord))
            .map((c) => c.topic!)
    ].filter(Boolean);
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

    const recentPassages = recentScenePassages(storyToUse.prose, seq, s, 6);
    const recentSceneTexts = recentPassages.map((p) => p.text);
    const customBannedPhrases = Array.isArray(asRecord(storyToUse.slop_config).custom_banned_phrases)
        ? (asRecord(storyToUse.slop_config).custom_banned_phrases as string[])
        : [];
    const ignoreWords = [...dynamicExclusions, asString(storyToUse.title)].filter(Boolean);
    const watchHabit = getFeatureOptions().phraseHabitWatch !== 'off';
    const overusedWordingXml = buildOverusedWordingBlock({
        recentSceneTexts: watchHabit ? recentSceneTexts : [],
        customBannedPhrases,
        ignoreWords
    });
    const dialogueProfile = resolveSceneDialogueProfile({
        storyToUse: storyToUse as never,
        scene: scene as SceneBlueprint & Record<string, unknown>,
        activeCast: activeCast as unknown as ProseContextCastMember[],
        rollingDialogueStats
    });
    const nextScene =
        s + 1 < scenesList.length ? (scenesList[s + 1] as Record<string, unknown>) : null;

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

    const getProseContext = (overrides?: {
        suppressPriorDraftContext?: boolean;
        recentReviewNotes?: string;
    }) => {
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
        return buildProseContext({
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
            characterLinesBlock,
            recentReviewNotes: overrides?.recentReviewNotes ?? recentReviewNotes,
            suppressPriorDraftContext: overrides?.suppressPriorDraftContext ?? false,
            overusedWordingXml,
            lengthMandateBlock,
            precomputedMemoryPull:
                liveStory.memory === storyToUse.memory && liveScene === scene
                    ? assembledMemory.pull
                    : null
        });
    };
    return {
        activeModeId,
        narrativeModeObj,
        injectionPrompt,
        isAudioDramaStory,
        sceneTarget,
        targetSceneWords,
        finalWritingSystemPrompt,
        rollingDialogueStats,
        nextScene,
        recentSceneTexts,
        customBannedPhrases,
        ignoreWords,
        dialogueProfile,
        injectedCanonIds: assembledMemory.injectedCanonIds,
        verifyViaToolHints: assembledMemory.verifyViaToolHints,
        getProseContext
    };
}
