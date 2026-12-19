/**
 * @module services/documents/documentExtractorDispatch
 * Structured/text extraction (`.json`, `.csv`, `.txt`, `.md`) plus the master
 * `extractTextFromFile` dispatcher across all supported upload formats.
 */

import { yieldToMain } from './loaders';
import { extractTextFromDocx, extractTextFromEpub, extractTextFromPdf } from './docxPdfEpubExtractors';
import type { ExtractableFileInput, ExtractionProgressCallback } from './extractorTypes';
/** Extracts and formats JSON documents or story backups into Markdown records. */
export async function extractTextFromJson(
    fileOrString: string | ExtractableFileInput,
    onProgress?: ExtractionProgressCallback
): Promise<string> {
    onProgress?.({ stage: 'parsing', message: 'Parsing JSON data...' });
    await yieldToMain();

    let jsonString: string;
    if (typeof fileOrString === 'string') {
        jsonString = fileOrString;
    } else if (fileOrString && typeof fileOrString.text === 'function') {
        jsonString = await fileOrString.text();
    } else {
        throw new Error('Invalid input: expected string or File for JSON parsing.');
    }

    if (!jsonString || !jsonString.trim()) {
        throw new Error('JSON file is empty.');
    }

    let data: unknown;
    try {
        data = JSON.parse(jsonString);
    } catch (err) {
        try {
            const sanitized = jsonString.replace(/,\s*([\]}])/g, '$1');
            data = JSON.parse(sanitized);
        } catch {
            throw new Error(
                `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`
            );
        }
    }

    onProgress?.({ stage: 'formatting', message: 'Synthesizing semantic Markdown records...' });
    await yieldToMain();

    if (
        data &&
        typeof data === 'object' &&
        !Array.isArray(data) &&
        ((data as { story?: unknown }).story || Array.isArray((data as { lore?: unknown }).lore))
    ) {
        const obj = data as {
            story?: {
                title?: string;
                world_primer?: string;
                lore?: Array<{ topic?: string; title?: string; detail?: string; text?: string; description?: string }>;
            };
            world_primer?: string;
            lore?: Array<{ topic?: string; title?: string; detail?: string; text?: string; description?: string }>;
        };
        const parts: string[] = [];
        const storyObj = obj.story || {};
        if (storyObj.title) parts.push(`# Story World Lore: ${storyObj.title}\n`);
        if (storyObj.world_primer || obj.world_primer) {
            parts.push(`## World Primer\n\n${storyObj.world_primer || obj.world_primer}\n`);
        }
        const loreList = obj.lore || storyObj.lore || [];
        if (Array.isArray(loreList) && loreList.length > 0) {
            parts.push(`## Lore Entries (${loreList.length} items)\n`);
            for (const item of loreList) {
                const topic = item.topic || item.title || 'World Fact';
                const detail = item.detail || item.text || item.description || '';
                parts.push(`### ${topic}\n\n${detail}\n`);
            }
        }
        if (parts.length > 0) {
            return parts.join('\n\n').trim();
        }
    }

    if (Array.isArray(data)) {
        if (!data.length) throw new Error('JSON array is empty.');
        const records = data.map((item, idx) => {
            if (typeof item !== 'object' || item === null) {
                return `- ${String(item)}`;
            }
            const rec = item as Record<string, unknown>;
            const nameKey = Object.keys(rec).find((k) =>
                /^(name|title|topic|id|character|location)$/i.test(k)
            );
            const recordTitle = nameKey ? String(rec[nameKey]) : `Record ${idx + 1}`;
            let card = `### ${recordTitle}\n`;
            for (const [k, v] of Object.entries(rec)) {
                if (k === nameKey) continue;
                const valStr = typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v);
                card += `- **${k}**: ${valStr}\n`;
            }
            return card;
        });
        return `# Structured Lore Records (${data.length} entries)\n\n` + records.join('\n\n');
    }

    if (typeof data === 'object' && data !== null) {
        const walkJson = (obj: Record<string, unknown>, depth = 1): string => {
            const h = '#'.repeat(Math.min(depth + 1, 5));
            let out = '';
            for (const [k, v] of Object.entries(obj)) {
                if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
                    out += `\n\n${h} ${k}\n\n` + walkJson(v as Record<string, unknown>, depth + 1);
                } else if (Array.isArray(v)) {
                    out += `\n\n${h} ${k}\n\n`;
                    v.forEach((elem) => {
                        out +=
                            typeof elem === 'object'
                                ? `\n- ${JSON.stringify(elem)}`
                                : `\n- ${String(elem)}`;
                    });
                } else {
                    out += `- **${k}**: ${String(v)}\n`;
                }
            }
            return out;
        };

        return `# World Lore Dictionary\n\n` + walkJson(data as Record<string, unknown>).trim();
    }

    return String(data);
}

/** Parses RFC-4180 CSV/TSV files into a Markdown summary table and entity cards. */
export async function extractTextFromCsv(
    fileOrString: string | ExtractableFileInput,
    onProgress?: ExtractionProgressCallback
): Promise<string> {
    onProgress?.({ stage: 'reading', message: 'Reading CSV data...' });
    await yieldToMain();

    let rawCsv: string;
    if (typeof fileOrString === 'string') {
        rawCsv = fileOrString;
    } else if (fileOrString && typeof fileOrString.text === 'function') {
        rawCsv = await fileOrString.text();
    } else {
        throw new Error('Invalid input: expected string or File for CSV parsing.');
    }

    if (!rawCsv || !rawCsv.trim()) {
        throw new Error('CSV file is empty.');
    }

    const firstLine = rawCsv.split(/\r?\n/)[0] || '';
    const commaCount = (firstLine.match(/,/g) || []).length;
    const semiCount = (firstLine.match(/;/g) || []).length;
    const tabCount = (firstLine.match(/\t/g) || []).length;
    const delimiter =
        tabCount > commaCount && tabCount > semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

    onProgress?.({ stage: 'parsing', message: 'Parsing CSV records...' });
    await yieldToMain();

    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentField = '';
    let insideQuotes = false;

    const chars = rawCsv.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    for (let i = 0; i < chars.length; i++) {
        const c = chars[i];
        const next = chars[i + 1];

        if (c === '"') {
            if (insideQuotes && next === '"') {
                currentField += '"';
                i++;
            } else {
                insideQuotes = !insideQuotes;
            }
        } else if (c === delimiter && !insideQuotes) {
            currentRow.push(currentField.trim());
            currentField = '';
        } else if (c === '\n' && !insideQuotes) {
            currentRow.push(currentField.trim());
            if (currentRow.some((f) => f.length > 0)) {
                rows.push(currentRow);
            }
            currentRow = [];
            currentField = '';
        } else {
            currentField += c;
        }
    }
    if (currentField.length > 0 || currentRow.length > 0) {
        currentRow.push(currentField.trim());
        if (currentRow.some((f) => f.length > 0)) {
            rows.push(currentRow);
        }
    }

    if (!rows.length) {
        throw new Error('CSV contains no data rows.');
    }

    const headers = rows[0];
    const dataRows = rows.slice(1);

    if (!dataRows.length) {
        throw new Error('CSV contains only a header line with no data rows.');
    }

    onProgress?.({ stage: 'synthesizing', message: 'Generating entity cards and tables...' });
    await yieldToMain();

    const tableHeader = '| ' + headers.map((h) => h.replace(/\|/g, '\\|')).join(' | ') + ' |';
    const tableDivider = '| ' + headers.map(() => '---').join(' | ') + ' |';
    const tableRows = dataRows.slice(0, 50).map((row) => {
        return '| ' + headers.map((_, idx) => (row[idx] || '').replace(/\|/g, '\\|')).join(' | ') + ' |';
    });
    const tableMd = [tableHeader, tableDivider, ...tableRows].join('\n');

    const cards = dataRows.map((row, rowIdx) => {
        const titleField = row[0] || `Row ${rowIdx + 1}`;
        let card = `### [Entry ${rowIdx + 1}] ${titleField}\n`;
        headers.forEach((h, colIdx) => {
            const val = row[colIdx];
            if (val !== undefined && val !== '') {
                card += `- **${h}**: ${val}\n`;
            }
        });
        return card;
    });

    return (
        `# Tabular Lore Ingestion (${dataRows.length} records)\n\n` +
        `## Quick Reference Table\n\n${tableMd}\n\n` +
        `## Entity Details\n\n` +
        cards.join('\n\n')
    );
}

/** Normalizes `.txt` and `.md` plain text files, stripping BOM and ASCII control bytes. */
export async function extractTextFromPlainText(
    fileOrText: string | ExtractableFileInput,
    onProgress?: ExtractionProgressCallback
): Promise<string> {
    onProgress?.({ stage: 'reading', message: 'Reading text file...' });
    await yieldToMain();

    let text: string;
    if (typeof fileOrText === 'string') {
        text = fileOrText;
    } else if (fileOrText && typeof fileOrText.text === 'function') {
        text = await fileOrText.text();
    } else {
        throw new Error('Invalid input: expected string or File for plain text.');
    }

    if (!text || !text.trim()) {
        throw new Error('Text file is empty.');
    }

    let cleaned = text.replace(/^\uFEFF/, '');
    cleaned = cleaned.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    // eslint-disable-next-line no-control-regex
    cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    cleaned = cleaned.replace(/\n{4,}/g, '\n\n\n');

    return cleaned.trim();
}

/** Master client-side document extraction dispatcher across all supported upload formats. */
export async function extractTextFromFile(
    file: ExtractableFileInput,
    onProgress?: ExtractionProgressCallback
): Promise<string> {
    if (!file) throw new Error('No file provided for document extraction.');
    const filename = (file.name || 'document.txt').trim();
    const ext = filename.toLowerCase().split('.').pop();

    if (file.size === 0) {
        throw new Error(`The file '${filename}' is empty (0 bytes).`);
    }

    const MAX_FILE_SIZE = 100 * 1024 * 1024;
    if (file.size && file.size > MAX_FILE_SIZE) {
        throw new Error(
            `File '${filename}' is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Maximum supported upload size is 100 MB.`
        );
    }

    switch (ext) {
        case 'docx':
            return await extractTextFromDocx(file, onProgress);
        case 'pdf':
            return await extractTextFromPdf(file, onProgress);
        case 'epub':
            return await extractTextFromEpub(file, onProgress);
        case 'json':
            return await extractTextFromJson(file, onProgress);
        case 'csv':
            return await extractTextFromCsv(file, onProgress);
        case 'txt':
        case 'text':
        case 'md':
        case 'markdown':
            return await extractTextFromPlainText(file, onProgress);
        default:
            if (file.type === 'application/pdf') return await extractTextFromPdf(file, onProgress);
            if (file.type === 'application/json') return await extractTextFromJson(file, onProgress);
            if (file.type === 'text/csv') return await extractTextFromCsv(file, onProgress);
            if (file.type && file.type.startsWith('text/')) {
                return await extractTextFromPlainText(file, onProgress);
            }

            throw new Error(
                `Unsupported document format '.${ext}'. Supported formats: .txt, .md, .docx, .pdf, .epub, .json, .csv.`
            );
    }
}

export const extractDocumentText = extractTextFromFile;
