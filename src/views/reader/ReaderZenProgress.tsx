/**
 * @module views/reader/ReaderZenProgress
 * Zen ambient progress line pinned to the viewport bottom while the HUD is hidden.
 */

import type { ReaderViewProps } from './readerTypes';

type ReaderZenProgressProps = Pick<
    ReaderViewProps,
    | 'isReaderHudVisible'
    | 'readerSettings'
> & {
    overallProgressPct: number;
    scrollProgressPct: number;
};

export function ReaderZenProgress({
    isReaderHudVisible,
    readerSettings,
    overallProgressPct,
    scrollProgressPct,
}: ReaderZenProgressProps) {
    return (
            <div
                className={`fixed bottom-0 inset-x-0 z-20 pointer-events-none transition-opacity duration-500 ${
                    !isReaderHudVisible ? 'opacity-100' : 'opacity-0'
                }`}
                style={{ height: '1.5px' }}
            >
                <div
                    className="h-full bg-gold/70 dark:bg-gold/60 transition-all duration-300"
                    style={{
                        width: `${
                            readerSettings.readingMode === 'paginated'
                                ? overallProgressPct
                                : scrollProgressPct
                        }%`
                    }}
                />
            </div>
    );
}
