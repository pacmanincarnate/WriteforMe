/**
 * @module views/editorial/EditorialView
 * Polish (`view === 'editorial'`): start a pass over the written scenes, read what it found and
 * changed scene by scene, and undo or make single edits. The machinery behind it (graphs, gates,
 * scores) is only shown in inspector mode.
 */

import { useMemo } from 'react';
import { EditorialSubNav, type EditorialSubNavProps } from '@/components';
import { buildPolishReport, getDraftedStoryScenesList } from '@/domain/editorial';
import type { EditorialViewProps } from './editorialTypes';
import { PolishDetails } from './PolishDetails';
import { PolishFindings } from './PolishFindings';
import { PolishInspector } from './PolishInspector';
import { PolishNeverChange } from './PolishNeverChange';
import { PolishRunCard } from './PolishRunCard';

export function EditorialView(props: EditorialViewProps) {
    const { story } = props;
    const scenes = useMemo(
        () => getDraftedStoryScenesList(story as Parameters<typeof getDraftedStoryScenesList>[0]),
        [story]
    );
    const harness = useMemo(() => story.editorial_harness || {}, [story]);
    const report = useMemo(
        () => buildPolishReport(harness, scenes.map((scene) => scene.sceneId)),
        [harness, scenes]
    );

    return (
        <div className="max-w-7xl mx-auto space-y-6 animate-fade-in pb-24">
            <EditorialSubNav
                activeView={props.view}
                onSelectView={props.setView}
                story={story as EditorialSubNavProps['story']}
                isInspectorMode={props.isInspectorMode}
                selectedSequence={props.selectedSequence}
                selectedScene={props.selectedScene}
            />
            <PolishRunCard
                {...props}
                scenes={scenes}
                hasWeakPassages={report.findings.some((finding) => finding.state === 'suggested')}
            />
            {harness.lastRunAt && (
                <PolishFindings
                    {...props}
                    findings={report.findings}
                    left={report.left}
                    scenes={scenes}
                    lastRunAt={harness.lastRunAt}
                />
            )}
            <div className="space-y-3">
                <PolishDetails {...props} harness={harness} scenes={scenes} left={report.left} />
                <PolishNeverChange {...props} scenes={scenes} />
                {props.isInspectorMode && <PolishInspector {...props} scenes={scenes} logs={harness.logs || []} />}
            </div>
        </div>
    );
}
