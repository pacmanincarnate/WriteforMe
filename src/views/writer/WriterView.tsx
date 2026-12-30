/**
 * @module views/writer/WriterView
 * One scene on its own page (`view === 'writer'`): its title and what can be done with it, then its
 * plan and its text, one at a time or side by side.
 */

import { EditorialSubNav } from '@/components';
import type { WriterProseRecord, WriterSceneRecord, WriterViewProps } from './writerTypes';
import { WriterSceneActions } from './WriterSceneActions';
import { WriterScenePlan } from './WriterScenePlan';
import { WriterSceneStepper } from './WriterSceneStepper';
import { WriterSceneText } from './WriterSceneText';
import { WriterWorkspaceBar } from './WriterWorkspaceBar';

export function WriterView(props: WriterViewProps) {
    const { view, story, selectedSequence, selectedScene, sceneWorkspaceTab, isSceneSplitView } = props;
    if (view !== 'writer' || selectedSequence === null || selectedScene === null) return null;

    const seqScenes = (story.scenes?.[`${selectedSequence}`] || []) as WriterSceneRecord[];
    const currentScene = seqScenes[selectedScene];
    if (!currentScene) return null;

    const writerBeatKey = `${selectedSequence}-${selectedScene}`;
    const currentProseRaw = story.prose?.[writerBeatKey];
    const currentProseObj =
        currentProseRaw && typeof currentProseRaw === 'object'
            ? (currentProseRaw as WriterProseRecord)
            : null;
    const hasSceneProse =
        typeof currentProseRaw === 'string'
            ? Boolean(currentProseRaw.trim())
            : Boolean(currentProseObj?.final || currentProseObj?.draft || currentProseObj?.prose);
    const sequence = story.sequences?.[selectedSequence];
    const scene = {
        selectedSequence,
        selectedScene,
        currentScene,
        sceneNumber: String(
            currentScene.number || `${sequence?.number || selectedSequence + 1}.${selectedScene + 1}`
        ),
        writerBeatKey,
        hasSceneProse
    };

    return (
        <div className="max-w-7xl mx-auto space-y-4 animate-fade-in pb-32">
            <EditorialSubNav
                activeView={view}
                onSelectView={props.setView}
                story={story}
                isInspectorMode={props.isInspectorMode}
                selectedSequence={selectedSequence}
                selectedScene={selectedScene}
            />

            <div className="bg-surface p-4 sm:p-5 rounded-2xl border border-edge shadow-sm">
                <WriterSceneStepper {...props} {...scene} sceneCount={seqScenes.length} />
                <WriterSceneActions {...props} {...scene} />
            </div>

            {/* Clipped, not hidden: `overflow-hidden` would make this the scroll box and stop the
                full editor's rewrite bar from sticking to the foot of the window. */}
            <div className="bg-surface rounded-2xl border border-edge shadow-sm overflow-clip">
                <WriterWorkspaceBar
                    {...props}
                    {...scene}
                    currentProseObj={currentProseObj}
                    currentProseRaw={currentProseRaw}
                />
                <div
                    className={
                        isSceneSplitView ? 'grid grid-cols-1 lg:grid-cols-2 lg:divide-x lg:divide-edge' : ''
                    }
                >
                    <WriterScenePlan
                        {...props}
                        {...scene}
                        isVisible={sceneWorkspaceTab === 'blueprint' || isSceneSplitView}
                        isNarrow={isSceneSplitView}
                    />
                    <WriterSceneText
                        {...props}
                        {...scene}
                        sceneTitle={currentScene.title || `Scene ${scene.sceneNumber}`}
                        isVisible={sceneWorkspaceTab === 'manuscript' || isSceneSplitView}
                    />
                </div>
            </div>
        </div>
    );
}
