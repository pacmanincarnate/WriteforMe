/**
 * @module views/board/StoryBoardView
 * The Story Board (`view === 'board'`): the story laid out as a grid. Columns are the
 * sequences of its form under their acts, lanes are plot threads or points of view, and each
 * scene is a card where the two meet. A card opens the scene in the same reader the outline
 * uses, drags to another cell, and every cell can start a scene. The layout comes from
 * `buildStoryBoard` and the changes from `boardEdit`; see `docs/STORY_BOARD.md`.
 */

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    EditorialSubNav,
    Feather,
    Lock,
    Pin,
    SceneReader,
    type EditorialSubNavProps,
    type SceneRowData
} from '@/components';
import { VIEW_LABELS } from '@/config';
import {
    addBoardScene,
    buildStoryBoard,
    editableStoryForm,
    formSequences,
    lockFormSequence,
    moveBoardScene,
    pinFormBeat,
    removeSceneAt,
    withStoryForm,
    type BoardCard,
    type BoardCell,
    type BoardLaneMode,
    type SceneEditableStory
} from '@/domain/story';
import { BeatDialog } from './BeatDialog';
import { BoardLaneRow, PINNED } from './BoardLaneRow';
import { useCardDrag } from './useCardDrag';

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
    setStory: (updater: (prev: SceneEditableStory) => SceneEditableStory) => void;
    enableNarrativeLenses?: boolean;
    allNarrativeModes?: Record<string, unknown>;
    updateSceneBlueprint: (
        seqIdx: number,
        sceneIdx: number,
        patch: Record<string, unknown>
    ) => void;
    openEditModal: (title: string, initialVal: string, onSave: (val: string) => void) => void;
    showToast: (msg: string, type?: string, options?: Record<string, unknown>) => void;
    requestConfirm: (opts: {
        title: string;
        message: string;
        confirmLabel?: string;
        onConfirm?: () => void;
    }) => unknown;
    /** True while a generation step runs. */
    loading?: boolean;
    /** Plans the scenes that have a title and nothing else. */
    fillEmptyScenes: () => unknown;
}

const LANE_MODES: Array<{ id: BoardLaneMode; label: string }> = [
    { id: 'thread', label: 'Threads' },
    { id: 'pov', label: 'Point of View' }
];

const HEAD_CELL = 'border-b border-l first:border-l-0 border-edge px-3 py-2 min-w-0';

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
    setStory,
    enableNarrativeLenses,
    allNarrativeModes,
    updateSceneBlueprint,
    openEditModal,
    showToast,
    requestConfirm,
    loading,
    fillEmptyScenes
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

    // After a move the card has a new key; the keyboard stays on it.
    const [focusKey, setFocusKey] = useState<string | null>(null);
    useEffect(() => {
        if (!focusKey) return;
        document.querySelector<HTMLElement>(`[data-card-key="${focusKey}"]`)?.focus();
        setFocusKey(null);
    }, [focusKey]);

    const cellName = (cell: BoardCell) =>
        [`Seq ${cell.seqIdx + 1}`, board.lanes.find((lane) => lane.id === cell.laneId)?.name]
            .filter(Boolean)
            .join(', ');
    const moveCard = (key: string, cell: BoardCell, keepFocus = false) => {
        const card = board.cards.find((c) => c.key === key);
        if (!card) return;
        const before = story as SceneEditableStory;
        const result = moveBoardScene(before, mode, card, cell);
        if (!result.changed) return;
        const apply = () => {
            setStory((prev) => moveBoardScene(prev, mode, card, cell).story);
            if (keepFocus) setFocusKey(`${result.at.seqIdx}-${result.at.sceneIdx}`);
            showToast(`Moved \u201c${card.title}\u201d to ${cellName(cell)}`, 'info', {
                actionLabel: 'Undo',
                onAction: () =>
                    setStory((prev) => ({
                        ...prev,
                        scenes: before.scenes,
                        beats: before.beats,
                        prose: before.prose
                    }))
            });
        };
        // Prose keeps the voice it was written in: a new narrator is a rewrite, so ask first.
        if (mode === 'pov' && card.state === 'written' && cell.laneId && cell.laneId !== card.pov) {
            requestConfirm({
                title: `Give \u201c${card.title}\u201d to ${cell.laneId}?`,
                message: `This scene is already written from ${card.pov || 'another'}'s point of view. Its prose stays as it is until you rewrite it.`,
                confirmLabel: 'Move Scene',
                onConfirm: apply
            });
        } else apply();
    };
    // The sequence whose beat is open, from its column header.
    const [beatAt, setBeatAt] = useState<number | null>(null);
    const beats = useMemo(() => formSequences(editableStoryForm(story)), [story]);
    const beat = beatAt === null ? undefined : beats[beatAt];
    const saveBeat = (pinned: string, locked: boolean) => {
        if (!beat) return;
        setStory((prev) =>
            withStoryForm(
                prev,
                lockFormSequence(
                    pinFormBeat(editableStoryForm(prev), beat.number, pinned),
                    beat.number,
                    locked
                )
            )
        );
    };
    const emptyCount = board.cards.filter((card) => card.state === 'titled').length;
    const [hinting, setHinting] = useState(false);
    const drag = useCardDrag(moveCard);
    const dragged = board.cards.find((card) => card.key === drag.dragging);
    const dropCell =
        dragged &&
        drag.over &&
        !(drag.over.seqIdx === dragged.seqIdx && drag.over.laneId === dragged.laneId)
            ? drag.over
            : null;
    const nudgeCard = (card: BoardCard, dx: number, dy: number) => {
        const laneAt = board.lanes.findIndex((lane) => lane.id === card.laneId) + dy;
        const seqIdx = card.seqIdx + dx;
        if (seqIdx < 0 || seqIdx >= board.columns.length || !board.lanes[laneAt]) return;
        moveCard(card.key, { seqIdx, laneId: board.lanes[laneAt].id }, true);
    };
    // A scene started from the board and closed untouched was a stray press: it is not kept.
    const [fresh, setFresh] = useState<string | null>(null);
    const addScene = (cell: BoardCell) => {
        const result = addBoardScene(story as SceneEditableStory, mode, cell);
        if (!result.changed) return;
        const key = `${result.at.seqIdx}-${result.at.sceneIdx}`;
        setStory((prev) => addBoardScene(prev, mode, cell).story);
        setFresh(key);
        setOpenKey(key);
    };
    const closeReader = () => {
        if (open && fresh === open.key) {
            setStory((prev) => removeSceneAt(prev, open.seqIdx, open.sceneIdx));
        }
        setFresh(null);
        setOpenKey(null);
    };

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
            <div className="flex items-center justify-between gap-3">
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
                {emptyCount > 0 && (
                    <button
                        type="button"
                        data-testid="board-fill"
                        disabled={loading}
                        aria-label={
                            loading
                                ? undefined
                                : `Plan ${emptyCount} ${emptyCount === 1 ? 'Scene' : 'Scenes'}`
                        }
                        onClick={() => fillEmptyScenes()}
                        // The button points at the cards it will plan.
                        onMouseEnter={() => setHinting(true)}
                        onMouseLeave={() => setHinting(false)}
                        onFocus={() => setHinting(true)}
                        onBlur={() => setHinting(false)}
                        className="min-h-11 px-4 rounded-xl border border-edge-strong bg-surface text-xs font-bold text-ink-900 inline-flex items-center gap-2 cursor-pointer hover:bg-mist-100 disabled:opacity-50 disabled:cursor-default outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                    >
                        <Feather size={14} aria-hidden="true" />
                        {loading ? (
                            'Planning\u2026'
                        ) : (
                            <span aria-hidden="true">
                                Plan {emptyCount}
                                <span className="hidden sm:inline">
                                    {emptyCount === 1 ? ' Scene' : ' Scenes'}
                                </span>
                            </span>
                        )}
                    </button>
                )}
            </div>
            <section
                aria-label={VIEW_LABELS.board}
                data-board-scroller=""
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
                        <button
                            key={col.seqIdx}
                            type="button"
                            data-testid="board-seq"
                            aria-haspopup="dialog"
                            onClick={() => setBeatAt(col.seqIdx)}
                            className={`${HEAD_CELL} bg-lift flex flex-col justify-start text-left cursor-pointer hover:bg-mist-100 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/50`}
                        >
                            <span className="flex items-center gap-1.5 text-xs text-ink-600">
                                Seq {col.number}
                                {col.pinned && (
                                    <Pin
                                        size={14}
                                        role="img"
                                        aria-label="Must happen"
                                        className="text-ink-900"
                                    />
                                )}
                                {col.locked && (
                                    <Lock
                                        size={14}
                                        role="img"
                                        aria-label="Plan locked"
                                        className="text-ink-900"
                                    />
                                )}
                            </span>
                            <span className="text-xs font-semibold text-ink-900 leading-snug line-clamp-2 break-words">
                                {col.title}
                            </span>
                        </button>
                    ))}
                    {board.lanes.map((lane) => {
                        const cards = board.cards.filter((card) => card.laneId === lane.id);
                        return (
                            <BoardLaneRow
                                key={lane.id || 'none'}
                                lane={lane}
                                columns={board.columns.length}
                                cards={cards}
                                meta={metaOf}
                                usual={commonest(cards.map(metaOf))}
                                drag={drag}
                                dropCell={dropCell}
                                hintUnplanned={hinting}
                                onOpen={setOpenKey}
                                onAdd={addScene}
                                onNudge={nudgeCard}
                            />
                        );
                    })}
                </div>
            </section>
            {dragged &&
                // On the page itself: inside the view a fixed box would be placed from the view.
                createPortal(
                    <div
                        ref={drag.ghostRef}
                        aria-hidden="true"
                        className="fixed left-0 top-0 z-50 pointer-events-none w-40 rounded-xl border border-edge-strong bg-surface shadow-lg px-2.5 py-2 font-serif font-semibold text-sm text-ink-900 leading-snug line-clamp-2"
                    >
                        {dragged.title}
                    </div>,
                    document.body
                )}
            {beat && beatAt !== null && (
                <BeatDialog
                    key={beat.number}
                    beat={beat}
                    title={board.columns[beatAt]?.title || ''}
                    planned={Boolean(
                        (story as { sequences?: Array<{ description?: string }> })?.sequences?.[
                            beatAt
                        ]?.description
                    )}
                    onClose={() => setBeatAt(null)}
                    onStep={(delta) => setBeatAt(beatAt + delta)}
                    hasPrevious={beatAt > 0}
                    hasNext={beatAt < beats.length - 1}
                    onChange={saveBeat}
                />
            )}
            {open && openScene && (
                <SceneReader
                    scene={openScene}
                    number={open.number}
                    onClose={closeReader}
                    onStep={(delta) => {
                        setFresh(null);
                        setOpenKey(board.cards[openAt + delta]?.key ?? open.key);
                    }}
                    hasPrevious={openAt > 0}
                    hasNext={openAt < board.cards.length - 1}
                    allNarrativeModes={allNarrativeModes}
                    enableNarrativeLenses={enableNarrativeLenses}
                    onPatch={(patch, toast) => {
                        setFresh(null);
                        updateSceneBlueprint(open.seqIdx, open.sceneIdx, patch);
                        showToast(toast);
                    }}
                    openEditModal={openEditModal}
                    onWrite={() => {
                        setFresh(null);
                        setSelectedSequence(open.seqIdx);
                        setSelectedScene(open.sceneIdx);
                        setView('writer');
                    }}
                />
            )}
        </div>
    );
}
