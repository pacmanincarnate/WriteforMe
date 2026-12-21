/**
 * @module views/dashboard/DashboardInitializationBanner
 * Live Story Bible initialization banner: progress checklist, loading step,
 * autopilot badge and init CTA while the story is being generated.
 */

import { CheckCircle2, Loader2, Sparkles, Workflow } from '@/components';
import { translateLoadingStepToHuman } from '@/domain/story';
import type { DashboardViewProps } from './dashboardTypes';

type DashboardInitializationBannerProps = Pick<
    DashboardViewProps,
    | 'setView'
    | 'story'
    | 'loading'
    | 'loadingStep'
    | 'initializingStoryId'
    | 'continuousAutopilot'
    | 'initStory'
>;

export function DashboardInitializationBanner({
    setView,
    story,
    loading,
    loadingStep,
    initializingStoryId,
    continuousAutopilot,
    initStory
}: DashboardInitializationBannerProps) {
    return (
        <>
                    {story?.id &&
                        initializingStoryId === story.id &&
                        (() => {
                            const liveInfo = translateLoadingStepToHuman(
                                loadingStep,
                                story as unknown as Parameters<
                                    typeof translateLoadingStepToHuman
                                >[1]
                            );
                            const castTotal = (story.cast || []).length;
                            const interviewedTotal = (story.cast || []).filter((c) =>
                                Boolean(c.voice_sample || c.details?.deep_profile)
                            ).length;
                            const hasLoreSource =
                                (() => {
                                    const mem = (story as { memory?: import('@/types').UnifiedStoryMemory }).memory;
                                    const count = mem?.version === 1
                                        ? mem.canon_entries.filter((c) => c.status === 'active').length
                                        : (story.lore || []).length;
                                    return count > 0 || Boolean(story.world_primer);
                                })();
                            const isLoreDone =
                                !hasLoreSource ||
                                Boolean(story.world_primer) ||
                                Boolean(story.status_quo);
                            const isConceptDone = Boolean(
                                story.status_quo || story.heart_of_the_dilemma || castTotal > 0
                            );
                            const isCastDone = castTotal > 0 && interviewedTotal >= castTotal;
                            const isArcDone = Boolean(story.core_thematic_argument);
                            return (
                                <div className="-order-3 xl:order-none bg-surface p-5 sm:p-6 rounded-2xl border border-gold-edge shadow-sm space-y-4 animate-fade-in">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-9 h-9 rounded-xl bg-gold-tint border border-gold-edge text-gold-ink flex items-center justify-center shrink-0">
                                                <Loader2 size={18} className="animate-spin" />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold text-gold-ink uppercase tracking-wider font-mono">
                                                    Building Story Bible
                                                    {continuousAutopilot
                                                        ? ' · Autopilot Active'
                                                        : ''}
                                                </div>
                                                <div className="text-sm font-serif font-bold text-ink-900 truncate">
                                                    {liveInfo.humanHeadline}
                                                </div>
                                                {loadingStep && (
                                                    <div className="text-xs text-ink-500 truncate">
                                                        {loadingStep}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setView('pipeline')}
                                            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-gold-tint hover:bg-gold/20 border border-gold-edge text-gold-ink flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
                                        >
                                            <Workflow size={13} />
                                            <span>Watch Live</span>
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                        <div
                                            className={`px-3 py-2 rounded-xl border font-mono flex items-center gap-2 ${isLoreDone ? 'bg-sage-tint/50 border-sage-edge text-sage-800' : 'bg-inset border-edge text-ink-600'}`}
                                        >
                                            {isLoreDone ? (
                                                <CheckCircle2 size={13} className="shrink-0" />
                                            ) : (
                                                <Loader2
                                                    size={13}
                                                    className="animate-spin text-gold-ink shrink-0"
                                                />
                                            )}
                                            <span className="truncate">
                                                {hasLoreSource ? 'Lore Primer' : 'Concept Prep'}
                                            </span>
                                        </div>
                                        <div
                                            className={`px-3 py-2 rounded-xl border font-mono flex items-center gap-2 ${isConceptDone ? 'bg-sage-tint/50 border-sage-edge text-sage-800' : 'bg-inset border-edge text-ink-600'}`}
                                        >
                                            {isConceptDone ? (
                                                <CheckCircle2 size={13} className="shrink-0" />
                                            ) : (
                                                <span className="w-2 h-2 rounded-full bg-gold/60 shrink-0" />
                                            )}
                                            <span className="truncate">World &amp; Style</span>
                                        </div>
                                        <div
                                            className={`px-3 py-2 rounded-xl border font-mono flex items-center gap-2 ${isCastDone ? 'bg-sage-tint/50 border-sage-edge text-sage-800' : 'bg-inset border-edge text-ink-600'}`}
                                        >
                                            {isCastDone ? (
                                                <CheckCircle2 size={13} className="shrink-0" />
                                            ) : (
                                                <span className="w-2 h-2 rounded-full bg-gold/60 shrink-0" />
                                            )}
                                            <span className="truncate">
                                                Cast{' '}
                                                {castTotal > 0
                                                    ? `(${interviewedTotal}/${castTotal})`
                                                    : 'Pending'}
                                            </span>
                                        </div>
                                        <div
                                            className={`px-3 py-2 rounded-xl border font-mono flex items-center gap-2 ${isArcDone ? 'bg-sage-tint/50 border-sage-edge text-sage-800' : 'bg-inset border-edge text-ink-600'}`}
                                        >
                                            {isArcDone ? (
                                                <CheckCircle2 size={13} className="shrink-0" />
                                            ) : (
                                                <span className="w-2 h-2 rounded-full bg-gold/60 shrink-0" />
                                            )}
                                            <span className="truncate">Story Arc</span>
                                        </div>
                                    </div>
                                </div>
                            );
                        })()}

                    {story?.id &&
                        initializingStoryId !== story.id &&
                        !loading &&
                        story.concept &&
                        !story.status_quo &&
                        (!story.cast || story.cast.length === 0) && (
                            <div className="-order-3 xl:order-none bg-surface p-5 rounded-2xl border border-edge-strong shadow-sm flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <div className="text-xs font-bold text-ink-900 font-serif">
                                        Story Bible Ready to Initialize
                                    </div>
                                    <p className="text-xs text-ink-500 mt-0.5">
                                        Generate your world rules, starting cast, character
                                        interviews, and thematic story arc from this concept.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => initStory(false, { existingStory: story })}
                                    className="px-4 py-2 rounded-xl text-xs font-bold bg-btn hover:bg-btn-hover text-btn-ink flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                                >
                                    <Sparkles size={13} className="text-amber-300" />
                                    <span>Initialize Story Bible</span>
                                </button>
                            </div>
                        )}
        </>
    );
}
