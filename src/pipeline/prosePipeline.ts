/**
 * @module pipeline/prosePipeline
 * Scene prose synthesis orchestrator: Continuity Bridge handoff, Act Compressor,
 * Tier 5.1 Agentic Writer & Escalation Reviewer, Style & Sensory Polish (Phase 4B),
 * AI-Slop surgical gate, Continuity Auditor, Audio Drama Voice Director (Phase 4C),
 * Archivist commit, blueprint cascade patching, and single-scene auto-write.
 */

import { NARRATIVE_MODES, type NarrativeModeDefinition } from '@/config';
import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { runProseAudioAndMetricsPasses } from './proseAudioPasses';
import { commitAndArchiveSceneProse } from './proseCommitAndArchive';
import { runProseContinuityBridge } from './proseContinuityBridge';
import { prepareWritingDraftContext } from './proseDraftingPrep';
import { runSceneDraftingStep } from './proseDraftingStep';
import { runPostWriteAudits } from './prosePostWriteAudits';
import { prepareSceneDraftInputs } from './prosePreDraftSetup';
import { runProseQualityPasses } from './proseQualityPasses';
import {
    handleCascadeSceneToProse,
    parseWriteSceneArgs,
    type AutoGenerateSceneOptions,
    type CascadeSceneOptions
} from './proseWriteArgs';
import { markRestorePoint } from './restorePoint';
import { generateScenes } from './sceneBlueprints';
import { reportStepFailure } from './stepNotices';

export {
    handleCascadeSceneToProse,
    type AutoGenerateSceneOptions,
    type CascadeSceneOptions
};

/**
 * Full Tier 5+6 scene drafting pipeline:
 * Continuity Bridge, Act Compressor, Cast Interview Pre-fetch, Agentic Writing Loop,
 * Escalation Review & Surgical Loop, Style & Sensory Polish, Slop Gate, Continuity Auditor,
 * Audio Drama Voice Director, and Scene Archivist commit.
 */
export async function writeSceneProse(
    ctx: PipelineRuntimeContext,
    ...args: unknown[]
): Promise<PipelineStory> {
    const { seq, s, cStory, autoP, dInst, forceFullRewrite } = parseWriteSceneArgs(args, ctx);

    const storyToUse: PipelineStory = { ...(ctx.getStory() || cStory || {}) };
    const scenesMap = asRecord(storyToUse.scenes);
    let scenesList = [
        ...asArray<Record<string, unknown>>(
            scenesMap[`${seq}`] ||
                scenesMap[`${seq}-0`] ||
                scenesMap[`0-${seq}`] ||
                scenesMap['0-0']
        )
    ];
    let scene: Record<string, unknown> = scenesList[s]
        ? { ...scenesList[s] }
        : scenesList[0]
          ? { ...scenesList[0] }
          : { title: 'Scene', scene_events: '', objective: '', cast_names: [] };

    const proseBefore = asOptionalRecord(asRecord(storyToUse.prose)[`${seq}-${s}`]);
    if (asString(proseBefore?.final).trim()) {
        await markRestorePoint(ctx, `Before rewriting Scene ${seq + 1}.${s + 1}`, storyToUse);
    }

    const isManualOrForceRewrite = Boolean(forceFullRewrite || scene.user_edited);
    const initialSceneObj = asString(scene.objective);
    const initialSceneSetting = asString(scene.setting);
    const initialSceneTransitionJump = asString(scene.transition_jump);
    const initialSceneEntrance = asString(scene.entrance_conditions);
    const initialSceneEvents = asString(scene.scene_events);

    const sequencesArr = asArray<Record<string, unknown>>(storyToUse.sequences);
    const sequenceData = sequencesArr[seq] || {
        number: seq + 1,
        parent_act: actForSequence(seq + 1, formOf(storyToUse))
    };
    const actsArr = asArray<Record<string, unknown>>(storyToUse.acts);
    const actData =
        actsArr.find(
            (a) => parseActNumber(a.number) === parseActNumber(sequenceData.parent_act || 1)
        ) || null;

    ctx.setGeneratingSceneKey?.(`${seq}-${s}`);
    const initSeqNum = Number(sequenceData?.number || seq + 1);
    const initSceneLabel = `${initSeqNum}.${s + 1}`;
    const initSceneTitle = asString(scene?.title) || `Scene ${s + 1}`;
    ctx.setActivePipelineWork?.({
        mode: 'novel',
        phase: 4,
        elementType: 'scene',
        actNumber: parseActNumber(sequenceData?.parent_act, actForSequence(seq + 1, formOf(storyToUse))),
        seqIdx: seq,
        seqNumber: initSeqNum,
        seqTitle: asString(sequenceData?.title) || `Sequence ${seq + 1}`,
        sceneIdx: s,
        sceneLabel: initSceneLabel,
        sceneTitle: initSceneTitle,
        title: `Scene ${initSceneLabel}: ${initSceneTitle}`,
        isRewrite: Boolean(asString(proseBefore?.final).trim()),
        startedAt: Date.now()
    });

    const allNarrativeModes: Record<string, NarrativeModeDefinition> =
        ctx.getAllNarrativeModes?.() || NARRATIVE_MODES;
    const enableNarrativeLenses = ctx.getEnableNarrativeLenses();
    const enableReview = ctx.getEnableReview();
    const enableStylePolish = ctx.getEnableStylePolish?.() ?? true;
    const enableAudioDramaDirectionPass = ctx.getEnableAudioDramaDirectionPass?.() ?? true;
    const slopConfig = ctx.getSlopConfig();
    const bannedPhrases = ctx.getBannedPhrases();

    const bridgeOut = await runProseContinuityBridge({
        ctx,
        storyToUse,
        scenesList,
        scene,
        sequenceData,
        actData,
        sequencesArr,
        scenesMap,
        seq,
        s,
        autoP,
        isManualOrForceRewrite,
        initialSceneSetting,
        initialSceneTransitionJump,
        initialSceneEntrance,
        initialSceneEvents,
        initialSceneObj,
        allNarrativeModes
    });
    scenesList = bridgeOut.scenesList;
    scene = bridgeOut.scene;
    const { previousScene, previousSceneProseText, fullPreviousSceneProseText } = bridgeOut;

    const { sId, beats, existingProseText, existingCritique, mutableCast, activeCast } =
        await prepareSceneDraftInputs({
            ctx,
            storyToUse,
            scene,
            seq,
            s,
            forceFullRewrite
        });
    Object.assign(storyToUse, ctx.getStory() || {});

    try {
        const draftCtx = await prepareWritingDraftContext({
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
        });

        const draftRes = await runSceneDraftingStep({
            ctx,
            storyToUse,
            scene,
            sequenceData,
            seq,
            s,
            autoP,
            previousScene,
            previousSceneProseText,
            activeCast,
            existingProseText,
            existingCritique,
            forceFullRewrite,
            slopConfig,
            bannedPhrases,
            enableNarrativeLenses,
            isAudioDramaStory: draftCtx.isAudioDramaStory,
            sceneTarget: draftCtx.sceneTarget,
            finalWritingSystemPrompt: draftCtx.finalWritingSystemPrompt,
            rollingDialogueStats: draftCtx.rollingDialogueStats,
            nextScene: draftCtx.nextScene,
            recentSceneTexts: draftCtx.recentSceneTexts,
            customBannedPhrases: draftCtx.customBannedPhrases,
            ignoreWords: draftCtx.ignoreWords,
            dialogueProfile: draftCtx.dialogueProfile,
            verifyViaToolHints: draftCtx.verifyViaToolHints,
            getProseContext: draftCtx.getProseContext
        });
        ctx.setGeneratingSceneDraft?.(draftRes.finalProseText);

        const qualityRes = await runProseQualityPasses({
            ctx,
            storyToUse,
            scene,
            sequenceData,
            seq,
            s,
            activeCast,
            narrativeModeObj: draftCtx.narrativeModeObj,
            activeModeId: draftCtx.activeModeId,
            injectionPrompt: draftCtx.injectionPrompt,
            dInst,
            enableStylePolish,
            enableNarrativeLenses,
            isAudioDramaStory: draftCtx.isAudioDramaStory,
            slopConfig,
            bannedPhrases,
            finalProseText: draftRes.finalProseText
        });
        ctx.setGeneratingSceneDraft?.(qualityRes.prose);

        const auditRes = await runPostWriteAudits({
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
            isAudioDramaStory: draftCtx.isAudioDramaStory,
            slopConfig,
            bannedPhrases,
            finalProseText: qualityRes.prose
        });

        const audioMetricsRes = await runProseAudioAndMetricsPasses({
            ctx,
            storyToUse,
            scene,
            sequenceData,
            seq,
            s,
            activeCast,
            enableAudioDramaDirectionPass,
            isAudioDramaStory: draftCtx.isAudioDramaStory,
            slopConfig,
            safeBannedPhrases: auditRes.safeBannedPhrases,
            finalProseText: auditRes.finalProseText
        });

        return await commitAndArchiveSceneProse({
            ctx,
            scene,
            scenesList,
            sequenceData,
            seq,
            s,
            sId,
            autoP,
            beats,
            finalProseText: audioMetricsRes.finalProseText,
            rawDraft: draftRes.rawDraft,
            openCritique: draftRes.openCritique,
            targetSceneWords: draftCtx.targetSceneWords,
            sceneTarget: draftCtx.sceneTarget,
            injectedCanonIds: draftCtx.injectedCanonIds,
            proseMetrics: audioMetricsRes.proseMetrics,
            performanceSheet: audioMetricsRes.performanceSheet,
            secretLeaks: qualityRes.secretLeaks
        });
    } finally {
        if (!autoP) ctx.setLoading(false);
    }
}

/** Ensures target scene blueprint exists (planning sequence scenes if missing) and drafts its prose. */
export async function handleAutoGenerateScene(
    ctx: PipelineRuntimeContext,
    sequenceIndex?: number | null,
    sceneIdx?: number | null,
    options: AutoGenerateSceneOptions | boolean = {}
): Promise<void> {
    let seq = sequenceIndex;
    let s = sceneIdx;
    const selSeq = ctx.getSelectedSequence?.() ?? 0;
    const selSc = ctx.getSelectedScene?.() ?? 0;
    if (s === undefined && seq !== undefined) {
        s = seq;
        seq = selSeq !== null ? selSeq : 0;
    }
    if (seq === undefined || seq === null) seq = selSeq !== null ? selSeq : 0;
    if (s === undefined || s === null) s = selSc !== null ? selSc : 0;

    const isForceFullRewrite =
        typeof options === 'boolean'
            ? options
            : options && typeof options === 'object' && options.forceFullRewrite !== undefined
              ? Boolean(options.forceFullRewrite)
              : true;

    try {
        ctx.setLoading(true);
        let currentStory = ctx.getStory();
        ctx.setLoadingStep(`Writing scene ${seq + 1}.${s + 1}`);

        const getScenesForSeq = (st: PipelineStory, qIdx: number) => {
            const sMap = asRecord(st.scenes);
            return asArray(
                sMap[`${qIdx}`] || sMap[`${qIdx}-0`] || sMap[`0-${qIdx}`] || sMap['0-0']
            );
        };

        let scenesList = getScenesForSeq(currentStory, seq);
        if (scenesList.length === 0) {
            console.log(`[Auto-Write] Generating missing scenes for sequence ${seq}...`);
            await generateScenes(ctx, seq, currentStory, true);
            currentStory = ctx.getStory();
            scenesList = getScenesForSeq(currentStory, seq);
        }

        if (scenesList.length === 0 || !scenesList[s]) {
            throw new Error(`Scene ${s + 1} not found in Sequence ${seq + 1}.`);
        }

        await writeSceneProse(ctx, seq, s, currentStory, false, '', {
            forceFullRewrite: isForceFullRewrite
        });
    } catch (e) {
        reportStepFailure(ctx, 'Scene not written', e);
    } finally {
        ctx.setLoading(false);
    }
}
