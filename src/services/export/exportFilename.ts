/**
 * @module services/export/exportFilename
 * Builds canonical `ELP_[Series_Name]_[series sequence ##]_[Story_Name]_[YYMMDD]_##`
 * (and standalone `ELP_[Story_Name]_[YYMMDD]_##`) filenames with a daily per-story,
 * per-format export counter persisted in `localStorage`.
 */

import { STORAGE_KEYS } from '@/config';

export interface ExportNameSeriesLike {
    id?: unknown;
    title?: unknown;
    book_number?: unknown;
}

export interface ExportNameStoryLike {
    id?: unknown;
    title?: unknown;
    series?: ExportNameSeriesLike | null;
}

export interface BuildExportFilenameOptions {
    format: string;
    ext?: string;
    scopeTag?: string;
    date?: Date;
    increment?: boolean;
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
}

interface ExportCounterStorePayload {
    date: string;
    counts: Record<string, number>;
}

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const pad2 = (num: number): string => String(num).padStart(2, '0');

/** Sanitizes a title or tag segment for export filenames while preserving original casing. */
export function sanitizeExportSegment(raw: unknown, fallback: string): string {
    const trimmed = str(raw);
    if (!trimmed) return fallback;
    const cleaned = trimmed
        .replace(/['’]/g, '')
        .replace(/[^A-Za-z0-9-]+/g, '_')
        .replace(/_{2,}/g, '_')
        .replace(/^[_-]+|[_-]+$/g, '');
    return cleaned || fallback;
}

/** Formats a local calendar date as `YYMMDD`. */
export function formatExportDateStamp(date: Date = new Date()): string {
    const yy = pad2(date.getFullYear() % 100);
    const mm = pad2(date.getMonth() + 1);
    const dd = pad2(date.getDate());
    return `${yy}${mm}${dd}`;
}

/** Formats a sequence scope tag as `Seq##`. */
export function formatSequenceScopeTag(seqNum: number): string {
    const num = Math.max(1, Math.floor(Number(seqNum) || 1));
    return `Seq${pad2(num)}`;
}

/** Formats a scene scope tag as `Seq##_Sc##`. */
export function formatSceneScopeTag(seqNum: number, sceneNum: number): string {
    const scene = Math.max(1, Math.floor(Number(sceneNum) || 1));
    return `${formatSequenceScopeTag(seqNum)}_Sc${pad2(scene)}`;
}

function resolveStoryIdentity(rawStory: unknown): {
    hasSeries: boolean;
    seriesName: string;
    seriesSeq: string;
    storyName: string;
    storyKey: string;
} {
    const storyObj =
        rawStory && typeof rawStory === 'object' && !Array.isArray(rawStory)
            ? (rawStory as ExportNameStoryLike)
            : null;
    const seriesRaw = storyObj?.series;
    const seriesObj =
        seriesRaw && typeof seriesRaw === 'object' && !Array.isArray(seriesRaw)
            ? seriesRaw
            : null;
    const hasSeriesId =
        typeof seriesObj?.id === 'string' ? seriesObj.id.trim().length > 0 : Boolean(seriesObj?.id);
    const hasSeries = Boolean(seriesObj && (hasSeriesId || str(seriesObj.title).length > 0));

    const seriesName = hasSeries ? sanitizeExportSegment(seriesObj?.title, 'Series') : '';
    const bookNumber = hasSeries ? Math.max(1, Math.floor(Number(seriesObj?.book_number)) || 1) : 1;
    const seriesSeq = hasSeries ? pad2(bookNumber) : '';
    const storyName = sanitizeExportSegment(storyObj?.title, 'Untitled');

    const rawId = str(storyObj?.id);
    const storyKey =
        rawId || (hasSeries ? `${seriesName}_${seriesSeq}_${storyName}` : storyName);

    return { hasSeries, seriesName, seriesSeq, storyName, storyKey };
}

function resolveStorage(
    provided: Pick<Storage, 'getItem' | 'setItem'> | null | undefined
): Pick<Storage, 'getItem' | 'setItem'> | null {
    if (provided !== undefined) return provided;
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
        return null;
    }
}

function readDailyCounts(
    storage: Pick<Storage, 'getItem' | 'setItem'> | null,
    dateStamp: string
): Record<string, number> {
    if (!storage) return {};
    try {
        const raw = storage.getItem(STORAGE_KEYS.exportCountersV1);
        if (!raw) return {};
        const parsed = JSON.parse(raw) as Partial<ExportCounterStorePayload> | null;
        if (
            !parsed ||
            typeof parsed !== 'object' ||
            parsed.date !== dateStamp ||
            !parsed.counts ||
            typeof parsed.counts !== 'object' ||
            Array.isArray(parsed.counts)
        ) {
            return {};
        }
        const safeCounts: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed.counts)) {
            if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
                safeCounts[k] = Math.floor(v);
            }
        }
        return safeCounts;
    } catch {
        return {};
    }
}

function resolveDailyExportCounter(
    storyKey: string,
    format: string,
    dateStamp: string,
    increment: boolean,
    storageArg: Pick<Storage, 'getItem' | 'setItem'> | null | undefined
): number {
    const storage = resolveStorage(storageArg);
    const counts = readDailyCounts(storage, dateStamp);
    const bucketKey = `${storyKey}::${format}`;
    const current = counts[bucketKey] || 0;
    const next = current + 1;

    if (increment && storage) {
        try {
            const payload: ExportCounterStorePayload = {
                date: dateStamp,
                counts: { ...counts, [bucketKey]: next }
            };
            storage.setItem(STORAGE_KEYS.exportCountersV1, JSON.stringify(payload));
        } catch {
            // Storage quota / restricted environments should never block an export.
        }
    }

    return next;
}

/** Builds the extensionless filename stem for any story export. */
export function buildStoryExportStem(
    story: unknown,
    options: Omit<BuildExportFilenameOptions, 'ext'>
): string {
    const { hasSeries, seriesName, seriesSeq, storyName, storyKey } = resolveStoryIdentity(story);
    const dateStamp = formatExportDateStamp(options.date ?? new Date());
    const counter = resolveDailyExportCounter(
        storyKey,
        options.format,
        dateStamp,
        options.increment ?? false,
        options.storage
    );
    const counterStr = pad2(counter);
    const cleanScopeTag = options.scopeTag ? sanitizeExportSegment(options.scopeTag, '') : '';

    return [
        'ELP',
        ...(hasSeries ? [seriesName, seriesSeq] : []),
        storyName,
        ...(cleanScopeTag ? [cleanScopeTag] : []),
        dateStamp,
        counterStr
    ]
        .filter(Boolean)
        .join('_');
}

/** Builds the full export filename (with optional extension) for any story export. */
export function buildStoryExportFilename(
    story: unknown,
    options: BuildExportFilenameOptions
): string {
    const stem = buildStoryExportStem(story, options);
    const cleanExt = options.ext ? options.ext.replace(/^\.+/, '').trim() : '';
    return cleanExt ? `${stem}.${cleanExt}` : stem;
}
