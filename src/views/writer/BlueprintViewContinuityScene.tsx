/**
 * @module views/writer/BlueprintViewContinuityScene
 * Continuity tab in view mode: activation contexts, epistemic friction grid, and target deltas.
 */

import { Edit3, EditButton, Plus, Trash2, X } from '@/components';
import type { WriterBlueprintPaneProps } from './writerTypes';

type BlueprintViewContinuitySceneProps = Pick<
    WriterBlueprintPaneProps,
    | 'selectedSequence'
    | 'selectedScene'
    | 'currentScene'
    | 'enterBlueprintEditMode'
    | 'updateSceneBlueprint'
    | 'openEditModal'
>;

function toCleanStringArray(value: string[] | string | undefined): string[] {
    if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
    if (typeof value === 'string') {
        return value
            .split(/[,;\n]+/)
            .map((item) => item.trim())
            .filter(Boolean);
    }
    return [];
}

export function BlueprintViewContinuityScene({
    selectedSequence,
    selectedScene,
    currentScene,
    enterBlueprintEditMode,
    updateSceneBlueprint,
    openEditModal,
}: BlueprintViewContinuitySceneProps) {
    const activationContexts = toCleanStringArray(currentScene.activation_contexts);
    const targetDeltas = Array.isArray(currentScene.target_epistemic_deltas)
        ? currentScene.target_epistemic_deltas
        : [];

    return (
        <>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="bg-inset p-4 rounded-xl border border-edge-strong">
                                        <div className="flex items-center justify-between mb-2">
                                            <span className="text-xs font-mono font-bold uppercase text-ink-500">
                                                Epistemic Friction Level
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

                                    <div className="bg-inset p-4 rounded-xl border border-edge-strong">
                                        <div className="flex items-center justify-between mb-2">
                                            <span className="text-xs font-mono font-bold uppercase text-ink-500">
                                                Activation Contexts
                                            </span>
                                            <EditButton
                                                title="Activation Contexts"
                                                value={activationContexts.join(', ')}
                                                onSave={() =>
                                                    openEditModal(
                                                        'Activation Contexts (comma-separated)',
                                                        activationContexts.join(', '),
                                                        (val) =>
                                                            updateSceneBlueprint(selectedSequence, selectedScene, {
                                                                activation_contexts: String(val || '')
                                                                    .split(/[,;\n]+/)
                                                                    .map((x) => x.trim())
                                                                    .filter(Boolean)
                                                            })
                                                    )
                                                }
                                            />
                                        </div>
                                        {activationContexts.length > 0 ? (
                                            <div className="flex flex-wrap gap-1.5">
                                                {activationContexts.map((ctx, cIdx) => (
                                                    <span
                                                        key={cIdx}
                                                        className="inline-flex items-center gap-1 text-xs font-mono bg-surface border border-edge-strong px-2 py-0.5 rounded-full text-ink-800"
                                                    >
                                                        <span>{ctx}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                updateSceneBlueprint(selectedSequence, selectedScene, {
                                                                    activation_contexts: activationContexts.filter(
                                                                        (_, i) => i !== cIdx
                                                                    )
                                                                })
                                                            }
                                                            className="text-ink-400 hover:text-blush-600 cursor-pointer"
                                                        >
                                                            <X size={11} />
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                        ) : (
                                            <p className="text-xs italic text-ink-400">No activation contexts set.</p>
                                        )}
                                    </div>
                                </div>

                                {/* Target Epistemic Deltas */}
                                <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-mono font-bold uppercase text-ink-500">
                                            Target Epistemic Deltas ({targetDeltas.length})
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
                                            <Plus size={12} /> Add Epistemic Delta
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
                                                            {delta.proposition_id || 'Proposition'} ·{' '}
                                                            {delta.operation || 'UPDATE'} ➔{' '}
                                                            {delta.to_stance || 'SUSPECTS_TRUE'}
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
                                                            title="Edit Delta"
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
                                                            title="Remove Delta"
                                                        >
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-xs italic text-ink-400">
                                            No epistemic deltas scheduled for this scene.
                                        </p>
                                    )}
                                </div>

        </>
    );
}
