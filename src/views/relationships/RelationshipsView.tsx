/**
 * @module views/relationships/RelationshipsView
 * Character Relationships & Dynamics matrix view (grid and mobile-friendly list modes)
 * paired with a Directional Dynamics & Evolutionary History inspector panel.
 */

import { VIEW_LABELS } from '@/config';
import { EditorialSubNav, Heart, Plus, Users, type EditorialSubNavProps } from '@/components';
import { RelationshipDetails } from './RelationshipDetails';
import { RelationshipMatrix } from './RelationshipMatrix';
import type { RelationshipsViewProps } from './relationshipsTypes';

export function RelationshipsView({
    view,
    setView,
    story,
    setStory,
    isInspectorMode,
    selectedSequence,
    selectedScene,
    loadedImages,
    matrixView,
    setMatrixView,
    matrixScroll,
    matrixScrollRef,
    measureMatrixScroll,
    selectedRel,
    setSelectedRel,
    selectMatrixRelationship,
    openFormModal,
    requestConfirm,
    showToast
}: RelationshipsViewProps) {
    const handleEstablishRelationship = () => {
        const castNames = (story.cast || []).map((c) => c.name);
        if (castNames.length < 2) return;
        const defaultFrom = castNames[0];
        const defaultTo = castNames[1];

        openFormModal({
            title: 'Establish Character Dynamic',
            subtitle: 'Define how one character perceives or feels toward another.',
            submitLabel: 'Save Relationship',
            fields: [
                {
                    key: 'from',
                    label: 'From Character',
                    type: 'select',
                    defaultValue: defaultFrom,
                    options: castNames
                },
                {
                    key: 'to',
                    label: 'Toward Character',
                    type: 'select',
                    defaultValue: defaultTo,
                    options: castNames
                },
                {
                    key: 'feeling',
                    label: 'Current Feeling / Dynamic',
                    placeholder:
                        'e.g. Secretly in love, Grudging respect, Paranoid distrust',
                    type: 'text',
                    required: true
                }
            ],
            onSubmit: (data) => {
                const from = data.from;
                const to = data.to;
                const feeling = data.feeling ? data.feeling.trim() : '';
                if (!from || !to || !feeling) return;
                if (from.toLowerCase() === to.toLowerCase()) {
                    showToast('A character cannot have a relationship with themselves.', 'warning');
                    return;
                }

                setStory((prev) => {
                    const newRels = { ...(prev.relationships || {}) };
                    const key = `${from}->${to}`;
                    newRels[key] = {
                        current: feeling,
                        history: [{ chapter: 'Manual', change: `${feeling} (Created manually)` }]
                    };
                    return { ...prev, relationships: newRels };
                });
                showToast(`Established dynamic: ${from} ➔ ${to}`, 'success');
            }
        });
    };

    return (
        <div className="max-w-7xl mx-auto space-y-6 animate-fade-in pb-24">
            <EditorialSubNav
                activeView={view}
                onSelectView={setView}
                story={story as EditorialSubNavProps['story']}
                isInspectorMode={isInspectorMode}
                selectedSequence={selectedSequence}
                selectedScene={selectedScene}
            />
            <div className="bg-surface p-6 sm:p-7 rounded-2xl border border-edge shadow-sm flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div>
                    <h2 className="text-2xl font-bold font-serif text-ink-900 flex items-center gap-2.5 tracking-tight">
                        <Heart className="text-rose-500 fill-rose-500/20" size={22} />{' '}
                        {VIEW_LABELS.relationships}
                    </h2>
                </div>
                {story.cast && story.cast.length >= 2 && (
                    <button
                        onClick={handleEstablishRelationship}
                        className="text-xs bg-btn hover:bg-btn-hover text-btn-ink font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition-all shadow-sm self-start sm:self-auto active:scale-95"
                    >
                        <Plus size={14} /> Establish Relationship
                    </button>
                )}
            </div>

            {!story.cast || story.cast.length < 2 ? (
                <div className="text-center py-16 bg-surface border border-edge rounded-2xl max-w-2xl mx-auto space-y-4 shadow-sm p-8">
                    <div className="w-16 h-16 bg-inset rounded-2xl flex items-center justify-center mx-auto border border-edge-strong text-ink-400">
                        <Users size={32} />
                    </div>
                    <div className="space-y-1">
                        <h3 className="font-bold font-serif text-lg text-ink-900">
                            Roster Requirements
                        </h3>
                        <p className="text-xs text-ink-500 max-w-md mx-auto leading-relaxed">
                            You need at least 2 characters in your story&apos;s cast to establish
                            relationships and build the matrix. Add characters under the &quot;Cast
                            &amp; Roster&quot; tab first.
                        </p>
                    </div>
                    <button
                        onClick={() => setView('cast')}
                        className="text-xs bg-surface hover:bg-lift text-ink-700 font-bold px-4 py-2.5 rounded-xl transition-colors border border-edge-strong shadow-2xs"
                    >
                        Go to Cast Roster
                    </button>
                </div>
            ) : (
                <div className="grid lg:grid-cols-3 gap-6">
                    {/* Matrix Grid Card (Left 2 cols) */}
                    <RelationshipMatrix
                        story={story}
                        loadedImages={loadedImages}
                        matrixView={matrixView}
                        setMatrixView={setMatrixView}
                        matrixScroll={matrixScroll}
                        matrixScrollRef={matrixScrollRef}
                        measureMatrixScroll={measureMatrixScroll}
                        selectMatrixRelationship={selectMatrixRelationship}
                        showToast={showToast}
                    />

                    {/* Details & Evolution Panel (Right Col) */}
                    <RelationshipDetails
                        setStory={setStory}
                        selectedRel={selectedRel}
                        setSelectedRel={setSelectedRel}
                        requestConfirm={requestConfirm}
                        openFormModal={openFormModal}
                        showToast={showToast}
                        story={story}
                    />
                </div>
            )}
        </div>
    );
}
