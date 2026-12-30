/**
 * @module views/dashboard/DashboardInitializationBanner
 * The top of the Overview until a story has its cast, world and arc: the button that creates them,
 * how far that has come, or the button that goes on after it was stopped.
 */

import { CheckCircle2, Feather, Loader2 } from '@/components';
import { creationSteps, isCreationUnfinished } from '@/domain/story';
import { useKeepsPlace } from '@/hooks';
import type { DashboardViewProps } from './dashboardTypes';

type DashboardInitializationBannerProps = Pick<
    DashboardViewProps,
    'story' | 'loading' | 'continuousAutopilot' | 'initializingStoryId' | 'initStory' | 'finishCreation'
>;

const CARD =
    '-order-3 xl:order-none bg-surface p-5 rounded-2xl border border-edge-strong shadow-sm flex flex-wrap items-center justify-between gap-x-6 gap-y-3';
const BUTTON =
    'min-h-11 md:min-h-[2.375rem] px-4 rounded-xl text-xs font-bold bg-btn hover:bg-btn-hover text-btn-ink flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer';

export function DashboardInitializationBanner({
    story,
    loading,
    continuousAutopilot,
    initializingStoryId,
    initStory,
    finishCreation
}: DashboardInitializationBannerProps) {
    const { placeRef, notePress } = useKeepsPlace(initializingStoryId !== null);
    if (!story?.id) return null;
    const isRunning = initializingStoryId === story.id;
    const wasStopped = !loading && !continuousAutopilot && isCreationUnfinished(story);
    if (isRunning || wasStopped) {
        const steps = creationSteps(story);
        const current = steps.findIndex((step) => !step.isDone);
        return (
            <div ref={placeRef} tabIndex={-1} className={`${CARD} outline-none animate-fade-in`}>
                <ol className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
                    {steps.map((step, index) => (
                        <li
                            key={step.label}
                            aria-current={index === current ? 'step' : undefined}
                            className={`flex items-center gap-2 tabular-nums ${
                                index === current ? 'font-semibold text-ink-900' : 'text-ink-500'
                            }`}
                        >
                            {step.isDone && (
                                <CheckCircle2
                                    size={15}
                                    className="shrink-0 text-sage-700"
                                    aria-label="Done"
                                />
                            )}
                            {isRunning && index === current && (
                                <Loader2
                                    size={15}
                                    className="shrink-0 animate-spin text-gold-ink"
                                    aria-hidden="true"
                                />
                            )}
                            {step.label}
                        </li>
                    ))}
                </ol>
                {!isRunning && (
                    <button
                        type="button"
                        onClick={() => {
                            notePress();
                            void finishCreation();
                        }}
                        className={BUTTON}
                    >
                        Go on
                    </button>
                )}
            </div>
        );
    }
    const hasNothingYet = story.concept && !story.status_quo && !story.cast?.length;
    if (loading || !hasNothingYet) return null;
    return (
        <div className={CARD}>
            <div className="text-lg font-bold text-ink-900 font-serif">No cast or world yet</div>
            <button
                type="button"
                onClick={() => initStory(false, { existingStory: story })}
                className={BUTTON}
            >
                <Feather size={13} className="text-btn-accent" aria-hidden="true" />
                Create Cast &amp; World
            </button>
        </div>
    );
}
