/**
 * @module views/board/BeatDialog
 * One sequence of the Story Board, opened from its column header: what the story's form asks of
 * it, the event the author fixes there in their own words, and the lock that keeps its plan
 * when the outline is planned again. Nothing to press to save: the text is kept when the box is
 * left and the lock when it is switched. While nothing is planned or written the sequence can
 * also be renamed, given a purpose, removed, or followed by a new one. See "Fixed and locked
 * beats" in `docs/STORY_FORMS.md` and "Changing the shape" in `docs/STORY_BOARD.md`.
 */
import { useEffect, useRef, useState } from 'react';
import { Plus, ReaderDialog, Switch, Trash2 } from '@/components';
import {
    BEAT_FUNCTION_MAX_CHARS,
    BEAT_TITLE_MAX_CHARS,
    NEW_BEAT_TITLE,
    PINNED_BEAT_MAX_CHARS
} from '@/domain/story';
import type { FormSequence } from '@/types';

export interface BeatDialogProps {
    beat: FormSequence;
    /** The planned sequence's own title, when it has one. */
    title: string;
    /** A sequence with no plan has nothing to lock. */
    planned: boolean;
    onClose: () => void;
    onStep: (delta: -1 | 1) => void;
    hasPrevious: boolean;
    hasNext: boolean;
    onChange: (pinned: string, locked: boolean) => void;
    /** Present while the story's shape is still free: the sequence itself can change. */
    shape?: BeatShape;
}

export interface BeatShape {
    onEdit: (change: { title?: string; function?: string }) => void;
    /** Left out at the largest and the smallest shape a form may have. */
    onAdd?: () => void;
    onRemove?: () => void;
}

export const BEAT_FIXED_LABEL = 'What Must Happen';
export const BEAT_LOCK_LABEL = 'Lock Plan';
export const BEAT_NAME_LABEL = 'Sequence Name';
export const BEAT_PURPOSE_LABEL = 'Purpose';
export const BEAT_ADD_LABEL = 'Add Sequence';
export const BEAT_REMOVE_LABEL = 'Remove Sequence';

const FIELD =
    'w-full bg-surface border border-edge-strong rounded-xl p-3 text-sm max-xl:text-base text-ink-900 leading-relaxed focus:border-gold outline-none';
const FOOT_BUTTON =
    'min-h-11 min-w-0 flex items-center gap-2 px-3 rounded-xl text-sm font-semibold transition-colors cursor-pointer';

export function BeatDialog({
    beat,
    title,
    planned,
    onClose,
    onStep,
    hasPrevious,
    hasNext,
    onChange,
    shape
}: BeatDialogProps) {
    const [pinned, setPinned] = useState(beat.pinned || '');
    const [locked, setLocked] = useState(Boolean(beat.locked));
    const purposeWas = beat.summary || beat.function || '';
    const [name, setName] = useState(beat.title);
    const [purpose, setPurpose] = useState(purposeWas);
    // A sequence just added is waiting for its name.
    const nameRef = useRef<HTMLTextAreaElement | null>(null);
    const unnamed = Boolean(shape) && beat.title === NEW_BEAT_TITLE;
    useEffect(() => {
        if (unnamed) nameRef.current?.select();
    }, [unnamed]);
    const commit = (text = pinned, lock = locked) => {
        if (text.trim() !== (beat.pinned || '') || lock !== Boolean(beat.locked)) {
            onChange(text, lock);
        }
        if (!shape) return;
        const change: { title?: string; function?: string } = {};
        if (name.trim() && name.trim() !== beat.title) change.title = name;
        if (purpose.trim() !== purposeWas) change.function = purpose;
        if (change.title !== undefined || change.function !== undefined) shape.onEdit(change);
    };
    return (
        <ReaderDialog
            className="beat-dialog"
            compact
            label={`Seq ${beat.number}`}
            noun="sequence"
            lead={
                <span className="shrink-0 rounded-full bg-mist-200/80 px-2.5 py-1 font-mono text-xs font-bold text-ink-700">
                    {beat.number}
                </span>
            }
            title={
                shape ? (
                    <textarea
                        ref={nameRef}
                        data-testid="beat-name"
                        aria-label={BEAT_NAME_LABEL}
                        value={name}
                        maxLength={BEAT_TITLE_MAX_CHARS}
                        rows={1}
                        onChange={(e) => setName(e.target.value.replace(/\n/g, ' '))}
                        onKeyDown={(e) => {
                            // A name is one line: Enter is done, not a new line.
                            if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        onBlur={() => commit()}
                        className="block w-full min-w-0 bg-surface font-[inherit] leading-snug rounded-lg px-2 py-1 border border-edge-strong focus:border-gold outline-none resize-none [field-sizing:content]"
                    />
                ) : (
                    title || beat.title
                )
            }
            onClose={() => {
                commit();
                onClose();
            }}
            onStep={(delta) => {
                commit();
                onStep(delta);
            }}
            hasPrevious={hasPrevious}
            hasNext={hasNext}
            footer={
                shape && (shape.onAdd || shape.onRemove) ? (
                    <footer className="flex items-center justify-between gap-3 border-t border-edge px-4 md:px-6 py-3">
                        {shape.onRemove ? (
                            <button
                                type="button"
                                data-testid="beat-remove"
                                onClick={shape.onRemove}
                                className={`${FOOT_BUTTON} text-rose-700 hover:bg-rose-600/10`}
                            >
                                <Trash2 size={16} className="shrink-0" />
                                <span className="truncate">{BEAT_REMOVE_LABEL}</span>
                            </button>
                        ) : (
                            <span />
                        )}
                        {shape.onAdd && (
                            <button
                                type="button"
                                data-testid="beat-add"
                                onClick={() => {
                                    commit();
                                    shape.onAdd?.();
                                }}
                                className={`${FOOT_BUTTON} text-ink-900 border border-edge-strong hover:bg-wash`}
                            >
                                <Plus size={16} className="shrink-0" />
                                <span className="truncate">{BEAT_ADD_LABEL}</span>
                            </button>
                        )}
                    </footer>
                ) : undefined
            }
        >
            <div className="w-full px-4 md:px-6 py-6 space-y-6 overflow-y-auto">
                {shape ? (
                    <label className="block">
                        <span className="block text-xs font-semibold text-ink-600 mb-2">
                            {BEAT_PURPOSE_LABEL}
                        </span>
                        <textarea
                            data-testid="beat-purpose"
                            value={purpose}
                            maxLength={BEAT_FUNCTION_MAX_CHARS}
                            rows={3}
                            onChange={(e) => setPurpose(e.target.value)}
                            onBlur={() => commit()}
                            className={`${FIELD} resize-none md:resize-y`}
                        />
                    </label>
                ) : (
                    <p className="font-serif text-base text-ink-800 leading-relaxed">
                        {title && title !== beat.title && (
                            <span className="block font-sans text-xs font-semibold text-ink-600 mb-1">
                                {beat.title}
                            </span>
                        )}
                        {beat.summary || beat.function}
                    </p>
                )}
                <label className="block">
                    <span className="block text-xs font-semibold text-ink-600 mb-2">
                        {BEAT_FIXED_LABEL}
                    </span>
                    <textarea
                        data-testid="beat-pinned"
                        value={pinned}
                        maxLength={PINNED_BEAT_MAX_CHARS}
                        rows={4}
                        onChange={(e) => {
                            setPinned(e.target.value);
                            // A locked plan would never deliver a new event: changing it unlocks.
                            setLocked(false);
                        }}
                        onBlur={() => commit()}
                        className={`${FIELD} resize-none md:resize-y`}
                    />
                </label>
                {planned && (
                    <div className="flex items-center justify-between gap-4 min-h-11">
                        <span className="text-sm font-semibold text-ink-900">
                            {BEAT_LOCK_LABEL}
                        </span>
                        <Switch
                            checked={locked}
                            onChange={(next) => {
                                setLocked(next);
                                commit(pinned, next);
                            }}
                            name={BEAT_LOCK_LABEL}
                        />
                    </div>
                )}
            </div>
        </ReaderDialog>
    );
}
