/**
 * @module utils/proseText
 * Shared prose-entry text extraction, URL/ID slugification, and numeric clamping helpers.
 */

/**
 * Extracts readable prose text from either a plain string or a structured prose entry object
 * (`final` → `draft` → `prose` → `text`).
 */
export function extractProseEntryText(entry: unknown): string {
    if (typeof entry === 'string') return entry;
    if (!entry || typeof entry !== 'object') return '';
    const record = entry as Record<string, unknown>;
    const candidate = record.final || record.draft || record.prose || record.text;
    return typeof candidate === 'string' ? candidate : '';
}

export function slugify(text: string): string {
    return String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
}

/** Clamps a number to the inclusive `[min, max]` range. */
export function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}
