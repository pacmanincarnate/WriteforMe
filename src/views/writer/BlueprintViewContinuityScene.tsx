/**
 * @module views/writer/BlueprintViewContinuityScene
 * Continuity tab in view mode: secret tension selector and knowledge shifts.
 */

import { Edit3, Plus, Trash2 } from '@/components';
import type { WriterBlueprintPaneProps } from './writerTypes';

type BlueprintViewContinuitySceneProps = Pick<
    WriterBlueprintPaneProps,
    | 'selectedSequence'
    | 'selectedScene'
    | 'currentScene'
    | 'enterBlueprintEditMode'
    | 'updateSceneBlueprint'
>;

function formatPlainShiftLabel(operation?: string, toStance?: string): string {
    const op = String(operation || '').toUpperCase();
    const stance = String(toStance || '').toUpperCase();
    if (op === 'ACQUIRE' || stance === 'BELIEVES_TRUE') return 'Learns';
    if (op === 'INVALIDATE' || stance === 'DOUBTS' || stance === 'BELIEVES_FALSE') return 'Doubts';
    return 'Suspects';
}

export function BlueprintViewContinuityScene({
    selectedSequence,
    selectedScene,
    currentScene,
    enterBlueprintEditMode,
    updateSceneBlueprint
}: BlueprintViewContinuitySceneProps) {
    const targetDeltas = Array.isArray(currentScene.target_epistemic_deltas)
        ? currentScene.target_epistemic_deltas
        : [];

    return (
        <>
            <div className="bg-inset p-4 rounded-xl border border-edge-strong">
                <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-mono font-bold uppercase text-ink-500">
                        Secret Tension
                    </span>
                    <select
                        value={currentScene.epistemic_friction_level || ''}
                        onChange={(e) =>
                            updateSceneBlueprint(selectedSequence, selectedScene, {
                                epistemic_friction_level: e.target.value
                            })
                        }
                        className="bg-surface border border-edge-strong text-ink-900 rounded-lg px-2.5 py-1 text-xs font-mono font-bold outline-none cursor-pointer"
                    >
                        <option value="">Unspecified</option>
                        <option value="HIGH">HIGH</option>
                        <option value="MODERATE">MODERATE</option>
                        <option value="LOW">LOW</option>
                    </select>
                </div>
                <p className="text-xs text-ink-600">
                    Active Level:{' '}
                    <span className="font-mono font-bold text-ink-900">
                        {currentScene.epistemic_friction_level || 'Unset'}
                    </span>
                </p>
            </div>

            {/* Knowledge Shifts */}
            <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-2.5">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold uppercase text-ink-500">
                        Knowledge Shifts ({targetDeltas.length})
                    </span>
                    <button
                        type="button"
                        onClick={() =>
                            enterBlueprintEditMode('continuity', (prev) => ({
                                ...prev,
                                target_epistemic_deltas: [
                                    ...prev.target_epistemic_deltas,
                                    {
                                        holder: currentScene.pov_character || '',
                                        proposition_id: '',
                                        operation: 'ELEVATE_SUSPICION',
                                        to_stance: 'SUSPECTS_TRUE',
                                        to_confidence: 0.45,
                                        trigger_clue: ''
                                    }
                                ]
                            }))
                        }
                        className="text-xs font-bold text-gold-ink hover:underline flex items-center gap-1 cursor-pointer"
                    >
                        <Plus size={12} /> Add Knowledge Shift
                    </button>
                </div>
                {targetDeltas.length > 0 ? (
                    <div className="space-y-2">
                        {targetDeltas.map((delta, dIdx) => (
                            <div
                                key={dIdx}
                                className="bg-surface p-3 rounded-xl border border-edge flex items-start justify-between gap-3 text-xs"
                            >
                                <div className="space-y-1">
                                    <div className="font-mono font-bold text-ink-900">
                                        {delta.holder || 'Character'} ·{' '}
                                        {formatPlainShiftLabel(delta.operation, delta.to_stance)}{' '}
                                        <span className="font-normal text-ink-600">about</span>{' '}
                                        {delta.proposition_id || 'Target fact'}
                                    </div>
                                    {delta.trigger_clue && (
                                        <div className="text-ink-600 font-serif">
                                            {delta.trigger_clue}
                                        </div>
                                    )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => enterBlueprintEditMode('continuity')}
                                        className="text-ink-400 hover:text-gold-ink p-1 cursor-pointer"
                                        title="Edit Knowledge Shift"
                                    >
                                        <Edit3 size={13} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            updateSceneBlueprint(selectedSequence, selectedScene, {
                                                target_epistemic_deltas: targetDeltas.filter(
                                                    (_, i) => i !== dIdx
                                                )
                                            })
                                        }
                                        className="text-ink-400 hover:text-blush-600 p-1 cursor-pointer"
                                        title="Remove Knowledge Shift"
                                    >
                                        <Trash2 size={13} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="text-xs italic text-ink-400">
                        No knowledge shifts scheduled for this scene.
                    </p>
                )}
            </div>
        </>
    );
}
