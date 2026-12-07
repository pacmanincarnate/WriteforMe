/**
 * @module views/board/BoardBeat
 * The Story Board's sequence dialog wired to the story: fixing and locking a beat, and, while
 * nothing is planned or written, renaming it, removing it or adding one after it. Every change
 * to the shape can be undone from its toast.
 */
import {
    addStorySequence,
    canAddFormSequence,
    canRemoveFormSequence,
    canReshapeForm,
    editStoryBeat,
    editableStoryForm,
    formSequences,
    lockFormSequence,
    pinFormBeat,
    removeStorySequence,
    scenesInSequence,
    withStoryForm
} from '@/domain/story';
import { BeatDialog } from './BeatDialog';

type Story = Record<string, unknown>;

export interface BoardBeatProps {
    story: unknown;
    setStory: (updater: (prev: never) => never) => void;
    /** The open sequence, 0-based. */
    at: number;
    setAt: (at: number | null) => void;
    /** The planned sequence's own title, when it has one. */
    title: string;
    showToast: (msg: string, type?: string, options?: Record<string, unknown>) => void;
    requestConfirm: (opts: {
        title: string;
        message: string;
        confirmLabel?: string;
        onConfirm?: () => void;
    }) => unknown;
}

export function BoardBeat({
    story,
    setStory,
    at,
    setAt,
    title,
    showToast,
    requestConfirm
}: BoardBeatProps) {
    const update = setStory as unknown as (updater: (prev: Story) => Story) => void;
    const now = (story || {}) as Story;
    const form = editableStoryForm(now);
    const beats = formSequences(form);
    const beat = beats[at];
    if (!beat) return null;
    const free = canReshapeForm(now);
    // What a change to the shape touches, put back as it was.
    const undo = {
        actionLabel: 'Undo',
        onAction: () =>
            update((prev) => ({ ...prev, form: now.form, scenes: now.scenes, beats: now.beats }))
    };
    const remove = () => {
        const held = scenesInSequence(now, beat.number);
        const apply = () => {
            update((prev) => removeStorySequence(prev, beat.number));
            setAt(null);
            showToast(`Removed Seq ${beat.number}`, 'info', undo);
        };
        if (!held) return apply();
        requestConfirm({
            title: `Remove Seq ${beat.number} and its ${held === 1 ? 'scene' : `${held} scenes`}?`,
            message: 'The scenes on this sequence go with it.',
            confirmLabel: 'Remove',
            onConfirm: apply
        });
    };
    return (
        <BeatDialog
            key={`${beat.number}-${beats.length}`}
            beat={beat}
            title={title}
            planned={Boolean(
                (now.sequences as Array<{ description?: string }> | undefined)?.[at]?.description
            )}
            onClose={() => setAt(null)}
            onStep={(delta) => setAt(at + delta)}
            hasPrevious={at > 0}
            hasNext={at < beats.length - 1}
            onChange={(pinned, locked) =>
                update((prev) =>
                    withStoryForm(
                        prev,
                        lockFormSequence(
                            pinFormBeat(editableStoryForm(prev), beat.number, pinned),
                            beat.number,
                            locked
                        )
                    )
                )
            }
            shape={
                free
                    ? {
                          onEdit: (change) =>
                              update((prev) => editStoryBeat(prev, beat.number, change)),
                          onAdd: canAddFormSequence(form)
                              ? () => {
                                    update((prev) => addStorySequence(prev, beat.number));
                                    setAt(at + 1);
                                    showToast(`Added Seq ${beat.number + 1}`, 'info', undo);
                                }
                              : undefined,
                          onRemove: canRemoveFormSequence(form) ? remove : undefined
                      }
                    : undefined
            }
        />
    );
}
