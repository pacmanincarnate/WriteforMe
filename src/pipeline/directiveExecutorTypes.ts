/**
 * @module pipeline/directiveExecutorTypes
 * Shared parameter and result types for Directive Agent scale-level action handlers.
 */

import type { AppliedSurgicalEdit } from '@/domain/editing';
import type { SlopConfig } from '@/types';
import type { PipelineRuntimeContext, PipelineStory } from './context';
import type { DirectiveLogFn } from './directiveConsistencyReview';
import type { DirectiveActionItem } from './directivePlanner';

export interface DirectiveActionParams {
    ctx: PipelineRuntimeContext;
    action: DirectiveActionItem;
    actionNum: number;
    totalActions: number;
    currentStory: PipelineStory;
    actIdx: number;
    seqIdx: number;
    sceneIdx: number;
    sceneKey: string;
    sId: string;
    details: Record<string, unknown>;
    directiveInput: string;
    slopConfig: SlopConfig | null;
    planActions: DirectiveActionItem[];
    actionIndex: number;
    logMessage: DirectiveLogFn;
    rekeyResultScenes: (mapKey: (key: string) => string | null) => void;
}

export interface DirectiveActionHandlerResult {
    handled: boolean;
    story: PipelineStory;
    resultMessage?: string;
    appliedEditsForAction?: AppliedSurgicalEdit[];
    cascadeInstructions?: string;
}
