/**
 * @module views/board/BoardLaneRow
 * One lane of the Story Board: its name as a band, then a cell per sequence holding the lane's
 * scene cards and the button that starts a scene there.
 */
import { useState, type KeyboardEvent } from 'react';
import { Plus } from '@/components/icons';
import type { BoardCard, BoardLane, BoardPlaceholder as Placeholder } from '@/domain/story';
import { BoardPlaceholder } from './BoardPlaceholder';
import type { CardDrag, DragCell } from './useCardDrag';

/** Stays in view while the grid scrolls sideways. */
export const PINNED = 'sticky left-3 ml-3 block w-fit truncate';

/** Card colours, one per lane in turn. The unnamed lane is plain. */
const TONES = [
    'bg-gold-tint border-gold-edge',
    'bg-sage-tint border-sage-edge',
    'bg-plum-tint border-plum-edge',
    'bg-ember-tint border-ember-edge',
    'bg-blush-tint border-blush-edge'
];
const PLAIN_TONE = 'bg-surface border-edge-strong';
const toneOf = (lane: BoardLane) => (lane.tone < 0 ? PLAIN_TONE : TONES[lane.tone % TONES.length]);

const STATE_LABEL: Record<BoardCard['state'], string> = {
    written: 'Written',
    outlined: 'Outlined',
    titled: 'Title only'
};

/** The value most cards of a lane share: saying it on every card would only repeat the row. */
function commonest(values: string[]): string {
    const counts = new Map<string, number>();
    for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
    const [value, count] = [...counts.entries()].sort((x, y) => y[1] - x[1])[0] ?? ['', 0];
    return count > 1 ? value : '';
}

export interface BoardLaneRowProps {
    lane: BoardLane;
    columns: number;
    cards: BoardCard[];
    /** The board's plans for sequences that still need scenes; the row shows its lane's. */
    placeholders: Placeholder[];
    /** The small line under a card's title: who tells it, or which thread it carries. */
    meta: (card: BoardCard) => string;
    drag: CardDrag;
    /** The cell a dragged card would land in; null over its own cell. */
    dropCell: DragCell | null;
    /** Rings the cards that have a title and no plan. */
    hintUnplanned?: boolean;
    onOpen: (key: string) => void;
    onAdd: (cell: DragCell) => void;
    /** Alt and an arrow key on a card: one sequence left or right, one lane up or down. */
    onNudge: (card: BoardCard, dx: number, dy: number) => void;
}

const ARROWS: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1]
};

export function BoardLaneRow({
    lane,
    columns,
    cards,
    placeholders,
    meta,
    drag,
    dropCell,
    hintUnplanned,
    onOpen,
    onAdd,
    onNudge
}: BoardLaneRowProps) {
    const tone = toneOf(lane);
    // Cards that say what most of the lane says leave it out.
    const usual = commonest(cards.map(meta));
    const [plansOpen, setPlansOpen] = useState(false);
    const nudge = (card: BoardCard) => (event: KeyboardEvent) => {
        const step = event.altKey ? ARROWS[event.key] : undefined;
        if (!step) return;
        event.preventDefault();
        onNudge(card, step[0], step[1]);
    };
    return (
        <>
            {lane.name && (
                <div className="col-span-full pt-3 min-w-0">
                    <span
                        className={`${PINNED} max-w-[calc(100cqw-1.5rem)] text-xs font-semibold text-ink-800`}
                    >
                        {lane.name}
                    </span>
                </div>
            )}
            {Array.from({ length: columns }, (_, seqIdx) => {
                const target = dropCell?.seqIdx === seqIdx && dropCell.laneId === lane.id;
                const inCell = cards.filter((card) => card.seqIdx === seqIdx);
                const plan = placeholders.find((p) => p.seqIdx === seqIdx && p.laneId === lane.id);
                return (
                    <div
                        key={seqIdx}
                        data-board-cell={`${seqIdx}|${lane.id}`}
                        className={`group/cell border-b border-l first:border-l-0 border-edge p-2 flex flex-col gap-2 min-w-0 transition-colors ${
                            target ? 'ring-2 ring-inset ring-gold/50' : ''
                        }`}
                    >
                        {plan && (
                            <BoardPlaceholder
                                text={plan.text}
                                open={plansOpen}
                                onToggle={() => setPlansOpen((was) => !was)}
                            />
                        )}
                        {inCell.map((card) => {
                            const line = meta(card);
                            return (
                                <button
                                    key={card.key}
                                    type="button"
                                    data-testid="board-card"
                                    data-card-key={card.key}
                                    aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown"
                                    {...drag.cardProps(card.key)}
                                    onKeyDown={nudge(card)}
                                    onClick={() => {
                                        if (!drag.consumeClick()) onOpen(card.key);
                                    }}
                                    className={`w-full text-left rounded-xl border px-2.5 py-2 flex flex-col gap-1 cursor-pointer active:cursor-grabbing select-none [-webkit-touch-callout:none] transition-[box-shadow,opacity] hover:shadow-sm focus-visible:ring-2 focus-visible:ring-gold/50 outline-none ${
                                        card.state === 'titled'
                                            ? 'border-dashed bg-surface border-edge-strong'
                                            : tone
                                    } ${drag.dragging === card.key ? 'opacity-40' : ''} ${hintUnplanned && card.state === 'titled' ? 'ring-2 ring-gold/50' : ''}`}
                                >
                                    <span className="flex items-center gap-1.5">
                                        <span
                                            role="img"
                                            aria-label={STATE_LABEL[card.state]}
                                            className={`w-2 h-2 rounded-full shrink-0 ${
                                                card.state === 'written'
                                                    ? 'bg-emerald-500'
                                                    : 'border-[1.5px] border-ink-500'
                                            }`}
                                        />
                                        <span className="text-xs text-ink-600">{card.number}</span>
                                    </span>
                                    <span className="font-serif font-semibold text-sm text-ink-900 leading-snug line-clamp-2 break-words">
                                        {card.title}
                                    </span>
                                    {line && line !== usual && (
                                        <span className="text-xs text-ink-600 truncate">
                                            {line}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                        {target ? (
                            // Where the card will land: last in its new sequence.
                            <div className="h-12 rounded-xl border-2 border-dashed border-gold/50" />
                        ) : (
                            <button
                                type="button"
                                data-testid="board-add"
                                aria-label={`Add a scene to Seq ${seqIdx + 1}${lane.name ? `, ${lane.name}` : ''}`}
                                onClick={() => onAdd({ seqIdx, laneId: lane.id })}
                                // A finger cannot hover: there it shows in cells that still need a scene.
                                className={`${drag.dragging ? 'invisible' : ''} mt-auto w-full min-h-7 rounded-xl flex items-center justify-center text-ink-500 cursor-pointer outline-none transition-opacity opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100 hover:bg-mist-100 hover:text-ink-900 focus-visible:ring-2 focus-visible:ring-gold/50 ${
                                    inCell.length && !plan
                                        ? '[@media(hover:none)]:hidden'
                                        : '[@media(hover:none)]:opacity-100 [@media(hover:none)]:min-h-11'
                                }`}
                            >
                                <Plus size={16} aria-hidden="true" />
                            </button>
                        )}
                    </div>
                );
            })}
        </>
    );
}
