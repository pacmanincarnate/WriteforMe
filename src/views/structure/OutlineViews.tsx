/**
 * @module views/structure/OutlineViews
 * The two ways to look at the outline, on one set of props: the Story Outline and its scene
 * lists (`StructureView`), and the Story Board (`view === 'board'`).
 */

import { StoryBoardView, type StoryBoardViewProps } from '../board';
import { StructureView, type StructureViewProps } from './StructureView';

export function OutlineViews(props: StructureViewProps) {
    if (props.view !== 'board') return <StructureView {...props} />;
    return (
        <StoryBoardView
            view={props.view}
            setView={props.setView}
            story={props.story}
            isInspectorMode={props.isInspectorMode}
            selectedSequence={props.selectedSequence}
            setSelectedSequence={props.setSelectedSequence}
            selectedScene={props.selectedScene}
            setSelectedScene={props.setSelectedScene}
            // The board edits the story through the same scene functions as the outline, which
            // type a scene more closely than this view's props do.
            setStory={props.setStory as unknown as StoryBoardViewProps['setStory']}
            enableNarrativeLenses={props.enableNarrativeLenses}
            allNarrativeModes={props.allNarrativeModes}
            updateSceneBlueprint={props.updateSceneBlueprint}
            openEditModal={props.openEditModal}
            showToast={props.showToast}
            requestConfirm={props.requestConfirm}
        />
    );
}
