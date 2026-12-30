/**
 * @module views/pipeline/PipelineStoryTab
 * The Story tab of Live Progress: how much is written and what comes next, what the story is made
 * of so far, the newest text, and the sequences by act. See `docs/STORY_PROGRESS.md`.
 */

import { PipelineLatest } from './PipelineLatest';
import { PipelineRows } from './PipelineRows';
import { PipelineStoryHero } from './PipelineStoryHero';
import { PipelineStoryMap } from './PipelineStoryMap';
import type { PipelineStoryTabProps } from './pipelineTypes';

export function PipelineStoryTab(props: PipelineStoryTabProps) {
    const running = props.isStoryRunning ? props.activePipelineWork?.elementType : null;
    return (
        <div className="space-y-4 sm:space-y-6 animate-fade-in">
            <PipelineStoryHero {...props} />
            <div className="grid gap-4 sm:gap-6 items-start lg:grid-flow-col lg:auto-cols-fr">
                <PipelineRows
                    rows={props.storyProgress.steps.map((step) => ({
                        ...step,
                        isRunning: Boolean(running && step.madeBy.includes(running)),
                        onOpen: () => props.setView(step.view)
                    }))}
                />
                <PipelineLatest artifacts={props.artifacts} enterReaderMode={props.enterReaderMode} />
            </div>
            <PipelineStoryMap {...props} />
        </div>
    );
}
