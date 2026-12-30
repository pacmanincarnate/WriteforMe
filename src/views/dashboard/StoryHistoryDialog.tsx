/**
 * @module views/dashboard/StoryHistoryDialog
 * The Overview's History button and the dialog it opens: earlier versions of the story, taken
 * before something rewrote it, once a day, or on request. Restoring one first saves the story as
 * it is now, so a restore can itself be undone. See `docs/RESTORE_POINTS.md`.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { History, Trash2 } from '@/components';
import { ReaderDialog } from '@/components/common/ReaderDialog';
import { ReaderTitleField } from '@/components/common/ReaderTitleField';
import { StudioConfirmModal } from '@/components/modals/StudioConfirmModal';
import { UNNAMED_VERSION, restorePointAge, type RestorePointMeta } from '@/domain/story';
import { restorePointStore, storyStore } from '@/services/storage';
import { problemInWords } from '@/utils';
import type { DashboardStory } from './dashboardTypes';

export interface StoryHistoryProps {
    story: DashboardStory;
    setStory: (updaterOrValue: DashboardStory | ((prev: DashboardStory) => DashboardStory)) => void;
    showToast: (msg: string, type?: string) => void;
    /** A step is running: the story may not be put back under it. */
    loading: boolean;
}

const asRecord = (story: DashboardStory): Record<string, unknown> =>
    story as unknown as Record<string, unknown>;

export function StoryHistoryButton(props: StoryHistoryProps) {
    const [isOpen, setIsOpen] = useState(false);
    return (
        <>
            <button
                type="button"
                onClick={() => setIsOpen(true)}
                aria-haspopup="dialog"
                className="min-h-[2.75rem] px-3 rounded-xl text-ink-700 hover:text-ink-900 hover:bg-lift font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
            >
                <History size={14} className="text-gold-ink" />
                History
            </button>
            {isOpen && <StoryHistoryDialog {...props} onClose={() => setIsOpen(false)} />}
        </>
    );
}

export function StoryHistoryDialog({
    story,
    setStory,
    showToast,
    loading,
    onClose
}: StoryHistoryProps & { onClose: () => void }) {
    const storyId = typeof story?.id === 'string' ? story.id : '';
    const [points, setPoints] = useState<RestorePointMeta[] | null>(null);
    const [confirmId, setConfirmId] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<RestorePointMeta | null>(null);
    const [busy, setBusy] = useState(false);
    /** The version just saved: its name is ready to be typed over. */
    const [newId, setNewId] = useState<string | null>(null);

    const refresh = useCallback(async (): Promise<void> => {
        setPoints(storyId ? await restorePointStore.list(storyId) : []);
    }, [storyId]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    const saveNow = async (): Promise<void> => {
        if (!storyId || busy) return;
        setBusy(true);
        try {
            const made = await restorePointStore.add(storyId, asRecord(story), 'manual', UNNAMED_VERSION);
            if (!made) showToast('This story is still empty', 'info');
            setNewId(made?.id ?? null);
            await refresh();
        } finally {
            setBusy(false);
        }
    };

    const rename = async (point: RestorePointMeta, label: string): Promise<void> => {
        if (!(await restorePointStore.rename(point.id, label))) showToast('The name was not saved', 'error');
        await refresh();
    };

    const restore = async (point: RestorePointMeta): Promise<void> => {
        if (busy || loading) return;
        setBusy(true);
        try {
            const data = await restorePointStore.load(point.id);
            if (!data) {
                showToast('That version could not be read. Nothing was changed.', 'error');
                return;
            }
            await restorePointStore.add(storyId, asRecord(story), 'before', 'Before restoring an earlier version');
            const restored = { ...data, id: storyId } as unknown as DashboardStory;
            setStory(restored);
            // Going back can shrink the story on purpose; bypass the store's regression guard.
            await storyStore.saveStory(storyId, asRecord(restored), { allowRegression: true });
            showToast(`Restored the version from ${restorePointAge(point.timestamp, Date.now())}`, 'success');
            onClose();
        } catch (err) {
            showToast(`The version was not restored: ${problemInWords(err)}`, 'error');
        } finally {
            setConfirmId(null);
            setBusy(false);
            await refresh();
        }
    };

    const remove = async (point: RestorePointMeta): Promise<void> => {
        setDeleting(null);
        await restorePointStore.remove([point.id]);
        await refresh();
    };

    const now = Date.now();
    const rowButton =
        'min-h-11 px-3 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer transition-colors';
    return (
        <ReaderDialog
            label="History"
            title="History"
            noun="version"
            compact
            onClose={onClose}
            onKeyFirst={() => deleting !== null}
            overlay={
                <StudioConfirmModal
                    isOpen={deleting !== null}
                    title="Delete this version?"
                    message={deleting ? `${deleting.label}, ${restorePointAge(deleting.timestamp, Date.now())}` : ''}
                    confirmLabel="Delete"
                    danger
                    onConfirm={() => deleting && void remove(deleting)}
                    onCancel={() => setDeleting(null)}
                />
            }
            footer={
                <div className="p-4 border-t border-edge flex justify-end">
                    <button
                        type="button"
                        onClick={() => void saveNow()}
                        disabled={!storyId || busy}
                        className={`${rowButton} border border-edge-strong text-ink-800 hover:bg-wash`}
                    >
                        Save this version
                    </button>
                </div>
            }
        >
            {points?.length === 0 ? (
                <p className="p-6 text-sm text-ink-500">Nothing yet</p>
            ) : (
                <ul data-testid="restore-points" className="flex-1 min-w-0 overflow-y-auto divide-y divide-edge">
                    {(points ?? []).map((point) => (
                        <li key={point.id} className="flex flex-wrap items-center gap-x-3 px-4 md:px-6 py-2">
                            <div className="min-w-0 flex-1 basis-48 py-1">
                                <div className="text-sm font-semibold text-ink-900 break-words">
                                    {point.kind === 'manual' ? (
                                        <div className="-mx-2">
                                            <ReaderTitleField
                                                label={`Version name, ${restorePointAge(point.timestamp, now)}`}
                                                value={point.label}
                                                isSelected={point.id === newId}
                                                plain
                                                onCommit={(name) => void rename(point, name)}
                                            />
                                        </div>
                                    ) : (
                                        point.label
                                    )}
                                </div>
                                <div className="text-xs text-ink-500 mt-0.5">
                                    {restorePointAge(point.timestamp, now)} · {point.words.toLocaleString()} words
                                </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                                {confirmId === point.id ? (
                                    <>
                                        <button
                                            type="button"
                                            autoFocus
                                            onClick={() => setConfirmId(null)}
                                            className={`${rowButton} text-ink-600 hover:bg-wash`}
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => void restore(point)}
                                            disabled={busy || loading}
                                            className={`${rowButton} bg-btn hover:bg-btn-hover text-btn-ink`}
                                        >
                                            Restore this version
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => setDeleting(point)}
                                            aria-label={`Delete ${point.label}, ${restorePointAge(point.timestamp, now)}`}
                                            className={`${rowButton} text-ink-500 hover:text-blush-600`}
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setConfirmId(point.id)}
                                            disabled={busy || loading}
                                            aria-label={`Restore ${point.label}, ${restorePointAge(point.timestamp, now)}`}
                                            className={`${rowButton} border border-edge-strong text-ink-800 hover:bg-wash`}
                                        >
                                            Restore
                                        </button>
                                    </>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </ReaderDialog>
    );
}
