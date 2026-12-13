/**
 * @module views/dashboard/DashboardMacroArc
 * Macro Story Arc & Thematic Thesis card: core thematic argument, inciting
 * incident, value-state shift, surprises & reversals, and arc generation.
 */

import { FoldedSection, EditButton, Shuffle, Sparkles } from '@/components';
import { parseMarkdown } from '@/utils';
import type { DashboardViewProps } from './dashboardTypes';

type DashboardMacroArcProps = Pick<
    DashboardViewProps,
    | 'story'
    | 'setStory'
    | 'loading'
    | 'initializingStoryId'
    | 'generateStoryArc'
    | 'openEditModal'
>;

export function DashboardMacroArc({
    story,
    setStory,
    loading,
    initializingStoryId,
    generateStoryArc,
    openEditModal
}: DashboardMacroArcProps) {
    return (
        <>
                    {/* Macro Story Arc & Thematic Thesis Card (Tier 1.1) */}
                    <FoldedSection
                        title="Story arc"
                        summary={story.core_thematic_argument || 'Not developed yet'}
                    >
                        <div className="flex flex-col sm:flex-row justify-end sm:items-center gap-3">
                            <button
                                onClick={() => generateStoryArc()}
                                disabled={loading}
                                className="text-xs bg-btn hover:bg-btn-hover text-btn-ink font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 transition-all shadow-sm active:scale-95 disabled:opacity-50 self-start sm:self-auto"
                            >
                                <Sparkles size={13} className="text-amber-300 fill-current" />{' '}
                                {story.core_thematic_argument ||
                                story.starting_value_state ||
                                (story.character_arcs && story.character_arcs.length > 0)
                                    ? 'Refresh Story Arc'
                                    : 'Develop Story Arc'}
                            </button>
                        </div>

                        {!story.core_thematic_argument &&
                        !story.starting_value_state &&
                        (!story.character_arcs || story.character_arcs.length === 0) ? (
                            <div className="text-center py-8 px-4 bg-ember-tint border border-dashed border-ember-edge rounded-xl space-y-2">
                                <p className="text-xs font-semibold text-ember-900">
                                    {initializingStoryId === story.id
                                        ? 'Developing Story Arc…'
                                        : 'Story Arc Not Yet Generated'}
                                </p>
                                <p className="text-xs text-ink-600 max-w-lg mx-auto">
                                    {initializingStoryId === story.id
                                        ? 'This section will populate automatically once the conceptual foundation and cast interviews finish.'
                                        : 'Generate the core philosophical argument, value transformation states, surprises, and character psychological truths.'}
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-5 pt-1">
                                {/* Core Thematic Argument */}
                                {story.core_thematic_argument && (
                                    <div className="p-5 bg-gold-tint/40 rounded-xl border border-gold-edge space-y-2">
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-gold-ink uppercase tracking-wider font-mono flex items-center gap-1.5">
                                                <Sparkles size={12} className="text-amber-500" />{' '}
                                                Core Thematic Argument (Philosophical Thesis)
                                            </span>
                                            <EditButton
                                                title="Core Thematic Argument"
                                                value={story.core_thematic_argument}
                                                onSave={() =>
                                                    openEditModal(
                                                        'Core Thematic Argument',
                                                        story.core_thematic_argument || '',
                                                        (val) =>
                                                            setStory((prev) => ({
                                                                ...prev,
                                                                core_thematic_argument: val
                                                            }))
                                                    )
                                                }
                                            />
                                        </div>
                                        <p className="text-base sm:text-lg font-serif text-ink-900 font-medium italic leading-relaxed">
                                            &quot;{story.core_thematic_argument}&quot;
                                        </p>
                                    </div>
                                )}

                                {/* Inciting Incident */}
                                {story.inciting_incident && (
                                    <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-ink-500 uppercase tracking-wider font-mono">
                                                Inciting Incident (Catalytic Disruption)
                                            </span>
                                            <EditButton
                                                title="Inciting Incident"
                                                value={story.inciting_incident}
                                                onSave={() =>
                                                    openEditModal(
                                                        'Inciting Incident',
                                                        story.inciting_incident || '',
                                                        (val) =>
                                                            setStory((prev) => ({
                                                                ...prev,
                                                                inciting_incident: val
                                                            }))
                                                    )
                                                }
                                            />
                                        </div>
                                        <div
                                            className="text-sm text-ink-800 leading-relaxed prose max-w-none font-serif"
                                            dangerouslySetInnerHTML={{
                                                __html: parseMarkdown(story.inciting_incident)
                                            }}
                                        />
                                    </div>
                                )}

                                {/* Starting vs Ending Value State */}
                                {(story.starting_value_state || story.ending_value_state) && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {story.starting_value_state && (
                                            <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                                <div className="flex justify-between items-center">
                                                    <span className="text-xs font-bold text-blush-700 uppercase tracking-wider font-mono flex items-center gap-1.5">
                                                        <span className="w-2 h-2 rounded-full bg-blush-500" />{' '}
                                                        Starting Value State
                                                    </span>
                                                    <EditButton
                                                        title="Starting Value State"
                                                        value={story.starting_value_state}
                                                        onSave={() =>
                                                            openEditModal(
                                                                'Starting Value State',
                                                                story.starting_value_state || '',
                                                                (val) =>
                                                                    setStory((prev) => ({
                                                                        ...prev,
                                                                        starting_value_state: val
                                                                    }))
                                                            )
                                                        }
                                                    />
                                                </div>
                                                <p className="text-xs sm:text-sm text-ink-800 leading-relaxed font-serif">
                                                    {story.starting_value_state}
                                                </p>
                                            </div>
                                        )}
                                        {story.ending_value_state && (
                                            <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                                <div className="flex justify-between items-center">
                                                    <span className="text-xs font-bold text-sage-700 uppercase tracking-wider font-mono flex items-center gap-1.5">
                                                        <span className="w-2 h-2 rounded-full bg-sage-500" />{' '}
                                                        Ending Value State
                                                    </span>
                                                    <EditButton
                                                        title="Ending Value State"
                                                        value={story.ending_value_state}
                                                        onSave={() =>
                                                            openEditModal(
                                                                'Ending Value State',
                                                                story.ending_value_state || '',
                                                                (val) =>
                                                                    setStory((prev) => ({
                                                                        ...prev,
                                                                        ending_value_state: val
                                                                    }))
                                                            )
                                                        }
                                                    />
                                                </div>
                                                <p className="text-xs sm:text-sm text-ink-800 leading-relaxed font-serif">
                                                    {story.ending_value_state}
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Major Surprises & Reversals */}
                                {story.major_surprises_and_twists && (
                                    <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-bold text-gold-ink uppercase tracking-wider font-mono flex items-center gap-1.5">
                                                <Shuffle size={12} className="text-gold-ink" />{' '}
                                                Major Surprises &amp; Reversals
                                            </span>
                                            <EditButton
                                                title="Major Surprises & Reversals"
                                                value={story.major_surprises_and_twists}
                                                onSave={() =>
                                                    openEditModal(
                                                        'Major Surprises & Reversals',
                                                        story.major_surprises_and_twists || '',
                                                        (val) =>
                                                            setStory((prev) => ({
                                                                ...prev,
                                                                major_surprises_and_twists: val
                                                            }))
                                                    )
                                                }
                                            />
                                        </div>
                                        <div
                                            className="text-xs sm:text-sm text-ink-700 leading-relaxed prose max-w-none font-serif"
                                            dangerouslySetInnerHTML={{
                                                __html: parseMarkdown(
                                                    story.major_surprises_and_twists
                                                )
                                            }}
                                        />
                                    </div>
                                )}

                                {/* Active Counter-Force & Foundational Payoffs */}
                                {(typeof story.counterforce_engine === 'string' && story.counterforce_engine.trim() ||
                                    (typeof story.foundational_payoffs === 'string' && story.foundational_payoffs.trim())) && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {typeof story.counterforce_engine === 'string' && story.counterforce_engine.trim() && (
                                            <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                                <div className="flex justify-between items-center">
                                                    <span className="text-xs font-bold text-ink-500 uppercase tracking-wider font-mono">
                                                        Active Counter-Force
                                                    </span>
                                                    <EditButton
                                                        title="Active Counter-Force"
                                                        value={story.counterforce_engine}
                                                        onSave={() =>
                                                            openEditModal(
                                                                'Active Counter-Force',
                                                                typeof story.counterforce_engine === 'string' ? story.counterforce_engine : '',
                                                                (val) =>
                                                                    setStory((prev) => ({
                                                                        ...prev,
                                                                        counterforce_engine: val
                                                                    }))
                                                            )
                                                        }
                                                    />
                                                </div>
                                                <div
                                                    className="text-xs sm:text-sm text-ink-700 leading-relaxed prose max-w-none font-serif"
                                                    dangerouslySetInnerHTML={{
                                                        __html: parseMarkdown(story.counterforce_engine)
                                                    }}
                                                />
                                            </div>
                                        )}
                                        {typeof story.foundational_payoffs === 'string' && story.foundational_payoffs.trim() && (
                                            <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                                <div className="flex justify-between items-center">
                                                    <span className="text-xs font-bold text-ink-500 uppercase tracking-wider font-mono">
                                                        Foundational Payoffs
                                                    </span>
                                                    <EditButton
                                                        title="Foundational Payoffs"
                                                        value={story.foundational_payoffs}
                                                        onSave={() =>
                                                            openEditModal(
                                                                'Foundational Payoffs',
                                                                typeof story.foundational_payoffs === 'string' ? story.foundational_payoffs : '',
                                                                (val) =>
                                                                    setStory((prev) => ({
                                                                        ...prev,
                                                                        foundational_payoffs: val
                                                                    }))
                                                            )
                                                        }
                                                    />
                                                </div>
                                                <div
                                                    className="text-xs sm:text-sm text-ink-700 leading-relaxed prose max-w-none font-serif"
                                                    dangerouslySetInnerHTML={{
                                                        __html: parseMarkdown(story.foundational_payoffs)
                                                    }}
                                                />
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </FoldedSection>
        </>
    );
}
