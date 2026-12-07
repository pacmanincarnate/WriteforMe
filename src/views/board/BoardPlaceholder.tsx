/**
 * @module views/board/BoardPlaceholder
 * What a sequence plans for a lane, shown in the cell until the sequence has a scene. It is
 * text, not a card: no edge, no dot, nothing to drag. A long plan is folded, and a press
 * unfolds every plan of its lane, since a row is as tall as its tallest cell.
 */

/** About what five lines of the narrowest column hold; shorter text has nothing to unfold. */
const FOLDS_PAST = 100;
const LOOK = 'px-1 text-xs leading-snug text-ink-600 break-words';

export interface BoardPlaceholderProps {
    text: string;
    open: boolean;
    onToggle: () => void;
}

export function BoardPlaceholder({ text, open, onToggle }: BoardPlaceholderProps) {
    if (text.length <= FOLDS_PAST) {
        return (
            <p data-testid="board-placeholder" className={LOOK}>
                {text}
            </p>
        );
    }
    return (
        <button
            type="button"
            data-testid="board-placeholder"
            aria-expanded={open}
            onClick={onToggle}
            className={`${LOOK} w-full text-left rounded-lg cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-gold/50 ${
                open ? '' : 'line-clamp-5'
            }`}
        >
            {text}
        </button>
    );
}
