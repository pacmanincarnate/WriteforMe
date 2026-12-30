/**
 * @module pipeline/autopilot
 * Starting and stopping Continuous Autopilot. Every button goes through `handleAutopilot`,
 * which asks before a run starts. The steps of a run are in `autopilotStepRunner`.
 * See `docs/AUTOPILOT.md`.
 */

import { describeAutopilotRun, type AutopilotRunFacts } from '@/domain/autopilot/runSummary';
import { computeNovelProgressEstimate, LENGTH_CONTROL } from '@/domain/story';
import { getEffectiveModelConfig, modelCallsStopped } from '@/services/llm';
import { getFeatureOptions, useSettingsStore, useUiStore } from '@/stores';
import { asString, type PipelineRuntimeContext } from './context';
import { runSpending } from './autopilotForecast';
import { nextAutopilotWork, plannedScenesLeft } from './autopilotNextWork';
import { endFinishedRun, wantsLastCheck } from './autopilotStepRunner';
import { createStoryEntityFromSetup } from './initStory';
import { serviceMissingKey } from './modelAccess';
import { setupTargetWords } from './storySetupBuilder';

export { runContinuousAutopilotStep } from './autopilotStepRunner';

/** The form of a new story is often chosen later, so its outline is counted as the usual one. */
const SETUP_SEQUENCES = 8;

export interface AutopilotOptions {
    fromSetup?: boolean;
}

/** What a run would do from here: for the story on New Story, or for the open one. */
function runFacts(ctx: PipelineRuntimeContext, isFromSetup: boolean): AutopilotRunFacts {
    const models = useSettingsStore.getState().getModelSettingsSnapshot();
    const shared = {
        planningModel: getEffectiveModelConfig('dev', models).model,
        writingModel: getEffectiveModelConfig('prose', models).model,
        pauseAt: getFeatureOptions().autopilotPauseAt
    };
    const hasPaidCheck = wantsLastCheck(ctx) && (ctx.getEditorialUseDeepLLM?.() ?? true);
    if (isFromSetup) {
        const draft = ctx.getSetupDraft?.() || {};
        const wordsLeft = setupTargetWords(draft);
        const title = asString(draft.inputTitle).trim() || 'My New Story';
        const scenesToWrite = Math.max(1, Math.round(wordsLeft / LENGTH_CONTROL.NOMINAL_SCENE_WORDS));
        return {
            ...shared,
            spending: runSpending(
                {
                    needsFoundation: true,
                    sequencesToPlan: Math.min(SETUP_SEQUENCES, Math.ceil(scenesToWrite / 2)),
                    scenesToWrite
                },
                hasPaidCheck
            ),
            title,
            isStarted: false,
            scenesLeft: scenesToWrite,
            plannedScenesLeft: 0,
            wordsLeft
        };
    }
    const story = ctx.getStory();
    const progress = computeNovelProgressEstimate(story);
    const isWritten = nextAutopilotWork(story, true).kind === 'check';
    // The estimate is of the length asked for, which the outline need not match.
    const scenesLeft = isWritten
        ? 0
        : Math.max(1, progress.totalScenes - progress.writtenScenes);
    return {
        ...shared,
        spending: runSpending(
            {
                needsFoundation: progress.seqCount === 0,
                sequencesToPlan: isWritten ? 0 : progress.formSeqCount - progress.wovenSeqCount,
                scenesToWrite: scenesLeft
            },
            hasPaidCheck
        ),
        title: asString(story.title) || 'Untitled Story',
        isStarted: nextAutopilotWork(story, true).kind !== 'bible',
        scenesLeft,
        plannedScenesLeft: plannedScenesLeft(story),
        wordsLeft: progress.targetWords - progress.wordsWritten
    };
}

/** Starts Continuous Autopilot once the author agrees, or stops the run in progress. */
export async function handleAutopilot(
    ctx: PipelineRuntimeContext,
    options: AutopilotOptions = {}
): Promise<void> {
    if (ctx.getContinuousAutopilot?.()) {
        ctx.toggleContinuousAutopilot?.();
        return;
    }
    // One step at a time: a run beside another step would write the same scene twice.
    if (ctx.getImportingLore?.() || ctx.getLoading?.() || modelCallsStopped()) return;

    const setupDraft = ctx.getSetupDraft?.() || {};
    const inputConcept = asString(setupDraft.inputConcept).trim();
    const isFromSetup = Boolean(options?.fromSetup) || (ctx.getView?.() === 'setup' && Boolean(inputConcept));
    if (!(isFromSetup ? inputConcept : asString(ctx.getStory().concept))) {
        ctx.showToast('Write an idea for the story first', 'warning');
        return;
    }

    const startAutopilot = async (): Promise<void> => {
        if (isFromSetup) {
            const created = await createStoryEntityFromSetup(ctx, { navigateToOverview: true });
            if (!created) return;
        }
        const continuousRef = ctx.getContinuousAutopilotRef?.();
        if (continuousRef) continuousRef.current = true;
        ctx.setContinuousAutopilot?.(true);
    };

    if (typeof ctx.requestConfirm !== 'function') {
        await startAutopilot();
        return;
    }
    const missingKey = serviceMissingKey();
    if (missingKey) {
        ctx.requestConfirm({
            title: `Autopilot needs a key for ${missingKey}`,
            confirmLabel: 'Open Settings',
            onConfirm: () => useUiStore.getState().openModelSettings()
        });
        return;
    }
    if (!isFromSetup && nextAutopilotWork(ctx.getStory(), wantsLastCheck(ctx)).kind === 'done') {
        endFinishedRun(ctx);
        return;
    }
    ctx.requestConfirm({
        title: 'Start Autopilot?',
        message: describeAutopilotRun(runFacts(ctx, isFromSetup)),
        confirmLabel: 'Start Autopilot',
        onConfirm: startAutopilot
    });
}
