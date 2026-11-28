/**
 * @module components/cards/CharacterReaderPortrait
 * The portrait inside the character reader: a button showing the picture, and the full-size view
 * it opens.
 */

import { X } from '@/components/icons';

export interface ReaderPortraitProps {
    src: string;
    name: string;
    className?: string;
    onZoom: () => void;
}

/** The portrait as a button that opens it at full size. Size and shape come from `className`. */
export function ReaderPortrait({ src, name, className = '', onZoom }: ReaderPortraitProps) {
    return (
        <button
            type="button"
            onClick={(e) => {
                e.currentTarget.focus();
                onZoom();
            }}
            aria-label={`View portrait of ${name} at full size`}
            className={`reader-portrait block shrink-0 overflow-hidden border border-edge bg-inset cursor-zoom-in focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${className}`}
        >
            <img
                src={src}
                alt={`Portrait of ${name}`}
                className="w-full h-full object-cover object-top"
            />
        </button>
    );
}

/** The whole picture, uncropped, over the reader. Any click or Escape (handled by the reader) closes it. */
export function ReaderPortraitZoom({
    src,
    name,
    onClose
}: Pick<ReaderPortraitProps, 'src' | 'name'> & { onClose: () => void }) {
    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={`Portrait of ${name}`}
            className="reader-portrait-zoom absolute inset-0 z-10 flex items-center justify-center bg-stone-950/95 p-4 md:p-10 cursor-zoom-out"
            onClick={onClose}
        >
            <img
                src={src}
                alt={`Portrait of ${name}`}
                className="max-w-full max-h-full object-contain rounded-xl shadow-xl"
            />
            <button
                type="button"
                autoFocus
                onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                }}
                aria-label="Close portrait"
                className="absolute top-3 right-3 w-10 h-10 flex items-center justify-center rounded-xl bg-stone-950/60 text-white hover:bg-stone-950/80"
            >
                <X size={18} />
            </button>
        </div>
    );
}
