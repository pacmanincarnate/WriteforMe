/**
 * @module views/writer/BlueprintContinuityEditPlans
 * Continuity tab in edit mode: plot commitments and relationship transformations editor.
 */

import { Plus, Trash2 } from '@/components';
import type { SceneBlueprintDraft, WriterBlueprintPaneProps } from './writerTypes';

type BlueprintContinuityEditPlansProps = Pick<
    WriterBlueprintPaneProps,
    | 'setSceneBlueprintDraft'
> & {
    sceneBlueprintDraft: SceneBlueprintDraft;
};

export function BlueprintContinuityEditPlans({
    sceneBlueprintDraft,
    setSceneBlueprintDraft,
}: BlueprintContinuityEditPlansProps) {
    return (
        <>
                                {/* Editable Plot Commitments */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Planned Plot Commitments ({sceneBlueprintDraft.plot_commitments.length})
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev
                                                        ? {
                                                              ...prev,
                                                              plot_commitments: [...prev.plot_commitments, '']
                                                          }
                                                        : prev
                                                )
                                            }
                                            className="text-xs font-bold text-gold-ink bg-gold-tint/60 border border-gold-edge px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                                        >
                                            <Plus size={12} /> Add Commitment
                                        </button>
                                    </div>
                                    <div className="space-y-2">
                                        {sceneBlueprintDraft.plot_commitments.map((pc, pIdx) => (
                                            <div
                                                key={pIdx}
                                                className="bg-inset p-3 rounded-xl border border-edge-strong flex items-start gap-2"
                                            >
                                                {typeof pc === 'object' && pc !== null ? (
                                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
                                                        <input
                                                            type="text"
                                                            value={pc.description || ''}
                                                            onChange={(e) =>
                                                                setSceneBlueprintDraft((prev) =>
                                                                    prev
                                                                        ? {
                                                                              ...prev,
                                                                              plot_commitments:
                                                                                  prev.plot_commitments.map((it, i) =>
                                                                                      i === pIdx &&
                                                                                      typeof it === 'object' &&
                                                                                      it !== null
                                                                                          ? {
                                                                                                ...it,
                                                                                                description:
                                                                                                    e.target.value
                                                                                            }
                                                                                          : it
                                                                                  )
                                                                          }
                                                                        : prev
                                                                )
                                                            }
                                                            className="bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs"
                                                            placeholder="Commitment description"
                                                        />
                                                        <input
                                                            type="text"
                                                            value={pc.exact_terms || ''}
                                                            onChange={(e) =>
                                                                setSceneBlueprintDraft((prev) =>
                                                                    prev
                                                                        ? {
                                                                              ...prev,
                                                                              plot_commitments:
                                                                                  prev.plot_commitments.map((it, i) =>
                                                                                      i === pIdx &&
                                                                                      typeof it === 'object' &&
                                                                                      it !== null
                                                                                          ? {
                                                                                                ...it,
                                                                                                exact_terms:
                                                                                                    e.target.value,
                                                                                                ...(typeof (it as Record<string, unknown>).cover === 'string' &&
                                                                                                (it as Record<string, unknown>).cover === it.exact_terms
                                                                                                    ? { cover: e.target.value }
                                                                                                    : {})
                                                                                            }
                                                                                          : it
                                                                                  )
                                                                          }
                                                                        : prev
                                                                )
                                                            }
                                                            className="bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs"
                                                            placeholder="Exact terms"
                                                        />
                                                        <input
                                                            type="text"
                                                            value={pc.consequence || ''}
                                                            onChange={(e) =>
                                                                setSceneBlueprintDraft((prev) =>
                                                                    prev
                                                                        ? {
                                                                              ...prev,
                                                                              plot_commitments:
                                                                                  prev.plot_commitments.map((it, i) =>
                                                                                      i === pIdx &&
                                                                                      typeof it === 'object' &&
                                                                                      it !== null
                                                                                          ? {
                                                                                                ...it,
                                                                                                consequence:
                                                                                                    e.target.value
                                                                                            }
                                                                                          : it
                                                                                  )
                                                                          }
                                                                        : prev
                                                                )
                                                            }
                                                            className="bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs"
                                                            placeholder="Consequence"
                                                        />
                                                    </div>
                                                ) : (
                                                    <input
                                                        type="text"
                                                        value={String(pc || '')}
                                                        onChange={(e) =>
                                                            setSceneBlueprintDraft((prev) =>
                                                                prev
                                                                    ? {
                                                                          ...prev,
                                                                          plot_commitments: prev.plot_commitments.map(
                                                                              (it, i) =>
                                                                                  i === pIdx ? e.target.value : it
                                                                          )
                                                                      }
                                                                    : prev
                                                            )
                                                        }
                                                        className="flex-1 bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs"
                                                        placeholder="Plot commitment..."
                                                    />
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      plot_commitments: prev.plot_commitments.filter(
                                                                          (_, i) => i !== pIdx
                                                                      )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="text-ink-400 hover:text-blush-600 p-1 cursor-pointer"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Editable Relationship Transformations */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Planned Relationship Transformations (
                                            {sceneBlueprintDraft.relationship_changes.length})
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev
                                                        ? {
                                                              ...prev,
                                                              relationship_changes: [
                                                                  ...prev.relationship_changes,
                                                                  { from: '', to: '', feeling: '', trigger: '' }
                                                              ]
                                                          }
                                                        : prev
                                                )
                                            }
                                            className="text-xs font-bold text-blush-800 bg-blush-tint border border-blush-edge px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                                        >
                                            <Plus size={12} /> Add Relationship Shift
                                        </button>
                                    </div>
                                    <div className="space-y-2">
                                        {sceneBlueprintDraft.relationship_changes.map((rc, rIdx) => (
                                            <div
                                                key={rIdx}
                                                className="bg-inset p-3 rounded-xl border border-edge-strong grid grid-cols-1 sm:grid-cols-5 gap-2 items-center"
                                            >
                                                <input
                                                    type="text"
                                                    value={rc.from || ''}
                                                    onChange={(e) =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      relationship_changes:
                                                                          prev.relationship_changes.map((it, i) =>
                                                                              i === rIdx
                                                                                  ? { ...it, from: e.target.value }
                                                                                  : it
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="bg-surface border border-edge rounded-lg px-2 py-1 text-xs"
                                                    placeholder="From character"
                                                />
                                                <input
                                                    type="text"
                                                    value={rc.to || ''}
                                                    onChange={(e) =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      relationship_changes:
                                                                          prev.relationship_changes.map((it, i) =>
                                                                              i === rIdx
                                                                                  ? { ...it, to: e.target.value }
                                                                                  : it
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="bg-surface border border-edge rounded-lg px-2 py-1 text-xs"
                                                    placeholder="To character"
                                                />
                                                <input
                                                    type="text"
                                                    value={rc.feeling || ''}
                                                    onChange={(e) =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      relationship_changes:
                                                                          prev.relationship_changes.map((it, i) =>
                                                                              i === rIdx
                                                                                  ? { ...it, feeling: e.target.value }
                                                                                  : it
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="bg-surface border border-edge rounded-lg px-2 py-1 text-xs"
                                                    placeholder="Shifted feeling"
                                                />
                                                <input
                                                    type="text"
                                                    value={rc.trigger || ''}
                                                    onChange={(e) =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      relationship_changes:
                                                                          prev.relationship_changes.map((it, i) =>
                                                                              i === rIdx
                                                                                  ? { ...it, trigger: e.target.value }
                                                                                  : it
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="bg-surface border border-edge rounded-lg px-2 py-1 text-xs"
                                                    placeholder="Catalyst / Trigger"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      relationship_changes:
                                                                          prev.relationship_changes.filter(
                                                                              (_, i) => i !== rIdx
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="text-ink-400 hover:text-blush-600 p-1 justify-self-end cursor-pointer"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
        </>
    );
}
