/**
 * @module views/setup/SetupLore
 * Notes, story bibles and other documents to build the new story on: added with the button or
 * dropped on the row, and editable until the story is created.
 */

import React from 'react';
import { LoreFileCard, Upload, type LoreFileItem } from '@/components';

export interface SetupLoreProps {
    importedLoreFiles: LoreFileItem[];
    importingLore: boolean;
    isDraggingSetupLore: boolean;
    setIsDraggingSetupLore: (dragging: boolean) => void;
    loreInputRef: React.RefObject<HTMLInputElement>;
    handleLoreImport: (eOrFiles: React.ChangeEvent<HTMLInputElement> | File[]) => void | Promise<void>;
    handleUpdateLoreFile: (id: string, nextText: string) => void;
    handleRemoveLoreFile: (id: string) => void;
    clearImportedLore: () => void;
    loading: boolean;
}

export function SetupLore({
    importedLoreFiles,
    importingLore,
    isDraggingSetupLore,
    setIsDraggingSetupLore,
    loreInputRef,
    handleLoreImport,
    handleUpdateLoreFile,
    handleRemoveLoreFile,
    clearImportedLore,
    loading
}: SetupLoreProps) {
    const drag = (dragging: boolean) => (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingSetupLore(dragging);
    };
    return (
        <div
            data-testid="setup-lore"
            onDragOver={drag(true)}
            onDragEnter={drag(true)}
            onDragLeave={drag(false)}
            onDrop={(e) => {
                drag(false)(e);
                const droppedFiles = Array.from(e.dataTransfer?.files || []);
                if (droppedFiles.length) handleLoreImport(droppedFiles);
            }}
            className={`rounded-xl border border-dashed transition-colors ${
                isDraggingSetupLore ? 'border-gold bg-gold-tint' : 'border-edge-strong'
            }`}
        >
            <button
                type="button"
                onClick={() => loreInputRef.current?.click()}
                disabled={loading || importingLore}
                className="w-full min-h-11 px-3.5 py-3 flex items-center gap-2 text-sm font-medium text-ink-700 hover:text-ink-900 disabled:opacity-50 cursor-pointer"
            >
                <Upload size={15} aria-hidden="true" className="shrink-0 text-gold-ink" />
                {importingLore ? 'Reading files…' : 'Add lore, notes or a story bible'}
            </button>
            <input
                type="file"
                id="loreFileInput"
                ref={loreInputRef}
                onChange={handleLoreImport}
                className="hidden"
                accept=".txt,.md,.markdown,.docx,.pdf,.epub,.json,.csv"
                multiple
                disabled={loading || importingLore}
                aria-label="Add lore files"
            />
            {importedLoreFiles.length > 0 && (
                <div className="px-3.5 pb-3.5 space-y-2">
                    {importedLoreFiles.map((file) => (
                        <LoreFileCard
                            key={file.id}
                            file={file}
                            onUpdate={handleUpdateLoreFile}
                            onRemove={handleRemoveLoreFile}
                        />
                    ))}
                    {importedLoreFiles.length > 1 && (
                        <button
                            type="button"
                            onClick={clearImportedLore}
                            className="min-h-11 md:min-h-0 text-xs font-semibold text-ink-600 hover:text-blush-700 cursor-pointer"
                        >
                            Remove all
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
