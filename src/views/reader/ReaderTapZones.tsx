/**
 * @module views/reader/ReaderTapZones
 * Invisible left/right tap zones + center swipe area for paginated page turning and HUD toggle.
 */

import { ChevronLeft, ChevronRight } from '@/components/icons';
import type { ReaderViewProps } from './readerTypes';

type ReaderTapZonesProps = Pick<
    ReaderViewProps,
    | 'justTappedRef'
    | 'touchHasDraggedRef'
    | 'turnReaderPage'
    | 'toggleReaderHud'
>;

export function ReaderTapZones({
    justTappedRef,
    touchHasDraggedRef,
    turnReaderPage,
    toggleReaderHud,
}: ReaderTapZonesProps) {
    return (
        <>
                        <div
                            onClick={() => {
                                if (
                                    justTappedRef?.current ||
                                    (touchHasDraggedRef && touchHasDraggedRef.current)
                                ) {
                                    return;
                                }
                                turnReaderPage(-1);
                            }}
                            className="absolute inset-y-0 left-0 w-[22%] sm:w-[18%] z-20 cursor-pointer opacity-0 hover:opacity-100 transition-opacity flex items-center justify-start pl-2 sm:pl-4 group"
                            title="Previous Page (Left Arrow / Swipe Right)"
                        >
                            <div className="p-2 rounded-full reader-ui-card opacity-0 group-hover:opacity-70 transition-opacity shadow-md border">
                                <ChevronLeft size={20} />
                            </div>
                        </div>

                        <div
                            onClick={() => {
                                if (
                                    justTappedRef?.current ||
                                    (touchHasDraggedRef && touchHasDraggedRef.current)
                                ) {
                                    return;
                                }
                                turnReaderPage(1);
                            }}
                            className="absolute inset-y-0 right-0 w-[22%] sm:w-[18%] z-20 cursor-pointer opacity-0 hover:opacity-100 transition-opacity flex items-center justify-end pr-2 sm:pr-4 group"
                            title="Next Page (Right Arrow / Space / Swipe Left)"
                        >
                            <div className="p-2 rounded-full reader-ui-card opacity-0 group-hover:opacity-70 transition-opacity shadow-md border">
                                <ChevronRight size={20} />
                            </div>
                        </div>

                        <div
                            onClick={() => {
                                if (
                                    justTappedRef?.current ||
                                    (touchHasDraggedRef && touchHasDraggedRef.current)
                                ) {
                                    return;
                                }
                                toggleReaderHud();
                            }}
                            className="absolute inset-y-0 left-[22%] right-[22%] sm:left-[18%] sm:right-[18%] z-20 cursor-pointer"
                        />
        </>
    );
}
