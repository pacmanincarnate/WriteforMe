/**
 * @module views/dashboard/DashboardContinuityLedger
 * World State & Pinned Flags card backed by `story.memory` plus the
 * Pronunciation list card.
 */

import { FoldedSection, Edit3, Plus, Trash2 } from '@/components';
import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import { pronunciationSummary } from '@/domain/audio';
import {
    analyzeMemoryHealth,
    commitPinnedFlag,
    formatStoryClockLabel,
    migrateLegacyStoryToUnifiedMemory,
    resolvePinnedFlag,
    type LegacyMigratableStory
} from '@/domain/memory';
import type { UnifiedStoryMemory } from '@/types';
import { MemoryHealthStrip } from './MemoryHealthStrip';
import { PronunciationList } from './PronunciationList';
import type { DashboardViewProps } from './dashboardTypes';

type DashboardContinuityLedgerProps = Pick<
    DashboardViewProps,
    | 'story'
    | 'setStory'
    | 'openEditModal'
    | 'openFormModal'
    | 'requestConfirm'
    | 'showToast'
    | 'memoryHealthOptions'
>;

function cloneMemory(prev: Record<string, unknown>): UnifiedStoryMemory {
    const raw = prev.memory as UnifiedStoryMemory | undefined;
    if (raw?.version === 1) return JSON.parse(JSON.stringify(raw)) as UnifiedStoryMemory;
    return migrateLegacyStoryToUnifiedMemory({ ...prev } as LegacyMigratableStory);
}

export function DashboardContinuityLedger({
    story,
    setStory,
    openEditModal,
    openFormModal,
    requestConfirm,
    showToast,
    memoryHealthOptions
}: DashboardContinuityLedgerProps) {
    const rawMem = (story as { memory?: UnifiedStoryMemory }).memory;
    const mem: UnifiedStoryMemory =
        rawMem?.version === 1
            ? rawMem
            : migrateLegacyStoryToUnifiedMemory({ ...(story as Record<string, unknown>) } as LegacyMigratableStory);

    const activeSlots = mem.state_slots.filter(
        (s) => s.valid_until_coord === null && !s.hidden_from_context
    );
    const activeFlags = mem.pinned_flags.filter((f) => f.resolved_at_coord === null);
    const healthReport = analyzeMemoryHealth(mem, memoryHealthOptions);
    const warningCount = healthReport.issues.filter((i) => i.severity === 'warning').length;
    const clockLabel = formatStoryClockLabel(mem.world_clock);
    const currentDay = mem.world_clock?.story_day ?? 0;
    const summary = `${clockLabel} · ${activeFlags.length} pinned · ${activeSlots.length} state${
        activeSlots.length === 1 ? '' : 's'
    }${warningCount > 0 ? ` · ${warningCount} alert${warningCount === 1 ? '' : 's'}` : ''}`;

    const handleUpdateMemory = (mutate: (next: UnifiedStoryMemory) => void) => {
        setStory((prev) => {
            const nextMem = cloneMemory(prev as Record<string, unknown>);
            mutate(nextMem);
            return { ...prev, memory: nextMem };
        });
    };

    const handleAddFlag = () => {
        openFormModal({
            title: 'Pin World Constraint',
            subtitle: 'Add a binding oath, deadline, or permanent physical constraint that passive time cannot erase.',
            submitLabel: 'Pin Fact',
            fields: [
                {
                    key: 'statement',
                    label: 'Constraint / Fact',
                    placeholder: 'e.g. Brass vault key is sealed inside the north chimney.',
                    type: 'textarea',
                    rows: 3,
                    required: true
                }
            ],
            onSubmit: (data) => {
                const statement = String(data.statement || '').trim();
                if (!statement) return;
                setStory((prev) => {
                    const nextMem = cloneMemory(prev as Record<string, unknown>);
                    commitPinnedFlag(nextMem, { entity_id: WORLD_SINGLETON_ID, statement }, nextMem.world_clock?.last_coord || '0.0');
                    return { ...prev, memory: nextMem };
                });
                showToast('Pinned fact to World State.', 'success');
            }
        });
    };

    const handleClearFlags = () => {
        requestConfirm({
            title: 'Clear Pinned Flags?',
            message: 'Resolve all active pinned flags for this story? State slots and canon entries stay intact.',
            confirmLabel: 'Clear Flags',
            danger: true,
            onConfirm: () => {
                setStory((prev) => {
                    const nextMem = cloneMemory(prev as Record<string, unknown>);
                    const coord = nextMem.world_clock?.last_coord || '0.0';
                    nextMem.pinned_flags.forEach((f) => {
                        if (f.resolved_at_coord === null) resolvePinnedFlag(nextMem, f.id, coord);
                    });
                    return { ...prev, memory: nextMem };
                });
                showToast('Active pinned flags resolved.', 'info');
            }
        });
    };

    return (
        <>
            <FoldedSection title="World State & Pinned Flags" summary={summary}>
                <div className="flex flex-wrap justify-between items-center gap-3">
                    <span className="text-xs font-mono text-ink-500">
                        Story clock: {clockLabel}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                        {activeFlags.length > 0 && (
                            <button
                                onClick={handleClearFlags}
                                className="text-xs bg-blush-tint hover:bg-blush-tint-strong text-blush-700 border border-blush-edge font-bold px-3 py-2 rounded-xl flex items-center gap-1 transition-all shadow-2xs"
                                title="Resolve all active pinned flags"
                            >
                                <Trash2 size={13} /> Clear Pinned
                            </button>
                        )}
                        <button
                            onClick={handleAddFlag}
                            className="text-xs bg-btn hover:bg-btn-hover text-btn-ink font-bold px-3.5 py-2 rounded-xl flex items-center gap-1 transition-all shadow-sm"
                        >
                            <Plus size={14} /> Pin Fact
                        </button>
                    </div>
                </div>

                <MemoryHealthStrip
                    memory={mem}
                    healthOptions={memoryHealthOptions}
                    onUpdateMemory={handleUpdateMemory}
                    showToast={showToast}
                />

                {activeSlots.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2">
                        {activeSlots.map((slot) => {
                            const entName = mem.entities[slot.entity_id]?.canonical_name || slot.entity_id;
                            return (
                                <span
                                    key={slot.id}
                                    className="text-xs font-mono bg-inset border border-edge-strong rounded-lg px-2.5 py-1 text-ink-800"
                                >
                                    <span className="font-bold">{entName}</span>.{slot.slot_key}:{' '}
                                    <span className="text-gold-ink">{slot.value}</span>
                                </span>
                            );
                        })}
                    </div>
                )}

                {activeFlags.length === 0 ? (
                    <div className="text-center py-8 text-ink-400 text-xs italic border border-dashed border-edge-strong rounded-xl bg-mist-50">
                        No pinned flags yet. Commitments, deadlines, and non-slot constraints appear here.
                    </div>
                ) : (
                    <div className="space-y-3">
                        {activeFlags.map((flag) => {
                            const entName = mem.entities[flag.entity_id]?.canonical_name || flag.entity_id;
                            return (
                                <div
                                    key={flag.id}
                                    className="p-4 bg-inset rounded-xl border border-edge-strong space-y-1.5 group hover:border-gold-edge transition-all"
                                >
                                    <div className="flex justify-between items-start gap-2">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-xs font-bold uppercase px-2 py-0.5 rounded-md font-mono border bg-gold-tint text-gold-ink border-gold-edge">
                                                {entName}
                                            </span>
                                            {flag.flag_kind && (
                                                <span className="text-xs font-mono uppercase px-1.5 py-0.5 rounded bg-surface border border-edge-strong text-ink-600">
                                                    {flag.flag_kind}
                                                </span>
                                            )}
                                            {typeof flag.due_day === 'number' && (
                                                <span
                                                    className={`text-xs font-mono px-1.5 py-0.5 rounded border ${
                                                        flag.due_day < currentDay
                                                            ? 'bg-blush-tint border-blush-edge text-blush-700 font-bold'
                                                            : 'bg-surface border-edge-strong text-ink-500'
                                                    }`}
                                                >
                                                    {flag.due_day < currentDay
                                                        ? `overdue (due Day ${flag.due_day})`
                                                        : `due Day ${flag.due_day}`}
                                                </span>
                                            )}
                                            {flag.created_coord && flag.created_coord !== '0.0' && (
                                                <span className="text-xs font-mono text-ink-400">
                                                    (Scene {flag.created_coord})
                                                </span>
                                            )}
                                        </div>
                                        <div className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 flex gap-1 transition-opacity">
                                            <button
                                                onClick={() =>
                                                    openEditModal('Pinned Flag', flag.statement, (newVal) => {
                                                        const clean = String(newVal || '').trim();
                                                        if (!clean) return;
                                                        setStory((prev) => {
                                                            const nextMem = cloneMemory(prev as Record<string, unknown>);
                                                            const target = nextMem.pinned_flags.find((f) => f.id === flag.id);
                                                            if (target) target.statement = clean;
                                                            return { ...prev, memory: nextMem };
                                                        });
                                                    })
                                                }
                                                className="p-1 hover:bg-mist-200 rounded text-ink-500 hover:text-ink-900 transition-colors"
                                                title="Edit Flag"
                                            >
                                                <Edit3 size={12} />
                                            </button>
                                            <button
                                                onClick={() =>
                                                    requestConfirm({
                                                        title: 'Resolve pinned flag?',
                                                        message: 'Mark this pinned flag as resolved so it leaves active context.',
                                                        confirmLabel: 'Resolve',
                                                        danger: true,
                                                        onConfirm: () => {
                                                            setStory((prev) => {
                                                                const nextMem = cloneMemory(prev as Record<string, unknown>);
                                                                resolvePinnedFlag(nextMem, flag.id, nextMem.world_clock?.last_coord || flag.created_coord);
                                                                return { ...prev, memory: nextMem };
                                                            });
                                                        }
                                                    })
                                                }
                                                className="p-1 hover:bg-mist-200 rounded text-ink-500 hover:text-blush-600 transition-colors"
                                                title="Resolve Flag"
                                            >
                                                <Trash2 size={12} />
                                            </button>
                                        </div>
                                    </div>
                                    <p className="text-xs text-ink-700 leading-relaxed font-serif whitespace-pre-wrap">
                                        {flag.statement}
                                    </p>
                                </div>
                            );
                        })}
                    </div>
                )}
            </FoldedSection>

            <FoldedSection title="Pronunciation" summary={pronunciationSummary(story.pronunciations)}>
                <PronunciationList
                    list={story.pronunciations}
                    onChange={(pronunciations) => setStory((prev) => ({ ...prev, pronunciations }))}
                />
            </FoldedSection>
        </>
    );
}
