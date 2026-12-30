/**
 * @module views/dashboard/DashboardStorySoFar
 * The top of the Overview's page: story title, the story so far, concept, author's note, status
 * quo and the writing mode.
 */

import { ContentDialPanel } from './ContentDialPanel';
import { StorySoFarCard } from './StorySoFarCard';
import { CollapsibleProse, EditButton, WRITING_MODE_ICONS } from '@/components';
import { WRITING_MODE_LABELS, WRITING_MODE_ORDER, WRITING_MODE_TITLE, writingModeId } from '@/config';
import { type StoryStats } from '@/domain/story';
import { storyStore } from '@/services/storage';
import { parseMarkdown } from '@/utils';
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
    const hasText = stats.completedScenes + stats.draftedScenes > 0;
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

                    {(story.story_so_far || hasText) && (
                        <StorySoFarCard
                            className="-order-1 xl:order-none"
                            story={story}
                            setStory={setStory}
                            loading={loading}
                            continuousAutopilot={continuousAutopilot}
                            rebuildStorySoFar={hasText ? rebuildStorySoFar : undefined}
                            openEditModal={openEditModal}
                        />
                    )}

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
                            {story.author_note && (
                                <CollapsibleProse
                                    className="font-serif text-[0.96875rem] text-ink-800 leading-[1.75] prose max-w-none border-l-2 border-gold pl-4 py-2.5 rounded-r-xl"
                                    html={parseMarkdown(story.author_note)}
                                />
                            )}
                        </div>

                        <ContentDialPanel story={story} setStory={(updater) => setStory(updater)} />

                        {/* Status Quo */}
                        {story.status_quo && (
                            <div className="pt-4 border-t border-edge-soft space-y-2">
                                <div className="flex justify-between items-center">
                                    <span className="text-[0.9375rem] font-semibold text-ink-900">
                                        Status quo
                                    </span>
                                    <EditButton
                                        title="Status quo"
                                        value={story.status_quo}
                                        onSave={() =>
                                            openEditModal(
                                                'Status quo',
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
