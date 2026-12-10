/**
 * @module views/directive/DirectiveActionCard
 * Orchestrator for an individual multi-scale proposed directive action card:
 * computes scope metadata, diff previews & protection state, and composes the
 * summary, results & exact-field editor sections.
 */

import {
    buildDirectiveActionPreview,
    getDirectiveActionScopeMeta,
    isActionBlockedByProtection,
    resolveDirectiveTargetLabel
} from '@/domain/story';
import { DirectiveActionResults } from './DirectiveActionResults';
import { DirectiveActionSummary } from './DirectiveActionSummary';
import { DirectiveExactFieldEditor } from './DirectiveExactFieldEditor';
import type { DirectiveActionItem, DirectiveLineEditItem, DirectiveStory } from './directiveTypes';

export interface DirectiveActionCardProps {
    act: DirectiveActionItem;
    actIdx: number;
    story: DirectiveStory;
    allNarrativeModes: Record<string, unknown>;
    protectWrittenProse: boolean;
    cascadeSceneChanges: boolean;
    isPlanningDirective: boolean;
    isExecutingDirective: boolean;
    isExpanded: boolean;
    onToggleExpand: () => void;
    onToggleSkip: (actIdx: number) => void;
    onRemove: (actIdx: number) => void;
    onUpdateField: (actIdx: number, field: string, value: unknown) => void;
    onUpdateDetail: (actIdx: number, field: string, value: unknown) => void;
    onUpdateAppliedEdit: (
        actIdx: number,
        editIdx: number,
        patch: Record<string, unknown>,
        isCascade?: boolean
    ) => void;
    onUndoSurgicalEdit: (actIdx: number, editIdx: number, isCascade?: boolean) => void;
    onFixDirectiveReview: (actIdx: number) => void | Promise<void>;
}

export function DirectiveActionCard({
    act,
    actIdx,
    story,
    allNarrativeModes,
    protectWrittenProse,
    cascadeSceneChanges,
    isPlanningDirective,
    isExecutingDirective,
    isExpanded,
    onToggleExpand,
    onToggleSkip,
    onRemove,
    onUpdateField,
    onUpdateDetail,
    onUpdateAppliedEdit,
    onUndoSurgicalEdit,
    onFixDirectiveReview
}: DirectiveActionCardProps) {
    const storyArg = story as unknown as NonNullable<
        Parameters<typeof resolveDirectiveTargetLabel>[1]
    >;
    const actArg = act as unknown as NonNullable<
        Parameters<typeof getDirectiveActionScopeMeta>[0]
    >;
    const meta = getDirectiveActionScopeMeta(actArg);
    const targetLabel = resolveDirectiveTargetLabel(actArg, storyArg);
    const previewDiffs = buildDirectiveActionPreview(actArg, storyArg);
    const isSkipped = act.skipped === true;
    const displayedEdits = [
        ...(act.result?.cascade?.appliedEdits || []).map((edit, editIdx) => ({
            edit,
            editIdx,
            editsAreCascade: true
        })),
        ...(act.result?.appliedEdits || []).map((edit, editIdx) => ({
            edit,
            editIdx,
            editsAreCascade: false
        }))
    ];
    const blockedByProtection = isActionBlockedByProtection(
        actArg,
        storyArg,
        protectWrittenProse
    );
    const resultColor =
        act.result?.status === 'applied'
            ? 'bg-sage-tint text-sage-800 border-sage-edge'
            : act.result?.status === 'failed'
              ? 'bg-blush-tint text-blush-800 border-blush-edge'
              : 'bg-mist-100 text-ink-700 border-edge-strong';

    const castNames = (story.cast || []).map((c) => c.name).filter(Boolean);
    const seqList = story.sequences || [];
    const activeSeqIdx =
        act.target_seq_idx !== null && act.target_seq_idx !== undefined ? act.target_seq_idx : 0;
    const activeSceneIdx =
        act.target_scene_idx !== null && act.target_scene_idx !== undefined
            ? act.target_scene_idx
            : 0;
    const activeSeqScenes = story.scenes?.[String(activeSeqIdx)] || [];
    const targetHasProse = Boolean(story.prose?.[`${activeSeqIdx}-${activeSceneIdx}`]?.final);
    const lineEditsList: DirectiveLineEditItem[] = Array.isArray(act.details.line_edits)
        ? act.details.line_edits
        : [];

    return (
        <div
            className={`p-5 sm:p-6 flex flex-col sm:flex-row gap-3 sm:gap-4 items-start transition-colors ${isSkipped ? 'opacity-60 bg-inset/40' : 'hover:bg-inset/30'}`}
        >
            <div className="flex items-center gap-2.5 sm:block shrink-0 sm:mt-1">
                <div
                    className={`w-6 h-6 rounded-full border flex items-center justify-center text-xs font-mono font-bold ${isSkipped ? 'bg-inset border-edge text-ink-400' : 'bg-gold-tint border-gold-edge text-gold-ink'}`}
                >
                    {actIdx + 1}
                </div>
            </div>
            <div className="flex-1 min-w-0 w-full space-y-3">
                <DirectiveActionSummary
                    act={act}
                    actIdx={actIdx}
                    cascadeSceneChanges={cascadeSceneChanges}
                    isExecutingDirective={isExecutingDirective}
                    isExpanded={isExpanded}
                    onToggleExpand={onToggleExpand}
                    onToggleSkip={onToggleSkip}
                    onRemove={onRemove}
                    onUpdateField={onUpdateField}
                    meta={meta}
                    targetLabel={targetLabel}
                    previewDiffs={previewDiffs}
                    isSkipped={isSkipped}
                    blockedByProtection={blockedByProtection}
                    resultColor={resultColor}
                    targetHasProse={targetHasProse}
                />
                <DirectiveActionResults
                    act={act}
                    actIdx={actIdx}
                    story={story}
                    isPlanningDirective={isPlanningDirective}
                    isExecutingDirective={isExecutingDirective}
                    onUpdateAppliedEdit={onUpdateAppliedEdit}
                    onUndoSurgicalEdit={onUndoSurgicalEdit}
                    onFixDirectiveReview={onFixDirectiveReview}
                    displayedEdits={displayedEdits}
                />

                <DirectiveExactFieldEditor
                    act={act}
                    actIdx={actIdx}
                    story={story}
                    allNarrativeModes={allNarrativeModes}
                    isExecutingDirective={isExecutingDirective}
                    onUpdateField={onUpdateField}
                    onUpdateDetail={onUpdateDetail}
                    isExpanded={isExpanded}
                    meta={meta}
                    activeSceneIdx={activeSceneIdx}
                    castNames={castNames}
                    seqList={seqList}
                    activeSeqIdx={activeSeqIdx}
                    activeSeqScenes={activeSeqScenes}
                    lineEditsList={lineEditsList}
                />
            </div>
        </div>
    );
}
