/**
 * @module pipeline/stopGuard
 * After a Stop press the step that was running still unwinds. Many steps fall back to something
 * simpler when a model call fails, so without this they would save that fallback over the
 * author's story. While a stop is being honoured, the pipeline cannot change the story.
 */

import { throwIfModelStopped } from '@/services/llm';
import type { PipelineRuntimeContext } from './context';

export function refuseChangesAfterStop(ctx: PipelineRuntimeContext): PipelineRuntimeContext {
    return {
        ...ctx,
        setStory: (update) => {
            throwIfModelStopped();
            return ctx.setStory(update);
        },
        updateStoryById: async (...args) => {
            throwIfModelStopped();
            return ctx.updateStoryById(...args);
        }
    };
}
