/**
 * @module views/writer/SceneIllustration
 * An illustration of the scene, with what can be done to it, or a note while it is drawn.
 */

import { Loader2, RefreshCw, Trash2 } from '@/components';
import { useKeepsPlace } from '@/hooks';

export interface SceneIllustrationProps {
    src: string | null | undefined;
    /** What it shows, for who cannot see it. */
    alt: string;
    /** What its buttons call it, where a page has several. */
    name?: string;
    /** Beside other text instead of above a page of it, and square, as beats were drawn. */
    isSmall?: boolean;
    isDrawing?: boolean;
    /** Whether some step is running. */
    isBusy?: boolean;
    /** Leave out for a picture that is not drawn again. */
    onDraw?: () => void;
    onDelete: () => void;
}

const TOOLS =
    'absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3 bg-gradient-to-t from-black/70 to-transparent transition-opacity';
// Shown on hover, and always where there is no pointer to hover with.
const TOOLS_AT_REST =
    '[@media(hover:hover)]:opacity-0 group-hover:!opacity-100 group-focus-within:!opacity-100';
const TOOL =
    'w-11 h-11 md:w-9 md:h-9 flex items-center justify-center rounded-xl bg-black/60 hover:bg-black/80 text-white transition-colors cursor-pointer aria-disabled:cursor-default';

export function SceneIllustration(props: SceneIllustrationProps) {
    const {
        src,
        alt,
        name = 'the illustration',
        isSmall = false,
        isDrawing = false,
        onDraw,
        onDelete
    } = props;
    // Deleting takes the pressed button away with the picture.
    const { placeRef, notePress } = useKeepsPlace(!src);
    const cannotDraw = isDrawing || props.isBusy;

    if (src) {
        return (
            <div
                className={`group relative w-full overflow-hidden border border-edge-strong bg-inset ${
                    isSmall ? 'aspect-square max-w-60 mt-2 rounded-xl' : 'aspect-video rounded-2xl'
                }`}
            >
                <img src={src} alt={alt} className="w-full h-full object-cover" />
                <div className={isDrawing ? TOOLS : `${TOOLS} ${TOOLS_AT_REST}`}>
                    <button
                        type="button"
                        onClick={() => {
                            notePress();
                            onDelete();
                        }}
                        className={TOOL}
                        aria-label={`Delete ${name}`}
                        title={`Delete ${name}`}
                    >
                        <Trash2 size={14} />
                    </button>
                    {onDraw && (
                        <button
                            type="button"
                            // Not `disabled`, which would drop the keyboard from the pressed button.
                            aria-disabled={cannotDraw}
                            onClick={() => !cannotDraw && onDraw()}
                            className={TOOL}
                            aria-label={isDrawing ? 'Drawing the illustration' : 'Illustrate again'}
                            title={isDrawing ? 'Drawing the illustration' : 'Illustrate again'}
                        >
                            <RefreshCw size={14} className={isDrawing ? 'animate-spin' : ''} />
                        </button>
                    )}
                </div>
            </div>
        );
    }
    if (!isDrawing) return <div ref={placeRef} tabIndex={-1} className="sr-only" />;
    return (
        <div className="rounded-2xl border border-dashed border-gold-edge p-8 flex items-center justify-center gap-3 text-sm text-ink-700">
            <Loader2 size={18} className="animate-spin text-gold-ink" aria-hidden="true" />
            Drawing the illustration
        </div>
    );
}
