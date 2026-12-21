/**
 * @module views/dashboard/MemoryHealthStrip
 * Compact health & one-click repair strip rendered inside the World State & Pinned Flags card.
 */

import { useState } from 'react';
import { AlertTriangle, Check } from '@/components';
import {
    analyzeMemoryHealth,
    commitSlotUpdate,
    resolvePinnedFlag,
    type MemoryHealthIssue,
    type MemoryHealthOptions
} from '@/domain/memory';
import type { UnifiedStoryMemory } from '@/types';

const INITIAL_VISIBLE_ISSUES = 4;

export interface MemoryHealthStripProps {
    memory: UnifiedStoryMemory;
    healthOptions?: MemoryHealthOptions;
    onUpdateMemory: (mutate: (next: UnifiedStoryMemory) => void) => void;
    showToast?: (msg: string, type?: string) => void;
}

export function MemoryHealthStrip({
    memory,
    healthOptions,
    onUpdateMemory,
    showToast
}: MemoryHealthStripProps) {
    const [expanded, setExpanded] = useState(false);
    const report = analyzeMemoryHealth(memory, healthOptions);
    if (report.issues.length === 0) return null;

    const ordered = [...report.issues].sort((a, b) =>
        a.severity === b.severity ? 0 : a.severity === 'warning' ? -1 : 1
    );
    const visible = expanded ? ordered : ordered.slice(0, INITIAL_VISIBLE_ISSUES);
    const hiddenCount = Math.max(0, ordered.length - visible.length);
    const warningCount = ordered.filter((i) => i.severity === 'warning').length;

    const applyIssueFix = (issue: MemoryHealthIssue) => {
        if (issue.kind === 'orphan_place' && issue.entityId && issue.suggestedParentId) {
            const childId = issue.entityId;
            const parentId = issue.suggestedParentId;
            onUpdateMemory((next) => {
                const ent = next.entities[childId];
                if (ent) ent.parent_place_id = parentId;
            });
            showToast?.('Linked parent place.', 'success');
            return;
        }
        if (issue.kind === 'custody_slot_mismatch' && issue.entityId) {
            const entityId = issue.entityId;
            onUpdateMemory((next) => {
                const coord = next.world_clock?.last_coord || '0.0';
                const storyDay = Number.isFinite(next.world_clock?.story_day)
                    ? next.world_clock.story_day
                    : 0;
                commitSlotUpdate(
                    next,
                    {
                        entity_id: entityId,
                        slot_key: 'custody_state',
                        value: 'stored'
                    },
                    coord,
                    storyDay
                );
            });
            showToast?.('Updated custody_state to stored.', 'success');
            return;
        }
        if (issue.kind === 'overdue_flag' && issue.flagId) {
            const flagId = issue.flagId;
            onUpdateMemory((next) => {
                resolvePinnedFlag(next, flagId, next.world_clock?.last_coord || '0.0');
            });
            showToast?.('Resolved pinned flag.', 'info');
        }
    };

    const actionLabelFor = (issue: MemoryHealthIssue): string | null => {
        if (issue.kind === 'orphan_place' && issue.entityId && issue.suggestedParentId) {
            return 'Link parent';
        }
        if (issue.kind === 'custody_slot_mismatch' && issue.entityId) {
            return 'Set stored';
        }
        if (issue.kind === 'overdue_flag' && issue.flagId) {
            return 'Resolve';
        }
        return null;
    };

    return (
        <div
            className={`rounded-xl border p-3 space-y-2 ${
                warningCount > 0
                    ? 'bg-gold-tint border-gold-edge text-gold-ink'
                    : 'bg-inset border-edge-strong text-ink-700'
            }`}
            aria-label="Memory health alerts"
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
                    <AlertTriangle size={12} className="shrink-0" />
                    Memory Health ({ordered.length})
                </span>
                {hiddenCount > 0 && (
                    <button
                        type="button"
                        onClick={() => setExpanded(true)}
                        className="text-xs font-mono underline cursor-pointer"
                    >
                        Show {hiddenCount} more
                    </button>
                )}
                {expanded && ordered.length > INITIAL_VISIBLE_ISSUES && (
                    <button
                        type="button"
                        onClick={() => setExpanded(false)}
                        className="text-xs font-mono underline cursor-pointer"
                    >
                        Show fewer
                    </button>
                )}
            </div>
            <ul className="space-y-1.5">
                {visible.map((issue, idx) => {
                    const actionLabel = actionLabelFor(issue);
                    return (
                        <li
                            key={`${issue.kind}-${issue.entityId || ''}-${issue.flagId || ''}-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs leading-snug bg-surface/80 rounded-lg px-2.5 py-1.5 border border-edge"
                        >
                            <span className="text-ink-800 min-w-0 flex-1 break-words">
                                {issue.message}
                            </span>
                            {actionLabel && (
                                <button
                                    type="button"
                                    onClick={() => applyIssueFix(issue)}
                                    className="text-xs font-bold px-2.5 py-1 rounded-md bg-btn hover:bg-btn-hover text-btn-ink inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                                >
                                    <Check size={11} /> {actionLabel}
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
