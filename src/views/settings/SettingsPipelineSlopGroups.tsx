/**
 * @module views/settings/SettingsPipelineSlopGroups
 * Grouped slop category accordions with per-item severity pills.
 */

import { ChevronDown, ChevronRight, ChoiceBar, Plus, X } from '@/components';
import { SLOP_SEVERITY_CHOICES } from '@/domain/checks/checkMode';
import { buildEffectiveSlopData } from '@/domain/slop';
import type { SlopSeverity } from '@/types';
import type { SettingsPipelineTabProps } from './settingsTypes';

interface SlopManagerEntry {
    id: string;
    title: string;
    severity: SlopSeverity;
    match: string;
    note?: string;
    isRuleOnly?: boolean;
    items: string[];
}

type SettingsPipelineSlopGroupsProps = Pick<
    SettingsPipelineTabProps,
    | 'expandedSlopGroups'
    | 'setExpandedSlopGroups'
    | 'expandedSlopCategories'
    | 'setExpandedSlopCategories'
    | 'newBannedPhraseInput'
    | 'setNewBannedPhraseInput'
    | 'newCategoryItemInputs'
    | 'setNewCategoryItemInputs'
    | 'handleAddBannedPhrase'
    | 'handleAddSlopCategoryItem'
    | 'handleRemoveSlopCategoryItem'
    | 'bannedPhrases'
    | 'slopConfig'
    | 'slopSearchQuery'
    | 'handleSetSlopCategorySeverity'
> & {
    setEmDashMode: (mode: 'off' | 'density' | 'strict') => void;
};

export function SettingsPipelineSlopGroups({
    expandedSlopGroups,
    setExpandedSlopGroups,
    expandedSlopCategories,
    setExpandedSlopCategories,
    newBannedPhraseInput,
    setNewBannedPhraseInput,
    newCategoryItemInputs,
    setNewCategoryItemInputs,
    handleAddBannedPhrase,
    handleAddSlopCategoryItem,
    handleRemoveSlopCategoryItem,
    bannedPhrases,
    slopConfig,
    slopSearchQuery,
    handleSetSlopCategorySeverity,
    setEmDashMode,
}: SettingsPipelineSlopGroupsProps) {
    const effSlop = buildEffectiveSlopData(slopConfig, bannedPhrases);
    const qLow = slopSearchQuery.trim().toLowerCase();

    const groupMeta = [
        {
            id: 'prose_style',
            label: 'Prose & Style Cliches',
            desc: 'Overused slop words, cliché phrases, purple metaphors, and clinical tropes.'
        },
        {
            id: 'names_places',
            label: 'Names & Places',
            desc: 'Stock AI names, surnames, fantasy/sci-fi towns, and overdrawn 1-per-story budgets.'
        },
        {
            id: 'patterns_rhythm',
            label: 'Patterns & Rhythm Rules',
            desc: 'Rhetorical crutches (not X but Y, triads), em-dash density, echo chambers, punctuation, and dialogue.'
        },
        {
            id: 'custom',
            label: 'Custom User Phrases',
            desc: 'Your custom words & phrases filtered across generation, review, and editorial telemetry.'
        }
    ];

    const handleSeverityPill = (id: string, sev: SlopSeverity) => {
        if (id === 'em_dash') {
            setEmDashMode(sev === 'off' ? 'off' : sev === 'hard' ? 'strict' : 'density');
            return;
        }
        handleSetSlopCategorySeverity(id, sev);
    };

    return (
                <div className="space-y-3">
                    {groupMeta.map((grp) => {
                        const entries: SlopManagerEntry[] =
                            grp.id === 'patterns_rhythm'
                                ? [
                                      ...effSlop.patterns.map((p) => ({
                                          id: p.id,
                                          title: p.title,
                                          severity: p.severity,
                                          note: p.note,
                                          isRuleOnly: true,
                                          items: [],
                                          match: 'pattern'
                                      })),
                                      ...effSlop.density.map((d) => ({
                                          id: d.id,
                                          title: d.title,
                                          severity: d.severity,
                                          isRuleOnly: true,
                                          items: [],
                                          match: 'density'
                                      }))
                                  ]
                                : effSlop.categories
                                      .filter((c) => c.group === grp.id)
                                      .map((c) => ({
                                          id: c.id,
                                          title: c.title,
                                          severity: c.severity || 'flag',
                                          match: c.match || 'phrase',
                                          note: c.note,
                                          items: c.items || []
                                      }));

                        const filteredEntries = qLow
                            ? entries.filter(
                                  (en) =>
                                      en.title.toLowerCase().includes(qLow) ||
                                      en.id.toLowerCase().includes(qLow) ||
                                      en.items.some((it) => it.toLowerCase().includes(qLow))
                              )
                            : entries;
                        if (filteredEntries.length === 0 && qLow) return null;
                        const isGrpOpen = qLow ? true : Boolean(expandedSlopGroups[grp.id]);

                        return (
                            <div key={grp.id} className="rounded-xl border border-edge-strong bg-wash overflow-hidden">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setExpandedSlopGroups((prev) => ({ ...prev, [grp.id]: !isGrpOpen }))
                                    }
                                    className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-inset transition-colors cursor-pointer"
                                >
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            {isGrpOpen ? (
                                                <ChevronDown size={15} className="text-ink-500 shrink-0" />
                                            ) : (
                                                <ChevronRight size={15} className="text-ink-500 shrink-0" />
                                            )}
                                            <span className="text-xs font-bold text-ink-900">{grp.label}</span>
                                            <span className="text-[0.625rem] font-mono text-ink-500 bg-surface px-1.5 py-0.5 rounded border border-edge">
                                                {filteredEntries.length}
                                            </span>
                                        </div>
                                        <p className="text-[0.6875rem] text-ink-500 mt-0.5 pl-5 truncate">{grp.desc}</p>
                                    </div>
                                </button>

                                {isGrpOpen && (
                                    <div className="border-t border-edge divide-y divide-edge bg-surface">
                                        {filteredEntries.map((entry) => {
                                            const isCatOpen = qLow ? true : Boolean(expandedSlopCategories[entry.id]);
                                            const matchingItems = qLow
                                                ? entry.items.filter(
                                                      (it) =>
                                                          it.toLowerCase().includes(qLow) ||
                                                          entry.title.toLowerCase().includes(qLow)
                                                  )
                                                : entry.items;

                                            return (
                                                <div key={entry.id} className="p-3 space-y-2">
                                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                        <div className="flex items-start gap-2 min-w-0">
                                                            {!entry.isRuleOnly && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setExpandedSlopCategories((prev) => ({
                                                                            ...prev,
                                                                            [entry.id]: !isCatOpen
                                                                        }))
                                                                    }
                                                                    className="mt-0.5 text-ink-400 hover:text-ink-900 cursor-pointer shrink-0"
                                                                    title={isCatOpen ? 'Collapse items' : 'Expand items'}
                                                                >
                                                                    {isCatOpen ? (
                                                                        <ChevronDown size={14} />
                                                                    ) : (
                                                                        <ChevronRight size={14} />
                                                                    )}
                                                                </button>
                                                            )}
                                                            <div className="min-w-0">
                                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            !entry.isRuleOnly &&
                                                                            setExpandedSlopCategories((prev) => ({
                                                                                ...prev,
                                                                                [entry.id]: !isCatOpen
                                                                            }))
                                                                        }
                                                                        className={`text-xs font-bold text-ink-800 text-left ${
                                                                            !entry.isRuleOnly
                                                                                ? 'hover:text-gold-ink cursor-pointer'
                                                                                : ''
                                                                        }`}
                                                                    >
                                                                        {entry.title}
                                                                    </button>
                                                                    <span className="text-[0.625rem] font-mono text-ink-400 px-1.5 py-0.2 rounded bg-inset border border-edge">
                                                                        {entry.isRuleOnly
                                                                            ? entry.match
                                                                            : `${entry.items.length} · ${entry.match}`}
                                                                    </span>
                                                                </div>
                                                                {entry.note && (
                                                                    <p className="text-[0.6875rem] text-ink-500 mt-0.5">
                                                                        {entry.note}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="shrink-0 self-start sm:self-center">
                                                            <ChoiceBar
                                                                size="sm"
                                                                name={entry.title}
                                                                value={entry.severity}
                                                                options={SLOP_SEVERITY_CHOICES}
                                                                onChange={(sev) => handleSeverityPill(entry.id, sev)}
                                                            />
                                                        </div>
                                                    </div>

                                                    {!entry.isRuleOnly && isCatOpen && (
                                                        <div className="pl-5 space-y-2 pt-1">
                                                            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto bg-inset p-2.5 rounded-xl border border-edge">
                                                                {matchingItems.length === 0 ? (
                                                                    <span className="text-xs text-ink-400 italic">
                                                                        No phrases in this category.
                                                                    </span>
                                                                ) : (
                                                                    matchingItems.map((phrase, idx) => (
                                                                        <span
                                                                            key={`${phrase}-${idx}`}
                                                                            className="inline-flex items-center gap-1 bg-surface text-ink-800 border border-edge-strong px-2 py-0.5 rounded-full text-[0.6875rem] font-mono"
                                                                        >
                                                                            <span>{phrase}</span>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    handleRemoveSlopCategoryItem(
                                                                                        entry.id,
                                                                                        phrase
                                                                                    )
                                                                                }
                                                                                className="text-ink-400 hover:text-blush-600 transition-colors cursor-pointer"
                                                                                title={`Remove "${phrase}"`}
                                                                            >
                                                                                <X size={11} />
                                                                            </button>
                                                                        </span>
                                                                    ))
                                                                )}
                                                            </div>
                                                            <div className="flex gap-2">
                                                                <input
                                                                    type="text"
                                                                    value={
                                                                        entry.id === 'custom_user'
                                                                            ? newBannedPhraseInput
                                                                            : newCategoryItemInputs[entry.id] || ''
                                                                    }
                                                                    onChange={(e) =>
                                                                        entry.id === 'custom_user'
                                                                            ? setNewBannedPhraseInput(e.target.value)
                                                                            : setNewCategoryItemInputs((prev) => ({
                                                                                  ...prev,
                                                                                  [entry.id]: e.target.value
                                                                              }))
                                                                    }
                                                                    onKeyDown={(e) => {
                                                                        if (e.key === 'Enter') {
                                                                            e.preventDefault();
                                                                            if (entry.id === 'custom_user') {
                                                                                handleAddBannedPhrase();
                                                                            } else {
                                                                                handleAddSlopCategoryItem(
                                                                                    entry.id,
                                                                                    newCategoryItemInputs[entry.id]
                                                                                );
                                                                            }
                                                                        }
                                                                    }}
                                                                    placeholder="Add term"
                                                                    aria-label={`Add term to ${entry.title}`}
                                                                    className="flex-1 min-w-0 bg-inset border border-edge-strong rounded-lg px-3 py-1.5 text-xs text-ink-800 focus:border-gold outline-none"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        entry.id === 'custom_user'
                                                                            ? handleAddBannedPhrase()
                                                                            : handleAddSlopCategoryItem(
                                                                                  entry.id,
                                                                                  newCategoryItemInputs[entry.id]
                                                                              )
                                                                    }
                                                                    className="bg-btn hover:bg-btn-hover text-btn-ink font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1 cursor-pointer active:scale-95"
                                                                >
                                                                    <Plus size={13} /> Add
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
    );
}
