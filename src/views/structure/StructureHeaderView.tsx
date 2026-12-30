/**
 * @module views/structure/StructureHeaderView
 * Story header card: the form's name, starting parts of the outline over, and the next step.
 */

import { VIEW_LABELS } from '@/config';
import { Layers, StoryFormName, StoryResetDropdown } from '@/components';
import { storySequenceCount } from '@/domain/story';
import { OutlineNextStep, type OutlineNextStepProps } from './OutlineNextStep';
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
> &
    OutlineNextStepProps & {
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
    ...nextStep
}: StructureHeaderViewProps) {
    const remakes = [];
    if (hasStructure) {
        remakes.push({
            label: 'Re-weave acts and sequences',
            onSelect: () =>
                requestConfirm({
                    title: 'Re-weave the acts and sequences?',
                    message: 'Both are planned again, and all scenes and their text are deleted. History keeps the ones you have now.',
                    confirmLabel: 'Re-weave acts and sequences',
                    danger: true,
                    onConfirm: () => void generateActsAndSequences()
                })
        });
    }
    if ((story.sequences?.length ?? 0) >= storySequenceCount(story)) {
        remakes.push({
            label: 'Re-weave sequences',
            onSelect: () => void requestSequenceWeaving()
        });
    }

    return (
                <div className="bg-surface p-6 sm:p-7 rounded-2xl border border-edge shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                        <h2 className="text-2xl font-bold font-serif text-ink-900 flex items-center gap-2.5 tracking-tight">
                            <Layers className="text-gold-ink" size={22} /> {VIEW_LABELS.structure}
                        </h2>
                        <StoryFormName story={story} />
                    </div>
                    <div className="max-sm:w-full flex flex-wrap items-center gap-2.5">
                        <StoryResetDropdown
                            story={story}
                            onResetStage={handleResetStoryStage}
                            availableSceneAudioMap={availableSceneAudioMap}
                            disabled={loading}
                            compact={true}
                            align="right"
                            remakes={remakes}
                        />
                        <OutlineNextStep
                            {...nextStep}
                            story={story}
                            generateActsAndSequences={generateActsAndSequences}
                            requestSequenceWeaving={requestSequenceWeaving}
                        />
                    </div>
                </div>
    );
}
