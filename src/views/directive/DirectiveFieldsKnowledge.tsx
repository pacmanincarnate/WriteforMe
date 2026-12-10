/**
 * @module views/directive/DirectiveFieldsKnowledge.tsx
 * Field editors for narrative threads and proposition/belief actions.
 */

import { renderEntityPicker } from './DirectiveEntityPicker';
import type { DirectiveFieldEditorProps } from './directiveTypes';

export function DirectiveFieldsKnowledge({
    act,
    actIdx,
    story,
    isExecutingDirective,
    onUpdateDetail,
    castNames,
}: DirectiveFieldEditorProps) {
    return (
        <>
                            {['ADD_THREAD', 'MODIFY_THREAD', 'DELETE_THREAD'].includes(
                                act.action_type
                            ) && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <label className="space-y-1 block text-xs text-azure-800 font-bold uppercase font-mono">
                                        Thread ID
                                        <div className="flex gap-1.5">
                                            <input
                                                type="text"
                                                value={String(act.details.thread_id || '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(
                                                        actIdx,
                                                        'thread_id',
                                                        e.target.value
                                                    )
                                                }
                                                className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono normal-case"
                                                disabled={isExecutingDirective}
                                            />
                                            {renderEntityPicker(
                                                (story.threads || []).map((t) => ({
                                                    value: t.id,
                                                    label: `${t.id}: ${t.name}`
                                                })),
                                                (val) => {
                                                    const found = (story.threads || []).find(
                                                        (t) => t.id === val
                                                    );
                                                    onUpdateDetail(actIdx, 'thread_id', val);
                                                    if (found && !act.details.name) {
                                                        onUpdateDetail(actIdx, 'name', found.name);
                                                    }
                                                },
                                                'Pick existing thread',
                                                isExecutingDirective
                                            )}
                                        </div>
                                    </label>
                                    <label className="space-y-1 block text-xs text-azure-800 font-bold uppercase font-mono">
                                        Thread Name
                                        <input
                                            type="text"
                                            value={String(act.details.name || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'name', e.target.value)
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                            disabled={isExecutingDirective}
                                        />
                                    </label>
                                    {act.action_type !== 'DELETE_THREAD' && (
                                        <label className="space-y-1 block md:col-span-2 text-xs text-azure-800 font-bold uppercase font-mono">
                                            Thread Trajectory / Description
                                            <textarea
                                                value={String(act.details.description ?? '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(
                                                        actIdx,
                                                        'description',
                                                        e.target.value
                                                    )
                                                }
                                                className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-20 resize-none font-normal normal-case"
                                                disabled={isExecutingDirective}
                                            />
                                        </label>
                                    )}
                                </div>
                            )}

                            {['ADD_PROPOSITION', 'MODIFY_EPISTEMIC_BELIEF'].includes(
                                act.action_type
                            ) && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {act.action_type === 'ADD_PROPOSITION' ? (
                                        <>
                                            <label className="space-y-1 block text-xs text-azure-800 font-bold uppercase font-mono">
                                                Proposition ID
                                                <input
                                                    type="text"
                                                    value={String(act.details.id ?? '')}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'id',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono normal-case"
                                                    disabled={isExecutingDirective}
                                                />
                                            </label>
                                            <label className="space-y-1 block text-xs text-azure-800 font-bold uppercase font-mono">
                                                Objective Truth
                                                <select
                                                    value={String(
                                                        act.details.objective_truth || 'TRUE'
                                                    )}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'objective_truth',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono normal-case"
                                                    disabled={isExecutingDirective}
                                                >
                                                    <option value="TRUE">TRUE</option>
                                                    <option value="FALSE">FALSE</option>
                                                    <option value="UNRESOLVED">UNRESOLVED</option>
                                                </select>
                                            </label>
                                            {(
                                                [
                                                    ['subject_id', 'Subject Entity'],
                                                    ['predicate', 'Predicate'],
                                                    ['object_id', 'Object Entity'],
                                                    [
                                                        'world_valid_from',
                                                        'Valid From Scene (e.g. 0.0)'
                                                    ]
                                                ] as const
                                            ).map(([field, label]) => (
                                                <label
                                                    key={field}
                                                    className="space-y-1 block text-xs text-azure-800 font-bold uppercase font-mono"
                                                >
                                                    {label}
                                                    <input
                                                        type="text"
                                                        value={String(act.details[field] ?? '')}
                                                        onChange={(e) =>
                                                            onUpdateDetail(
                                                                actIdx,
                                                                field,
                                                                e.target.value
                                                            )
                                                        }
                                                        className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                        disabled={isExecutingDirective}
                                                    />
                                                </label>
                                            ))}
                                            <label className="space-y-1 block md:col-span-2 text-xs text-azure-800 font-bold uppercase font-mono">
                                                Claim Text
                                                <textarea
                                                    value={String(act.details.claim_text ?? '')}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'claim_text',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-14 resize-none font-normal normal-case"
                                                    disabled={isExecutingDirective}
                                                />
                                            </label>
                                        </>
                                    ) : (
                                        <>
                                            <label className="space-y-1 block text-xs text-azure-800 font-bold uppercase font-mono">
                                                Proposition ID / Claim
                                                <input
                                                    type="text"
                                                    value={String(act.details.proposition_id ?? '')}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'proposition_id',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                    disabled={isExecutingDirective}
                                                />
                                            </label>
                                            <label className="space-y-1 block text-xs text-azure-800 font-bold uppercase font-mono">
                                                Holder Character
                                                <div className="flex gap-1.5">
                                                    <input
                                                        type="text"
                                                        value={String(act.details.holder_id ?? '')}
                                                        onChange={(e) =>
                                                            onUpdateDetail(
                                                                actIdx,
                                                                'holder_id',
                                                                e.target.value
                                                            )
                                                        }
                                                        className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                        disabled={isExecutingDirective}
                                                    />
                                                    {renderEntityPicker(
                                                        castNames.map((n) => ({
                                                            value: n,
                                                            label: n
                                                        })),
                                                        (val) =>
                                                            onUpdateDetail(
                                                                actIdx,
                                                                'holder_id',
                                                                val
                                                            ),
                                                        'Pick character',
                                                        isExecutingDirective
                                                    )}
                                                </div>
                                            </label>
                                            <label className="space-y-1 block text-xs text-azure-800 font-bold uppercase font-mono">
                                                Stance
                                                <select
                                                    value={String(
                                                        act.details.stance || 'BELIEVES_TRUE'
                                                    )}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'stance',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono normal-case"
                                                    disabled={isExecutingDirective}
                                                >
                                                    <option value="BELIEVES_TRUE">
                                                        BELIEVES_TRUE
                                                    </option>
                                                    <option value="SUSPECTS_TRUE">
                                                        SUSPECTS_TRUE
                                                    </option>
                                                    <option value="DOUBTS">DOUBTS</option>
                                                    <option value="BELIEVES_FALSE">
                                                        BELIEVES_FALSE
                                                    </option>
                                                    <option value="UNAWARE">UNAWARE</option>
                                                </select>
                                            </label>
                                            {(
                                                [
                                                    ['confidence', 'Confidence (0.0 - 1.0)'],
                                                    ['target_scene', 'Target Scene (e.g. 1.2)'],
                                                    ['told_by', 'Told By (Optional)']
                                                ] as const
                                            ).map(([field, label]) => (
                                                <label
                                                    key={field}
                                                    className="space-y-1 block text-xs text-azure-800 font-bold uppercase font-mono"
                                                >
                                                    {label}
                                                    <input
                                                        type="text"
                                                        value={String(act.details[field] ?? '')}
                                                        onChange={(e) =>
                                                            onUpdateDetail(
                                                                actIdx,
                                                                field,
                                                                e.target.value
                                                            )
                                                        }
                                                        className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                        disabled={isExecutingDirective}
                                                    />
                                                </label>
                                            ))}
                                        </>
                                    )}
                                </div>
                            )}
        </>
    );
}
