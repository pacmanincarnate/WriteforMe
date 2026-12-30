/**
 * @module views/dashboard/StorySoFarCard
 * The running summary the writing steps read, closed until it is wanted: what happened so far is
 * better read in the Reading Room. Open, it can be edited or summed up again.
 */

import { FoldedSection } from '@/components';
import { ensureStoryMemory } from '@/domain/continuity';
import { storyStore } from '@/services/storage';
import { parseMarkdown } from '@/utils';
import type { DashboardViewProps } from './dashboardTypes';

type StorySoFarCardProps = Pick<
    DashboardViewProps,
    'story' | 'setStory' | 'loading' | 'continuousAutopilot' | 'rebuildStorySoFar' | 'openEditModal'
> & {
    className?: string;
};

const ACTION =
    'min-h-11 px-4 rounded-xl text-xs font-bold border border-edge-strong bg-surface hover:bg-lift text-ink-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export function StorySoFarCard({
    story,
    setStory,
    loading,
    continuousAutopilot,
    rebuildStorySoFar,
    openEditModal,
    className
}: StorySoFarCardProps) {
    const text = String(story.story_so_far || '');

    const save = (value: string) =>
        setStory((prev) => {
            const updated = {
                ...prev,
                story_so_far: value,
                story_memory: { ...ensureStoryMemory(prev.story_memory), manualBaseText: value }
            };
            if (updated.id) {
                storyStore
                    .saveStory(updated.id, updated)
                    .catch((err) => console.warn('Failed saving the edited story so far:', err));
            }
            return updated;
        });

    return (
        <FoldedSection title="Story so far" className={className}>
            {text && (
                <div
                    className="text-[0.9375rem] text-ink-700 leading-[1.75] prose max-w-none font-serif"
                    dangerouslySetInnerHTML={{ __html: parseMarkdown(text) }}
                />
            )}
            <div className="flex flex-wrap items-center gap-2">
                {rebuildStorySoFar && (
                    <button
                        type="button"
                        onClick={() => void rebuildStorySoFar()}
                        disabled={loading || continuousAutopilot}
                        className={ACTION}
                    >
                        {text ? 'Sum up again' : 'Sum up'}
                    </button>
                )}
                <button type="button" onClick={() => openEditModal('Story so far', text, save)} className={ACTION}>
                    Edit
                </button>
            </div>
        </FoldedSection>
    );
}
