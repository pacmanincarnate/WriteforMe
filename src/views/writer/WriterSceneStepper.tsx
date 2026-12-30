/**
 * @module views/writer/WriterSceneStepper
 * Where this scene stands: the way back to its sequence, and the scenes beside it.
 */

import { ArrowLeft, ChevronLeft, ChevronRight } from '@/components';
import { BRIDGE_SCENE_LABEL } from '@/config/storyFieldLabels';
import type { WriterSceneRecord, WriterViewProps } from './writerTypes';

type WriterSceneStepperProps = Pick<WriterViewProps, 'setView' | 'setSelectedScene' | 'story'> & {
    sceneCount: number;
    currentScene: WriterSceneRecord;
    selectedSequence: number;
    selectedScene: number;
};

const BADGE = 'text-xs font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap';
const ARROW =
    'w-11 h-11 md:w-9 md:h-8 flex items-center justify-center text-ink-600 hover:text-ink-900 hover:bg-wash disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors';

export function WriterSceneStepper(props: WriterSceneStepperProps) {
    const { currentScene, sceneCount, selectedSequence, selectedScene, setSelectedScene } = props;
    const sequence = props.story.sequences?.[selectedSequence];
    const number = `Sequence ${sequence?.number || selectedSequence + 1}`;

    return (
        <div className="flex items-start justify-between gap-3 mb-2">
            <div className="min-w-0">
                <button
                    type="button"
                    onClick={() => props.setView('sequence_dashboard')}
                    className="max-w-full min-h-11 md:min-h-8 text-left text-xs text-ink-500 flex items-center gap-1.5 hover:text-ink-900 transition-colors font-medium cursor-pointer"
                >
                    <ArrowLeft size={13} aria-hidden="true" className="shrink-0" />
                    <span className="min-w-0 break-words">
                        {sequence?.title ? `${number}: ${sequence.title}` : number}
                    </span>
                </button>
                {(currentScene.user_edited || currentScene.is_bridge_scene) && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {currentScene.user_edited && (
                            <span className={`${BADGE} text-gold-ink border-gold-edge`}>Edited by you</span>
                        )}
                        {currentScene.is_bridge_scene && (
                            <span className={`${BADGE} text-plum-800 border-plum-edge`}>
                                {BRIDGE_SCENE_LABEL}
                            </span>
                        )}
                    </div>
                )}
            </div>
            {sceneCount > 1 && (
                <div className="inline-flex items-center rounded-xl border border-edge-strong bg-surface overflow-hidden shrink-0 divide-x divide-edge">
                    <button
                        type="button"
                        onClick={() => setSelectedScene(selectedScene - 1)}
                        disabled={selectedScene <= 0}
                        className={ARROW}
                        title="Previous scene"
                        aria-label="Previous scene"
                    >
                        <ChevronLeft size={15} />
                    </button>
                    <button
                        type="button"
                        onClick={() => setSelectedScene(selectedScene + 1)}
                        disabled={selectedScene >= sceneCount - 1}
                        className={ARROW}
                        title="Next scene"
                        aria-label="Next scene"
                    >
                        <ChevronRight size={15} />
                    </button>
                </div>
            )}
        </div>
    );
}
