/**
 * @module services/export/jsonExport
 * Downloads a canonical JSON snapshot of the active story.
 */

import { buildStoryExportFilename } from './exportFilename';

/** Serializes a story document and triggers a `.json` browser download. */
export function exportStoryJson(story: unknown): void {
    const jsonString = JSON.stringify(story);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildStoryExportFilename(story, {
        format: 'json',
        ext: 'json',
        increment: true
    });
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}
