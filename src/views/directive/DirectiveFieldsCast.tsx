/**
 * @module views/directive/DirectiveFieldsCast.tsx
 * Field editors for cast relationships, character arcs & the character roster.
 */

import { renderEntityPicker } from './DirectiveEntityPicker';
import type { DirectiveFieldEditorProps } from './directiveTypes';

export function DirectiveFieldsCast({
    act,
    actIdx,
    story,
    isExecutingDirective,
    onUpdateField,
    onUpdateDetail,
    castNames,
}: DirectiveFieldEditorProps) {
    return (
        <>
                            {act.action_type === 'MODIFY_RELATIONSHIP' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <label className="space-y-1 block text-xs text-teal-800 font-bold uppercase font-mono">
                                        From Character
                                        <div className="flex gap-1.5">
                                            <input
                                                type="text"
                                                value={String(act.details.from_name ?? '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(
                                                        actIdx,
                                                        'from_name',
                                                        e.target.value
                                                    )
                                                }
                                                className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                disabled={isExecutingDirective}
                                            />
                                            {renderEntityPicker(
                                                castNames.map((n) => ({ value: n, label: n })),
                                                (val) => onUpdateDetail(actIdx, 'from_name', val),
                                                'Pick character',
                                                isExecutingDirective
                                            )}
                                        </div>
                                    </label>
                                    <label className="space-y-1 block text-xs text-teal-800 font-bold uppercase font-mono">
                                        To Character
                                        <div className="flex gap-1.5">
                                            <input
                                                type="text"
                                                value={String(act.details.to_name ?? '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(actIdx, 'to_name', e.target.value)
                                                }
                                                className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                disabled={isExecutingDirective}
                                            />
                                            {renderEntityPicker(
                                                castNames.map((n) => ({ value: n, label: n })),
                                                (val) => onUpdateDetail(actIdx, 'to_name', val),
                                                'Pick character',
                                                isExecutingDirective
                                            )}
                                        </div>
                                    </label>
                                    {(
                                        [
                                            ['relationship_key', 'Relationship key (optional A->B)'],
                                            ['current', 'Current relationship'],
                                            ['hidden_tension', 'Hidden tension'],
                                            ['trust_level', 'Trust level (1-10)']
                                        ] as const
                                    ).map(([field, label]) => (
                                        <label
                                            key={field}
                                            className="space-y-1 block text-xs text-teal-800 font-bold uppercase font-mono"
                                        >
                                            {label}
                                            <input
                                                type={field === 'trust_level' ? 'number' : 'text'}
                                                min={field === 'trust_level' ? 1 : undefined}
                                                max={field === 'trust_level' ? 10 : undefined}
                                                value={String(act.details[field] ?? '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(actIdx, field, e.target.value)
                                                }
                                                className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                disabled={isExecutingDirective}
                                            />
                                        </label>
                                    ))}
                                </div>
                            )}

                            {act.action_type === 'MODIFY_CHARACTER_ARC' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <label className="space-y-1 block text-xs text-teal-800 font-bold uppercase font-mono">
                                        Character
                                        <div className="flex gap-1.5">
                                            <input
                                                type="text"
                                                value={String(act.details.char_id ?? '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(actIdx, 'char_id', e.target.value)
                                                }
                                                className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                disabled={isExecutingDirective}
                                            />
                                            {renderEntityPicker(
                                                castNames.map((n) => ({ value: n, label: n })),
                                                (val) => onUpdateDetail(actIdx, 'char_id', val),
                                                'Pick cast member',
                                                isExecutingDirective
                                            )}
                                        </div>
                                    </label>
                                    {(
                                        [
                                            ['corner_role', 'Four-Corner Role'],
                                            ['lie_believed', 'Safety Habit / Lie Believed'],
                                            ['truth_needed', 'Realization / Truth Needed'],
                                            ['arc_catalyst', 'Arc Catalyst']
                                        ] as const
                                    ).map(([field, label]) => (
                                        <label
                                            key={field}
                                            className="space-y-1 block text-xs text-teal-800 font-bold uppercase font-mono"
                                        >
                                            {label}
                                            <input
                                                type="text"
                                                value={String(act.details[field] ?? '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(actIdx, field, e.target.value)
                                                }
                                                className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-normal normal-case"
                                                disabled={isExecutingDirective}
                                            />
                                        </label>
                                    ))}
                                    <label className="space-y-1 block md:col-span-2 text-xs text-teal-800 font-bold uppercase font-mono">
                                        Arc Trajectory Description
                                        <textarea
                                            value={String(act.details.description ?? '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'description',
                                                    e.target.value
                                                )
                                            }
                                            className="block bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none font-normal normal-case"
                                            disabled={isExecutingDirective}
                                        />
                                    </label>
                                </div>
                            )}

                            {['ADD_CHARACTER', 'MODIFY_CHARACTER', 'DELETE_CHARACTER'].includes(
                                act.action_type
                            ) && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <label className="text-xs text-teal-800 font-bold uppercase font-mono">
                                            Target Character
                                        </label>
                                        <div className="flex gap-1.5">
                                            <input
                                                type="text"
                                                value={act.target_character_id || ''}
                                                onChange={(e) =>
                                                    onUpdateField(
                                                        actIdx,
                                                        'target_character_id',
                                                        e.target.value
                                                    )
                                                }
                                                className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono"
                                                disabled={
                                                    isExecutingDirective ||
                                                    act.action_type === 'ADD_CHARACTER'
                                                }
                                            />
                                            {act.action_type !== 'ADD_CHARACTER' &&
                                                renderEntityPicker(
                                                    (story.cast || []).map((c) => ({
                                                        value: c.id || c.name,
                                                        label: `${c.name} (${c.id})`
                                                    })),
                                                    (val) => {
                                                        const found = (story.cast || []).find(
                                                            (c) => (c.id || c.name) === val
                                                        );
                                                        onUpdateField(
                                                            actIdx,
                                                            'target_character_id',
                                                            val
                                                        );
                                                        if (found && !act.details.name) {
                                                            onUpdateDetail(
                                                                actIdx,
                                                                'name',
                                                                found.name
                                                            );
                                                        }
                                                    },
                                                    'Pick character',
                                                    isExecutingDirective
                                                )}
                                        </div>
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-teal-800 font-bold uppercase font-mono">
                                            Character Name
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.name || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'name', e.target.value)
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    {act.action_type !== 'DELETE_CHARACTER' && (
                                        <>
                                            <div className="space-y-1">
                                                <label className="text-xs text-teal-800 font-bold uppercase font-mono">
                                                    Role
                                                </label>
                                                <input
                                                    type="text"
                                                    value={String(act.details.role || '')}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'role',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono"
                                                    disabled={isExecutingDirective}
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-xs text-teal-800 font-bold uppercase font-mono">
                                                    Core Flaw / Safety Habit
                                                </label>
                                                <input
                                                    type="text"
                                                    value={String(act.details.core_flaw || '')}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'core_flaw',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono"
                                                    disabled={isExecutingDirective}
                                                />
                                            </div>
                                            <div className="space-y-1 md:col-span-2">
                                                <label className="text-xs text-teal-800 font-bold uppercase font-mono">
                                                    Core Desire / Yearning
                                                </label>
                                                <textarea
                                                    value={String(act.details.core_desire || '')}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'core_desire',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none"
                                                    disabled={isExecutingDirective}
                                                />
                                            </div>
                                            <div className="space-y-1 md:col-span-2">
                                                <label className="text-xs text-teal-800 font-bold uppercase font-mono">
                                                    Vocal Cadence
                                                </label>
                                                <input
                                                    type="text"
                                                    value={String(act.details.vocal_cadence || '')}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'vocal_cadence',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                                    disabled={isExecutingDirective}
                                                />
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
        </>
    );
}
