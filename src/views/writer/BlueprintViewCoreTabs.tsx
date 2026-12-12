/**
 * @module views/writer/BlueprintViewCoreTabs
 * View-mode core tabs: narrative metadata, hearts (sandbox), and atmosphere displays.
 */

import { Compass, EditButton, Layers, ListPlus, LogOut, TrendingUp, X } from '@/components';
import { parseValueShiftInput } from '@/domain/story';
import { craftFields, sandboxFields } from './blueprintFieldConfigs';
import type { WriterBlueprintPaneProps } from './writerTypes';

type BlueprintViewCoreTabsProps = Pick<
    WriterBlueprintPaneProps,
    | 'selectedSequence'
    | 'selectedScene'
    | 'currentScene'
    | 'allModalityNames'
    | 'parsedVS'
    | 'blueprintActiveTab'
    | 'updateSceneBlueprint'
    | 'openEditModal'
>;

export function BlueprintViewCoreTabs({
    selectedSequence,
    selectedScene,
    currentScene,
    allModalityNames,
    parsedVS,
    blueprintActiveTab,
    updateSceneBlueprint,
    openEditModal,
}: BlueprintViewCoreTabsProps) {
    const modalityHand = Array.isArray(currentScene.modality_hand) ? currentScene.modality_hand : [];

    return (
        <>
                        {blueprintActiveTab === 'narrative' && (
                            <div className="space-y-4">
                                <div className="bg-inset p-4 rounded-xl border border-edge-strong">
                                    <div className="flex items-center justify-between mb-1.5">
                                        <span className="text-xs font-mono font-bold uppercase text-ink-500">
                                            Objective / Dramatic Goal
                                        </span>
                                        <EditButton
                                            title="Objective / Goal"
                                            value={currentScene.objective || currentScene.goal || ''}
                                            onSave={() =>
                                                openEditModal(
                                                    'Objective / Dramatic Goal',
                                                    currentScene.objective || currentScene.goal || '',
                                                    (val) =>
                                                        updateSceneBlueprint(selectedSequence, selectedScene, {
                                                            objective: val,
                                                            goal: val
                                                        })
                                                )
                                            }
                                        />
                                    </div>
                                    {currentScene.objective || currentScene.goal ? (
                                        <p className="text-sm text-ink-900 font-medium leading-relaxed font-serif">
                                            {currentScene.objective || currentScene.goal}
                                        </p>
                                    ) : (
                                        <p className="text-xs italic text-ink-400">No objective specified yet.</p>
                                    )}
                                </div>

                                <div className="bg-inset p-4 rounded-xl border border-edge-strong">
                                    <div className="flex items-center justify-between mb-1.5">
                                        <span className="text-xs font-mono font-bold uppercase text-ink-500 flex items-center gap-1.5">
                                            <ListPlus size={13} className="text-gold-ink" /> Scene Events & Plot Points
                                        </span>
                                        <EditButton
                                            title="Scene Events & Plot Points"
                                            value={currentScene.scene_events || ''}
                                            onSave={() =>
                                                openEditModal(
                                                    'Scene Events & Plot Points',
                                                    currentScene.scene_events || '',
                                                    (val) =>
                                                        updateSceneBlueprint(selectedSequence, selectedScene, {
                                                            scene_events: val
                                                        })
                                                )
                                            }
                                        />
                                    </div>
                                    {currentScene.scene_events ? (
                                        <div className="text-sm text-ink-800 font-serif leading-relaxed whitespace-pre-wrap">
                                            {currentScene.scene_events}
                                        </div>
                                    ) : (
                                        <p className="text-xs italic text-ink-400">No scene events specified yet.</p>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="bg-inset p-4 rounded-xl border border-edge-strong">
                                        <div className="flex items-center justify-between mb-2">
                                            <span className="text-xs font-mono font-bold uppercase text-ink-500 flex items-center gap-1.5">
                                                <TrendingUp size={13} className="text-gold-ink" /> Stakes Shift (Start ➔
                                                End)
                                            </span>
                                            <EditButton
                                                title="Stakes Shift"
                                                value={
                                                    parsedVS.start_state || parsedVS.end_state
                                                        ? `${parsedVS.start_state} -> ${parsedVS.end_state}`
                                                        : ''
                                                }
                                                onSave={() =>
                                                    openEditModal(
                                                        'Stakes Shift (Start -> End)',
                                                        parsedVS.start_state || parsedVS.end_state
                                                            ? `${parsedVS.start_state} -> ${parsedVS.end_state}`
                                                            : '',
                                                        (val) =>
                                                            updateSceneBlueprint(selectedSequence, selectedScene, {
                                                                value_shift: parseValueShiftInput(val)
                                                            })
                                                    )
                                                }
                                            />
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 text-sm font-mono font-bold text-ink-900">
                                            <span className="bg-surface px-2.5 py-1 rounded-lg border border-edge flex items-center gap-1.5">
                                                <span
                                                    className={parsedVS.start_state ? '' : 'italic font-normal text-ink-400'}
                                                >
                                                    {parsedVS.start_state || 'Start state'}
                                                </span>
                                                <EditButton
                                                    title="Start State"
                                                    value={parsedVS.start_state}
                                                    onSave={() =>
                                                        openEditModal(
                                                            'Stakes Shift — Start State',
                                                            parsedVS.start_state,
                                                            (val) =>
                                                                updateSceneBlueprint(selectedSequence, selectedScene, {
                                                                    value_shift: {
                                                                        start_state: val,
                                                                        end_state: parsedVS.end_state
                                                                    }
                                                                })
                                                        )
                                                    }
                                                />
                                            </span>
                                            <span className="text-gold-ink">➔</span>
                                            <span className="bg-surface px-2.5 py-1 rounded-lg border border-edge flex items-center gap-1.5">
                                                <span
                                                    className={parsedVS.end_state ? '' : 'italic font-normal text-ink-400'}
                                                >
                                                    {parsedVS.end_state || 'End state'}
                                                </span>
                                                <EditButton
                                                    title="End State"
                                                    value={parsedVS.end_state}
                                                    onSave={() =>
                                                        openEditModal(
                                                            'Stakes Shift — End State',
                                                            parsedVS.end_state,
                                                            (val) =>
                                                                updateSceneBlueprint(selectedSequence, selectedScene, {
                                                                    value_shift: {
                                                                        start_state: parsedVS.start_state,
                                                                        end_state: val
                                                                    }
                                                                })
                                                        )
                                                    }
                                                />
                                            </span>
                                        </div>
                                    </div>

                                    <div className="bg-inset p-4 rounded-xl border border-edge-strong">
                                        <div className="flex items-center justify-between mb-1.5">
                                            <span className="text-xs font-mono font-bold uppercase text-ink-500 flex items-center gap-1.5">
                                                <LogOut size={13} className="text-ink-400" /> Exit Hook
                                            </span>
                                            <EditButton
                                                title="Exit Hook"
                                                value={currentScene.exit_hook || ''}
                                                onSave={() =>
                                                    openEditModal('Exit Hook', currentScene.exit_hook || '', (val) =>
                                                        updateSceneBlueprint(selectedSequence, selectedScene, {
                                                            exit_hook: val
                                                        })
                                                    )
                                                }
                                            />
                                        </div>
                                        {currentScene.exit_hook ? (
                                            <p className="text-sm text-ink-800 font-serif leading-relaxed">
                                                {currentScene.exit_hook}
                                            </p>
                                        ) : (
                                            <p className="text-xs italic text-ink-400">No exit hook specified yet.</p>
                                        )}
                                    </div>
                                </div>

                                <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-mono font-bold uppercase text-ink-500 flex items-center gap-1.5">
                                            <Layers size={13} className="text-gold-ink" /> Active Threads &amp; Collision
                                        </span>
                                        <EditButton
                                            title="Thread Collision"
                                            value={currentScene.thread_weaving_notes || ''}
                                            onSave={() =>
                                                openEditModal(
                                                    'Thread Collision Notes',
                                                    currentScene.thread_weaving_notes || '',
                                                    (val) =>
                                                        updateSceneBlueprint(selectedSequence, selectedScene, {
                                                            thread_weaving_notes: val
                                                        })
                                                )
                                            }
                                        />
                                    </div>
                                    {Array.isArray(currentScene.active_thread_ids) &&
                                    currentScene.active_thread_ids.length > 0 ? (
                                        <div className="flex flex-wrap gap-1.5">
                                            {currentScene.active_thread_ids.map((tid, tIdx) => (
                                                <span
                                                    key={tIdx}
                                                    className="text-xs font-mono font-bold bg-surface border border-edge-strong px-2 py-0.5 rounded-full text-ink-800"
                                                >
                                                    {tid}
                                                </span>
                                            ))}
                                        </div>
                                    ) : null}
                                    {Array.isArray(currentScene.thread_storylines) &&
                                    currentScene.thread_storylines.length > 0 ? (
                                        <ul className="space-y-1 text-xs text-ink-800 font-serif">
                                            {currentScene.thread_storylines.map((ts, tsIdx) => (
                                                <li key={tsIdx}>
                                                    <span className="font-mono font-bold text-ink-900">
                                                        {ts.thread_id}:
                                                    </span>{' '}
                                                    {ts.scene_storyline}
                                                </li>
                                            ))}
                                        </ul>
                                    ) : null}
                                    {currentScene.thread_weaving_notes ? (
                                        <p className="text-xs text-ink-700 font-serif leading-relaxed border-t border-edge-soft pt-2">
                                            <span className="font-mono font-bold uppercase text-ink-500 mr-1.5">
                                                Collision:
                                            </span>
                                            {currentScene.thread_weaving_notes}
                                        </p>
                                    ) : !currentScene.active_thread_ids?.length &&
                                      !currentScene.thread_storylines?.length ? (
                                        <p className="text-xs italic text-ink-400">
                                            No active threads or collision notes recorded for this scene.
                                        </p>
                                    ) : null}
                                </div>
                            </div>
                        )}

                        {blueprintActiveTab === 'sandbox' && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {sandboxFields.map((item) => {
                                    const fieldValue = String(currentScene[item.field] || '');
                                    return (
                                        <div key={item.field} className="p-4 bg-inset rounded-xl border border-edge-strong">
                                            <div className="flex items-center justify-between mb-1.5">
                                                <span className={`text-xs font-mono font-bold uppercase ${item.accent}`}>
                                                    {item.label}
                                                </span>
                                                <EditButton
                                                    title={item.label}
                                                    value={fieldValue}
                                                    onSave={() =>
                                                        openEditModal(item.label, fieldValue, (val) =>
                                                            updateSceneBlueprint(selectedSequence, selectedScene, {
                                                                [item.field]: val
                                                            })
                                                        )
                                                    }
                                                />
                                            </div>
                                            {fieldValue ? (
                                                <p className="text-sm text-ink-800 font-serif leading-relaxed whitespace-pre-wrap">
                                                    {fieldValue}
                                                </p>
                                            ) : (
                                                <p className="text-xs italic text-ink-400">{item.placeholder}</p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {blueprintActiveTab === 'atmosphere' && (
                            <div className="space-y-4">
                                <div className="bg-inset p-4 rounded-xl border border-edge-strong">
                                    <div className="flex items-center justify-between mb-1.5">
                                        <span className="text-xs font-mono font-bold uppercase text-ink-500 flex items-center gap-1.5">
                                            <Compass size={13} className="text-gold-ink" /> Staging &amp; Atmosphere
                                        </span>
                                        <EditButton
                                            title="Staging & Atmosphere"
                                            value={currentScene.atmospheric_overview || ''}
                                            onSave={() =>
                                                openEditModal(
                                                    'Staging & Atmosphere',
                                                    currentScene.atmospheric_overview || '',
                                                    (val) =>
                                                        updateSceneBlueprint(selectedSequence, selectedScene, {
                                                            atmospheric_overview: val
                                                        })
                                                )
                                            }
                                        />
                                    </div>
                                    {currentScene.atmospheric_overview ? (
                                        <p className="text-sm text-ink-800 font-serif leading-relaxed whitespace-pre-wrap">
                                            {currentScene.atmospheric_overview}
                                        </p>
                                    ) : (
                                        <p className="text-xs italic text-ink-400">No staging &amp; atmosphere written yet.</p>
                                    )}
                                </div>

                                <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-mono font-bold uppercase text-ink-500 flex items-center gap-1.5">
                                            <Layers size={13} className="text-gold-ink" /> Scene Dynamics
                                        </span>
                                        <EditButton
                                            title="Scene Dynamics"
                                            value={modalityHand.join(', ')}
                                            onSave={() =>
                                                openEditModal(
                                                    'Scene Dynamics (comma-separated)',
                                                    modalityHand.join(', '),
                                                    (val) =>
                                                        updateSceneBlueprint(selectedSequence, selectedScene, {
                                                            modality_hand: String(val || '')
                                                                .split(/[,;\n]+/)
                                                                .map((x) => x.trim())
                                                                .filter(Boolean)
                                                        })
                                                )
                                            }
                                        />
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {modalityHand.map((mod, mIdx) => (
                                            <span
                                                key={mIdx}
                                                className="inline-flex items-center gap-1 text-xs font-semibold text-gold-ink bg-gold-tint border border-gold-edge px-2.5 py-1 rounded-full font-mono"
                                            >
                                                <span>{mod}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const nextHand = modalityHand.filter((_, i) => i !== mIdx);
                                                        updateSceneBlueprint(selectedSequence, selectedScene, {
                                                            modality_hand: nextHand
                                                        });
                                                    }}
                                                    className="hover:text-blush-600 cursor-pointer"
                                                    title="Remove dynamic"
                                                >
                                                    <X size={11} />
                                                </button>
                                            </span>
                                        ))}
                                        <select
                                            value=""
                                            onChange={(e) => {
                                                if (!e.target.value) return;
                                                const cur = Array.isArray(currentScene.modality_hand)
                                                    ? currentScene.modality_hand
                                                    : [];
                                                if (
                                                    !cur.some(
                                                        (m) => m.toLowerCase() === e.target.value.toLowerCase()
                                                    )
                                                ) {
                                                    updateSceneBlueprint(selectedSequence, selectedScene, {
                                                        modality_hand: [...cur, e.target.value]
                                                    });
                                                }
                                            }}
                                            className="text-xs font-mono bg-surface border border-dashed border-edge-strong text-ink-700 rounded-full px-2.5 py-1 outline-none cursor-pointer"
                                        >
                                            <option value="">+ Add Dynamic</option>
                                            {allModalityNames
                                                .filter(
                                                    (mn) =>
                                                        !modalityHand.some(
                                                            (m) => m.toLowerCase() === mn.toLowerCase()
                                                        )
                                                )
                                                .map((mn, i) => (
                                                    <option key={i} value={mn} className="bg-surface text-ink-900">
                                                        {mn}
                                                    </option>
                                                ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {craftFields.map((item) => {
                                        const fieldValue = String(currentScene[item.field] || '');
                                        return (
                                            <div key={item.field} className="p-4 bg-inset rounded-xl border border-edge-strong">
                                                <div className="flex items-center justify-between mb-1.5">
                                                    <span className="text-xs font-mono font-bold uppercase text-ink-500">
                                                        {item.label}
                                                    </span>
                                                    <EditButton
                                                        title={item.label}
                                                        value={fieldValue}
                                                        onSave={() =>
                                                            openEditModal(item.label, fieldValue, (val) =>
                                                                updateSceneBlueprint(selectedSequence, selectedScene, {
                                                                    [item.field]: val
                                                                })
                                                            )
                                                        }
                                                    />
                                                </div>
                                                {fieldValue ? (
                                                    <p className="text-sm text-ink-800 leading-relaxed whitespace-pre-line">
                                                        {fieldValue}
                                                    </p>
                                                ) : (
                                                    <p className="text-xs italic text-ink-400">{item.placeholder}</p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

        </>
    );
}
