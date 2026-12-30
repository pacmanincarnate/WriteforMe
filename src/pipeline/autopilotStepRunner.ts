/**
 * @module pipeline/autopilotStepRunner
 * One step of Continuous Autopilot: finds the first thing the story still needs and does it.
 * The order is story bible, story arc, acts and sequences, then for each sequence its scenes
 * and their text, and last the editorial pass over the whole story. A step never changes the
 * page or the open scene, and never replaces a scene the author made. See `docs/AUTOPILOT.md`.
 */

import {
    formOf,
    isCreationUnfinished,
    measureNovelLength,
    normalizeSequences
} from '@/domain/story';
import { isModelStop } from '@/services/llm';
import { storyStore } from '@/services/storage';
import type { Sequence, Story } from '@/types';
import { generateActsAndSequences, generateSequences, generateStoryArc } from './arcAndActs';
import { timeScene } from './autopilotForecast';
import { autopilotCapPause, autopilotCheckpointPause } from './autopilotLimits';
import { coolDown, endAutopilotRun, stopAutopilotOnError } from './autopilotPause';
import { isStoryChecked, nextAutopilotWork, scenesOf } from './autopilotNextWork';
import { planSequenceForAutopilotStep, prefetchScenesForSequence } from './autopilotSceneWeaving';
import { finishCreation } from './completeCreation';
import {
    asArray,
    asRecord,
    asString,
    type PipelineRuntimeContext
} from './context';
import { runAutonomousEditorialHarness } from './editorialHarness';
import { initStory } from './initStory';
import { serviceMissingKey } from './modelAccess';
import { writeSceneProse } from './prosePipeline';

const isStopped = (ctx: PipelineRuntimeContext): boolean =>
    ctx.getContinuousAutopilotRef?.()?.current === false;

/** Executes the next highest-priority autonomous generation step for the active story. */
export async function runContinuousAutopilotStep(ctx: PipelineRuntimeContext): Promise<boolean> {
    const story = ctx.getStory();
    if (!asString(story?.concept)) {
        return endAutopilotRun(ctx, 'Write an idea for the story first', { type: 'warning' });
    }
    const missingKey = serviceMissingKey();
    if (missingKey) {
        return endAutopilotRun(ctx, `Autopilot needs a key for ${missingKey}`, { goTo: 'settings' });
    }
    // Caps are checked between steps only, so a step that has started always finishes.
    const capReason = await autopilotCapPause().catch(() => '');
    if (capReason) return endAutopilotRun(ctx, capReason, { type: 'warning' });

    let work = nextAutopilotWork(story, wantsLastCheck(ctx));
    if (work.kind === 'missingSequences') {
        await restoreMissingSequences(ctx);
        work = nextAutopilotWork(ctx.getStory(), wantsLastCheck(ctx));
    }
    if (isStopped(ctx)) return false;
    switch (work.kind) {
        case 'bible':
        case 'arc':
        case 'acts':
        case 'sequences':
            return runOutlineStep(ctx, outlineStep(ctx, work.kind));
        case 'scenes':
            return planSequenceForAutopilotStep(ctx, work.seqIdx);
        case 'prose':
            return writeNextScene(ctx, work.seqIdx, work.sceneIdx);
        case 'check':
            return checkFinishedStory(ctx);
        default:
            return endFinishedRun(ctx);
    }
}

interface OutlineStep {
    /** Reads after "Autopilot stopped": what the step was doing. */
    where: string;
    run: () => Promise<void>;
}

/** The part of the outline that has to be there before any scene can be planned. */
function outlineStep(
    ctx: PipelineRuntimeContext,
    kind: 'bible' | 'arc' | 'acts' | 'sequences'
): OutlineStep {
    const story = ctx.getStory();
    if (kind === 'bible') {
        return {
            where: 'while building the cast and world',
            run: async () => {
                ctx.setLoadingStep('Creating the cast and world');
                const built = isCreationUnfinished(story as Partial<Story>)
                    ? await finishCreation(ctx, true)
                    : await initStory(ctx, true, { existingStory: story });
                if (!built) throw new Error('nothing came back');
            }
        };
    }
    if (kind === 'arc') {
        return {
            where: 'while planning the story arc',
            run: async () => {
                ctx.setLoadingStep('Planning the story arc');
                const planned = await generateStoryArc(ctx, story, true);
                if (!planned?.core_thematic_argument) throw new Error('no arc came back');
            }
        };
    }
    return {
        where: 'while planning the acts and sequences',
        run: async () => {
            if (kind === 'sequences') {
                ctx.setLoadingStep('Planning the sequences');
                await generateSequences(ctx, story, true);
            } else {
                ctx.setLoadingStep('Planning the acts');
                await generateActsAndSequences(ctx, story, true);
            }
            if (asArray(ctx.getStory().sequences).length === 0) throw new Error('none came back');
        }
    };
}

async function runOutlineStep(ctx: PipelineRuntimeContext, step: OutlineStep): Promise<boolean> {
    try {
        await step.run();
    } catch (err) {
        if (isModelStop(err) || isStopped(ctx)) {
            ctx.setLoading(false);
            return false;
        }
        console.error(`[Autopilot] Failed ${step.where}:`, err);
        return stopAutopilotOnError(ctx, step.where, err);
    }
    return coolDown(ctx, 2000);
}

/** An outline that lost sequences gets blank ones back, so every part of the form is written. */
async function restoreMissingSequences(ctx: PipelineRuntimeContext): Promise<void> {
    const restored = ctx.setStory((prev) => ({
        ...prev,
        sequences: normalizeSequences(asArray<Sequence>(prev.sequences), formOf(prev))
    }));
    const id = asString(restored.id);
    if (id) await storyStore.saveStory(id, restored);
}

async function writeNextScene(
    ctx: PipelineRuntimeContext,
    seqIdx: number,
    sceneIdx: number
): Promise<boolean> {
    const where = `at Sequence ${seqIdx + 1}, Scene ${sceneIdx + 1}`;
    ctx.setLoading(true);
    ctx.setLoadingStep(`Writing scene ${seqIdx + 1}.${sceneIdx + 1}`);
    const noteScene = timeScene();
    try {
        const written = await writeSceneProse(ctx, seqIdx, sceneIdx, ctx.getStory(), true);
        if (!written) throw new Error('the scene came back empty');
        noteScene();
    } catch (err) {
        if (isModelStop(err) || isStopped(ctx)) {
            ctx.setLoading(false);
            return false;
        }
        console.error('Autopilot scene prose error:', err);
        return stopAutopilotOnError(ctx, where, err);
    }

    const story = ctx.getStory();
    const sequences = asArray(story.sequences);
    const scenesInSequence = scenesOf(story, seqIdx).length;
    const next = seqIdx + 1;
    if (sceneIdx === scenesInSequence - 1 && next < sequences.length && scenesOf(story, next).length === 0) {
        prefetchScenesForSequence(ctx, next, story);
    }

    const checkpoint = autopilotCheckpointPause({
        seqIdx,
        sceneIdx,
        scenesInSequence,
        sequenceActs: sequences.map((sq) => asRecord(sq).parent_act as number | string | undefined)
    });
    if (checkpoint && !isStopped(ctx)) return endAutopilotRun(ctx, checkpoint, { type: 'info' });
    return coolDown(ctx, 3000);
}

/** Whether the author wants the finished story checked, which is the setting's default. */
export const wantsLastCheck = (ctx: PipelineRuntimeContext): boolean =>
    ctx.getEnableEditorialHarnessAutopilot?.() ?? true;

/** Every scene has text: one editorial pass over the whole story, then the run is over. */
async function checkFinishedStory(ctx: PipelineRuntimeContext): Promise<boolean> {
    ctx.setLoadingStep('Polishing the story');
    try {
        await runAutonomousEditorialHarness(ctx, {
            mode: 'full_pipeline',
            scopeSceneId: 'ALL',
            useLLM: ctx.getEditorialUseDeepLLM?.() ?? true,
            storyOverride: ctx.getStory(),
            isAutopilot: true
        });
    } catch (err) {
        console.warn('[Autopilot] Editorial Harness pass encountered an error:', err);
    }
    if (isStopped(ctx)) {
        ctx.setLoading(false);
        return false;
    }
    return endFinishedRun(ctx);
}

/** Says how long the finished story is, and that polishing is missing if it did not end. */
export function endFinishedRun(ctx: PipelineRuntimeContext): false {
    ctx.getPrefetchCacheRef?.()?.current?.clear();
    const story = ctx.getStory();
    const { scenesWritten, wordsWritten } = measureNovelLength(story);
    const title = asString(story.title);
    const finished = `${title ? `“${title}”` : 'Your story'} is finished: ${scenesWritten} ${scenesWritten === 1 ? 'scene' : 'scenes'}, ${wordsWritten.toLocaleString()} words`;
    return wantsLastCheck(ctx) && !isStoryChecked(story)
        ? endAutopilotRun(ctx, `${finished}. Polishing did not finish`, {
              type: 'warning',
              goTo: 'editorial'
          })
        : endAutopilotRun(ctx, finished, { type: 'success', goTo: 'reader' });
}
