/**
 * @module services/export/epubXmlHelpers
 * Low-level EPUB helpers: zip folder creation with failure checks, data-URL to Blob
 * conversion, MIME/extension sniffing, XHTML void-tag fixing, action-scene detection,
 * and act chapter resolution.
 */

import type { JSZipArchive } from '@/services/documents';
import { escapeXml } from '@/utils';
import type { ExportLegacyChapter, StoryExportInput } from './audioDramaTxtExport';
import type { EpubBuildContext } from './epubExportTypes';

export function requireFolder(parent: JSZipArchive, name: string): JSZipArchive {
    const folder = parent.folder(name);
    if (!folder) {
        throw new Error(`Failed to create EPUB zip folder "${name}".`);
    }
    return folder;
}

/**
 * Opens an entry of toc.ncx for a page in `Text/`. The caller adds the entries under it, if any,
 * and closes it with `</navPoint>`.
 */
export function openNavPoint(ctx: EpubBuildContext, heading: string, file: string): string {
    const order = ctx.playOrder++;
    return `<navPoint id="navPoint-${order}" playOrder="${order}"><navLabel><text>${escapeXml(heading)}</text></navLabel><content src="Text/${file}"/>`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
    const arr = dataUrl.split(',');
    const mimeMatch = arr[0]?.match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const bstr = atob(arr[1] || '');
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
        u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
}

export function getMimeAndExt(dataUrl: string): { mime: string; ext: string } {
    const mimeMatch = dataUrl.split(',')[0]?.match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const subtype = mime.split('/')[1] || 'jpg';
    const ext = subtype === 'jpeg' ? 'jpg' : subtype;
    return { mime, ext };
}

/** The first lines of every page. A page is read as XML, which knows no `&nbsp;` or `&bull;`. */
export const XHTML_OPEN = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">`;

/** Closes void tags and spells out the one HTML entity the browser writes, so the page is XML. */
export function toXhtml(html: string): string {
    return String(html || '')
        .replace(
            /<(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)([^>]*?)(?<!\/)>/gi,
            '<$1$2 />'
        )
        .replace(/&nbsp;/g, '&#160;');
}

export function getChaptersForAct(
    chapters: StoryExportInput['chapters'],
    actIdx: number
): ExportLegacyChapter[] {
    if (!chapters) return [];
    if (Array.isArray(chapters)) {
        return Array.isArray(chapters[actIdx]) ? chapters[actIdx] : [];
    }
    const byNumKey = chapters[String(actIdx)];
    return Array.isArray(byNumKey) ? byNumKey : [];
}
