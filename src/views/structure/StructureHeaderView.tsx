/**
 * @module views/structure/StructureHeaderView
 * Story header card: tier generation, reset stages, sequence weaving, and structure audio coverage.
 */

import { VIEW_LABELS } from '@/config';
import { Layers, RefreshCw, Sparkles, StoryFormName, StoryResetDropdown } from '@/components';
import { storySequenceCount } from '@/domain/story';
import type { StructureViewProps } from './structureViewTypes';

type StructureHeaderViewProps = Pick<
    StructureViewProps,
    | 'story'
    | 'loading'
    | 'availableSceneAudioMap'
    | 'generateActsAndSequences'
    | 'handleResetStoryStage'
    | 'requestConfirm'
    | 'requestSequenceWeaving'
> & {
    hasStructure: boolean;
};

export function StructureHeaderView({
    story,
    loading,
    availableSceneAudioMap,
    generateActsAndSequences,
    handleResetStoryStage,
    requestConfirm,
    requestSequenceWeaving,
    hasStructure,
}: StructureHeaderViewProps) {
    return (
                <div className="bg-surface p-6 sm:p-7 rounded-2xl border border-edge shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                        <h2 className="text-2xl font-bold font-serif text-ink-900 flex items-center gap-2.5 tracking-tight">
                            <Layers className="text-gold-ink" size={22} /> {VIEW_LABELS.structure}
                        </h2>
                        <StoryFormName story={story} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <StoryResetDropdown
                            story={story}
                            onResetStage={handleResetStoryStage}
                            availableSceneAudioMap={availableSceneAudioMap}
                            disabled={loading}
                            compact={true}
                            align="right"
                        />
                        {!hasStructure ? (
                            <button
                                onClick={() => generateActsAndSequences()}
                                disabled={loading}
                                className="px-4 py-2.5 rounded-xl font-bold text-xs bg-btn hover:bg-btn-hover text-btn-ink shadow-sm transition-all active:scale-95 flex items-center gap-2 disabled:opacity-50"
                            >
                                <Sparkles size={14} className="text-amber-300 fill-current" />{' '}
                                Generate Acts &amp; Sequences
                            </button>
                        ) : (
                            <>
                                <button
                                    onClick={() => {
                                        requestConfirm({
                                            title: 'Regenerate Acts & Sequences?',
                                            message:
                                                'Regenerating will overwrite existing acts, sequences, and downstream outline structure. Are you sure you wish to continue?',
                                            confirmLabel: 'Recreate Structure',
                                            danger: true,
                                            onConfirm: () => {
                                                generateActsAndSequences();
                                            }
                                        });
                                    }}
                                    disabled={loading}
                                    className="px-3.5 py-2 rounded-xl font-bold text-xs bg-surface hover:bg-lift border border-edge-strong text-ink-700 shadow-2xs transition-all active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
                                >
                                    <RefreshCw size={12} /> Recreate Acts
                                </button>
                                {(!story.sequences || story.sequences.length < storySequenceCount(story)) && (
                                    <button
                                        onClick={() => requestSequenceWeaving()}
                                        disabled={loading}
                                        className="px-4 py-2 rounded-xl font-bold text-xs bg-btn hover:bg-btn-hover text-btn-ink shadow-sm transition-all active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
                                    >
                                        <Sparkles
                                            size={14}
                                            className="text-amber-300 fill-current"
                                        />{' '}
                                        {!story.sequences || story.sequences.length === 0
                                            ? 'Weave Sequences'
                                            : 'Complete Sequences'}
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                </div>
    );
}
