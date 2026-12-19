/**
 * @module views/directive/DirectiveFieldsProse.tsx
 * Field editors for prose-level actions: surgical patches, line edits & rewrites.
 */

import { groupNarrativeModesForSelect, resolveNarrativeModeId } from '@/config';
import type { DirectiveFieldEditorProps } from './directiveTypes';

export function DirectiveFieldsProse({
    act,
    actIdx,
    allNarrativeModes,
    isExecutingDirective,
    onUpdateDetail,
    lineEditsList,
}: DirectiveFieldEditorProps) {
    return (
        <>
                            {act.action_type === 'SURGICAL_PATCH_PROSE' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="space-y-1 md:col-span-2">
                                        <label className="text-xs text-plum-800 font-bold uppercase font-mono">
                                            Surgical Edit Instructions
                                        </label>
                                        <textarea
                                            value={String(act.details.instructions || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'instructions',
                                                    e.target.value
                                                )
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none"
                                            placeholder="Describe what paragraph to modify, detail to insert, or dialogue to alter..."
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Find Text Anchor (Optional)
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.find_text || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'find_text', e.target.value)
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Replacement Text (Optional)
                                        </label>
                                        <input
                                            type="text"
                                            value={String(act.details.replace_text || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'replace_text',
                                                    e.target.value
                                                )
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                </div>
                            )}

                            {act.action_type === 'LINE_EDIT_PROSE' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <label className="text-xs text-orchid-800 font-bold uppercase font-mono">
                                            Find Text / Dialogue
                                        </label>
                                        <textarea
                                            value={String(act.details.find_text || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(actIdx, 'find_text', e.target.value)
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none font-mono"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-orchid-800 font-bold uppercase font-mono">
                                            Replacement Text / Dialogue
                                        </label>
                                        <textarea
                                            value={String(act.details.replace_text || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'replace_text',
                                                    e.target.value
                                                )
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none font-mono"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-3 md:col-span-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <label className="text-xs text-orchid-800 font-bold uppercase font-mono">
                                                Additional Line Edits
                                            </label>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    onUpdateDetail(actIdx, 'line_edits', [
                                                        ...lineEditsList,
                                                        { find: '', replace: '' }
                                                    ])
                                                }
                                                className="px-2.5 py-1 rounded-lg border border-edge-strong bg-surface text-ink-700 text-xs hover:bg-lift transition-colors"
                                                disabled={isExecutingDirective}
                                            >
                                                Add replacement
                                            </button>
                                        </div>
                                        {lineEditsList.map((edit, editIdx) => (
                                            <div
                                                key={editIdx}
                                                className="grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-edge-strong pt-3"
                                            >
                                                <div className="space-y-1">
                                                    <label className="text-xs text-orchid-800 font-bold uppercase font-mono">
                                                        Find Text {editIdx + 1}
                                                    </label>
                                                    <textarea
                                                        aria-label={`Find text for replacement ${editIdx + 1}`}
                                                        value={edit.find || ''}
                                                        onChange={(e) =>
                                                            onUpdateDetail(
                                                                actIdx,
                                                                'line_edits',
                                                                lineEditsList.map((row, rowIdx) =>
                                                                    rowIdx === editIdx
                                                                        ? {
                                                                              ...row,
                                                                              find: e.target.value
                                                                          }
                                                                        : row
                                                                )
                                                            )
                                                        }
                                                        className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none font-mono"
                                                        disabled={isExecutingDirective}
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <label className="text-xs text-orchid-800 font-bold uppercase font-mono">
                                                        Replacement Text {editIdx + 1}
                                                    </label>
                                                    <textarea
                                                        aria-label={`Replacement text ${editIdx + 1}`}
                                                        value={edit.replace || ''}
                                                        onChange={(e) =>
                                                            onUpdateDetail(
                                                                actIdx,
                                                                'line_edits',
                                                                lineEditsList.map((row, rowIdx) =>
                                                                    rowIdx === editIdx
                                                                        ? {
                                                                              ...row,
                                                                              replace:
                                                                                  e.target.value
                                                                          }
                                                                        : row
                                                                )
                                                            )
                                                        }
                                                        className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none font-mono"
                                                        disabled={isExecutingDirective}
                                                    />
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onUpdateDetail(
                                                            actIdx,
                                                            'line_edits',
                                                            lineEditsList.filter(
                                                                (_, rowIdx) => rowIdx !== editIdx
                                                            )
                                                        )
                                                    }
                                                    className="justify-self-start px-2.5 py-1 rounded-lg border border-edge-strong bg-surface text-ink-700 text-xs hover:bg-lift transition-colors"
                                                    disabled={isExecutingDirective}
                                                >
                                                    Remove replacement {editIdx + 1}
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {act.action_type === 'REWRITE_PROSE' && (
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    <div className="space-y-1 md:col-span-2">
                                        <label className="text-xs text-tangerine-800 font-bold uppercase font-mono">
                                            Full Re-generation Instructions
                                        </label>
                                        <textarea
                                            value={String(act.details.instructions || '')}
                                            onChange={(e) =>
                                                onUpdateDetail(
                                                    actIdx,
                                                    'instructions',
                                                    e.target.value
                                                )
                                            }
                                            className="bg-surface text-ink-900 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full h-16 resize-none"
                                            disabled={isExecutingDirective}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Mode Override
                                        </label>
                                        {(() => {
                                            const rawVal = String(
                                                act.details.mode_override ||
                                                    act.details.dominant_narrative_mode ||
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
                                                            'mode_override',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="bg-surface text-ink-800 border border-edge-strong rounded-lg px-2.5 py-1.5 outline-none focus:border-gold text-xs w-full font-mono"
                                                    disabled={isExecutingDirective}
                                                >
                                                    <option value="">None / Keep Existing</option>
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
                                </div>
                            )}
        </>
    );
}
