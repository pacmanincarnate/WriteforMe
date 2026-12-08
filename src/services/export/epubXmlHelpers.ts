/**
 * @module services/export/epubXmlHelpers
 * Low-level EPUB helpers: zip folder creation with failure checks, data-URL to Blob
 * conversion, MIME/extension sniffing, XHTML void-tag fixing, action-scene detection,
 * and act chapter resolution.
 */

import type { JSZipArchive } from '@/services/documents';
import type { SceneBlueprint } from '@/types';
import type { ExportLegacyChapter, StoryExportInput } from './audioDramaTxtExport';
export function requireFolder(parent: JSZipArchive, name: string): JSZipArchive {
    const folder = parent.folder(name);
    if (!folder) {
        throw new Error(`Failed to create EPUB zip folder "${name}".`);
    }
    return folder;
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

export function ensureXhtmlVoidTags(html: string): string {
    return String(html || '').replace(
        /<(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)([^>]*?)(?<!\/)>/gi,
        '<$1$2 />'
    );
}

export function isActionScene(scene: SceneBlueprint | undefined, sIdx: number): boolean {
    if (scene && (scene.scene_type || scene.type)) {
        const t = String(scene.scene_type || scene.type)
            .toLowerCase()
            .trim();
        if (t.includes('proactive') || t.includes('action') || t === 'scene') return true;
        if (t.includes('reactive') || t.includes('reaction') || t.includes('sequel')) return false;
    }
    return sIdx % 2 === 0;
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
