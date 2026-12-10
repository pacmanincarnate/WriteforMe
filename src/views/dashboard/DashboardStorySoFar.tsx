/**
 * @module views/dashboard/DashboardStorySoFar
 * Story title field plus the Story So Far card: synopsis, bloated-word warning,
 * writing-mode selector and rebuild action.
 */

import { ContentDialPanel } from './ContentDialPanel';
import { CollapsibleProse, EditButton, RefreshCw, WRITING_MODE_ICONS } from '@/components';
import { WRITING_MODE_LABELS, WRITING_MODE_ORDER, WRITING_MODE_TITLE, writingModeId } from '@/config';
import { STORY_SO_FAR_BLOATED_WORD_THRESHOLD, ensureStoryMemory } from '@/domain/continuity';
import { type StoryStats } from '@/domain/story';
import { storyStore } from '@/services/storage';
import { countWords, parseMarkdown } from '@/utils';
import type { DashboardViewProps } from './dashboardTypes';

type DashboardStorySoFarProps = Pick<
    DashboardViewProps,
    | 'story'
    | 'setStory'
    | 'loading'
    | 'continuousAutopilot'
    | 'rebuildStorySoFar'
    | 'openEditModal'
    | 'showToast'
> & {
    stats: StoryStats;
};

export function DashboardStorySoFar({
    story,
    setStory,
    loading,
    continuousAutopilot,
    rebuildStorySoFar,
    openEditModal,
    showToast,
    stats
}: DashboardStorySoFarProps) {
    return (
        <>
                    {/* Title */}
                    <div className="-order-4 xl:order-none bg-surface px-5 sm:px-8 py-4 rounded-2xl border border-edge shadow-sm">
                        <div>
                            <input
                                aria-label="Story title"
                                className="w-full bg-transparent border-b border-transparent hover:border-edge-strong focus:border-gold outline-none font-bold text-2xl sm:text-3xl font-serif text-ink-900 transition-colors pb-1"
                                value={story.title || ''}
                                onChange={(e) =>
                                    setStory((prev) => ({ ...prev, title: e.target.value }))
                                }
                                placeholder="Untitled Story"
                            />
                        </div>
                    </div>

                    {/* Story So Far */}
                    {(story.story_so_far || stats.draftedScenes > 0) && (() => {
                        const soFarText = String(story.story_so_far || '');
                        const soFarWords = countWords(soFarText);
                        const mem = ensureStoryMemory(story.story_memory);
                        const actSumCount = Object.keys(mem.acts).length;
                        const seqSumCount = Object.keys(mem.sequences).length;
                        const hasLegacySpatialBloat = /\[TERMINAL SPATIAL\s*&?\s*INTERACTION STATE\]/i.test(soFarText);
                        const needsCompression =
                            soFarWords > STORY_SO_FAR_BLOATED_WORD_THRESHOLD || hasLegacySpatialBloat;
                        return (
                            <div className="-order-1 xl:order-none bg-surface p-5 sm:p-8 rounded-2xl border border-edge shadow-sm space-y-2">
                                <div className="flex flex-wrap justify-between items-center gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-[0.9375rem] font-semibold text-ink-900">
                                            Story so far
                                        </span>
                                        {soFarWords > 0 && (
                                            <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-mono bg-subtle text-ink-600 border border-edge-soft">
                                                {soFarWords.toLocaleString()} words
                                            </span>
                                        )}
                                        {(actSumCount > 0 || seqSumCount > 0) && (
                                            <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-mono bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                                                {actSumCount > 0 ? `${actSumCount} Act${actSumCount > 1 ? 's' : ''}` : ''}
                                                {actSumCount > 0 && seqSumCount > 0 ? ' · ' : ''}
                                                {seqSumCount > 0 ? `${seqSumCount} Seq${seqSumCount > 1 ? 's' : ''} compressed` : ''}
                                            </span>
                                        )}
                                        {needsCompression && (
                                            <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-mono bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                                                Needs Compression
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {rebuildStorySoFar && stats.draftedScenes > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => rebuildStorySoFar()}
                                                disabled={loading || continuousAutopilot}
                                                title="Compress completed sequences/acts and rebuild Story So Far from drafted scenes"
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[0.6875rem] font-semibold border border-edge bg-subtle hover:bg-surface text-ink-700 hover:text-ink-900 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                <RefreshCw size={11} className={loading ? 'animate-spin' : ''} />
                                                Compress / Rebuild
                                            </button>
                                        )}
                                        <EditButton
                                            title="Story So Far"
                                            value={soFarText}
                                            onSave={() =>
                                                openEditModal(
                                                    'Story So Far',
                                                    soFarText,
                                                    (val) =>
                                                        setStory((prev) => {
                                                            const updated = {
                                                                ...prev,
                                                                story_so_far: val,
                                                                story_memory: {
                                                                    ...ensureStoryMemory(prev.story_memory),
                                                                    manualBaseText: val
                                                                }
                                                            };
                                                            if (updated.id) {
                                                                storyStore.saveStory(updated.id, updated).catch((err) =>
                                                                    console.warn('Failed saving edited Story So Far:', err)
                                                                );
                                                            }
                                                            return updated;
                                                        })
                                                )
                                            }
                                        />
                                    </div>
                                </div>
                                {soFarText ? (
                                    <CollapsibleProse
                                        className="text-[0.9375rem] text-ink-700 leading-[1.75] prose max-w-none py-1 font-serif"
                                        html={parseMarkdown(soFarText)}
                                    />
                                ) : (
                                    <p className="text-xs italic text-ink-500 py-1">
                                        Drafted scenes exist without a synthesized synopsis yet. Click &ldquo;Compress / Rebuild&rdquo; to generate one.
                                    </p>
                                )}
                            </div>
                        );
                    })()}

                    <div className="-order-1 xl:order-none bg-surface p-5 sm:p-8 rounded-2xl border border-edge shadow-sm space-y-6">
                        {/* Concept & Logline */}
                        <div className="space-y-2">
                            <div className="flex justify-between items-center">
                                <span className="text-[0.9375rem] font-semibold text-ink-900">
                                    Concept
                                </span>
                                <EditButton
                                    title="Concept"
                                    value={story.concept || ''}
                                    onSave={() =>
                                        openEditModal('Concept', story.concept || '', (val) =>
                                            setStory((prev) => ({ ...prev, concept: val }))
                                        )
                                    }
                                />
                            </div>
                            <CollapsibleProse
                                className="font-serif text-[1.03125rem] text-ink-800 leading-[1.75] prose max-w-none py-1"
                                html={parseMarkdown(story.concept || 'No concept generated yet.')}
                            />
                        </div>

                        {/* Author's Note */}
                        <div className="pt-4 border-t border-edge-soft space-y-2">
                            <div className="flex justify-between items-center">
                                <span className="text-[0.9375rem] font-semibold text-ink-900">
                                    Author&apos;s note
                                </span>
                                <EditButton
                                    title="Author's Note"
                                    value={story.author_note || ''}
                                    onSave={() =>
                                        openEditModal(
                                            "Author's Note",
                                            story.author_note || '',
                                            (val) =>
                                                setStory((prev) => ({ ...prev, author_note: val }))
                                        )
                                    }
                                />
                            </div>
                            <CollapsibleProse
                                className="font-serif text-[0.96875rem] text-ink-800 leading-[1.75] prose max-w-none bg-gold-tint/35 border-l-2 border-gold pl-4 py-2.5 rounded-r-xl"
                                html={parseMarkdown(
                                    story.author_note ||
                                        "No author's note set. Click edit to add global creative direction."
                                )}
                            />
                        </div>

                        <ContentDialPanel story={story} setStory={(updater) => setStory(updater)} />

                        {/* Status Quo */}
                        {story.status_quo && (
                            <div className="pt-4 border-t border-edge-soft space-y-2">
                                <div className="flex justify-between items-center">
                                    <span className="text-xs font-bold text-ink-500 uppercase tracking-wider font-mono">
                                        Opening World &amp; Status Quo
                                    </span>
                                    <EditButton
                                        title="Status Quo"
                                        value={story.status_quo}
                                        onSave={() =>
                                            openEditModal(
                                                'Status Quo',
                                                story.status_quo || '',
                                                (val) =>
                                                    setStory((prev) => ({
                                                        ...prev,
                                                        status_quo: val
                                                    }))
                                            )
                                        }
                                    />
                                </div>
                                <CollapsibleProse
                                    className="text-[0.9375rem] text-ink-700 leading-[1.75] prose max-w-none py-1 font-serif"
                                    html={parseMarkdown(story.status_quo)}
                                />
                            </div>
                        )}

                    </div>

                    <div className="bg-surface rounded-2xl border border-edge shadow-sm px-5 sm:px-8 py-3 min-h-[4rem] flex flex-wrap items-center gap-x-3 gap-y-2">
                        <span id="overview-writing-mode" className="grow-[999] text-[0.9375rem] font-semibold text-ink-900">
                            {WRITING_MODE_TITLE}
                        </span>
                        <div
                            className="grow min-w-0 flex p-1 bg-inset rounded-xl border border-edge gap-1"
                            role="radiogroup"
                            aria-labelledby="overview-writing-mode"
                        >
                            {WRITING_MODE_ORDER.map((mode) => {
                                const picked = writingModeId(story.writing_mode) === mode;
                                const Icon = WRITING_MODE_ICONS[mode];
                                return (
                                    <button
                                        key={mode}
                                        type="button"
                                        role="radio"
                                        aria-checked={picked}
                                        onClick={() => {
                                            if (picked) return;
                                            setStory((prev) => {
                                                const updated = { ...prev, writing_mode: mode };
                                                if (storyStore?.saveStory && updated.id) {
                                                    storyStore
                                                        .saveStory(
                                                            updated.id,
                                                            updated as unknown as Parameters<
                                                                typeof storyStore.saveStory
                                                            >[1]
                                                        )
                                                        .catch((err) =>
                                                            console.warn(
                                                                'Failed saving writing mode change:',
                                                                err
                                                            )
                                                        );
                                                }
                                                return updated;
                                            });
                                            showToast(
                                                `${WRITING_MODE_TITLE} switched to ${WRITING_MODE_LABELS[mode]}`,
                                                'info'
                                            );
                                        }}
                                        className={`flex-1 whitespace-nowrap py-2 px-2 sm:px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                                            picked
                                                ? 'bg-surface text-ink-900 shadow-2xs border border-edge-strong'
                                                : 'text-ink-500 hover:text-ink-800'
                                        }`}
                                    >
                                        <Icon
                                            size={14}
                                            className={`hidden sm:block shrink-0 ${picked ? 'text-gold-ink' : 'text-ink-400'}`}
                                        />
                                        <span>{WRITING_MODE_LABELS[mode]}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
        </>
    );
}
