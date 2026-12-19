/**
 * @module views/writer/BlueprintContinuityEditState
 * Continuity tab in edit mode: secret tension and knowledge shift editor.
 */

import { Plus, Trash2 } from '@/components';
import type { SceneBlueprintDraft, WriterBlueprintPaneProps } from './writerTypes';

type BlueprintContinuityEditStateProps = Pick<
    WriterBlueprintPaneProps,
    | 'setSceneBlueprintDraft'
> & {
    sceneBlueprintDraft: SceneBlueprintDraft;
};

type PlainShiftChoice = 'SUSPECTS' | 'LEARNS' | 'DOUBTS';

function toPlainShiftChoice(operation?: string, toStance?: string): PlainShiftChoice {
    const op = String(operation || '').toUpperCase();
    const stance = String(toStance || '').toUpperCase();
    if (op === 'ACQUIRE' || stance === 'BELIEVES_TRUE') return 'LEARNS';
    if (op === 'INVALIDATE' || stance === 'DOUBTS' || stance === 'BELIEVES_FALSE') return 'DOUBTS';
    return 'SUSPECTS';
}

function fromPlainShiftChoice(choice: PlainShiftChoice): {
    operation: string;
    to_stance: string;
    to_confidence: number;
} {
    if (choice === 'LEARNS') {
        return { operation: 'ACQUIRE', to_stance: 'BELIEVES_TRUE', to_confidence: 0.9 };
    }
    if (choice === 'DOUBTS') {
        return { operation: 'INVALIDATE', to_stance: 'DOUBTS', to_confidence: 0.25 };
    }
    return { operation: 'ELEVATE_SUSPICION', to_stance: 'SUSPECTS_TRUE', to_confidence: 0.45 };
}

export function BlueprintContinuityEditState({
    sceneBlueprintDraft,
    setSceneBlueprintDraft
}: BlueprintContinuityEditStateProps) {
    return (
        <>
            <div className="space-y-1.5 max-w-xs">
                <label className="text-xs font-mono font-bold uppercase text-ink-600">
                    Secret Tension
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

            {/* Editable Knowledge Shifts */}
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <label className="text-xs font-mono font-bold uppercase text-ink-600">
                        Knowledge Shifts ({sceneBlueprintDraft.target_epistemic_deltas.length})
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
                        <Plus size={12} /> Add Shift
                    </button>
                </div>
                <div className="space-y-2">
                    {sceneBlueprintDraft.target_epistemic_deltas.map((delta, dIdx) => (
                        <div
                            key={dIdx}
                            className="bg-inset p-3 rounded-xl border border-edge-strong grid grid-cols-1 sm:grid-cols-5 gap-2 items-center"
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
                                placeholder="Character"
                            />
                            <select
                                value={toPlainShiftChoice(delta.operation, delta.to_stance)}
                                onChange={(e) => {
                                    const mapped = fromPlainShiftChoice(
                                        e.target.value as PlainShiftChoice
                                    );
                                    setSceneBlueprintDraft((prev) =>
                                        prev
                                            ? {
                                                  ...prev,
                                                  target_epistemic_deltas:
                                                      prev.target_epistemic_deltas.map((it, i) =>
                                                          i === dIdx ? { ...it, ...mapped } : it
                                                      )
                                              }
                                            : prev
                                    );
                                }}
                                className="bg-surface border border-edge rounded-lg px-2 py-1 text-xs"
                            >
                                <option value="SUSPECTS">Suspects</option>
                                <option value="LEARNS">Learns</option>
                                <option value="DOUBTS">Doubts</option>
                            </select>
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
                                placeholder="About (fact or secret ID)"
                            />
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
                                placeholder="Observable trigger..."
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
                                title="Remove Shift"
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
