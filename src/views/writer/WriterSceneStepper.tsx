/**
 * @module views/writer/WriterSceneStepper
 * Director card row 1: inline Seq/Scene highlight, back link, and scene stepper.
 */

import { ChevronLeft, ChevronRight } from '@/components';
import type { WriterSceneRecord, WriterViewProps } from './writerTypes';

type WriterSceneStepperProps = Pick<
    WriterViewProps,
    | 'setView'
    | 'setSelectedScene'
    | 'story'
> & {
    seqScenes: WriterSceneRecord[];
    currentScene: WriterSceneRecord;
    selectedSequence: number;
    selectedScene: number;
};

export function WriterSceneStepper({
    setView,
    setSelectedScene,
    story,
    seqScenes,
    currentScene,
    selectedSequence,
    selectedScene,
}: WriterSceneStepperProps) {
    const currentSequence = (story.sequences || [])[selectedSequence];

    return (
        <>
                {/* Row 1: Inline Bold Highlight Seq. # · Scene # + Stepper */}
                <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <button
                            type="button"
                            onClick={() => setView('structure')}
                            className="inline-flex items-center gap-0.5 text-[0.6875rem] font-mono font-bold uppercase tracking-wider text-gold-ink hover:underline cursor-pointer"
                            title="Back to Story Outline"
                        >
                            <ChevronLeft size={12} className="w-3 h-3 shrink-0" /> Seq.{' '}
                            {currentSequence ? currentSequence.number : selectedSequence + 1}
                        </button>
                        <span className="text-[0.6875rem] font-mono font-bold text-gold-ink/60">·</span>
                        <span className="text-[0.6875rem] font-mono font-bold uppercase tracking-wider text-gold-ink">
                            Scene {currentScene.number || selectedScene + 1}
                        </span>
                        {currentScene.user_edited && (
                            <span
                                className="ml-1 text-[0.625rem] font-mono font-bold uppercase px-1.5 py-0.2 rounded bg-gold-tint text-gold-ink border border-gold-edge"
                                title="Manually edited by user — Continuity Bridge will not overwrite fields or splice bridge scenes"
                            >
                                Edited
                            </span>
                        )}
                        {currentScene.is_bridge_scene && (
                            <span className="ml-1 text-[0.625rem] font-mono font-bold uppercase px-1.5 py-0.2 rounded bg-plum-tint text-plum-800 border border-plum-edge">
                                Bridge
                            </span>
                        )}
                    </div>

                    <div className="inline-flex items-center rounded-lg border border-edge-strong bg-inset overflow-hidden text-xs shrink-0">
                        <button
                            type="button"
                            onClick={() => selectedScene > 0 && setSelectedScene(selectedScene - 1)}
                            disabled={selectedScene <= 0}
                            className="px-2 py-1 text-ink-600 hover:text-ink-900 hover:bg-wash disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer flex items-center"
                            title="Previous Scene"
                            aria-label="Previous Scene"
                        >
                            <ChevronLeft size={13} className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 py-1 font-mono text-[0.6875rem] text-ink-500 border-x border-edge">
                            {selectedScene + 1} / {seqScenes.length || 1}
                        </span>
                        <button
                            type="button"
                            onClick={() => selectedScene < seqScenes.length - 1 && setSelectedScene(selectedScene + 1)}
                            disabled={selectedScene >= seqScenes.length - 1}
                            className="px-2 py-1 text-ink-600 hover:text-ink-900 hover:bg-wash disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer flex items-center"
                            title="Next Scene"
                            aria-label="Next Scene"
                        >
                            <ChevronRight size={13} className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>

        </>
    );
}
