/**
 * @module hooks/useLoreImport
 * Importing world-building documents (Phase 6E-3, persistence half).
 *
 * - Setup screen: files are read to text and held as a draft (kept in localStorage) until a
 *   story is created from them.
 * - World page of an existing story: documents, and lorebooks from other apps, become facts in the
 *   story's memory and are filed for the search.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { STORAGE_KEYS } from '@/config';
import {
    combineImportedLoreText,
    describeLoreFileImport,
    documentFacts,
    lorebookFacts,
    removeImportedLoreFile,
    updateImportedLoreFile,
    withWorldFacts,
    type ImportedLoreFile
} from '@/domain/lore';
import { extractTextFromFile, lorebookIn } from '@/services/documents';
import { storyStore } from '@/services/storage';
import type { CanonEntry, UnifiedStoryMemory } from '@/types';
import { problemInWords, safeLocalStorageSet } from '@/utils';

export const DRAFT_LORE_FILES_STORAGE_KEY = STORAGE_KEYS.draftLoreFiles;
/** Larger drafts are kept in memory only; localStorage quotas are small. */
const MAX_PERSISTED_DRAFT_CHARS = 1500000;

type ToastVariant = 'success' | 'error' | 'info' | 'warning' | 'warn';
type LoreStory = { id?: string; lore?: unknown[]; memory?: UnifiedStoryMemory };
type FileLike = File & { name?: string; size?: number };
type FileInputEvent = { target: { files?: ArrayLike<FileLike> | null; value: string | null } };
type FilesInput = FileInputEvent | ArrayLike<FileLike> | FileLike | null | undefined;

export interface UseLoreImportParams<TStory extends LoreStory = LoreStory> {
    /** Lore of the open story, read when a post-generation import starts. */
    story: TStory;
    setStory: (updater: (prev: TStory) => TStory) => unknown;
    /** The distilled world primer is stale once the source documents change. */
    setWorldPrimer: (primer: string | null) => void;
    showToast: (message: string, variant?: ToastVariant) => void;
    setLoading: (loading: boolean) => void;
    setLoadingStep: (step: string) => void;
    /** Incrementally syncs per-story canon embeddings & auto-primer after import. */
    syncStoryCanon?: (
        story: TStory,
        opts?: { clearStory?: boolean; compilePrimer?: boolean; forcePrimerWhenEmpty?: boolean }
    ) => Promise<unknown>;
}

export interface UseLoreImportResult {
    importedLoreFiles: ImportedLoreFile[];
    setImportedLoreFiles: Dispatch<SetStateAction<ImportedLoreFile[]>>;
    importingLore: boolean;
    setImportingLore: Dispatch<SetStateAction<boolean>>;
    /** All Setup documents as one text. */
    importedLoreText: string;
    /** Bumped whenever the Setup documents are replaced or discarded; stale reads are ignored. */
    loreImportVersionRef: MutableRefObject<number>;
    /** Drops the Setup documents and cancels reads still in flight. */
    discardImportedLore: () => void;
    handleUpdateLoreFile: (fileId: string, newText: string) => void;
    handleRemoveLoreFile: (fileId: string) => void;
    /** Setup screen: read files (input change event or a file list) into the draft. */
    handleLoreImport: (eventOrFiles: FilesInput) => Promise<void>;
    /** Existing story: turns documents and lorebooks into facts about the world. */
    handlePostGenLoreImport: (fileOrFiles: FilesInput) => Promise<void>;
}

const isInputEvent = (value: FilesInput): value is FileInputEvent =>
    Boolean(value && typeof value === 'object' && 'target' in value && value.target);
function readStoredDraft(): ImportedLoreFile[] {
    try {
        const raw = localStorage.getItem(DRAFT_LORE_FILES_STORAGE_KEY);
        if (!raw) return [];
        const parsed: unknown = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as ImportedLoreFile[]) : [];
    } catch {
        return [];
    }
}

export function useLoreImport<TStory extends LoreStory = LoreStory>({
    setStory,
    setWorldPrimer,
    showToast,
    setLoading,
    setLoadingStep,
    syncStoryCanon
}: UseLoreImportParams<TStory>): UseLoreImportResult {
    const [importedLoreFiles, setImportedLoreFiles] = useState<ImportedLoreFile[]>(readStoredDraft);
    const [importingLore, setImportingLore] = useState(false);
    const loreImportVersionRef = useRef(0);

    useEffect(() => {
        try {
            if (!importedLoreFiles || importedLoreFiles.length === 0) {
                localStorage.removeItem(DRAFT_LORE_FILES_STORAGE_KEY);
            } else {
                const serialized = JSON.stringify(importedLoreFiles);
                if (serialized.length <= MAX_PERSISTED_DRAFT_CHARS) {
                    safeLocalStorageSet(DRAFT_LORE_FILES_STORAGE_KEY, serialized);
                }
            }
        } catch {
            // Draft persistence is best effort.
        }
    }, [importedLoreFiles]);

    const importedLoreText = useMemo(() => combineImportedLoreText(importedLoreFiles), [importedLoreFiles]);

    const handleUpdateLoreFile = useCallback(
        (fileId: string, newText: string) => {
            setImportedLoreFiles((previous) => updateImportedLoreFile(previous, fileId, newText));
            setWorldPrimer(null);
        },
        // setWorldPrimer is a stable state setter.
        []
    );

    const handleRemoveLoreFile = useCallback(
        (fileId: string) => {
            setImportedLoreFiles((previous) => removeImportedLoreFile(previous, fileId));
            setWorldPrimer(null);
        },
        // setWorldPrimer is a stable state setter.
        []
    );

    const discardImportedLore = (): void => {
        loreImportVersionRef.current++;
        setImportedLoreFiles([]);
        setImportingLore(false);
    };

    const reportProgress = (p?: { message?: string } | null): void => {
        if (p?.message) setLoadingStep(p.message);
    };

    const handleLoreImport = async (eventOrFiles: FilesInput): Promise<void> => {
        const files: FileLike[] = isInputEvent(eventOrFiles)
            ? Array.from(eventOrFiles.target.files || [])
            : Array.from((eventOrFiles as ArrayLike<FileLike> | null | undefined) || []);
        if (isInputEvent(eventOrFiles)) eventOrFiles.target.value = ''; // Allow adding the same file again after removal.
        if (!files.length) return;
        const importVersion = ++loreImportVersionRef.current;
        setImportingLore(true);
        try {
            const results = await Promise.allSettled(
                files.map(async (file, index): Promise<ImportedLoreFile> => {
                    const text = await extractTextFromFile(file, reportProgress);
                    if (!text || !text.trim()) throw new Error('Document contains no extractable text');
                    return {
                        id: `${importVersion}-${index}`,
                        name: file.name || `Document ${index + 1}`,
                        size: file.size || text.length,
                        text: text.trim()
                    };
                })
            );
            // The documents were cleared or replaced while these were being read.
            if (importVersion !== loreImportVersionRef.current) return;
            const loaded = results
                .filter((r): r is PromiseFulfilledResult<ImportedLoreFile> => r.status === 'fulfilled')
                .map((r) => r.value);
            const failedNames = files
                .filter((_file, index) => results[index].status === 'rejected')
                .map((file) => file.name || 'file');
            if (loaded.length) {
                setImportedLoreFiles((previous) => [...previous, ...loaded]);
                setWorldPrimer(null);
            }
            const report = describeLoreFileImport(loaded.length, failedNames);
            showToast(report.message, report.variant);
        } catch (err) {
            showToast(`The document could not be read: ${problemInWords(err)}`, 'error');
        } finally {
            if (importVersion === loreImportVersionRef.current) setImportingLore(false);
        }
    };

    const handlePostGenLoreImport = async (fileOrFiles: FilesInput): Promise<void> => {
        const files: FileLike[] = isInputEvent(fileOrFiles)
            ? Array.from(fileOrFiles.target.files || [])
            : (Array.isArray(fileOrFiles) ? fileOrFiles : [fileOrFiles as FileLike]).filter(Boolean);
        if (isInputEvent(fileOrFiles)) fileOrFiles.target.value = null;
        if (!files.length) return;

        setLoading(true);
        try {
            const facts: CanonEntry[] = [];
            const readNames: string[] = [];
            const unread: string[] = [];
            let leftOut = 0;

            for (const file of files) {
                const filename = file.name || 'Document';
                setLoadingStep(`Reading ${filename}`);
                try {
                    const book = await lorebookIn(file);
                    const found = book
                        ? lorebookFacts(book)
                        : documentFacts((await extractTextFromFile(file, reportProgress)) || '', filename);
                    if (found.length === 0) {
                        unread.push(`There is no text to read in ${filename}.`);
                        continue;
                    }
                    facts.push(...found);
                    readNames.push(filename);
                    leftOut += book?.skipped ?? 0;
                } catch (err) {
                    console.error(`Failed to read ${filename}:`, err);
                    unread.push(`${filename}: ${problemInWords(err)}`);
                }
            }
            if (facts.length === 0) {
                showToast(unread.join(' '), 'error');
                return;
            }

            let updated: TStory | null = null;
            setStory((prev) => {
                updated = withWorldFacts(prev, facts);
                return updated;
            });
            const saved = updated as TStory | null;
            if (saved?.id) {
                storyStore
                    .saveStory(saved.id, saved as Record<string, unknown>)
                    .catch((err) => console.warn('Failed saving imported facts:', err));
            }
            setLoadingStep(`Filing ${readNames.length === 1 ? readNames[0] : `${readNames.length} files`}`);
            if (saved) await syncStoryCanon?.(saved, { compilePrimer: true, forcePrimerWhenEmpty: true });

            const from = readNames.length === 1 ? readNames[0] : `${readNames.length} files`;
            const left = leftOut > 0 ? ` ${leftOut} switched off or empty, left out.` : '';
            const added = `${facts.length === 1 ? '1 fact' : `${facts.length} facts`} added from ${from}.${left}`;
            showToast([added, ...unread].join(' '), unread.length > 0 ? 'warn' : 'success');
        } catch (err) {
            console.error('Failed to import facts about the world:', err);
            showToast(`The import did not work: ${problemInWords(err)}`, 'error');
        } finally {
            setLoading(false);
        }
    };

    return {
        importedLoreFiles,
        setImportedLoreFiles,
        importingLore,
        setImportingLore,
        importedLoreText,
        loreImportVersionRef,
        discardImportedLore,
        handleUpdateLoreFile,
        handleRemoveLoreFile,
        handleLoreImport,
        handlePostGenLoreImport
    };
}
