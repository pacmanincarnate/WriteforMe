/**
 * @module views/writer/ManuscriptBeatsSection
 * Dramatic Beats drawer: collapse toggle, per-beat cards, analysis blocks, and the add-beat row.
 */

import React from 'react';
import { Anchor, ChevronDown, ChevronRight, EditButton, Layers, Loader2, Paintbrush, Plus, Trash2 } from '@/components';
import { formatBeatAnalysisBlock, formatBeatAtmosphere, getBeatPivotText, ManuscriptBeatAnalysis } from './ManuscriptBeatAnalysis';
import type { WriterBeatRecord, WriterManuscriptPaneProps } from './writerTypes';

type ManuscriptBeatsSectionProps = Pick<
    WriterManuscriptPaneProps,
    | 'story'
    | 'writerBeatKey'
    | 'toggleBeats'
    | 'collapsedBeats'
    | 'expandedBeatAnalysis'
    | 'toggleBeatAnalysis'
    | 'isInspectorMode'
    | 'selectedSequence'
    | 'selectedScene'
    | 'loading'
    | 'loadingImages'
    | 'loadedImages'
    | 'handleBeatChange'
    | 'handleDeleteBeat'
    | 'generateBeatImage'
    | 'handleAddBeat'
    | 'setStory'
    | 'deleteBeatImage'
    | 'openEditModal'
>;

export function ManuscriptBeatsSection({
    story,
    writerBeatKey,
    toggleBeats,
    collapsedBeats,
    expandedBeatAnalysis,
    toggleBeatAnalysis,
    isInspectorMode,
    selectedSequence,
    selectedScene,
    loading,
    loadingImages,
    loadedImages,
    handleBeatChange,
    handleDeleteBeat,
    generateBeatImage,
    handleAddBeat,
    setStory,
    deleteBeatImage,
    openEditModal,
}: ManuscriptBeatsSectionProps) {
    const rawBeats = story.beats?.[writerBeatKey];
    const beatsList: WriterBeatRecord[] = Array.isArray(rawBeats)
        ? (rawBeats as WriterBeatRecord[])
        : [];
    const isBeatsCollapsed = Boolean(collapsedBeats[writerBeatKey]);

    return (
        <>
                {beatsList.length > 0 && (
                    <div className="px-4 sm:px-6 pt-4">
                        {isBeatsCollapsed ? (
                            <button
                                onClick={() => toggleBeats(writerBeatKey)}
                                className="w-full flex items-center justify-between gap-3 bg-inset hover:border-gold/50 border border-edge-strong px-4 py-2.5 rounded-xl transition-all group cursor-pointer"
                                title="Expand Beats panel"
                            >
                                <div className="flex items-center gap-2">
                                    <Layers
                                        size={15}
                                        className="text-gold-ink group-hover:scale-110 transition-transform"
                                    />
                                    <span className="text-xs font-bold uppercase tracking-wider font-mono text-ink-800">
                                        Dramatic Beats ({beatsList.length})
                                    </span>
                                </div>
                                <span className="text-xs text-gold-ink bg-gold-tint border border-gold-edge px-2.5 py-0.5 rounded-full font-semibold flex items-center gap-1">
                                    <ChevronRight size={12} /> Show
                                </span>
                            </button>
                        ) : (
                            <div className="bg-inset p-4 rounded-xl border border-edge-strong flex flex-col space-y-3">
                                <div className="flex items-center justify-between pb-2 border-b border-edge-strong">
                                    <div className="flex items-center gap-2">
                                        <Layers size={14} className="text-gold-ink" />
                                        <span className="text-xs font-bold uppercase tracking-wider text-ink-700 font-mono">
                                            Dramatic Beats ({beatsList.length})
                                        </span>
                                    </div>
                                    <button
                                        onClick={() => toggleBeats(writerBeatKey)}
                                        className="text-xs text-ink-500 hover:text-ink-900 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface hover:bg-lift border border-edge-strong transition-colors font-medium cursor-pointer shadow-2xs"
                                        title="Collapse Beats panel"
                                    >
                                        <ChevronDown size={12} /> Collapse
                                    </button>
                                </div>
                                <div className="space-y-3">
                                    {beatsList.map((beat, bi) => {
                                        const bId = `${writerBeatKey}-${bi}`;
                                        const pivotText = getBeatPivotText(beat);
                                        const charIntentFormatted = formatBeatAnalysisBlock(beat.character_intent);
                                        const atmosphereFormatted = formatBeatAtmosphere(beat.atmosphere_and_feel);
                                        const epistemicFormatted = formatBeatAnalysisBlock(beat.epistemic_boundaries);
                                        const authorialFormatted = formatBeatAnalysisBlock(beat.authorial_intent);
                                        const hasAnalysisDetails = Boolean(
                                            charIntentFormatted ||
                                                atmosphereFormatted ||
                                                epistemicFormatted ||
                                                authorialFormatted
                                        );
                                        const isAnalysisExpanded = Boolean(expandedBeatAnalysis[bId]);

                                        return (
                                            <React.Fragment key={bi}>
                                                <div className="p-4 rounded-2xl border bg-surface border-edge transition-all shadow-sm space-y-2.5">
                                                    <div className="flex justify-between items-center mb-1">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="text-xs font-bold font-mono text-gold-ink">
                                                                BEAT {bi + 1}
                                                            </span>
                                                            {beat.beat_type && (
                                                                <span className="text-xs font-bold uppercase px-2.5 py-0.5 rounded-full bg-mist-100 border border-edge-strong text-ink-700 font-mono">
                                                                    {beat.beat_type}
                                                                </span>
                                                            )}
                                                            {beat.tactic && (
                                                                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-iris-tint border border-iris-edge text-iris-700 font-mono">
                                                                    <span className="font-bold">Tactic:</span>{' '}
                                                                    {beat.tactic}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center gap-1.5">
                                                            <button
                                                                onClick={() =>
                                                                    generateBeatImage(
                                                                        selectedSequence,
                                                                        selectedScene,
                                                                        bi
                                                                    )
                                                                }
                                                                disabled={Boolean(loadingImages[bId] || loading)}
                                                                className="w-6 h-6 rounded-lg bg-mist-50 hover:bg-wash text-ink-500 hover:text-ink-900 border border-edge-strong flex items-center justify-center transition-colors shadow-2xs disabled:opacity-50 cursor-pointer"
                                                                title={
                                                                    loadedImages[bId]
                                                                        ? 'Regenerate Beat Image'
                                                                        : 'Generate Beat Image'
                                                                }
                                                            >
                                                                {loadingImages[bId] ? (
                                                                    <Loader2
                                                                        size={12}
                                                                        className="animate-spin text-gold-ink"
                                                                    />
                                                                ) : (
                                                                    <Paintbrush size={12} />
                                                                )}
                                                            </button>
                                                            <button
                                                                onClick={() =>
                                                                    handleDeleteBeat(
                                                                        selectedSequence,
                                                                        selectedScene,
                                                                        bi
                                                                    )
                                                                }
                                                                className="w-6 h-6 rounded-lg bg-mist-50 hover:bg-blush-tint text-ink-400 hover:text-blush-600 border border-edge-strong flex items-center justify-center transition-colors p-0.5 cursor-pointer"
                                                                title="Delete Beat"
                                                            >
                                                                <Trash2 size={12} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                    {(beat.initiator || beat.reactor || beat.participants) && (
                                                        <div className="flex items-center gap-1.5 flex-wrap text-xs">
                                                            {beat.initiator && (
                                                                <span className="bg-sage-tint border border-sage-edge text-sage-800 px-2 py-0.5 rounded-full font-medium font-mono flex items-center gap-1">
                                                                    <span className="text-ink-500 font-bold uppercase text-xs">
                                                                        Init:
                                                                    </span>{' '}
                                                                    {beat.initiator}
                                                                </span>
                                                            )}
                                                            {beat.reactor && beat.reactor !== '—' && (
                                                                <span className="bg-ember-tint border border-ember-edge text-ember-800 px-2 py-0.5 rounded-full font-medium font-mono flex items-center gap-1">
                                                                    <span className="text-ink-500 font-bold uppercase text-xs">
                                                                        React:
                                                                    </span>{' '}
                                                                    {beat.reactor}
                                                                </span>
                                                            )}
                                                            {beat.reactor === '—' && (
                                                                <span className="bg-mist-100 border border-edge-strong text-ink-600 px-2 py-0.5 rounded-full font-medium font-mono italic">
                                                                    Solo Beat
                                                                </span>
                                                            )}
                                                            {beat.participants && beat.participants !== 'None' && (
                                                                <span className="bg-wash border border-edge text-ink-700 px-2 py-0.5 rounded-full font-medium font-mono flex items-center gap-1">
                                                                    <span className="text-ink-500 font-bold text-xs">
                                                                        +
                                                                    </span>{' '}
                                                                    {beat.participants}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                    <div>
                                                        <span className="text-xs font-bold text-sage-800 uppercase block mb-1.5 font-mono">
                                                            Stimulus Action (Motivation):
                                                        </span>
                                                        <textarea
                                                            className="w-full bg-inset text-ink-800 text-sm font-medium p-3 rounded-xl border border-edge-strong hover:border-edge-300 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none resize-y transition-colors min-h-[3.75rem] leading-relaxed shadow-2xs"
                                                            value={
                                                                beat.action !== undefined && beat.action !== null
                                                                    ? beat.action
                                                                    : beat.char_A_action ||
                                                                      (!beat.reaction
                                                                          ? beat.description ||
                                                                            beat.action_description ||
                                                                            ''
                                                                          : '')
                                                            }
                                                            onChange={(e) =>
                                                                handleBeatChange(
                                                                    selectedSequence,
                                                                    selectedScene,
                                                                    bi,
                                                                    'action',
                                                                    e.target.value
                                                                )
                                                            }
                                                            rows={2}
                                                            placeholder="Describe the stimulus action or dialogue..."
                                                        />
                                                    </div>
                                                    {beat.reactor !== '—' ||
                                                    (typeof beat.reaction === 'string' && beat.reaction !== '—') ? (
                                                        <div>
                                                            <span className="text-xs font-bold text-ember-800 uppercase block mb-1.5 font-mono">
                                                                {isInspectorMode
                                                                    ? 'Reaction (Swain MRU):'
                                                                    : 'Emotional Reaction:'}
                                                            </span>
                                                            <textarea
                                                                className="w-full bg-inset text-ink-800 text-sm font-medium p-3 rounded-xl border border-edge-strong hover:border-edge-300 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none resize-y transition-colors min-h-[3.75rem] leading-relaxed shadow-2xs"
                                                                value={
                                                                    beat.reaction && beat.reaction !== '—'
                                                                        ? beat.reaction
                                                                        : beat.char_B_reaction &&
                                                                            beat.char_B_reaction !== '—'
                                                                          ? beat.char_B_reaction
                                                                          : ''
                                                                }
                                                                onChange={(e) =>
                                                                    handleBeatChange(
                                                                        selectedSequence,
                                                                        selectedScene,
                                                                        bi,
                                                                        'reaction',
                                                                        e.target.value
                                                                    )
                                                                }
                                                                rows={2}
                                                                placeholder="Describe visceral reaction (Feeling -> Action -> Speech)..."
                                                            />
                                                        </div>
                                                    ) : (
                                                        <div className="pt-0.5">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    handleBeatChange(
                                                                        selectedSequence,
                                                                        selectedScene,
                                                                        bi,
                                                                        'reaction',
                                                                        ''
                                                                    )
                                                                }
                                                                className="text-xs text-ink-500 hover:text-ember-700 font-mono flex items-center gap-1 transition-colors cursor-pointer"
                                                            >
                                                                {isInspectorMode
                                                                    ? '+ Add Reaction (MRU)'
                                                                    : '+ Add Emotional Reaction'}
                                                            </button>
                                                        </div>
                                                    )}
                                                    {beat.anchor && beat.anchor !== '—' && (
                                                        <div className="bg-gold-tint/60 p-3 rounded-xl border border-gold-edge text-xs space-y-1">
                                                            <span className="text-xs font-bold text-gold-ink uppercase font-mono flex items-center gap-1">
                                                                <Anchor size={12} className="text-gold-ink" /> Plot
                                                                Anchor:
                                                            </span>
                                                            <p className="text-sm text-ink-900 font-medium leading-relaxed">
                                                                {beat.anchor}
                                                            </p>
                                                        </div>
                                                    )}
                                                    {(pivotText || beat.power_shift) && (
                                                        <div className="bg-ember-tint p-3 rounded-xl border border-ember-edge text-xs text-ink-800 space-y-2">
                                                            {pivotText && (
                                                                <div>
                                                                    <span className="text-xs font-bold text-ember-900 uppercase font-mono block mb-1">
                                                                        Dramatic Pivot:
                                                                    </span>
                                                                    <p className="text-sm text-ember-950 font-medium leading-relaxed">
                                                                        {pivotText}
                                                                    </p>
                                                                </div>
                                                            )}
                                                            {beat.power_shift && (
                                                                <div className="pt-1.5 border-t border-ember-edge flex items-center gap-2 text-xs text-ember-800 font-mono">
                                                                    <span className="font-bold uppercase">
                                                                        Power Shift:
                                                                    </span>
                                                                    <span className="font-sans font-medium text-ink-800">
                                                                        {beat.power_shift}
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                    {hasAnalysisDetails && (
                                                        <ManuscriptBeatAnalysis
                                                            beat={beat}
                                                            bId={bId}
                                                            charIntentFormatted={charIntentFormatted}
                                                            atmosphereFormatted={atmosphereFormatted}
                                                            epistemicFormatted={epistemicFormatted}
                                                            authorialFormatted={authorialFormatted}
                                                            isAnalysisExpanded={isAnalysisExpanded}
                                                            toggleBeatAnalysis={toggleBeatAnalysis}
                                                            isInspectorMode={isInspectorMode}
                                                        />
                                                    )}
                                                    {beat.emotional_shift && (
                                                        <div className="text-xs text-ink-600 uppercase font-mono font-bold italic flex items-center gap-2 pt-1">
                                                            <span>{beat.emotional_shift}</span>
                                                            <EditButton
                                                                title={`Beat ${bi + 1} Subtext`}
                                                                value={beat.emotional_shift}
                                                                onSave={() =>
                                                                    openEditModal(
                                                                        `Beat ${bi + 1} Subtext`,
                                                                        beat.emotional_shift || '',
                                                                        (val) => {
                                                                            setStory((prev) => {
                                                                                const existingBeats = prev.beats?.[
                                                                                    writerBeatKey
                                                                                ];
                                                                                const newBeats = [
                                                                                    ...(Array.isArray(existingBeats)
                                                                                        ? existingBeats
                                                                                        : [])
                                                                                ];
                                                                                newBeats[bi] = {
                                                                                    ...newBeats[bi],
                                                                                    emotional_shift: val
                                                                                };
                                                                                return {
                                                                                    ...prev,
                                                                                    beats: {
                                                                                        ...(prev.beats || {}),
                                                                                        [writerBeatKey]: newBeats
                                                                                    }
                                                                                };
                                                                            });
                                                                        }
                                                                    )
                                                                }
                                                            />
                                                        </div>
                                                    )}
                                                    {loadedImages[bId] && (
                                                        <div className="mt-2 pt-2 border-t border-edge-soft">
                                                            <div className="relative group rounded-xl overflow-hidden border border-edge-strong w-full aspect-video shadow-2xs">
                                                                <img
                                                                    src={loadedImages[bId]}
                                                                    className="w-full h-full object-cover"
                                                                    alt={`Beat ${bi + 1}`}
                                                                />
                                                                <div className="absolute inset-0 bg-stone-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                                                    <button
                                                                        onClick={() =>
                                                                            generateBeatImage(
                                                                                selectedSequence,
                                                                                selectedScene,
                                                                                bi
                                                                            )
                                                                        }
                                                                        disabled={Boolean(loadingImages[bId] || loading)}
                                                                        className="bg-surface hover:bg-wash text-ink-900 p-2 rounded-full text-xs font-bold transition-colors shadow cursor-pointer"
                                                                        title="Regenerate Image"
                                                                    >
                                                                        <Paintbrush size={13} />
                                                                    </button>
                                                                    <button
                                                                        onClick={() =>
                                                                            deleteBeatImage(
                                                                                selectedSequence,
                                                                                selectedScene,
                                                                                bi
                                                                            )
                                                                        }
                                                                        className="bg-rose-600 hover:bg-rose-500 text-white p-2 rounded-full text-xs font-bold transition-colors shadow cursor-pointer"
                                                                        title="Delete Image"
                                                                    >
                                                                        <Trash2 size={13} />
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex items-center justify-center py-1">
                                                    <div className="flex-1 border-t border-edge-strong"></div>
                                                    <button
                                                        onClick={() =>
                                                            handleAddBeat(selectedSequence, selectedScene, bi)
                                                        }
                                                        className="mx-2 p-1 rounded-full border border-dashed border-edge-300 text-ink-400 hover:text-ink-900 hover:border-stone-400 transition-colors"
                                                        title="Insert beat here"
                                                    >
                                                        <Plus size={12} />
                                                    </button>
                                                    <div className="flex-1 border-t border-edge-strong"></div>
                                                </div>
                                            </React.Fragment>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                )}
        </>
    );
}
