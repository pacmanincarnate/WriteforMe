/**
 * @module views/dashboard/DashboardContinuityLedger
 * Continuity Ledger (canonical facts) card with legacy-valence cleanup and the
 * Pronunciation list card.
 */

import {
    FoldedSection,
    Edit3,
    Plus,
    Sparkles,
    Trash2
} from '@/components';
import { isLegacyValenceEntry } from '@/domain/story';
import { pronunciationSummary } from '@/domain/audio';
import { PronunciationList } from './PronunciationList';
import type { DashboardViewProps } from './dashboardTypes';

type DashboardContinuityLedgerProps = Pick<
    DashboardViewProps,
    | 'story'
    | 'setStory'
    | 'openEditModal'
    | 'openFormModal'
    | 'requestConfirm'
    | 'showToast'
>;

export function DashboardContinuityLedger({
    story,
    setStory,
    openEditModal,
    openFormModal,
    requestConfirm,
    showToast
}: DashboardContinuityLedgerProps) {
    return (
        <>
                    {/* Continuity Ledger (Canonical Facts) Card */}
                    <FoldedSection
                        title="Established facts"
                        summary={`${story.continuity_ledger?.length || 0} facts`}
                    >
                        <div className="flex flex-col sm:flex-row justify-end sm:items-center gap-3">
                            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                                {story.continuity_ledger &&
                                    story.continuity_ledger.some((entry) =>
                                        isLegacyValenceEntry(entry)
                                    ) && (
                                        <button
                                            onClick={() => {
                                                setStory((prev) => ({
                                                    ...prev,
                                                    continuity_ledger: (
                                                        prev.continuity_ledger || []
                                                    ).filter((e) => e && !isLegacyValenceEntry(e))
                                                }));
                                                showToast(
                                                    'Pruned redundant valence shift entries from ledger.',
                                                    'info'
                                                );
                                            }}
                                            className="text-xs bg-ember-tint hover:bg-ember-tint-strong text-ember-800 border border-ember-edge font-bold px-3 py-2 rounded-xl flex items-center gap-1 transition-all shadow-2xs"
                                            title="Remove redundant emotional arc / valence shift items"
                                        >
                                            <Sparkles size={13} /> Clean Redundancies
                                        </button>
                                    )}
                                {story.continuity_ledger && story.continuity_ledger.length > 0 && (
                                    <button
                                        onClick={() => {
                                            requestConfirm({
                                                title: 'Clear Continuity Ledger?',
                                                message:
                                                    "Are you sure you want to clear all facts from this story's continuity ledger? This action cannot be undone.",
                                                confirmLabel: 'Clear Ledger',
                                                danger: true,
                                                onConfirm: () => {
                                                    setStory((prev) => ({
                                                        ...prev,
                                                        continuity_ledger: []
                                                    }));
                                                    showToast(
                                                        'Continuity ledger cleared for this story.',
                                                        'info'
                                                    );
                                                }
                                            });
                                        }}
                                        className="text-xs bg-blush-tint hover:bg-blush-tint-strong text-blush-700 border border-blush-edge font-bold px-3 py-2 rounded-xl flex items-center gap-1 transition-all shadow-2xs"
                                        title="Clear all facts for this story"
                                    >
                                        <Trash2 size={13} /> Clear All
                                    </button>
                                )}
                                <button
                                    onClick={() => {
                                        openFormModal({
                                            title: 'Record Continuity Fact',
                                            subtitle:
                                                'Add a concrete fact, object, agreement, or trait to maintain story continuity.',
                                            submitLabel: 'Add Fact',
                                            fields: [
                                                {
                                                    key: 'key',
                                                    label: 'Fact Key',
                                                    placeholder:
                                                        'e.g. Silas Hair Color, Vault Key Location, 48-Hour Truce',
                                                    type: 'text',
                                                    required: true
                                                },
                                                {
                                                    key: 'category',
                                                    label: 'Category',
                                                    type: 'select',
                                                    defaultValue: 'Appearance',
                                                    options: [
                                                        'Appearance',
                                                        'Object',
                                                        'Place',
                                                        'Opinion',
                                                        'Agreement',
                                                        'Lore',
                                                        'Setting',
                                                        'Character',
                                                        'Other'
                                                    ]
                                                },
                                                {
                                                    key: 'value',
                                                    label: 'Fact Detail',
                                                    placeholder:
                                                        'e.g. Silas has silver-streaked black hair and a scarred right eyebrow.',
                                                    type: 'textarea',
                                                    rows: 3,
                                                    required: true
                                                }
                                            ],
                                            onSubmit: (data) => {
                                                if (
                                                    !data.key ||
                                                    !data.key.trim() ||
                                                    !data.value ||
                                                    !data.value.trim()
                                                )
                                                    return;
                                                const key = data.key.trim();
                                                const value = data.value.trim();
                                                const category = data.category || 'Appearance';

                                                setStory((prev) => ({
                                                    ...prev,
                                                    continuity_ledger: [
                                                        ...(prev?.continuity_ledger || []),
                                                        {
                                                            key,
                                                            value,
                                                            category,
                                                            source_scene: 'Manual Input',
                                                            status: 'active',
                                                            created_at: Date.now()
                                                        }
                                                    ]
                                                }));
                                                showToast(`Added hard fact "${key}"`, 'success');
                                            }
                                        });
                                    }}
                                    className="text-xs bg-btn hover:bg-btn-hover text-btn-ink font-bold px-3.5 py-2 rounded-xl flex items-center gap-1 transition-all shadow-sm"
                                >
                                    <Plus size={14} /> Add Fact
                                </button>
                            </div>
                        </div>

                        {!story.continuity_ledger || story.continuity_ledger.length === 0 ? (
                            <div className="text-center py-8 text-ink-400 text-xs italic border border-dashed border-edge-strong rounded-xl bg-mist-50">
                                No continuity facts recorded yet. Facts introduced in scenes (hair
                                color, objects, places, opinions, agreements) will automatically
                                appear here.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {story.continuity_ledger.map((fact, idx) => {
                                    const cat = (fact.category || 'Fact').toLowerCase();
                                    let badgeClass = 'bg-mist-200/80 text-ink-700 border-edge-300';
                                    if (cat === 'appearance')
                                        badgeClass =
                                            'bg-plum-tint-strong text-plum-800 border-plum-edge';
                                    else if (cat === 'object')
                                        badgeClass =
                                            'bg-ember-tint-strong text-ember-800 border-ember-edge';
                                    else if (cat === 'place')
                                        badgeClass =
                                            'bg-sage-tint-strong text-sage-800 border-sage-edge';
                                    else if (cat === 'opinion')
                                        badgeClass = 'bg-blue-100 text-blue-800 border-azure-edge';
                                    else if (cat === 'agreement')
                                        badgeClass =
                                            'bg-iris-tint-strong text-iris-800 border-iris-edge';
                                    else if (cat === 'lore')
                                        badgeClass =
                                            'bg-lagoon-tint-strong text-lagoon-800 border-lagoon-edge';
                                    else if (cat === 'relationship')
                                        badgeClass =
                                            'bg-blush-tint-strong text-blush-800 border-blush-edge';

                                    return (
                                        <div
                                            key={idx}
                                            className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2 group hover:border-gold-edge transition-all"
                                        >
                                            <div className="flex justify-between items-start pb-2 border-b border-edge-strong">
                                                <div className="flex items-center gap-2.5 flex-wrap">
                                                    <span
                                                        className={`text-xs font-bold uppercase px-2 py-0.5 rounded-md font-mono border ${badgeClass}`}
                                                    >
                                                        {fact.category || 'Fact'}
                                                    </span>
                                                    <h4 className="font-bold text-xs text-ink-900 font-serif">
                                                        {fact.key}
                                                    </h4>
                                                    {fact.source_scene && (
                                                        <span className="text-xs font-mono text-ink-400">
                                                            ({fact.source_scene})
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 flex gap-1 transition-opacity">
                                                    <button
                                                        onClick={() => {
                                                            openEditModal(
                                                                `Ledger Fact: ${fact.key}`,
                                                                fact.value,
                                                                (newVal) => {
                                                                    setStory((prev) => {
                                                                        const newLedger = [
                                                                            ...(prev.continuity_ledger ||
                                                                                [])
                                                                        ];
                                                                        newLedger[idx] = {
                                                                            ...newLedger[idx],
                                                                            value: newVal
                                                                        };
                                                                        return {
                                                                            ...prev,
                                                                            continuity_ledger:
                                                                                newLedger
                                                                        };
                                                                    });
                                                                }
                                                            );
                                                        }}
                                                        className="p-1 hover:bg-mist-200 rounded text-ink-500 hover:text-ink-900 transition-colors"
                                                        title="Edit Value"
                                                    >
                                                        <Edit3 size={12} />
                                                    </button>
                                                    <button
                                                        onClick={() => {
                                                            requestConfirm({
                                                                title: `Delete canonical fact "${fact.key}"?`,
                                                                message:
                                                                    'This will remove the fact from your continuity ledger and story memory.',
                                                                confirmLabel: 'Delete Fact',
                                                                danger: true,
                                                                onConfirm: () => {
                                                                    setStory((prev) => {
                                                                        const newLedger = (
                                                                            prev.continuity_ledger ||
                                                                            []
                                                                        ).filter(
                                                                            (_, i) => i !== idx
                                                                        );
                                                                        return {
                                                                            ...prev,
                                                                            continuity_ledger:
                                                                                newLedger
                                                                        };
                                                                    });
                                                                }
                                                            });
                                                        }}
                                                        className="p-1 hover:bg-mist-200 rounded text-ink-500 hover:text-blush-600 transition-colors"
                                                        title="Delete Fact"
                                                    >
                                                        <Trash2 size={12} />
                                                    </button>
                                                </div>
                                            </div>
                                            <p className="text-xs text-ink-700 leading-relaxed font-serif whitespace-pre-wrap">
                                                {fact.value}
                                            </p>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </FoldedSection>

                    <FoldedSection title="Pronunciation" summary={pronunciationSummary(story.pronunciations)}>
                        <PronunciationList
                            list={story.pronunciations}
                            onChange={(pronunciations) => setStory((prev) => ({ ...prev, pronunciations }))}
                        />
                    </FoldedSection>
        </>
    );
}
