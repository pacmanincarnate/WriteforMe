/**
 * @module views/reader/ReaderUnwritten
 * What a reader finds where the text stops: the part being written right now, or the way to the
 * screen that writes it.
 */

import { WorkingMark } from '@/components';
import { VIEW_LABELS } from '@/config';
import { nextOutlineStep, sceneNumber } from '@/domain/story';
import { useUiStore } from '@/stores';
import type { ReaderViewProps } from './readerTypes';

export interface ReaderUnwrittenProps extends Pick<ReaderViewProps, 'story' | 'setView' | 'runningStep'> {
    title: string;
}

export function ReaderUnwritten({ story, setView, runningStep, title }: ReaderUnwrittenProps) {
    const next = nextOutlineStep(story || {});

    const openNext = (): void => {
        if (next.kind !== 'scene') {
            setView('structure');
            return;
        }
        useUiStore.getState().setSelectedSequence(next.sequence);
        useUiStore.getState().setSelectedScene(next.scene);
        setView('writer');
    };

    return (
        <div className="my-auto mx-auto max-w-md px-6 py-10 text-center space-y-5">
            <h3 className="text-lg font-bold font-serif">{title}</h3>
            {runningStep ? (
                <p role="status" className="flex items-center justify-center gap-2 text-sm opacity-80">
                    <WorkingMark label="Running" size={14} />
                    <span className="min-w-0 break-words">{runningStep}</span>
                </p>
            ) : (
                // Above the zones that turn pages when tapped.
                <button
                    type="button"
                    onClick={openNext}
                    className="relative z-20 min-h-11 px-4 bg-btn hover:bg-btn-hover text-btn-ink rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer"
                >
                    Open{' '}
                    {next.kind === 'scene'
                        ? `Scene ${sceneNumber(story || {}, next)}`
                        : VIEW_LABELS.structure}
                </button>
            )}
        </div>
    );
}
