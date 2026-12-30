/**
 * @module hooks/useStoryTransfer
 * Getting a story out of and into the app (Phase 6E-3, persistence half): JSON, audio-drama
 * script and EPUB export, and file import. File building, parsing and storing are done by
 * `@/services/export`; this hook switches the app to the imported story and reports the result.
 */

import type { ChangeEvent, Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
    exportAudioDramaTxt,
    exportStoryEpub,
    exportStoryJson,
    exportStoryMarkdown,
    printStory,
    parseStoryImportFile,
    persistImportedStory,
    summarizeImportedStory
} from '@/services/export';
import { audioStore, imageStore, storyStore } from '@/services/storage';
import { problemInWords } from '@/utils';

type ToastVariant = 'success' | 'error' | 'info' | 'warning';
type TransferStory = Record<string, unknown>;
type ExportableStory = Parameters<typeof exportStoryEpub>[0];

export interface UseStoryTransferParams<TStory extends TransferStory = TransferStory> {
    story: TStory;
    storyRef: MutableRefObject<TStory>;
    setStory: (next: TStory) => unknown;
    setActiveStoryId: (id: string) => void;
    setLoadedImages: (images: { cover: string | null }) => void;
    setPortraitReload: Dispatch<SetStateAction<number>>;
    setView: (view: string) => void;
    refreshLibrary: () => Promise<void>;
    refreshAvailableSceneAudio: (storyId: string) => Promise<unknown> | unknown;
    showToast: (message: string, variant?: ToastVariant, options?: Record<string, unknown> | null) => void;
    /** Closes the current toast immediately (the import toast's buttons use it). */
    dismissToast: () => void;
    /** Resolves true when the user confirms; used for the overwrite-or-copy question. */
    requestConfirm: (options: {
        title: string;
        message: string;
        confirmLabel?: string;
        cancelLabel?: string;
        secondaryLabel?: string;
        isSecondaryDestructive?: boolean;
        danger?: boolean;
    }) => Promise<boolean | 'secondary'>;
    enterReaderMode: (seqIdx: number, sceneIdx: number) => void;
    playSceneAudio: (seqIdx: number, sceneIdx: number, options: { autoplay: boolean; follow: boolean }) => unknown;
    /** Delay before audio starts after entering the reader from the import toast. */
    listenDelayMs?: number;
}

export interface UseStoryTransferResult {
    handleExport: () => void;
    handleExportAudioDramaTxt: () => void;
    /** `appendix` adds the cast and lore after the last chapter. */
    handleExportEpub: (appendix?: boolean) => Promise<void>;
    handleExportMarkdown: () => void;
    handleExportPdf: () => void;
    handleImport: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
}

const sceneWords = (count: number): string => (count === 1 ? '1 scene' : `${count} scenes`);

export function useStoryTransfer<TStory extends TransferStory = TransferStory>({
    story,
    storyRef,
    setStory,
    setActiveStoryId,
    setLoadedImages,
    setPortraitReload,
    setView,
    refreshLibrary,
    refreshAvailableSceneAudio,
    showToast,
    dismissToast,
    requestConfirm,
    enterReaderMode,
    playSceneAudio,
    listenDelayMs = 120
}: UseStoryTransferParams<TStory>): UseStoryTransferResult {
    const handleExport = (): void => {
        try {
            exportStoryJson(story);
        } catch (err) {
            showToast('Nothing was exported: ' + problemInWords(err), 'error');
        }
    };

    const handleExportAudioDramaTxt = (): void => {
        try {
            const result = exportAudioDramaTxt(story as ExportableStory);
            if (result.sceneCount === 0) {
                showToast('No scene is written yet', 'info');
                return;
            }
            showToast(`Script saved: ${sceneWords(result.sceneCount)}`, 'success');
        } catch (err) {
            console.error('Audio drama export error:', err);
            showToast('Nothing was exported: ' + problemInWords(err), 'error');
        }
    };

    const handleExportMarkdown = (): void => {
        try {
            const result = exportStoryMarkdown(story as Parameters<typeof exportStoryMarkdown>[0]);
            if (result.sceneCount === 0) showToast('No scene is written yet', 'info');
            else showToast(`Text saved: ${sceneWords(result.sceneCount)}`, 'success');
        } catch (err) {
            showToast('Nothing was exported: ' + problemInWords(err), 'error');
        }
    };

    const handleExportPdf = (): void => {
        try {
            const result = printStory(story as Parameters<typeof printStory>[0]);
            if (result.sceneCount === 0) showToast('No scene is written yet', 'info');
            else showToast('Choose “Save as PDF” in the print window', 'info');
        } catch (err) {
            showToast('Nothing was printed: ' + problemInWords(err), 'error');
        }
    };

    const handleExportEpub = async (appendix = false): Promise<void> => {
        try {
            const result = await exportStoryEpub(story as ExportableStory, { imageStore, audioStore, appendix });
            const { oldAudioCount: old } = result;
            if (old > 0) {
                const which = old === 1 ? 'recording in it is' : 'recordings in it are';
                showToast(`EPUB saved. ${old} ${which} out of date`, 'warning', { durationMs: 0 });
            }
        } catch (e) {
            const msg = problemInWords(e);
            if (msg.startsWith('Could not load the EPUB library')) {
                showToast(msg, 'error');
                return;
            }
            console.error(e);
            showToast(`Nothing was exported: ${msg}`, 'error');
        }
    };

    const handleImport = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
        const file = event.target.files?.[0];
        if (!file) return;
        try {
            const payload = await parseStoryImportFile(file);
            const result = await persistImportedStory(payload, {
                confirmOverwrite: async ({ mergedStory }) => {
                    const choice = await requestConfirm({
                        title: `“${String(mergedStory.title || 'Untitled')}” is already on the Bookshelf`,
                        message: 'Replacing it deletes the audio it has here. History keeps the text it has now.',
                        confirmLabel: 'Import a copy',
                        secondaryLabel: 'Replace it',
                        isSecondaryDestructive: true
                    });
                    if (choice === 'secondary') return 'replace';
                    return choice ? 'copy' : 'cancel';
                },
                storyStore,
                imageStore,
                audioStore,
                onAfterAudioImport: async (newId) => {
                    await refreshAvailableSceneAudio(newId);
                }
            });

            if (!result) return;

            // Make the imported story the open one.
            const importedStory = result.story as TStory;
            storyRef.current = importedStory;
            setActiveStoryId(result.storyId);
            setStory(importedStory);
            setLoadedImages({ cover: result.coverUrl || null });
            setPortraitReload((value) => value + 1);
            setView('dashboard');

            await refreshLibrary();

            const summary = summarizeImportedStory(result);
            const { seqIdx: startSeq, sceneIdx: startSc } = summary.firstSceneCoord;
            showToast(summary.message, 'success', {
                bookCard: {
                    title: summary.title,
                    coverSrc: summary.coverSrc,
                    badge: 'Imported to Bookshelf',
                    story: result.story,
                    audioCount: summary.audioCount,
                    totalScenes: summary.totalScenes,
                    onRead: () => {
                        dismissToast();
                        enterReaderMode(startSeq, startSc);
                    },
                    onListen: () => {
                        dismissToast();
                        enterReaderMode(startSeq, startSc);
                        setTimeout(
                            () => playSceneAudio(startSeq, startSc, { autoplay: true, follow: true }),
                            listenDelayMs
                        );
                    },
                    onStudio: () => {
                        dismissToast();
                        setView('dashboard');
                    }
                }
            });
        } catch (error) {
            showToast(problemInWords(error), 'error');
        } finally {
            // Let the same file be chosen again.
            event.target.value = '';
        }
    };

    return { handleExport, handleExportAudioDramaTxt, handleExportEpub, handleExportMarkdown, handleExportPdf, handleImport };
}
