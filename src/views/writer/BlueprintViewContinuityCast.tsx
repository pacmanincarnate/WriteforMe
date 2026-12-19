/**
 * @module views/writer/BlueprintViewContinuityCast
 * Continuity tab in view mode: plot commitments, relationship transformations, and living character states.
 */

import { Activity, Anchor, Edit3, EditButton, Heart, Plus, Trash2 } from '@/components';
import { stateFields } from './blueprintFieldConfigs';
import type { WriterBlueprintPaneProps, WriterRelationshipChange } from './writerTypes';

type BlueprintViewContinuityCastProps = Pick<
    WriterBlueprintPaneProps,
    | 'selectedSequence'
    | 'selectedScene'
    | 'currentScene'
    | 'activeStates'
    | 'enterBlueprintEditMode'
    | 'updateSceneBlueprint'
    | 'updateCharacterStateForScene'
    | 'openEditModal'
>;

function normalizeReadRelationships(
    raw: Array<WriterRelationshipChange | string> | undefined
): WriterRelationshipChange[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((item) =>
        typeof item === 'object' && item !== null
            ? item
            : { from: '', to: '', feeling: String(item || ''), trigger: '' }
    );
}

export function BlueprintViewContinuityCast({
    selectedSequence,
    selectedScene,
    currentScene,
    activeStates,
    enterBlueprintEditMode,
    updateSceneBlueprint,
    updateCharacterStateForScene,
    openEditModal,
}: BlueprintViewContinuityCastProps) {
    const plotCommitments = Array.isArray(currentScene.plot_commitments)
        ? currentScene.plot_commitments
        : typeof currentScene.plot_commitments === 'string' && currentScene.plot_commitments.trim()
          ? [currentScene.plot_commitments.trim()]
          : [];
    const relationshipChanges = normalizeReadRelationships(
        Array.isArray(currentScene.relationship_changes) && currentScene.relationship_changes.length > 0
            ? currentScene.relationship_changes
            : currentScene.relationship_shifts
    );


    return (
        <>
                                {/* Planned Plot Commitments */}
                                <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-mono font-bold uppercase text-gold-ink flex items-center gap-1.5">
                                            <Anchor size={13} /> Planned Plot Commitments ({plotCommitments.length})
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                openEditModal('Add Plot Commitment', '', (val) => {
                                                    const clean = String(val || '').trim();
                                                    if (clean) {
                                                        updateSceneBlueprint(selectedSequence, selectedScene, {
                                                            plot_commitments: [...plotCommitments, clean]
                                                        });
                                                    }
                                                })
                                            }
                                            className="text-xs font-bold text-gold-ink hover:underline flex items-center gap-1 cursor-pointer"
                                        >
                                            <Plus size={12} /> Add Commitment
                                        </button>
                                    </div>
                                    {plotCommitments.length > 0 ? (
                                        <div className="space-y-2">
                                            {plotCommitments.map((pc, pci) => (
                                                <div
                                                    key={pci}
                                                    className="bg-gold-tint/50 p-3 rounded-xl border border-gold-edge flex items-start justify-between gap-3"
                                                >
                                                    <div className="flex-1 min-w-0">
                                                        {typeof pc === 'object' && pc !== null ? (
                                                            <>
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <span className="text-sm font-bold text-ink-900">
                                                                        {pc.description || 'Commitment'}
                                                                    </span>
                                                                    {pc.consequence && (
                                                                        <span className="text-xs bg-ember-tint border border-ember-edge text-ember-800 px-2 py-0.5 rounded-full font-mono">
                                                                            Consequence: {pc.consequence}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {pc.exact_terms && (
                                                                    <p className="text-xs text-ink-700 italic font-serif mt-1">
                                                                        &ldquo;{pc.exact_terms}&rdquo;
                                                                    </p>
                                                                )}
                                                            </>
                                                        ) : (
                                                            <p className="text-sm text-ink-800 font-medium">
                                                                {String(pc)}
                                                            </p>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        <EditButton
                                                            title="Plot Commitment"
                                                            value={
                                                                typeof pc === 'string' ? pc : pc?.description || ''
                                                            }
                                                            onSave={() =>
                                                                typeof pc === 'object'
                                                                    ? enterBlueprintEditMode('continuity')
                                                                    : openEditModal('Edit Plot Commitment', pc, (val) =>
                                                                          updateSceneBlueprint(
                                                                              selectedSequence,
                                                                              selectedScene,
                                                                              {
                                                                                  plot_commitments: plotCommitments.map(
                                                                                      (it, i) => (i === pci ? val : it)
                                                                                  )
                                                                              }
                                                                          )
                                                                      )
                                                            }
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                updateSceneBlueprint(selectedSequence, selectedScene, {
                                                                    plot_commitments: plotCommitments.filter(
                                                                        (_, i) => i !== pci
                                                                    )
                                                                })
                                                            }
                                                            className="text-ink-400 hover:text-blush-600 p-1 cursor-pointer"
                                                            title="Remove Commitment"
                                                        >
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-xs italic text-ink-400">No plot commitments set.</p>
                                    )}
                                </div>

                                {/* Planned Relationship Transformations */}
                                <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-mono font-bold uppercase text-blush-700 flex items-center gap-1.5">
                                            <Heart size={13} className="fill-rose-500/20 text-blush-600" /> Planned
                                            Relationship Transformations ({relationshipChanges.length})
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                enterBlueprintEditMode('continuity', (prev) => ({
                                                    ...prev,
                                                    relationship_changes: [
                                                        ...prev.relationship_changes,
                                                        { from: '', to: '', feeling: '', trigger: '' }
                                                    ]
                                                }))
                                            }
                                            className="text-xs font-bold text-blush-700 hover:underline flex items-center gap-1 cursor-pointer"
                                        >
                                            <Plus size={12} /> Add Relationship Shift
                                        </button>
                                    </div>
                                    {relationshipChanges.length > 0 ? (
                                        <div className="grid sm:grid-cols-2 gap-3">
                                            {relationshipChanges.map((ch, chi) => (
                                                <div
                                                    key={chi}
                                                    className="bg-blush-tint p-3 rounded-xl border border-blush-edge flex flex-col justify-between gap-1.5"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="text-sm font-bold text-ink-900">
                                                                {ch.from || '?'}
                                                            </span>
                                                            <span className="text-xs text-blush-600 font-mono">➔</span>
                                                            <span className="text-sm font-bold text-ink-900">
                                                                {ch.to || '?'}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                            {ch.feeling && (
                                                                <span className="text-xs bg-surface border border-blush-edge text-blush-800 px-2 py-0.5 rounded-full font-serif italic">
                                                                    {ch.feeling}
                                                                </span>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => enterBlueprintEditMode('continuity')}
                                                                className="text-ink-400 hover:text-gold-ink p-1 cursor-pointer"
                                                            >
                                                                <Edit3 size={12} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const nextRels = relationshipChanges.filter(
                                                                        (_, i) => i !== chi
                                                                    );
                                                                    updateSceneBlueprint(
                                                                        selectedSequence,
                                                                        selectedScene,
                                                                        {
                                                                            relationship_changes: nextRels,
                                                                            relationship_shifts: nextRels
                                                                        }
                                                                    );
                                                                }}
                                                                className="text-ink-400 hover:text-blush-600 p-1 cursor-pointer"
                                                            >
                                                                <Trash2 size={12} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                    {ch.trigger && (
                                                        <p className="text-xs text-ink-600 italic">
                                                            <span className="font-bold text-ink-500 not-italic uppercase text-xs mr-1.5 font-mono">
                                                                Catalyst:
                                                            </span>
                                                            {ch.trigger}
                                                        </p>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-xs italic text-ink-400">No relationship shifts set.</p>
                                    )}
                                </div>

                                {/* Living Character States (Always Editable) */}
                                <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-mono font-bold uppercase text-iris-800 flex items-center gap-1.5">
                                            <Activity size={13} className="text-iris-600" /> Living Character States (
                                            {activeStates.length})
                                        </span>
                                        <span className="text-xs text-ink-400">All fields directly editable</span>
                                    </div>
                                    {activeStates.length === 0 ? (
                                        <p className="text-xs italic text-ink-400">
                                            Assign characters in Cast Present above to inspect and edit their living
                                            scene states.
                                        </p>
                                    ) : (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            {activeStates.map((as, asi) => (
                                                <div
                                                    key={asi}
                                                    className="bg-iris-tint/50 p-3.5 rounded-xl border border-iris-edge space-y-2 text-xs"
                                                >
                                                    <div className="font-bold text-sm text-ink-900 border-b border-iris-edge/50 pb-1.5">
                                                        {as.name}
                                                    </div>
                                                    {stateFields.map((sf) => {
                                                        const stateVal = String(as.state[sf.key] || '');
                                                        return (
                                                            <div
                                                                key={sf.key}
                                                                className="flex items-start justify-between gap-2"
                                                            >
                                                                <div className="min-w-0 flex-1">
                                                                    <span className="font-mono font-bold uppercase text-[0.625rem] text-ink-500 mr-1.5">
                                                                        {sf.label}:
                                                                    </span>
                                                                    <span
                                                                        className={
                                                                            stateVal
                                                                                ? 'text-ink-800'
                                                                                : 'italic text-ink-400'
                                                                        }
                                                                    >
                                                                        {stateVal || 'Unset'}
                                                                    </span>
                                                                </div>
                                                                <EditButton
                                                                    title={`${as.name} — ${sf.label}`}
                                                                    value={stateVal}
                                                                    onSave={() =>
                                                                        openEditModal(
                                                                            `${as.name} — ${sf.label}`,
                                                                            stateVal,
                                                                            (val) =>
                                                                                updateCharacterStateForScene(as.name, {
                                                                                    [sf.key]: val
                                                                                })
                                                                        )
                                                                    }
                                                                />
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
        </>
    );
}
