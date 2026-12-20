/**
 * @module pipeline/escalationAcceptance
 * Shared acceptance side effects: clearing the tier's feedback ledger and triggering
 * post-accept lore extraction.
 */

import type { PipelineRuntimeContext } from './context';
import { triggerLoreExtraction } from './lorePipeline';

export function clearFeedbackForTier(ctx: PipelineRuntimeContext, tierName: string): void {
    ctx.setFeedbackLedger((prev) => {
        const next = { ...prev };
        delete next[tierName];
        return next;
    });
}

export async function runPostAcceptLore(
    ctx: PipelineRuntimeContext,
    acceptedText: string,
    activeActNum: number,
    activeSceneNum: number,
    tierName?: string
): Promise<void> {
    // Prose scenes are archived by Continuity Archivist, and Scene Blueprints are outlines
    // (mining outlines creates domestic prop/habit clutter in story.lore).
    if (tierName === 'Writing Agent' || tierName === 'Scene Agent') return;
    const provider = ctx.getApiProvider();
    if (provider === 'koboldcpp' || provider === 'ollama') {
        await triggerLoreExtraction(ctx, acceptedText, activeActNum, activeSceneNum);
    } else {
        triggerLoreExtraction(ctx, acceptedText, activeActNum, activeSceneNum).catch(
            (err) => console.warn('Background lore extraction failed:', err)
        );
    }
}
