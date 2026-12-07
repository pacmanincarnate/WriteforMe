/**
 * @module views/board/StoryBoardView
 * The Story Board (`view === 'board'`): the story laid out as a grid. Columns are the
 * sequences of its form under their acts, lanes are plot threads or points of view, and each
 * scene is a card where the two meet. A card opens the scene in the same reader the outline
 * uses. The layout comes from `buildStoryBoard`; see `docs/STORY_BOARD.md`.
 */

import { useMemo, useState } from 'react';
import {
    EditorialSubNav,
    SceneReader,
    type EditorialSubNavProps,
    type SceneRowData
} from '@/components';
import { VIEW_LABELS } from '@/config';
import {
    buildStoryBoard,
    type BoardCard,
    type BoardLane,
    type BoardLaneMode
} from '@/domain/story';

export interface StoryBoardViewProps {
    view: string;
    setView: (viewId: string) => void;
    story: EditorialSubNavProps['story'] & {
        scenes?: Record<string, Array<Record<string, unknown>>>;
    };
    isInspectorMode?: boolean;
    selectedSequence: number | null;
    setSelectedSequence: (seqIdx: number) => void;
    selectedScene: number | null;
    setSelectedScene: (sceneIdx: number) => void;
    enableNarrativeLenses?: boolean;
    allNarrativeModes?: Record<string, unknown>;
    updateSceneBlueprint: (
        seqIdx: number,
        sceneIdx: number,
        patch: Record<string, unknown>
    ) => void;
    openEditModal: (title: string, initialVal: string, onSave: (val: string) => void) => void;
    showToast: (msg: string, type?: string) => void;
}

const LANE_MODES: Array<{ id: BoardLaneMode; label: string }> = [
    { id: 'thread', label: 'Threads' },
    { id: 'pov', label: 'Point of View' }
];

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

const HEAD_CELL = 'border-b border-l first:border-l-0 border-edge px-3 py-2 min-w-0';
/** Stays in view while the grid scrolls sideways, and never wider than the visible grid. */
const PINNED = 'sticky left-3 ml-3 block w-fit truncate';

/** The value most cards of a lane share: saying it on every card would only repeat the row. */
function commonest(values: string[]): string {
    const counts = new Map<string, number>();
    for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
    const [value, count] = [...counts.entries()].sort((x, y) => y[1] - x[1])[0] ?? ['', 0];
    return count > 1 ? value : '';
}

export function StoryBoardView({
    view,
    setView,
    story,
    isInspectorMode,
    selectedSequence,
    setSelectedSequence,
    selectedScene,
    setSelectedScene,
    enableNarrativeLenses,
    allNarrativeModes,
    updateSceneBlueprint,
    openEditModal,
    showToast
}: StoryBoardViewProps) {
    const [mode, setMode] = useState<BoardLaneMode>('thread');
    const [openKey, setOpenKey] = useState<string | null>(null);
    const board = useMemo(() => buildStoryBoard(story, mode), [story, mode]);
    const openAt = board.cards.findIndex((card) => card.key === openKey);
    const open = openAt >= 0 ? board.cards[openAt] : null;
    const openScene = open
        ? (story?.scenes?.[String(open.seqIdx)]?.[open.sceneIdx] as SceneRowData | undefined)
        : undefined;
    const threadNames = useMemo(
        () => new Map(buildStoryBoard(story, 'thread').lanes.map((lane) => [lane.id, lane.name])),
        [story]
    );
    const metaOf = (card: BoardCard) =>
        mode === 'thread' ? card.pov : card.threadId ? threadNames.get(card.threadId) || '' : '';

    return (
        <div className="max-w-7xl mx-auto space-y-6 animate-fade-in pb-24">
            <EditorialSubNav
                activeView={view}
                onSelectView={setView}
                story={story}
                isInspectorMode={isInspectorMode}
                selectedSequence={selectedSequence}
                selectedScene={selectedScene}
            />
            <div
                role="radiogroup"
                aria-label="Rows"
                className="inline-flex gap-1 p-1 bg-mist-100 rounded-xl border border-edge-strong"
            >
                {LANE_MODES.map((option) => (
                    <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={mode === option.id}
                        onClick={() => setMode(option.id)}
                        className={`min-h-11 px-4 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-gold/50 ${
                            mode === option.id
                                ? 'bg-btn text-btn-ink shadow-2xs'
                                : 'text-ink-600 hover:text-ink-900'
                        }`}
                    >
                        {option.label}
                    </button>
                ))}
            </div>
            <section
                aria-label={VIEW_LABELS.board}
                data-overflow-ok="the board is wider than the page and scrolls sideways"
                className="[container-type:inline-size] bg-surface rounded-2xl border border-edge shadow-sm overflow-x-auto"
            >
                <div
                    className="grid min-w-full"
                    style={{
                        gridTemplateColumns: `repeat(${board.columns.length}, minmax(9rem, 1fr))`
                    }}
                >
                    {board.acts.map((act) => (
                        <div
                            key={act.number}
                            className={`${HEAD_CELL} px-0 [container-type:inline-size]`}
                            style={{ gridColumn: `span ${act.span}` }}
                        >
                            <span
                                className={`${PINNED} max-w-[min(calc(100cqw-1.5rem),20rem)] text-xs text-ink-600`}
                            >
                                <span className="font-semibold text-gold-ink">
                                    Act {act.number}
                                </span>{' '}
                                {act.title}
                            </span>
                        </div>
                    ))}
                    {board.columns.map((col) => (
                        <div key={col.seqIdx} className={`${HEAD_CELL} bg-lift`}>
                            <div className="text-xs text-ink-600">Seq {col.number}</div>
                            <div className="text-xs font-semibold text-ink-900 leading-snug line-clamp-2 break-words">
                                {col.title}
                            </div>
                        </div>
                    ))}
                    {board.lanes.map((lane) => {
                        const cards = board.cards.filter((card) => card.laneId === lane.id);
                        return (
                            <LaneRow
                                key={lane.id || 'none'}
                                lane={lane}
                                columns={board.columns.length}
                                cards={cards}
                                meta={metaOf}
                                usual={commonest(cards.map(metaOf))}
                                onOpen={setOpenKey}
                            />
                        );
                    })}
                </div>
            </section>
            {open && openScene && (
                <SceneReader
                    scene={openScene}
                    number={open.number}
                    onClose={() => setOpenKey(null)}
                    onStep={(delta) => setOpenKey(board.cards[openAt + delta]?.key ?? open.key)}
                    hasPrevious={openAt > 0}
                    hasNext={openAt < board.cards.length - 1}
                    allNarrativeModes={allNarrativeModes}
                    enableNarrativeLenses={enableNarrativeLenses}
                    onPatch={(patch, toast) => {
                        updateSceneBlueprint(open.seqIdx, open.sceneIdx, patch);
                        showToast(toast);
                    }}
                    openEditModal={openEditModal}
                    onWrite={() => {
                        setSelectedSequence(open.seqIdx);
                        setSelectedScene(open.sceneIdx);
                        setView('writer');
                    }}
                />
            )}
        </div>
    );
}

interface LaneRowProps {
    lane: BoardLane;
    columns: number;
    cards: BoardCard[];
    /** The small line under a card's title: who tells it, or which thread it carries. */
    meta: (card: BoardCard) => string;
    /** The `meta` most of the lane shares; cards that match leave it out. */
    usual: string;
    onOpen: (key: string) => void;
}

function LaneRow({ lane, columns, cards, meta, usual, onOpen }: LaneRowProps) {
    const tone = toneOf(lane);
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
            {Array.from({ length: columns }, (_, seqIdx) => (
                <div
                    key={seqIdx}
                    className="border-b border-l first:border-l-0 border-edge p-2 flex flex-col gap-2 min-w-0"
                >
                    {cards
                        .filter((card) => card.seqIdx === seqIdx)
                        .map((card) => {
                            const line = meta(card);
                            return (
                                <button
                                    key={card.key}
                                    type="button"
                                    data-testid="board-card"
                                    onClick={() => onOpen(card.key)}
                                    className={`w-full text-left rounded-xl border px-2.5 py-2 flex flex-col gap-1 cursor-pointer transition-shadow hover:shadow-sm focus-visible:ring-2 focus-visible:ring-gold/50 outline-none ${
                                        card.state === 'titled'
                                            ? 'border-dashed bg-surface border-edge-strong'
                                            : tone
                                    }`}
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
                </div>
            ))}
        </>
    );
}
