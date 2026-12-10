/**
 * @module views/directive/DirectiveExactFieldEditor
 * Expandable exact-field editor for a directive action: target act/sequence/
 * scene grid plus the action-type modification details box.
 */

import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import type { DirectiveActionMeta } from '@/domain/story';
import { DirectiveModificationDetails } from './DirectiveModificationDetails';
import type { DirectiveFieldEditorProps } from './directiveTypes';

interface DirectiveExactFieldEditorProps extends DirectiveFieldEditorProps {
    isExpanded: boolean;
    meta: DirectiveActionMeta;
    activeSceneIdx: number;
}

export function DirectiveExactFieldEditor({
    act,
    actIdx,
    story,
    allNarrativeModes,
    isExecutingDirective,
    onUpdateField,
    onUpdateDetail,
    isExpanded,
    meta,
    activeSceneIdx,
    castNames,
    seqList,
    activeSeqIdx,
    activeSeqScenes,
    lineEditsList
}: DirectiveExactFieldEditorProps) {
    return (
        <>
                {/* Expandable Exact-Field Editor */}
                {isExpanded && (
                    <div className="pt-2 space-y-4 border-t border-edge/60 animate-fade-in">
                        <div
                            className={`grid grid-cols-1 ${meta.targetMode !== 'none' ? 'md:grid-cols-2' : ''} gap-4`}
                        >
                            <div className="space-y-1">
                                <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                    Action Summary
                                </label>
                                <input
                                    type="text"
                                    value={act.description || ''}
                                    onChange={(e) =>
                                        onUpdateField(actIdx, 'description', e.target.value)
                                    }
                                    className="bg-inset text-ink-900 border border-edge-strong rounded-xl px-3 py-2 outline-none focus:border-gold text-xs w-full font-medium"
                                    disabled={isExecutingDirective}
                                />
                            </div>
                            {meta.targetMode !== 'none' && (
                                <div
                                    className={`grid grid-cols-1 ${meta.targetMode === 'scene' ? 'sm:grid-cols-3' : meta.targetMode === 'sequence' ? 'sm:grid-cols-2' : ''} gap-2`}
                                >
                                    <div className="space-y-1">
                                        <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                            Target Act
                                        </label>
                                        <select
                                            value={String(act.target_act_idx ?? 0)}
                                            onChange={(e) =>
                                                onUpdateField(
                                                    actIdx,
                                                    'target_act_idx',
                                                    e.target.value
                                                )
                                            }
                                            className="bg-inset text-ink-800 border border-edge-strong rounded-xl px-2.5 py-2 outline-none focus:border-gold text-xs w-full font-mono cursor-pointer"
                                            disabled={isExecutingDirective}
                                        >
                                            {story.acts && story.acts.length > 0 ? (
                                                story.acts.map((a, aIdx) => (
                                                    <option key={aIdx} value={aIdx}>
                                                        Act {a.number}:{' '}
                                                        {(a.title || '').slice(0, 16)}
                                                    </option>
                                                ))
                                            ) : (
                                                <option value={0}>Act 1 (Pending)</option>
                                            )}
                                        </select>
                                    </div>
                                    {(meta.targetMode === 'sequence' ||
                                        meta.targetMode === 'scene') && (
                                        <div className="space-y-1">
                                            <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                                Sequence
                                            </label>
                                            <select
                                                value={activeSeqIdx}
                                                onChange={(e) =>
                                                    onUpdateField(
                                                        actIdx,
                                                        'target_seq_idx',
                                                        e.target.value
                                                    )
                                                }
                                                className="bg-inset text-ink-800 border border-edge-strong rounded-xl px-2.5 py-2 outline-none focus:border-gold text-xs w-full font-mono cursor-pointer"
                                                disabled={isExecutingDirective}
                                            >
                                                {(() => {
                                                    const seqOptions = seqList
                                                        .map((seq, sIdx) =>
                                                            parseActNumber(
                                                                seq.parent_act,
                                                                actForSequence(sIdx + 1, formOf(story))
                                                            ) ===
                                                            parseInt(
                                                                String(act.target_act_idx ?? 0),
                                                                10
                                                            ) +
                                                                1 ? (
                                                                <option key={sIdx} value={sIdx}>
                                                                    Seq {seq.number}:{' '}
                                                                    {(seq.title || '').substring(
                                                                        0,
                                                                        20
                                                                    )}
                                                                </option>
                                                            ) : null
                                                        )
                                                        .filter(Boolean);
                                                    return seqOptions.length > 0 ? (
                                                        seqOptions
                                                    ) : (
                                                        <option value={0}>Seq 1 (Pending)</option>
                                                    );
                                                })()}
                                            </select>
                                        </div>
                                    )}
                                    {meta.targetMode === 'scene' && (
                                        <div className="space-y-1">
                                            <label className="text-xs text-ink-500 font-bold uppercase font-mono">
                                                Scene
                                            </label>
                                            <select
                                                value={activeSceneIdx}
                                                onChange={(e) =>
                                                    onUpdateField(
                                                        actIdx,
                                                        'target_scene_idx',
                                                        e.target.value
                                                    )
                                                }
                                                className="bg-inset text-ink-800 border border-edge-strong rounded-xl px-2.5 py-2 outline-none focus:border-gold text-xs w-full font-mono cursor-pointer"
                                                disabled={isExecutingDirective}
                                            >
                                                {activeSeqScenes.length > 0 ? (
                                                    activeSeqScenes.map((s, sIdx) => (
                                                        <option key={sIdx} value={sIdx}>
                                                            Scene{' '}
                                                            {s.number ||
                                                                `${Number(activeSeqIdx) + 1}.${sIdx + 1}`}
                                                            : {(s.title || '').slice(0, 16)}
                                                        </option>
                                                    ))
                                                ) : (
                                                    <option value={0}>Scene 1 (Pending)</option>
                                                )}
                                            </select>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

            <DirectiveModificationDetails
                act={act}
                actIdx={actIdx}
                story={story}
                allNarrativeModes={allNarrativeModes}
                isExecutingDirective={isExecutingDirective}
                onUpdateField={onUpdateField}
                onUpdateDetail={onUpdateDetail}
                castNames={castNames}
                seqList={seqList}
                activeSeqIdx={activeSeqIdx}
                activeSeqScenes={activeSeqScenes}
                lineEditsList={lineEditsList}
            />
                    </div>
                )}
        </>
    );
}
