/**
 * @module views/board/BeatDialog
 * One sequence of the Story Board, opened from its column header: what the story's form asks of
 * it, the event the author fixes there in their own words, and the lock that keeps its plan
 * when the outline is planned again. Nothing to press to save: the text is kept when the box is
 * left and the lock when it is switched. See "Fixed and locked beats" in `docs/STORY_FORMS.md`.
 */
import { useState } from 'react';
import { ReaderDialog, Switch } from '@/components';
import { PINNED_BEAT_MAX_CHARS } from '@/domain/story';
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
}

export const BEAT_FIXED_LABEL = 'What Must Happen';
export const BEAT_LOCK_LABEL = 'Lock Plan';

export function BeatDialog({
    beat,
    title,
    planned,
    onClose,
    onStep,
    hasPrevious,
    hasNext,
    onChange
}: BeatDialogProps) {
    const [pinned, setPinned] = useState(beat.pinned || '');
    const [locked, setLocked] = useState(Boolean(beat.locked));
    const commit = (text = pinned, lock = locked) => {
        if (text.trim() !== (beat.pinned || '') || lock !== Boolean(beat.locked)) {
            onChange(text, lock);
        }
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
            title={title || beat.title}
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
        >
            <div className="w-full px-4 md:px-6 py-6 space-y-6 overflow-y-auto">
                <p className="font-serif text-base text-ink-800 leading-relaxed">
                    {title && title !== beat.title && (
                        <span className="block font-sans text-xs font-semibold text-ink-600 mb-1">
                            {beat.title}
                        </span>
                    )}
                    {beat.summary || beat.function}
                </p>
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
                        className="w-full bg-surface border border-edge-strong rounded-xl p-3 text-sm max-xl:text-base text-ink-900 leading-relaxed focus:border-gold outline-none resize-y"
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
