/**
 * @module views/pipeline/PipelineView
 * Live Progress (`view === 'pipeline'`) in three tabs: Story, Audio and All steps.
 */

import { ChoiceBar, Workflow } from '@/components';
import { VIEW_LABELS } from '@/config';
import { describeRunningWork, getRecentStoryArtifacts } from '@/domain/story';
import type { PipelineTab } from '@/hooks';
import { PipelineAudioTab } from './PipelineAudioTab';
import { PipelineStepsTab } from './PipelineStepsTab';
import { PipelineStoryTab } from './PipelineStoryTab';
import type { PipelineViewProps, PipelineWorkTarget } from './pipelineTypes';

const TABS: ReadonlyArray<{ value: PipelineTab; label: string }> = [
    { value: 'story', label: 'Story' },
    { value: 'audio', label: 'Audio' },
    { value: 'steps', label: 'All steps' }
];

const VIEW_OF: Record<string, string> = {
    character: 'cast',
    story: 'cast',
    editorial: 'editorial',
    act: 'structure',
    sequence: 'structure'
};

export function PipelineView(props: PipelineViewProps) {
    const { story, tab, setView, setSelectedSequence, setSelectedScene, activePipelineWork, loading } = props;
    if (props.view !== 'pipeline') return null;

    const isStoryRunning = Boolean(props.continuousAutopilot || (loading && !props.isAudioAutopilotRunning));

    const openWork = ({ elementType, seqIdx, sceneIdx }: PipelineWorkTarget) => {
        if (seqIdx !== undefined && (elementType === 'sequence' || elementType === 'scene')) {
            setSelectedSequence(seqIdx);
            if (elementType === 'sequence') return setView('sequence_dashboard');
            if (sceneIdx !== undefined) {
                setSelectedScene(sceneIdx);
                return setView('writer');
            }
        }
        setView(VIEW_OF[elementType || ''] || 'dashboard');
    };

    return (
        <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
            <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6 bg-surface rounded-2xl border border-edge shadow-sm">
                <h2 className="min-w-0 text-2xl sm:text-3xl font-serif font-bold text-ink-900 flex items-center gap-2.5">
                    <Workflow className="text-gold-ink shrink-0" />
                    {VIEW_LABELS.pipeline}
                </h2>
                <ChoiceBar name={VIEW_LABELS.pipeline} value={tab} options={TABS} onChange={props.setTab} />
            </div>

            {tab === 'story' && (
                <PipelineStoryTab
                    {...props}
                    runningText={
                        isStoryRunning ? describeRunningWork(props.loadingStep, activePipelineWork) : null
                    }
                    artifacts={getRecentStoryArtifacts(story)}
                    isStoryRunning={isStoryRunning}
                    openWork={openWork}
                />
            )}
            {tab === 'audio' && (
                <PipelineAudioTab
                    {...props}
                    isStoryRunning={isStoryRunning}
                    openScene={({ seqIdx, sceneIdx }) => openWork({ elementType: 'scene', seqIdx, sceneIdx })}
                />
            )}
            {tab === 'steps' && (
                <PipelineStepsTab
                    runningStepId={loading ? props.currentPipelineStep : null}
                    promptLog={props.promptLog}
                    openLogDetailModal={props.openLogDetailModal}
                />
            )}
        </div>
    );
}
