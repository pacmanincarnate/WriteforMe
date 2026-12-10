/**
 * @module views/directive/DirectiveFieldsStructure.tsx
 * Field editors for act, sequence & scene-structure actions.
 */

import type { DirectiveFieldEditorProps } from './directiveTypes';

export function DirectiveFieldsStructure({
    act,
    actIdx,
    isExecutingDirective,
    onUpdateDetail,
    seqList,
    activeSeqIdx,
    activeSeqScenes,
}: DirectiveFieldEditorProps) {
    return (
        <>
                            {act.action_type === 'MODIFY_ACT' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <label className="text-xs text-azure-800 font-bold uppercase font-mono">
                                            Act Title
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.title || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'title', e.target.value)
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-medium"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1 md:col-span-2">
                                        <label className="text-xs text-azure-800 font-bold uppercase font-mono">
                                            Act Mandate / Arc
                                        </label>
                                        <textarea
                                            value={String(act.details.act_mandate || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'act_mandate',
                                                    e.target.value
                                                )
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none font-serif leading-relaxed"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    {act.details.world_building_developments !== undefined && (
                                        <div className="space-y-1 md:col-span-2">
                                            <label className="text-xs text-azure-800 font-bold uppercase font-mono">
                                                World-Building Developments
                                            </label>
                                            <textarea
                                                value={String(
                                                    act.details.world_building_developments || ''
                                                )}
                                                onChange={(e) =>
                                                    onUpdateDetail(
                                                        actIdx,
                                                        'world_building_developments',
                                                        e.target.value
                                                    )
                                                }
                                                className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-14 resize-none"
                                                disabled={isExecutingDirective}
                                            />
                                        </div>
                                    )}
                                </div>
                            )}

                            {['MODIFY_SEQUENCE', 'ADD_SEQUENCE'].includes(act.action_type) && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <label className="text-xs text-iris-800 font-bold uppercase font-mono">
                                            Sequence Title
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.title || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'title', e.target.value)
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-medium"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-iris-800 font-bold uppercase font-mono">
                                            Sequence Function
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.sequence_function || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'sequence_function',
                                                    e.target.value
                                                )
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1 md:col-span-2">
                                        <label className="text-xs text-iris-800 font-bold uppercase font-mono">
                                            Dramatic Question
                                        </label>
                                        <textarea
                                            value={String(act.details.dramatic_question || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'dramatic_question',
                                                    e.target.value
                                                )
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-14 resize-none"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1 md:col-span-2">
                                        <label className="text-xs text-iris-800 font-bold uppercase font-mono">
                                            Sequence Description &amp; Mandates
                                        </label>
                                        <textarea
                                            value={String(act.details.description || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'description',
                                                    e.target.value
                                                )
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-20 resize-none leading-relaxed"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1 md:col-span-2">
                                        <label className="text-xs text-iris-800 font-bold uppercase font-mono">
                                            Sequence Objective
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.sequence_objective || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'sequence_objective',
                                                    e.target.value
                                                )
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    {(act.details.starting_state !== undefined ||
                                        act.details.four_corner_movement !== undefined ||
                                        act.details.sequence_climax !== undefined ||
                                        act.details.ending_hook !== undefined ||
                                        act.details.next_sequence_boundary_guard !== undefined) && (
                                        <>
                                            {act.details.starting_state !== undefined && (
                                                <div className="space-y-1 md:col-span-2">
                                                    <label className="text-xs text-iris-800 font-bold uppercase font-mono">
                                                        Starting State / Entry Anchor
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={String(
                                                            act.details.starting_state || ''
                                                        )}
                                                        onChange={(e) =>
                                                            onUpdateDetail(
                                                                actIdx,
                                                                'starting_state',
                                                                e.target.value
                                                            )
                                                        }
                                                        className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                                        disabled={isExecutingDirective}
                                                    />
                                                </div>
                                            )}
                                            <div className="space-y-1 md:col-span-2">
                                                <label className="text-xs text-iris-800 font-bold uppercase font-mono">
                                                    Four-Corner Movement
                                                </label>
                                                <input
                                                    type="text"
                                                    value={String(
                                                        act.details.four_corner_movement || ''
                                                    )}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'four_corner_movement',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                                    disabled={isExecutingDirective}
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-xs text-iris-800 font-bold uppercase font-mono">
                                                    Sequence Climax
                                                </label>
                                                <input
                                                    type="text"
                                                    value={String(
                                                        act.details.sequence_climax || ''
                                                    )}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'sequence_climax',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                                    disabled={isExecutingDirective}
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-xs text-iris-800 font-bold uppercase font-mono">
                                                    Ending Hook
                                                </label>
                                                <input
                                                    type="text"
                                                    value={String(act.details.ending_hook || '')}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'ending_hook',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                                    disabled={isExecutingDirective}
                                                />
                                            </div>
                                            {act.details.next_sequence_boundary_guard !==
                                                undefined && (
                                                <div className="space-y-1 md:col-span-2">
                                                    <label className="text-xs text-iris-800 font-bold uppercase font-mono">
                                                        Next-Sequence Boundary Guard
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={String(
                                                            act.details
                                                                .next_sequence_boundary_guard || ''
                                                        )}
                                                        onChange={(e) =>
                                                            onUpdateDetail(
                                                                actIdx,
                                                                'next_sequence_boundary_guard',
                                                                e.target.value
                                                            )
                                                        }
                                                        className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                                        disabled={isExecutingDirective}
                                                    />
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}

                            {act.action_type === 'ADD_SEQUENCE' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <label className="space-y-1 block text-xs text-iris-800 font-bold uppercase font-mono">
                                        Insert Placement
                                        <select
                                            value={String(act.details.insert_at_idx ?? '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'insert_at_idx',
                                                    e.target.value
                                                )
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                            disabled={isExecutingDirective}
                                        >
                                            <option value="">
                                                End of Act {Number(act.target_act_idx ?? 0) + 1}
                                            </option>
                                            <option value="0">
                                                Beginning of Novel (Before Seq 1)
                                            </option>
                                            {seqList.map((sq, idx) => (
                                                <option key={idx} value={String(idx + 1)}>
                                                    After Seq {sq.number || idx + 1}:{' '}
                                                    {sq.title || 'Untitled'}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <label className="space-y-1 block text-xs text-iris-800 font-bold uppercase font-mono">
                                        Parent Act (From Target Act)
                                        <input
                                            type="number"
                                            readOnly
                                            value={Number(act.target_act_idx ?? 0) + 1}
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 text-xs w-full font-normal"
                                        />
                                    </label>
                                </div>
                            )}

                            {act.action_type === 'DELETE_SEQUENCE' && (
                                <p className="text-xs text-blush-800">
                                    Delete the selected sequence and all its scenes and prose. Later
                                    sequences will be renumbered.
                                </p>
                            )}

                            {act.action_type === 'MOVE_SCENE' && (
                                <label className="space-y-1 block text-xs text-gold-ink font-bold uppercase font-mono">
                                    Destination Position (Within Sequence {Number(activeSeqIdx) + 1})
                                    <select
                                        value={String(act.details.to_idx ?? '')}
                                        onChange={(e) =>
                                            onUpdateDetail(actIdx, 'to_idx', e.target.value)
                                        }
                                        className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                        disabled={isExecutingDirective}
                                    >
                                        {activeSeqScenes.length > 0 ? (
                                            activeSeqScenes.map((sc, idx) => (
                                                <option key={idx} value={String(idx)}>
                                                    Position {idx + 1}
                                                    {idx === 0
                                                        ? ' (First in Sequence)'
                                                        : idx === activeSeqScenes.length - 1
                                                          ? ' (Last in Sequence)'
                                                          : ` (Currently: ${sc.title || 'Scene'})`}
                                                </option>
                                            ))
                                        ) : (
                                            <option value="0">Position 1</option>
                                        )}
                                    </select>
                                </label>
                            )}
        </>
    );
}
