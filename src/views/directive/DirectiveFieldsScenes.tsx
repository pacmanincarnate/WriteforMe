/**
 * @module views/directive/DirectiveFieldsScenes.tsx
 * Field editor for scene content actions (description, POV, narrative mode, beats).
 */

import { groupNarrativeModesForSelect, resolveNarrativeModeId } from '@/config';
import { renderEntityPicker } from './DirectiveEntityPicker';
import type { DirectiveFieldEditorProps } from './directiveTypes';

export function DirectiveFieldsScenes({
    act,
    actIdx,
    allNarrativeModes,
    isExecutingDirective,
    onUpdateDetail,
    castNames,
    activeSeqScenes,
}: DirectiveFieldEditorProps) {
    return (
        <>
                            {(act.action_type === 'MODIFY_SCENE' ||
                                act.action_type === 'ADD_SCENE') && (
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    <div className="space-y-1 md:col-span-2">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Scene Title
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.title || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'title', e.target.value)
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    {act.action_type === 'ADD_SCENE' ? (
                                        <div className="space-y-1">
                                            <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                                Insert Placement
                                            </label>
                                            <select
                                                value={
                                                    act.details.insert_at_idx !== undefined &&
                                                    act.details.insert_at_idx !== null
                                                        ? String(act.details.insert_at_idx)
                                                        : ''
                                                }
                                                onChange={(e) =>
                                                    onUpdateDetail(
                                                        actIdx,
                                                        'insert_at_idx',
                                                        e.target.value
                                                    )
                                                }
                                                className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                                disabled={isExecutingDirective}
                                            >
                                                <option value="">
                                                    End of Sequence (Position{' '}
                                                    {activeSeqScenes.length + 1})
                                                </option>
                                                <option value="0">
                                                    Beginning (Before Scene 1)
                                                </option>
                                                {activeSeqScenes.map((sc, idx) => (
                                                    <option key={idx} value={String(idx + 1)}>
                                                        After Scene {idx + 1} (
                                                        {sc.title || 'Untitled'})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    ) : (
                                        <div className="space-y-1">
                                            <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                                Scene Type
                                            </label>
                                            <select
                                                value={String(
                                                    act.details.scene_type || 'PROACTIVE'
                                                )}
                                                onChange={(e) =>
                                                    onUpdateDetail(
                                                        actIdx,
                                                        'scene_type',
                                                        e.target.value
                                                    )
                                                }
                                                className="bg-surface text-ink-800 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono"
                                                disabled={isExecutingDirective}
                                            >
                                                <option value="PROACTIVE">
                                                    PROACTIVE (Action/Goal)
                                                </option>
                                                <option value="REACTIVE">
                                                    REACTIVE (Reaction/Decision)
                                                </option>
                                            </select>
                                        </div>
                                    )}
                                    <div className="space-y-1">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            POV Character
                                        </label>
                                        <div className="flex gap-1.5">
                                            <input
                                                type="text"
                                                value={String(act.details.pov_character || '')}
                                                onChange={(e) =>
                                                    onUpdateDetail(
                                                        actIdx,
                                                        'pov_character',
                                                        e.target.value
                                                    )
                                                }
                                                className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                                disabled={isExecutingDirective}
                                            />
                                            {renderEntityPicker(
                                                castNames.map((n) => ({ value: n, label: n })),
                                                (val) =>
                                                    onUpdateDetail(actIdx, 'pov_character', val),
                                                'Pick POV',
                                                isExecutingDirective
                                            )}
                                        </div>
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Setting
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.setting || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'setting', e.target.value)
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Narrative Mode
                                        </label>
                                        {(() => {
                                            const rawVal = String(
                                                act.details.dominant_narrative_mode ||
                                                    act.details.mode_override ||
                                                    ''
                                            );
                                            const selectVal = rawVal
                                                ? resolveNarrativeModeId(rawVal, allNarrativeModes)
                                                : '';
                                            const { grouped, uncategorized, hasCategories } =
                                                groupNarrativeModesForSelect(allNarrativeModes);
                                            return (
                                                <select
                                                    value={selectVal}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'dominant_narrative_mode',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="bg-surface text-ink-800 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono"
                                                    disabled={isExecutingDirective}
                                                >
                                                    <option value="">
                                                        Keep Existing / Neutral Baseline
                                                    </option>
                                                    {selectVal &&
                                                        !Object.prototype.hasOwnProperty.call(
                                                            allNarrativeModes,
                                                            selectVal
                                                        ) && <option value={selectVal}>{selectVal}</option>}
                                                    {hasCategories ? (
                                                        <>
                                                            {grouped.map((grp) => (
                                                                <optgroup
                                                                    key={grp.category}
                                                                    label={grp.category}
                                                                >
                                                                    {grp.keys.map((modeKey) => (
                                                                        <option
                                                                            key={modeKey}
                                                                            value={modeKey}
                                                                        >
                                                                            {modeKey}
                                                                        </option>
                                                                    ))}
                                                                </optgroup>
                                                            ))}
                                                            {uncategorized.length > 0 && (
                                                                <optgroup label="Custom Modes">
                                                                    {uncategorized.map((modeKey) => (
                                                                        <option
                                                                            key={modeKey}
                                                                            value={modeKey}
                                                                        >
                                                                            {modeKey}
                                                                        </option>
                                                                    ))}
                                                                </optgroup>
                                                            )}
                                                        </>
                                                    ) : (
                                                        Object.keys(allNarrativeModes).map((modeKey) => (
                                                            <option key={modeKey} value={modeKey}>
                                                                {modeKey}
                                                            </option>
                                                        ))
                                                    )}
                                                </select>
                                            );
                                        })()}
                                    </div>
                                    <div className="space-y-1 md:col-span-2">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Objective / Goal
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.objective || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'objective', e.target.value)
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Cast Present (Comma separated)
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.characters_present || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'characters_present',
                                                    e.target.value
                                                )
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1 md:col-span-3">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Scene Events (Narrative Progression)
                                        </label>
                                        <textarea
                                            value={String(act.details.scene_events || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'scene_events',
                                                    e.target.value
                                                )
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-20 resize-none leading-relaxed"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1 md:col-span-3">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Atmospheric Overview
                                        </label>
                                        <textarea
                                            value={String(act.details.atmospheric_overview || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'atmospheric_overview',
                                                    e.target.value
                                                )
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none leading-relaxed"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    {(
                                        [
                                            ['surface_activity', 'Surface Activity'],
                                            ['the_hinge_moment', 'The Hinge Moment'],
                                            ['value_shift', 'Value Shift (Start -> End)'],
                                            ['exit_hook', 'Exit Hook'],
                                            ['modality_hand', 'Modality Hand (Comma separated)'],
                                            ['main_character_heart', 'Main Character Heart'],
                                            ['other_character_heart', 'Counterpart Heart'],
                                            [
                                                'plot_commitments',
                                                'Plot Commitments (Semicolon separated)'
                                            ]
                                        ] as const
                                    ).map(([field, label]) => {
                                        const rawVal = act.details[field];
                                        const displayVal =
                                            typeof rawVal === 'object' && rawVal !== null
                                                ? JSON.stringify(rawVal)
                                                : String(rawVal || '');
                                        return (
                                            <div key={field} className="space-y-1">
                                                <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                                    {label}
                                                </label>
                                                <input
                                                    type="text"
                                                    value={displayVal}
                                                    onChange={(e) =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            field,
                                                            e.target.value
                                                        )
                                                    }
                                                    className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                                    disabled={isExecutingDirective}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
        </>
    );
}
