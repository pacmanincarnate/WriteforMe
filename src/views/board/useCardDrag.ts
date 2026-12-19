/**
 * @module views/board/useCardDrag
 * Dragging a card between cells of the Story Board, by mouse or by touch. A mouse drags once it
 * has moved a little; a finger drags after a short hold, so a swipe still scrolls the board.
 * Cells are found by their `data-board-cell` attribute ("<seqIdx>|<laneId>").
 */
import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent
} from 'react';

export interface DragCell {
    seqIdx: number;
    laneId: string;
}

export interface CardDrag {
    /** The card being dragged, or null. */
    dragging: string | null;
    /** The cell under the pointer while dragging. */
    over: DragCell | null;
    /** Put on a fixed element at the top left of the page: it follows the pointer. */
    ghostRef: (el: HTMLElement | null) => void;
    /** Spread onto a card: starts a drag. */
    cardProps: (key: string) => {
        onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
        onContextMenu: (event: { preventDefault: () => void }) => void;
    };
    /** True once, right after a drag: the click that ends a drag is not a click on the card. */
    consumeClick: () => boolean;
}

const MOUSE_SLOP = 6;
const TOUCH_SLOP = 8;
const HOLD_MS = 350;
const EDGE = 48;
const SCROLL_STEP = 12;
/** A finger hides what is under it, so its ghost rides above. */
const TOUCH_LIFT = 72;

export function parseCell(value: string | null | undefined): DragCell | null {
    if (!value) return null;
    const at = value.indexOf('|');
    const seqIdx = Number(value.slice(0, at));
    return at > 0 && Number.isInteger(seqIdx) ? { seqIdx, laneId: value.slice(at + 1) } : null;
}

const cellAt = (x: number, y: number): DragCell | null =>
    parseCell(
        document
            .elementFromPoint(x, y)
            ?.closest('[data-board-cell]')
            ?.getAttribute('data-board-cell')
    );

export function useCardDrag(onDrop: (key: string, cell: DragCell) => void): CardDrag {
    const [dragging, setDragging] = useState<string | null>(null);
    const [over, setOver] = useState<DragCell | null>(null);
    const justDragged = useRef(false);
    const ghost = useRef<HTMLElement | null>(null);
    const point = useRef({ x: 0, y: 0, lift: 0 });
    const placeGhost = () => {
        const { x, y, lift } = point.current;
        if (ghost.current) {
            ghost.current.style.transform = `translate(${x}px, ${y - lift}px) translate(-50%, -50%)`;
        }
    };
    const stop = useRef<() => void>(() => {});
    const drop = useRef(onDrop);
    drop.current = onDrop;

    useEffect(() => () => stop.current(), []);

    const start = useCallback((key: string, event: ReactPointerEvent<HTMLElement>) => {
        if (event.button !== 0 || !event.isPrimary) return;
        stop.current();
        const touch = event.pointerType !== 'mouse';
        const origin = { x: event.clientX, y: event.clientY };
        const scroller = event.currentTarget.closest('[data-board-scroller]');
        let active = false;
        let target: DragCell | null = null;
        point.current = { x: origin.x, y: origin.y, lift: touch ? TOUCH_LIFT : 0 };

        // While the pointer rests near an edge the board, or the page, keeps scrolling.
        let frame = 0;
        const autoScroll = () => {
            const { x, y } = point.current;
            if (scroller) {
                const box = scroller.getBoundingClientRect();
                if (x < box.left + EDGE) scroller.scrollBy({ left: -SCROLL_STEP });
                else if (x > box.right - EDGE) scroller.scrollBy({ left: SCROLL_STEP });
            }
            const page = scroller?.closest('main') ?? document.scrollingElement;
            if (y < EDGE) page?.scrollBy({ top: -SCROLL_STEP });
            else if (y > window.innerHeight - EDGE) page?.scrollBy({ top: SCROLL_STEP });
            target = cellAt(x, y);
            setOver((prev) =>
                prev?.seqIdx === target?.seqIdx && prev?.laneId === target?.laneId ? prev : target
            );
            frame = requestAnimationFrame(autoScroll);
        };

        const begin = () => {
            active = true;
            setDragging(key);
            frame = requestAnimationFrame(autoScroll);
        };
        const hold = touch ? window.setTimeout(begin, HOLD_MS) : 0;

        const move = (e: PointerEvent) => {
            const far = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
            if (!active) {
                if (touch) {
                    // A finger that moves before the hold is scrolling, not dragging.
                    if (far > TOUCH_SLOP) end();
                    return;
                }
                if (far < MOUSE_SLOP) return;
                begin();
            }
            point.current = { x: e.clientX, y: e.clientY, lift: touch ? TOUCH_LIFT : 0 };
            placeGhost();
        };
        const escape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') end();
        };
        const keepStill = (e: TouchEvent) => {
            if (active) e.preventDefault();
        };
        function end() {
            window.clearTimeout(hold);
            cancelAnimationFrame(frame);
            window.removeEventListener('keydown', escape);
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', end);
            document.removeEventListener('touchmove', keepStill);
            stop.current = () => {};
            setDragging(null);
            setOver(null);
        }
        function up() {
            const dropped = active && target;
            if (active) {
                justDragged.current = true;
                window.setTimeout(() => (justDragged.current = false), 0);
            }
            end();
            if (dropped) drop.current(key, dropped);
        }

        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', end);
        window.addEventListener('keydown', escape);
        document.addEventListener('touchmove', keepStill, { passive: false });
        stop.current = end;
    }, []);

    return {
        dragging,
        over,
        ghostRef: (el) => {
            ghost.current = el;
            placeGhost();
        },
        cardProps: (key) => ({
            onPointerDown: (event) => start(key, event),
            // A long press would otherwise open the browser's menu over the card.
            onContextMenu: (event) => event.preventDefault()
        }),
        consumeClick: () => {
            const was = justDragged.current;
            justDragged.current = false;
            return was;
        }
    };
}
