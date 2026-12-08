/**
 * @module pipeline/autopilot
 * Continuous Autopilot entry point: interactive activation confirmation
 * (`handleAutopilot`) and re-export of the single-step progression
 * (`runContinuousAutopilotStep`) from `autopilotStepRunner`.
 */

import { asString, type PipelineRuntimeContext } from './context';
import { createStoryEntityFromSetup } from './initStory';

export { runContinuousAutopilotStep } from './autopilotStepRunner';
export interface AutopilotOptions {
    fromSetup?: boolean;
}

/** Starts or toggles Continuous Autopilot with setup story creation & user confirmation. */
export async function handleAutopilot(
    ctx: PipelineRuntimeContext,
    options: AutopilotOptions = {}
): Promise<void> {
    if (ctx.getContinuousAutopilot?.()) {
        ctx.toggleContinuousAutopilot?.();
        return;
    }
    if (ctx.getImportingLore?.()) return;

    const setupDraft = ctx.getSetupDraft?.() || {};
    const inputConcept = asString(setupDraft.inputConcept);
    const view = ctx.getView?.() || '';
    const isFromSetup = Boolean(options?.fromSetup) || (view === 'setup' && Boolean(inputConcept.trim()));
    const story = ctx.getStory();
    const conceptToUse = isFromSetup
        ? inputConcept.trim()
        : asString(story.concept) || inputConcept;

    if (!conceptToUse) {
        ctx.showToast('Please enter a story concept first!', 'warning');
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

    if (typeof ctx.requestConfirm === 'function') {
        ctx.requestConfirm({
            title: 'Activate Autonomous Autopilot?',
            message:
                'Autopilot will autonomously generate your story bible, structure acts and sequences, weave scenes, and write novel prose continuously until complete or stopped.',
            confirmLabel: 'Start Autopilot',
            danger: false,
            onConfirm: startAutopilot
        });
    } else {
        await startAutopilot();
    }
}
