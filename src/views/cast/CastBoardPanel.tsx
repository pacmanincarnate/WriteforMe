/**
 * @module views/cast/CastBoardPanel
 * The cast board on the Cast page: the list of cast checks, a theme question, and the four sides of
 * a genre template with what each stands for and who is on it. Before there is a board, the
 * template guessed from the story's genre is shown as it would look, with one button to start it. The checks need no model and
 * change nothing; each says what is wrong and how to fix it.
 */

import React, { useMemo, useState } from 'react';
import { ChevronDown } from '@/components';
import {
    CAST_BOARD_LIMITS,
    CAST_GENRE_TEMPLATES,
    boardFromTemplate,
    boardKey,
    castChecks,
    castGenreTemplate,
    guessCastGenre,
    normalizeCastBoard,
    placeOnSide,
    type CastBoard,
    type CheckedCastMember
} from '@/domain/cast';

export interface CastBoardStory {
    cast?: CheckedCastMember[];
    relationships?: Record<string, unknown> | unknown[] | null;
    cast_board?: unknown;
    [key: string]: unknown;
}

export interface CastBoardPanelProps<TStory extends CastBoardStory> {
    story: TStory;
    setStory: (updater: (prev: TStory) => TStory) => unknown;
    /** The fold itself, for the page to open and scroll to. */
    panelRef?: React.Ref<HTMLDetailsElement>;
}

const OWN_SIDES = 'own';
const field =
    'w-full px-2.5 py-1.5 rounded-lg border border-edge-strong bg-surface text-xs text-ink-900 outline-none focus:ring-1 focus:ring-gold-edge';

export function CastBoardPanel<TStory extends CastBoardStory>({ story, setStory, panelRef }: CastBoardPanelProps<TStory>) {
    const board = useMemo(() => normalizeCastBoard(story.cast_board), [story.cast_board]);
    const checks = useMemo(() => castChecks(story), [story]);
    const cast = (story.cast || []).filter(Boolean);
    const template = board ? castGenreTemplate(board.genre) : null;
    // Before there is a board, the list picks which template is shown; the guess is the first pick.
    const guess = useMemo(() => (board ? null : guessCastGenre(story)), [board, story]);
    const [picked, setPicked] = useState<string | null>(null);
    const previewId = picked ?? guess?.id ?? CAST_GENRE_TEMPLATES[0].id;
    const preview = board ? null : castGenreTemplate(previewId);

    const save = (next: CastBoard | null): void => {
        setStory((prev) => {
            if (next) return { ...prev, cast_board: next };
            const rest = { ...prev };
            delete rest.cast_board;
            return rest;
        });
    };

    const chooseTemplate = (value: string): void => {
        if (!value) return save(null);
        if (value === OWN_SIDES) {
            return save({
                genre: '',
                theme: board?.theme || '',
                sides: Array.from({ length: CAST_BOARD_LIMITS.sides }, (_, index) => ({
                    label: board?.sides[index]?.label || `Side ${index + 1}`,
                    stance: board?.sides[index]?.stance || '',
                    members: [...(board?.sides[index]?.members || [])]
                }))
            });
        }
        save(boardFromTemplate(value, board));
    };

    const setSide = (index: number, patch: { label?: string; stance?: string }): void => {
        if (!board) return;
        save({ ...board, sides: board.sides.map((side, i) => (i === index ? { ...side, ...patch } : side)) });
    };

    const known = new Set(cast.flatMap((member) => [String(member.id || ''), String(member.name || '')]).filter(Boolean));
    const hasMissing = Boolean(board?.sides.some((side) => side.members.some((key) => !known.has(key))));
    const clearMissing = (): void => {
        if (!board) return;
        save({ ...board, sides: board.sides.map((side) => ({ ...side, members: side.members.filter((key) => known.has(key)) })) });
    };

    return (
        <details
            ref={panelRef}
            className="group scroll-mt-20 bg-surface rounded-2xl border border-edge shadow-sm"
            data-testid="cast-board"
            open={Boolean(board)}
        >
            <summary className="list-none [&::-webkit-details-marker]:hidden px-5 py-3 min-h-[4rem] cursor-pointer select-none flex items-center gap-3 rounded-2xl">
                <span className="flex-1 min-w-0 text-[0.9375rem] font-semibold text-ink-900">Cast board</span>
                <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className="shrink-0 text-ink-400 transition-transform group-open:rotate-180"
                />
            </summary>

            <div className="px-5 pb-5 space-y-5">
                {checks.length > 0 && (
                    <ul className="space-y-1.5" aria-label="Cast checks">
                        {checks.map((check, index) => (
                            <li key={`${check.code}-${index}`} className="text-xs text-ink-700 flex gap-2">
                                <span
                                    className={`shrink-0 text-xs px-1.5 py-0.5 rounded border h-fit ${
                                        check.severity === 'warn'
                                            ? 'bg-gold-tint border-gold-edge text-gold-ink'
                                            : 'bg-inset border-edge-strong text-ink-500'
                                    }`}
                                >
                                    {check.severity === 'warn' ? 'Check' : 'Note'}
                                </span>
                                <span className="min-w-0 break-words">
                                    {check.message} <span className="text-ink-500">{check.fix}</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="space-y-1 text-xs text-ink-700">
                        <span className="block font-bold">Genre</span>
                        <select
                            value={board ? board.genre || OWN_SIDES : previewId}
                            onChange={(e) => (board ? chooseTemplate(e.target.value) : setPicked(e.target.value))}
                            aria-label="Cast board template"
                            className={field}
                        >
                            {board && <option value="">No board</option>}
                            <option value={OWN_SIDES}>My own four sides</option>
                            {CAST_GENRE_TEMPLATES.map((genre) => (
                                <option key={genre.id} value={genre.id}>
                                    {genre.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    {board && (
                        <label className="space-y-1 text-xs text-ink-700 sm:col-span-2">
                            <span className="block font-bold">Theme question</span>
                            <input
                                key={`theme-${board.genre}`}
                                type="text"
                                defaultValue={board.theme}
                                maxLength={CAST_BOARD_LIMITS.theme}
                                placeholder="Is order worth what it costs?"
                                onBlur={(e) => {
                                    if (e.target.value.trim() !== board.theme) save({ ...board, theme: e.target.value.trim() });
                                }}
                                aria-label="Theme question"
                                className={field}
                            />
                        </label>
                    )}
                </div>

                {!board && (
                    <div className="space-y-3" data-testid="cast-board-preview">
                        {preview && (
                            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {preview.sides.map((side) => (
                                    <li key={side.label} className="p-3 border border-dashed border-edge-strong rounded-xl">
                                        <span className="block text-xs font-bold text-ink-900">{side.label}</span>
                                        <span className="block text-xs text-ink-500">{side.hint}</span>
                                    </li>
                                ))}
                            </ol>
                        )}
                        <button
                            type="button"
                            onClick={() => {
                                chooseTemplate(previewId);
                                setPicked(null);
                            }}
                            className="text-xs font-bold px-4 py-2 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink cursor-pointer"
                        >
                            Start board
                        </button>
                    </div>
                )}

                {board && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {board.sides.map((side, index) => (
                            <div
                                key={`${board.genre}-${index}`}
                                className="p-3 bg-inset border border-edge-strong rounded-xl space-y-2"
                                data-testid={`cast-side-${index}`}
                            >
                                <input
                                    key={`label-${board.genre}-${index}-${side.label}`}
                                    type="text"
                                    defaultValue={side.label}
                                    maxLength={CAST_BOARD_LIMITS.label}
                                    onBlur={(e) => {
                                        if (e.target.value.trim() !== side.label) setSide(index, { label: e.target.value.trim() });
                                    }}
                                    aria-label={`Side ${index + 1} name`}
                                    className={`${field} font-bold`}
                                />
                                <textarea
                                    key={`stance-${board.genre}-${index}`}
                                    defaultValue={side.stance}
                                    maxLength={CAST_BOARD_LIMITS.stance}
                                    rows={2}
                                    placeholder={template?.sides[index]?.hint || 'What this side stands for: why it fights'}
                                    onBlur={(e) => {
                                        if (e.target.value.trim() !== side.stance) setSide(index, { stance: e.target.value.trim() });
                                    }}
                                    aria-label={`What ${side.label || `side ${index + 1}`} stands for`}
                                    className={field}
                                />
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {cast.map((member, memberIndex) => {
                                        const key = boardKey(member);
                                        if (!key || !side.members.includes(key)) return null;
                                        const name = member.name || `Character ${memberIndex + 1}`;
                                        return (
                                            <span
                                                key={`${key}-${memberIndex}`}
                                                className="max-w-full text-xs pl-2 rounded-full bg-btn text-btn-ink font-bold inline-flex items-center"
                                            >
                                                <span className="truncate">{name}</span>
                                                <button
                                                    type="button"
                                                    aria-label={`Remove ${name}`}
                                                    onClick={() => save(placeOnSide(board, key, -1))}
                                                    className="shrink-0 px-2 py-0.5 rounded-full cursor-pointer hover:bg-btn-hover"
                                                >
                                                    ×
                                                </button>
                                            </span>
                                        );
                                    })}
                                    {cast.some((member) => boardKey(member) && !side.members.includes(boardKey(member))) && (
                                        <select
                                            value=""
                                            onChange={(e) => {
                                                if (e.target.value) save(placeOnSide(board, e.target.value, index));
                                            }}
                                            aria-label={`Add a character to ${side.label || `side ${index + 1}`}`}
                                            className="w-20 shrink-0 text-xs px-2 py-0.5 rounded-full border border-dashed border-edge-strong bg-surface text-ink-700 cursor-pointer outline-none"
                                        >
                                            <option value="">+ Add</option>
                                            {cast.map((member, memberIndex) => {
                                                const key = boardKey(member);
                                                if (!key || side.members.includes(key)) return null;
                                                return (
                                                    <option key={`${key}-${memberIndex}`} value={key}>
                                                        {member.name || `Character ${memberIndex + 1}`}
                                                    </option>
                                                );
                                            })}
                                        </select>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
                {board && hasMissing && (
                    <button
                        type="button"
                        onClick={clearMissing}
                        className="text-xs px-2.5 py-1 rounded-lg border border-edge-strong text-ink-700 hover:bg-wash cursor-pointer"
                    >
                        Clear missing
                    </button>
                )}
            </div>
        </details>
    );
}
