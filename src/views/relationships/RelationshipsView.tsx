/**
 * @module views/relationships/RelationshipsView
 * How each character sees the others: a grid or a list to choose a pair from, and that pair's
 * feeling, tension, trust and history beside it.
 */

import { VIEW_LABELS } from '@/config';
import {
    pairToShow,
    relationshipKey,
    trustOutOfTen,
    withRelationshipEdit,
    withoutHistory,
    type RelationshipPair
} from '@/domain/story';
import { EditorialSubNav, Share2, Users, type EditorialSubNavProps } from '@/components';
import { RelationshipDetails } from './RelationshipDetails';
import { RelationshipMatrix } from './RelationshipMatrix';
import type { RelationshipsViewProps } from './relationshipsTypes';

const TRUST_OPTIONS = [
    { value: '', label: 'Not set' },
    ...Array.from({ length: 10 }, (_, index) => ({
        value: String(index + 1),
        label: `${index + 1} out of 10`
    }))
];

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
    selectedPair,
    setSelectedPair,
    openFormModal,
    requestConfirm,
    showToast
}: RelationshipsViewProps) {
    const cast = story.cast || [];
    const relationships = story.relationships || {};
    const shown = pairToShow(cast, relationships, selectedPair);

    const editPair = (pair: RelationshipPair) => {
        const relationship = relationships[relationshipKey(pair)];
        openFormModal({
            title: `How ${pair.from} sees ${pair.to}`,
            fields: [
                {
                    key: 'feeling',
                    label: 'Feeling',
                    defaultValue: relationship?.current || '',
                    placeholder: 'e.g. Grudging respect',
                    type: 'text',
                    required: true
                },
                {
                    key: 'tension',
                    label: 'Unspoken',
                    defaultValue: relationship?.hidden_tension || '',
                    placeholder: 'e.g. He knows who sold the boat',
                    type: 'textarea',
                    rows: 2
                },
                {
                    key: 'trust',
                    label: 'Trust',
                    defaultValue: String(trustOutOfTen(relationship) ?? ''),
                    type: 'select',
                    options: TRUST_OPTIONS
                }
            ],
            onSubmit: ({ feeling = '', tension = '', trust = '' }) => {
                if (!feeling.trim()) return;
                const edit = {
                    feeling: feeling.trim(),
                    tension: tension.trim(),
                    trust: Number(trust) || null
                };
                setStory((prev) => ({
                    ...prev,
                    relationships: withRelationshipEdit(prev.relationships, pair, edit)
                }));
                setSelectedPair(pair);
            }
        });
    };

    const pick = (pair: RelationshipPair) =>
        relationships[relationshipKey(pair)]?.current ? setSelectedPair(pair) : editPair(pair);

    const clearHistory = (pair: RelationshipPair) =>
        requestConfirm({
            title: 'Clear the history?',
            message: `The steps that led ${pair.from} to feel this way about ${pair.to} are removed. The feeling itself stays.`,
            confirmLabel: 'Clear history',
            danger: true,
            onConfirm: () =>
                setStory((prev) => ({ ...prev, relationships: withoutHistory(prev.relationships, pair) }))
        });

    const detailsOf = (pair: RelationshipPair, inRow: boolean) => (
        <RelationshipDetails
            pair={pair}
            relationship={relationships[relationshipKey(pair)] || {}}
            onEdit={() => editPair(pair)}
            onClearHistory={() => clearHistory(pair)}
            inRow={inRow}
        />
    );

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
            <div className="bg-surface p-6 sm:p-7 rounded-2xl border border-edge shadow-sm">
                <h2 className="text-2xl font-bold font-serif text-ink-900 flex items-center gap-2.5 tracking-tight">
                    <Share2 className="text-gold-ink" size={22} /> {VIEW_LABELS.relationships}
                </h2>
            </div>

            {cast.length < 2 ? (
                <div className="text-center py-16 bg-surface border border-edge rounded-2xl max-w-2xl mx-auto space-y-4 shadow-sm p-8">
                    <Users size={32} className="mx-auto text-ink-400" />
                    <h3 className="font-bold font-serif text-lg text-ink-900">
                        A relationship takes two characters
                    </h3>
                    <button
                        type="button"
                        onClick={() => setView('cast')}
                        className="text-xs bg-btn hover:bg-btn-hover text-btn-ink font-semibold px-4 py-2.5 min-h-11 md:min-h-0 rounded-xl transition-colors"
                    >
                        Open {VIEW_LABELS.cast}
                    </button>
                </div>
            ) : (
                <div className="grid lg:grid-cols-3 gap-6 items-start">
                    <RelationshipMatrix
                        story={story}
                        cast={cast}
                        relationships={relationships}
                        portraits={loadedImages.portraits}
                        shown={shown}
                        onPick={pick}
                        detailsOf={detailsOf}
                        matrixView={matrixView}
                        setMatrixView={setMatrixView}
                        matrixScroll={matrixScroll}
                        matrixScrollRef={matrixScrollRef}
                        measureMatrixScroll={measureMatrixScroll}
                        showToast={showToast}
                    />
                    {shown && (
                        <div
                            className={`min-w-0 bg-surface border border-edge rounded-2xl shadow-sm lg:sticky lg:top-24 lg:max-h-[75vh] lg:overflow-y-auto custom-scrollbar ${
                                // The list opens the card under its row where there is no room beside it.
                                matrixView === 'grid' ? '' : 'max-lg:hidden'
                            }`}
                        >
                            {detailsOf(shown, false)}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
