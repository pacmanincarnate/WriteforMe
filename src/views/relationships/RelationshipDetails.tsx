/**
 * @module views/relationships/RelationshipDetails
 * Directional dynamics inspector: current feeling, evolution history, and editing.
 */

import { Activity, Heart, History } from '@/components';
import type { RelationshipHistoryEntry, RelationshipRecord, RelationshipsViewProps } from './relationshipsTypes';

type RelationshipDetailsProps = Pick<
    RelationshipsViewProps,
    | 'setStory'
    | 'selectedRel'
    | 'setSelectedRel'
    | 'requestConfirm'
    | 'openFormModal'
    | 'showToast'
    | 'story'
>;

export function RelationshipDetails({
    setStory,
    selectedRel,
    setSelectedRel,
    requestConfirm,
    openFormModal,
    showToast,
    story,
}: RelationshipDetailsProps) {
    const handleEditActiveRelationship = () => {
        if (!selectedRel) return;
        openFormModal({
            title: 'Update Dynamic',
            subtitle: `${selectedRel.from} ➔ ${selectedRel.to}`,
            submitLabel: 'Update Feeling',
            fields: [
                {
                    key: 'feeling',
                    label: 'Current Dynamic / Feeling',
                    defaultValue: selectedRel.current || '',
                    placeholder: 'e.g. Grudging respect, Fragile alliance',
                    type: 'text',
                    required: true
                }
            ],
            onSubmit: (data) => {
                const val = data.feeling ? data.feeling.trim() : '';
                if (!val) return;

                const histEntry: RelationshipHistoryEntry = {
                    chapter: 'Manual Edit',
                    change: `${val} (Edited manually)`
                };
                setStory((prev) => {
                    const prevRels = prev.relationships || {};
                    const prevRel = prevRels[selectedRel.key] || { current: '', history: [] };
                    const newRel: RelationshipRecord = {
                        ...prevRel,
                        current: val,
                        history: [...(prevRel.history || []), histEntry]
                    };
                    return {
                        ...prev,
                        relationships: { ...prevRels, [selectedRel.key]: newRel }
                    };
                });
                const baseRel = (story.relationships || {})[selectedRel.key] || {
                    current: '',
                    history: []
                };
                setSelectedRel((prevSel) =>
                    prevSel
                        ? {
                              ...prevSel,
                              current: val,
                              history: [...(baseRel.history || []), histEntry]
                          }
                        : null
                );
                showToast('Relationship dynamic updated.', 'success');
            }
        });
    };

    return (
                    <div className="bg-surface border border-edge rounded-2xl shadow-sm flex flex-col overflow-hidden">
                        <div className="p-5 border-b border-edge bg-inset">
                            <h3 className="font-bold text-ink-800 flex items-center gap-2 text-xs uppercase tracking-wider font-mono">
                                <Activity size={15} className="text-gold-ink" /> Dynamics Inspector
                            </h3>
                        </div>

                        {!selectedRel ? (
                            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-ink-400 italic space-y-3">
                                <Heart size={24} className="text-ink-300 animate-pulse" />
                                <p className="text-xs max-w-[12.5rem]">
                                    Click any intersection cell in the matrix grid to inspect
                                    directional evolution.
                                </p>
                            </div>
                        ) : (
                            <div className="p-6 space-y-6 flex-1 overflow-y-auto">
                                <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-bold text-gold-ink uppercase font-mono">
                                            Current Feeling
                                        </span>
                                        <button
                                            onClick={handleEditActiveRelationship}
                                            className="text-xs bg-surface hover:bg-lift border border-edge-strong text-ink-700 font-bold px-3 py-1.5 rounded-lg transition-colors shadow-2xs"
                                        >
                                            Edit Active
                                        </button>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold font-serif text-ink-900">
                                            {selectedRel.from}
                                        </span>
                                        <span className="text-xs text-gold-ink font-mono">➔</span>
                                        <span className="text-xs font-bold font-serif text-ink-900">
                                            {selectedRel.to}
                                        </span>
                                    </div>
                                    <div className="text-sm font-serif italic text-ink-800 border-l-2 border-l-gold pl-3 py-1 bg-surface rounded-r border border-edge-strong">
                                        {selectedRel.current || 'No current dynamic defined.'}
                                    </div>
                                    {selectedRel.hidden_tension && (
                                        <div className="text-xs text-ink-600 mt-2">
                                            <span className="font-bold text-ink-400 uppercase font-mono text-xs block mb-0.5">
                                                Hidden Tension
                                            </span>
                                            <span className="italic leading-normal">
                                                {selectedRel.hidden_tension}
                                            </span>
                                        </div>
                                    )}
                                    <div className="flex items-center gap-2 mt-2 pt-2 border-t border-edge-strong">
                                        <span className="font-bold text-ink-400 uppercase font-mono text-xs">
                                            Trust Level:
                                        </span>
                                        <span className="text-xs font-mono font-bold text-blush-600">
                                            {'★'.repeat(
                                                Math.min(10, Math.max(1, selectedRel.trust_level))
                                            )}{' '}
                                            ({selectedRel.trust_level}/10)
                                        </span>
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    <div className="flex items-center justify-between border-b border-edge-strong pb-2">
                                        <h4 className="text-xs font-bold text-ink-500 uppercase tracking-wider flex items-center gap-1.5 font-mono">
                                            <History size={13} className="text-gold-ink" />{' '}
                                            Evolutionary History
                                        </h4>
                                        <button
                                            onClick={() => {
                                                requestConfirm({
                                                    title: 'Clear Milestone Logs?',
                                                    message:
                                                        'Clear all milestone logs for this relationship? The current dynamic value will remain.',
                                                    confirmLabel: 'Clear Logs',
                                                    danger: false,
                                                    onConfirm: () => {
                                                        setStory((prev) => {
                                                            const prevRels =
                                                                prev.relationships || {};
                                                            const prevRel =
                                                                prevRels[selectedRel.key];
                                                            if (!prevRel) return prev;
                                                            return {
                                                                ...prev,
                                                                relationships: {
                                                                    ...prevRels,
                                                                    [selectedRel.key]: {
                                                                        ...prevRel,
                                                                        history: []
                                                                    }
                                                                }
                                                            };
                                                        });
                                                        setSelectedRel((prevSel) =>
                                                            prevSel
                                                                ? { ...prevSel, history: [] }
                                                                : null
                                                        );
                                                    }
                                                });
                                            }}
                                            className="text-xs text-ink-400 hover:text-blush-600 font-bold uppercase transition-colors"
                                        >
                                            Reset Logs
                                        </button>
                                    </div>

                                    {selectedRel.history.length === 0 ? (
                                        <p className="text-xs text-ink-400 italic py-4 text-center">
                                            No historical milestones recorded yet.
                                        </p>
                                    ) : (
                                        <div className="relative border-l border-edge-strong ml-2.5 pl-4 space-y-5 py-2">
                                            {selectedRel.history.map((hist, hIdx) => (
                                                <div key={hIdx} className="relative">
                                                    <span className="absolute -left-[1.34375rem] top-1.5 w-2 h-2 rounded-full bg-surface border-2 border-gold" />
                                                    <div className="space-y-1">
                                                        <div className="text-xs font-mono font-bold text-ink-400 uppercase">
                                                            {hist.chapter}
                                                        </div>
                                                        <div className="text-xs text-ink-700 leading-relaxed font-serif">
                                                            {hist.change}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
    );
}
