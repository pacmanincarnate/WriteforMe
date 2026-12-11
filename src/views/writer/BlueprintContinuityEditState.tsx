/**
 * @module views/writer/BlueprintContinuityEditState
 * Continuity tab in edit mode: epistemic friction grid and target-delta editor.
 */

import { Plus, Trash2 } from '@/components';
import type { SceneBlueprintDraft, WriterBlueprintPaneProps } from './writerTypes';

type BlueprintContinuityEditStateProps = Pick<
    WriterBlueprintPaneProps,
    | 'setSceneBlueprintDraft'
> & {
    sceneBlueprintDraft: SceneBlueprintDraft;
};

export function BlueprintContinuityEditState({
    sceneBlueprintDraft,
    setSceneBlueprintDraft,
}: BlueprintContinuityEditStateProps) {
    return (
        <>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Epistemic Friction Level
                                        </label>
                                        <select
                                            value={sceneBlueprintDraft.epistemic_friction_level}
                                            onChange={(e) =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev ? { ...prev, epistemic_friction_level: e.target.value } : prev
                                                )
                                            }
                                            className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                        >
                                            <option value="">Unspecified</option>
                                            <option value="HIGH">HIGH</option>
                                            <option value="MODERATE">MODERATE</option>
                                            <option value="LOW">LOW</option>
                                        </select>
                                    </div>
                                    <div className="space-y-1.5 md:col-span-2">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Activation Contexts (Comma-separated)
                                        </label>
                                        <input
                                            type="text"
                                            value={sceneBlueprintDraft.activation_contexts_text}
                                            onChange={(e) =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev ? { ...prev, activation_contexts_text: e.target.value } : prev
                                                )
                                            }
                                            className="w-full bg-inset border border-edge-strong rounded-xl px-3 py-2 text-sm text-ink-900 focus:border-gold outline-none"
                                            placeholder="INVESTIGATION, CONFRONTATION, PSYCHOLOGICAL_CORE..."
                                        />
                                    </div>
                                </div>

                                {/* Editable Target Epistemic Deltas */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-mono font-bold uppercase text-ink-600">
                                            Target Epistemic Deltas ({sceneBlueprintDraft.target_epistemic_deltas.length})
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setSceneBlueprintDraft((prev) =>
                                                    prev
                                                        ? {
                                                              ...prev,
                                                              target_epistemic_deltas: [
                                                                  ...prev.target_epistemic_deltas,
                                                                  {
                                                                      holder: prev.pov_character || '',
                                                                      proposition_id: '',
                                                                      operation: 'ELEVATE_SUSPICION',
                                                                      to_stance: 'SUSPECTS_TRUE',
                                                                      to_confidence: 0.45,
                                                                      trigger_clue: ''
                                                                  }
                                                              ]
                                                          }
                                                        : prev
                                                )
                                            }
                                            className="text-xs font-bold text-gold-ink bg-gold-tint/60 border border-gold-edge px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                                        >
                                            <Plus size={12} /> Add Delta
                                        </button>
                                    </div>
                                    <div className="space-y-2">
                                        {sceneBlueprintDraft.target_epistemic_deltas.map((delta, dIdx) => (
                                            <div
                                                key={dIdx}
                                                className="bg-inset p-3 rounded-xl border border-edge-strong grid grid-cols-1 sm:grid-cols-6 gap-2 items-center"
                                            >
                                                <input
                                                    type="text"
                                                    value={delta.holder}
                                                    onChange={(e) =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      target_epistemic_deltas:
                                                                          prev.target_epistemic_deltas.map((it, i) =>
                                                                              i === dIdx
                                                                                  ? { ...it, holder: e.target.value }
                                                                                  : it
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="bg-surface border border-edge rounded-lg px-2 py-1 text-xs"
                                                    placeholder="Holder"
                                                />
                                                <input
                                                    type="text"
                                                    value={delta.proposition_id}
                                                    onChange={(e) =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      target_epistemic_deltas:
                                                                          prev.target_epistemic_deltas.map((it, i) =>
                                                                              i === dIdx
                                                                                  ? {
                                                                                        ...it,
                                                                                        proposition_id: e.target.value
                                                                                    }
                                                                                  : it
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="bg-surface border border-edge rounded-lg px-2 py-1 text-xs"
                                                    placeholder="Proposition ID"
                                                />
                                                <select
                                                    value={delta.operation}
                                                    onChange={(e) =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      target_epistemic_deltas:
                                                                          prev.target_epistemic_deltas.map((it, i) =>
                                                                              i === dIdx
                                                                                  ? { ...it, operation: e.target.value }
                                                                                  : it
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="bg-surface border border-edge rounded-lg px-2 py-1 text-xs"
                                                >
                                                    <option value="ELEVATE_SUSPICION">ELEVATE_SUSPICION</option>
                                                    <option value="ACQUIRE">ACQUIRE</option>
                                                    <option value="INVALIDATE">INVALIDATE</option>
                                                </select>
                                                <select
                                                    value={delta.to_stance}
                                                    onChange={(e) =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      target_epistemic_deltas:
                                                                          prev.target_epistemic_deltas.map((it, i) =>
                                                                              i === dIdx
                                                                                  ? { ...it, to_stance: e.target.value }
                                                                                  : it
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="bg-surface border border-edge rounded-lg px-2 py-1 text-xs"
                                                >
                                                    <option value="UNAWARE">UNAWARE</option>
                                                    <option value="SUSPECTS_TRUE">SUSPECTS_TRUE</option>
                                                    <option value="BELIEVES_TRUE">BELIEVES_TRUE</option>
                                                    <option value="BELIEVES_FALSE">BELIEVES_FALSE</option>
                                                </select>
                                                <input
                                                    type="text"
                                                    value={delta.trigger_clue}
                                                    onChange={(e) =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      target_epistemic_deltas:
                                                                          prev.target_epistemic_deltas.map((it, i) =>
                                                                              i === dIdx
                                                                                  ? {
                                                                                        ...it,
                                                                                        trigger_clue: e.target.value
                                                                                    }
                                                                                  : it
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="bg-surface border border-edge rounded-lg px-2 py-1 text-xs"
                                                    placeholder="Trigger clue..."
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setSceneBlueprintDraft((prev) =>
                                                            prev
                                                                ? {
                                                                      ...prev,
                                                                      target_epistemic_deltas:
                                                                          prev.target_epistemic_deltas.filter(
                                                                              (_, i) => i !== dIdx
                                                                          )
                                                                  }
                                                                : prev
                                                        )
                                                    }
                                                    className="text-ink-400 hover:text-blush-600 p-1 justify-self-end cursor-pointer"
                                                    title="Remove Delta"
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
