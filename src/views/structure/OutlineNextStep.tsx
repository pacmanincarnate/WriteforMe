/**
 * @module views/structure/OutlineNextStep
 * The outline's one main button: whatever the story needs next, or the step that is running.
 */

import { Loader2 } from '@/components';
import { VIEW_LABELS } from '@/config';
import { nextOutlineStep, sceneNumber } from '@/domain/story';
import { useKeepsPlace } from '@/hooks';
import type { StructureViewProps } from './structureViewTypes';

export type OutlineNextStepProps = Pick<
    StructureViewProps,
    | 'story'
    | 'setView'
    | 'runningStep'
    | 'writeScene'
    | 'enterReaderMode'
    | 'generateActsAndSequences'
    | 'requestSequenceWeaving'
    | 'requestSceneWeaving'
>;

function stepAction(props: OutlineNextStepProps): { label: string; run: () => void } {
    const { story } = props;
    const step = nextOutlineStep(story);
    switch (step.kind) {
        case 'overview':
            return { label: `Start in ${VIEW_LABELS.dashboard}`, run: () => props.setView('dashboard') };
        case 'acts':
            return { label: 'Weave acts and sequences', run: () => void props.generateActsAndSequences() };
        case 'sequences':
            return {
                label: story.sequences?.length ? 'Add the missing sequences' : 'Weave sequences',
                run: () => void props.requestSequenceWeaving()
            };
        case 'scenes': {
            const number = story.sequences?.[step.sequence]?.number || step.sequence + 1;
            return {
                label: `Weave scenes for sequence ${number}`,
                run: () => void props.requestSceneWeaving(step.sequence)
            };
        }
        case 'scene':
            return {
                label: `Write scene ${sceneNumber(story, step)}`,
                run: () => props.writeScene(step.sequence, step.scene)
            };
        case 'done':
            return { label: `Open ${VIEW_LABELS.reader}`, run: () => props.enterReaderMode() };
    }
}

export function OutlineNextStep(props: OutlineNextStepProps) {
    const { runningStep } = props;
    const { placeRef, notePress } = useKeepsPlace(runningStep !== '');
    const { label, run } = stepAction(props);
    return (
        <div ref={placeRef} tabIndex={-1} className="max-sm:flex-auto min-w-0 outline-none">
            <p role="status" className="min-w-0 flex items-center gap-2 text-sm text-ink-700">
                {runningStep && (
                    <>
                        <Loader2
                            size={14}
                            className="shrink-0 animate-spin text-gold-ink"
                            aria-hidden="true"
                        />
                        <span className="min-w-0 break-words">{runningStep}</span>
                    </>
                )}
            </p>
            {!runningStep && (
                <button
                    type="button"
                    onClick={() => {
                        notePress();
                        run();
                    }}
                    className="max-sm:w-full min-h-11 md:min-h-[2.375rem] px-4 rounded-xl font-bold text-xs bg-btn hover:bg-btn-hover text-btn-ink shadow-sm transition-colors cursor-pointer"
                >
                    {label}
                </button>
            )}
        </div>
    );
}
