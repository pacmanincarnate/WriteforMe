/**
 * @module views/structure/SceneList
 * The scenes of one sequence, in order, with a button after the last to add another. The same on
 * the Outline and in Scenes.
 */

import { Plus, SceneRow } from '@/components';
import { castNames } from '@/domain/story';
import { getStaleMeta, hasSceneProseEntry } from './structureViewHelpers';
import type { StructureSceneItem, StructureSequenceItem, StructureViewProps } from './structureViewTypes';

export type SceneListProps = Pick<
    StructureViewProps,
    | 'story'
    | 'setView'
    | 'setSelectedSequence'
    | 'setSelectedScene'
    | 'enableNarrativeLenses'
    | 'allNarrativeModes'
    | 'getSceneAudioStatus'
    | 'availableSceneAudioMap'
    | 'isAnyAudioPlaying'
    | 'isExportingSceneAudio'
    | 'handleAddScene'
    | 'handleDeleteScene'
    | 'handleMoveScene'
    | 'handleDownloadSceneAudio'
    | 'playStoredOrLiveSceneAudio'
    | 'stopAllAudioPlayback'
    | 'updateSceneBlueprint'
    | 'openEditModal'
> & {
    sequence: StructureSequenceItem;
    seqIdx: number;
};

export function SceneList(props: SceneListProps) {
    const { story, sequence, seqIdx } = props;
    const scenes = (story.scenes?.[String(seqIdx)] || []) as StructureSceneItem[];
    const people = castNames(story);
    return (
        <div className="divide-y divide-edge">
            {scenes.map((scene, sceneIdx) => {
                const prose = story.prose?.[`${seqIdx}-${sceneIdx}`];
                return (
                    <SceneRow
                        key={sceneIdx}
                        scene={scene}
                        sceneIdx={sceneIdx}
                        seqIdx={seqIdx}
                        siblings={scenes}
                        sequence={sequence}
                        people={people}
                        proseStale={getStaleMeta(prose)}
                        hasProse={hasSceneProseEntry(prose)}
                        allNarrativeModes={props.allNarrativeModes}
                        enableNarrativeLenses={props.enableNarrativeLenses}
                        openEditModal={props.openEditModal}
                        onUpdateField={props.updateSceneBlueprint}
                        onMoveScene={props.handleMoveScene}
                        onAddSceneAfter={props.handleAddScene}
                        setSelectedSequence={props.setSelectedSequence}
                        setSelectedScene={props.setSelectedScene}
                        setView={props.setView}
                        handleDeleteScene={props.handleDeleteScene}
                        handleDownloadSceneAudio={props.handleDownloadSceneAudio}
                        isExportingSceneAudio={props.isExportingSceneAudio}
                        availableSceneAudioMap={props.availableSceneAudioMap}
                        getSceneAudioStatus={props.getSceneAudioStatus}
                        playStoredOrLiveSceneAudio={props.playStoredOrLiveSceneAudio}
                        isAnyAudioPlaying={props.isAnyAudioPlaying}
                        stopAllAudioPlayback={props.stopAllAudioPlayback}
                    />
                );
            })}
            <button
                type="button"
                onClick={() => props.handleAddScene(seqIdx)}
                className="w-full min-h-11 px-4 sm:px-5 py-3 flex items-center gap-1.5 text-xs font-bold text-ink-700 hover:text-ink-900 hover:bg-lift transition-colors cursor-pointer"
            >
                <Plus size={13} className="text-gold-ink" /> Add scene
            </button>
        </div>
    );
}
