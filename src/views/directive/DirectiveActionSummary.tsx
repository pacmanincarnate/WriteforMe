/**
 * @module views/directive/DirectiveActionSummary
 * Directive action card header row: scope badge, action-type selector, target
 * label, live before/after diff preview, protection & churn warnings, and the
 * skip/remove/expand card controls.
 */

import { Eye, EyeOff, SlidersHorizontal, Trash2 } from '@/components';
import type { DirectiveActionDiffItem, DirectiveActionMeta } from '@/domain/story';
import type { DirectiveActionItem } from './directiveTypes';

interface DirectiveActionSummaryProps {
    act: DirectiveActionItem;
    actIdx: number;
    cascadeSceneChanges: boolean;
    isExecutingDirective: boolean;
    isExpanded: boolean;
    onToggleExpand: () => void;
    onToggleSkip: (actIdx: number) => void;
    onRemove: (actIdx: number) => void;
    onUpdateField: (actIdx: number, field: string, value: unknown) => void;
    meta: DirectiveActionMeta;
    targetLabel: string;
    previewDiffs: DirectiveActionDiffItem[];
    isSkipped: boolean;
    blockedByProtection: boolean;
    resultColor: string;
    targetHasProse: boolean;
}

export function DirectiveActionSummary({
    act,
    actIdx,
    cascadeSceneChanges,
    isExecutingDirective,
    isExpanded,
    onToggleExpand,
    onToggleSkip,
    onRemove,
    onUpdateField,
    meta,
    targetLabel,
    previewDiffs,
    isSkipped,
    blockedByProtection,
    resultColor,
    targetHasProse
}: DirectiveActionSummaryProps) {
    return (
        <>
                {/* Card Header Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-edge/70">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                            className={`text-[0.6875rem] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${meta.colorClass}`}
                        >
                            {meta.scopeBadge}
                        </span>
                        <select
                            value={act.action_type}
                            onChange={(e) => onUpdateField(actIdx, 'action_type', e.target.value)}
                            aria-label={`Action type for action ${actIdx + 1}`}
                            className="bg-inset text-ink-900 border border-edge-strong text-xs font-bold px-2.5 py-1.5 rounded-lg outline-none focus:border-gold cursor-pointer font-mono max-w-full"
                            disabled={isExecutingDirective}
                        >
                            <optgroup label="Scale 0: Story, Arc, Cast & World">
                                <option value="MODIFY_STORY_METADATA">Modify Story Metadata</option>
                                <option value="ADD_CHARACTER">Add Character</option>
                                <option value="MODIFY_CHARACTER">Modify Character</option>
                                <option value="DELETE_CHARACTER">Delete Character</option>
                                <option value="MODIFY_RELATIONSHIP">Modify Relationship</option>
                                <option value="ADD_THREAD">Add Narrative Thread</option>
                                <option value="MODIFY_THREAD">Modify Narrative Thread</option>
                                <option value="DELETE_THREAD">Delete Narrative Thread</option>
                                <option value="MODIFY_CHARACTER_ARC">Modify Character Arc</option>
                                <option value="ADD_SECRET">Add Secret</option>
                                <option value="MODIFY_SECRET">Modify Secret</option>
                                <option value="ADD_LORE">Add Lore</option>
                                <option value="MODIFY_LORE">Modify Lore</option>
                                <option value="ADD_CONTINUITY_FACT">Add Continuity Fact</option>
                                <option value="ADD_PROPOSITION">Add Epistemic Proposition</option>
                                <option value="MODIFY_EPISTEMIC_BELIEF">
                                    Modify Epistemic Belief
                                </option>
                            </optgroup>
                            <optgroup label="Scale 1: Act Level">
                                <option value="MODIFY_ACT">Modify Act</option>
                            </optgroup>
                            <optgroup label="Scale 2: Sequence & Future Mandates">
                                <option value="PERSIST_FUTURE_MANDATE">
                                    Persist Future Mandate
                                </option>
                                <option value="MODIFY_SEQUENCE">Modify Sequence</option>
                                <option value="ADD_SEQUENCE">Add Sequence</option>
                                <option value="DELETE_SEQUENCE">Delete Sequence</option>
                            </optgroup>
                            <optgroup label="Scale 3: Scene Blueprints (Developed)">
                                <option value="MODIFY_SCENE">Modify Scene Blueprint</option>
                                <option value="ADD_SCENE">Add Scene Blueprint</option>
                                <option value="DELETE_SCENE">Delete Scene</option>
                                <option value="MOVE_SCENE">Move Scene</option>
                            </optgroup>
                            <optgroup label="Scale 4: Written Prose">
                                <option value="SURGICAL_PATCH_PROSE">Surgical Prose Patch</option>
                                <option value="LINE_EDIT_PROSE">Line Edit Prose</option>
                                <option value="REWRITE_PROSE">Write / Rewrite Prose</option>
                            </optgroup>
                        </select>
                        <span
                            className="text-xs font-mono text-ink-600 bg-inset border border-edge px-2.5 py-1 rounded-lg truncate max-w-[16.25rem]"
                            title={targetLabel}
                        >
                            {targetLabel}
                        </span>
                        {isSkipped && (
                            <span className="text-[0.6875rem] font-mono font-bold px-2 py-0.5 rounded-full bg-mist-100 border border-edge-strong text-ink-500">
                                Skipped
                            </span>
                        )}
                        {act.result && (
                            <span
                                className={`text-xs font-bold px-2.5 py-0.5 rounded-lg border ${resultColor}`}
                            >
                                {act.result.status === 'applied'
                                    ? 'Applied'
                                    : act.result.status === 'failed'
                                      ? 'Failed'
                                      : 'Skipped'}
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5 ml-auto shrink-0">
                        <button
                            type="button"
                            onClick={() => onToggleSkip(actIdx)}
                            disabled={isExecutingDirective}
                            className="px-2.5 py-1 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-ink-600 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                            title={
                                isSkipped
                                    ? 'Include this action during execution'
                                    : 'Skip this action during execution'
                            }
                        >
                            {isSkipped ? <Eye size={13} /> : <EyeOff size={13} />}
                            <span>{isSkipped ? 'Include' : 'Skip'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={onToggleExpand}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${isExpanded ? 'bg-gold-tint border-gold-edge text-gold-ink' : 'bg-surface border-edge-strong text-ink-700 hover:bg-wash'}`}
                        >
                            <SlidersHorizontal size={12} />
                            <span>{isExpanded ? 'Hide Fields' : 'Edit Fields'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => onRemove(actIdx)}
                            disabled={isExecutingDirective}
                            aria-label={`Remove action ${actIdx + 1}`}
                            title="Remove action from plan"
                            className="p-1.5 rounded-lg border border-edge-strong bg-surface hover:bg-blush-tint hover:border-blush-edge hover:text-blush-700 text-ink-400 transition-colors cursor-pointer"
                        >
                            <Trash2 size={13} />
                        </button>
                    </div>
                </div>

                {/* Readable Editorial Summary & Live Diff Preview */}
                <div className="space-y-2">
                    <p className="text-xs sm:text-sm font-medium text-ink-800 leading-snug">
                        {act.description || meta.label}
                    </p>
                    {previewDiffs.length > 0 && (
                        <div className="rounded-xl border border-edge bg-inset/80 p-3 space-y-1.5 text-xs">
                            {previewDiffs.map((diff, dIdx) => (
                                <div
                                    key={dIdx}
                                    className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-1 sm:gap-2 items-baseline"
                                >
                                    <span className="font-mono text-[0.6875rem] font-bold text-ink-500 uppercase truncate">
                                        {diff.label}
                                    </span>
                                    <div className="font-mono text-[0.6875rem] space-y-0.5 min-w-0 break-words">
                                        {diff.before && (
                                            <div
                                                className={
                                                    diff.mode === 'append'
                                                        ? 'text-ink-500'
                                                        : 'text-blush-700 line-through'
                                                }
                                            >
                                                {diff.mode === 'append'
                                                    ? `Existing: ${diff.before}`
                                                    : `- ${diff.before}`}
                                            </div>
                                        )}
                                        {diff.after && (
                                            <div className="text-sage-800 font-medium">
                                                {diff.after.startsWith('+')
                                                    ? diff.after
                                                    : `+ ${diff.after}`}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Protection & Churn Warnings */}
                {blockedByProtection && !isSkipped && (
                    <div className="rounded-xl border border-ember-edge bg-ember-tint/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ember-900">
                        <span>
                            Protected region: target touches already-drafted prose and will be
                            skipped unless overridden.
                        </span>
                        <label className="flex items-center gap-2 font-bold cursor-pointer shrink-0">
                            <input
                                type="checkbox"
                                checked={act.allow_protected === true}
                                onChange={(e) =>
                                    onUpdateField(actIdx, 'allow_protected', e.target.checked)
                                }
                                className="rounded border-ember-edge text-gold focus:ring-gold"
                                disabled={isExecutingDirective}
                            />
                            Override protection for this action
                        </label>
                    </div>
                )}
                {(act.action_type === 'SURGICAL_PATCH_PROSE' ||
                    (act.action_type === 'MODIFY_SCENE' &&
                        cascadeSceneChanges &&
                        targetHasProse)) &&
                    !isSkipped && (
                        <label className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-inset border border-edge text-xs text-ink-700 font-medium cursor-pointer">
                            <input
                                type="checkbox"
                                checked={act.allow_large_change === true}
                                onChange={(e) =>
                                    onUpdateField(actIdx, 'allow_large_change', e.target.checked)
                                }
                                className="rounded border-edge-strong text-gold focus:ring-gold"
                                disabled={isExecutingDirective}
                            />
                            Allow large rewrite (&gt;60% prose change)
                        </label>
                    )}

        </>
    );
}
