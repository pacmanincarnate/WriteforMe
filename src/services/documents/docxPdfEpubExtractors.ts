/**
 * @module services/documents/docxPdfEpubExtractors
 * Binary-format extraction pipelines: `.docx` (Mammoth), `.pdf` (pdf.js coordinate-aware
 * text), and `.epub` (JSZip container + OPF spine walk), all yielding Markdown.
 */

import { ensureJSZip, ensureMammoth, ensurePdfJs, yieldToMain } from './loaders';
import { convertHtmlToMarkdown } from './htmlMarkdownConverter';
import type { ExtractableFileInput, ExtractionProgressCallback } from './extractorTypes';
/** Extracts structured Markdown text from a `.docx` File, Blob, or ArrayBuffer. */
export async function extractTextFromDocx(
    fileOrBuffer: ArrayBuffer | ExtractableFileInput,
    onProgress?: ExtractionProgressCallback
): Promise<string> {
    onProgress?.({ stage: 'loading', message: 'Loading Word document parser...' });
    const mammoth = await ensureMammoth();

    let arrayBuffer: ArrayBuffer;
    if (fileOrBuffer instanceof ArrayBuffer) {
        arrayBuffer = fileOrBuffer;
    } else if (fileOrBuffer && typeof fileOrBuffer.arrayBuffer === 'function') {
        arrayBuffer = await fileOrBuffer.arrayBuffer();
    } else {
        throw new Error('Invalid input: expected File, Blob, or ArrayBuffer for .docx parsing.');
    }

    if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        throw new Error('Word document (.docx) file is empty (0 bytes).');
    }

    onProgress?.({ stage: 'parsing', message: 'Converting Word styles and headings...' });
    await yieldToMain();

    try {
        const options = {
            convertImage: mammoth.images.inline(() => Promise.resolve({ src: '' })),
            ignoreEmptyParagraphs: true
        };
        const result = await mammoth.convertToHtml({ arrayBuffer }, options);
        const html = result.value || '';

        onProgress?.({ stage: 'converting', message: 'Generating Markdown hierarchy...' });
        await yieldToMain();

        let md = convertHtmlToMarkdown(html);
        if (!md || !md.trim()) {
            const raw = await mammoth.extractRawText({ arrayBuffer });
            md = (raw.value || '').trim();
        }

        if (!md || !md.trim()) {
            throw new Error('Word document (.docx) contains no readable text.');
        }

        return md;
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("Can't find end of central directory")) {
            throw new Error('Corrupted or invalid .docx file (zip directory missing).', {
                cause: err
            });
        }
        throw new Error(`Word (.docx) extraction failed: ${msg}`, { cause: err });
    }
}

/** Extracts coordinate-aware Markdown text from a `.pdf` File, Blob, or ArrayBuffer. */
export async function extractTextFromPdf(
    fileOrBuffer: ArrayBuffer | ExtractableFileInput,
    onProgress?: ExtractionProgressCallback
): Promise<string> {
    onProgress?.({ stage: 'loading', message: 'Loading PDF engine...' });
    const pdfjsLib = await ensurePdfJs();

    let arrayBuffer: ArrayBuffer;
    if (fileOrBuffer instanceof ArrayBuffer) {
        arrayBuffer = fileOrBuffer;
    } else if (fileOrBuffer && typeof fileOrBuffer.arrayBuffer === 'function') {
        arrayBuffer = await fileOrBuffer.arrayBuffer();
    } else {
        throw new Error('Invalid input: expected File, Blob, or ArrayBuffer for .pdf parsing.');
    }

    if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        throw new Error('PDF file is empty (0 bytes).');
    }

    onProgress?.({ stage: 'opening', message: 'Opening PDF document...' });
    await yieldToMain();

    let pdfDoc;
    try {
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
        pdfDoc = await loadingTask.promise;
    } catch (err) {
        const name = err instanceof Error ? err.name : '';
        const msg = err instanceof Error ? err.message : String(err);
        if (name === 'PasswordException') {
            throw new Error(
                'This PDF is password-protected. Please provide an unlocked document.',
                { cause: err }
            );
        }
        if (name === 'InvalidPDFException') {
            throw new Error('The file is not a valid PDF or has been corrupted.', { cause: err });
        }
        throw new Error(`Failed to open PDF: ${msg}`, { cause: err });
    }

    const totalPages = pdfDoc.numPages;
    if (totalPages === 0) {
        throw new Error('PDF document has 0 pages.');
    }

    const pageTexts: string[] = [];
    const modalFontSize = 12;

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        onProgress?.({
            stage: 'reading',
            page: pageNum,
            total: totalPages,
            message: `Extracting text from page ${pageNum} of ${totalPages}...`
        });

        await yieldToMain();

        const page = await pdfDoc.getPage(pageNum);
        const content = await page.getTextContent();
        const items = content.items || [];

        if (!items.length) {
            continue;
        }

        items.sort((a, b) => {
            const yDelta = b.transform[5] - a.transform[5];
            if (Math.abs(yDelta) > 3) return yDelta;
            return a.transform[4] - b.transform[4];
        });

        let pageStr = '';
        let lastY: number | null = null;

        for (const item of items) {
            const str = item.str;
            if (!str) continue;

            const y = item.transform[5];
            const height = item.height || Math.abs(item.transform[0]) || 12;
            const isLargeFont = height >= modalFontSize * 1.35;

            if (lastY === null) {
                if (isLargeFont) pageStr += `## ${str}`;
                else pageStr += str;
            } else {
                const yDiff = lastY - y;
                if (yDiff > height * 1.6) {
                    pageStr += '\n\n';
                    if (isLargeFont) pageStr += `## ${str}`;
                    else pageStr += str;
                } else if (yDiff > height * 0.5) {
                    pageStr += '\n' + str;
                } else {
                    const needsSpace =
                        !pageStr.endsWith(' ') && !pageStr.endsWith('-') && !str.startsWith(' ');
                    pageStr += (needsSpace ? ' ' : '') + str;
                }
            }
            lastY = y;
        }

        const trimmedPage = pageStr.trim();
        if (trimmedPage) {
            pageTexts.push(`[Page ${pageNum}]\n\n${trimmedPage}`);
        }
    }

    const combinedText = pageTexts.join('\n\n---\n\n').trim();
    if (!combinedText) {
        throw new Error(
            'This PDF contains no selectable text (it may be a scanned image or photo). Please run an OCR tool on it before uploading.'
        );
    }

    return combinedText;
}

/** Extracts chapter-ordered Markdown text from an `.epub` archive using bundled `JSZip`. */
export async function extractTextFromEpub(
    fileOrBuffer: ArrayBuffer | ExtractableFileInput,
    onProgress?: ExtractionProgressCallback
): Promise<string> {
    onProgress?.({ stage: 'loading', message: 'Loading EPUB parser...' });
    const JSZip = await ensureJSZip();

    let zipData: ArrayBuffer;
    if (fileOrBuffer instanceof ArrayBuffer) {
        zipData = fileOrBuffer;
    } else if (fileOrBuffer && typeof fileOrBuffer.arrayBuffer === 'function') {
        zipData = await fileOrBuffer.arrayBuffer();
    } else {
        throw new Error('Invalid input: expected File, Blob, or ArrayBuffer for .epub parsing.');
    }

    onProgress?.({ stage: 'unpacking', message: 'Reading EPUB container...' });
    await yieldToMain();

    let zip;
    try {
        zip = await JSZip.loadAsync(zipData);
    } catch (err) {
        throw new Error(
            `Corrupted EPUB archive: ${err instanceof Error ? err.message : String(err)}`,
            { cause: err }
        );
    }

    let opfPath = '';
    const containerFile = zip.file('META-INF/container.xml');
    if (containerFile) {
        const containerXml = await containerFile.async('text');
        const doc = new DOMParser().parseFromString(containerXml, 'application/xml');
        const rootfile = doc.querySelector('rootfile');
        if (rootfile) opfPath = rootfile.getAttribute('full-path') || '';
    }

    if (!opfPath) {
        const opfFiles = zip.file(/\.opf$/i);
        if (opfFiles.length > 0) opfPath = opfFiles[0].name;
    }

    if (!opfPath) {
        throw new Error(
            'Invalid EPUB: Missing package document (container.xml and .opf not found).'
        );
    }

    const opfDir = opfPath.includes('/')
        ? opfPath.substring(0, opfPath.lastIndexOf('/') + 1)
        : '';
    const opfFile = zip.file(opfPath);
    if (!opfFile) throw new Error(`Could not find OPF file at path '${opfPath}'.`);

    onProgress?.({ stage: 'manifest', message: 'Reading table of contents and reading spine...' });
    await yieldToMain();

    const opfXml = await opfFile.async('text');
    const opfDoc = new DOMParser().parseFromString(opfXml, 'application/xml');

    const titleEl = opfDoc.querySelector('title') || opfDoc.querySelector('dc\\:title');
    const bookTitle = titleEl ? (titleEl.textContent || '').trim() : 'EPUB Document';

    const manifestItems: Record<string, string> = {};
    const itemEls = Array.from(opfDoc.querySelectorAll('manifest > item'));
    for (const item of itemEls) {
        const id = item.getAttribute('id');
        const href = item.getAttribute('href');
        if (id && href) {
            const cleanHref = href.split('#')[0];
            const fullPath = (opfDir + cleanHref).replace(/^\//, '');
            manifestItems[id] = fullPath;
        }
    }

    const spineRefEls = Array.from(opfDoc.querySelectorAll('spine > itemref'));
    let chapterPaths = spineRefEls
        .map((ref) => manifestItems[ref.getAttribute('idref') || ''])
        .filter(Boolean);

    if (!chapterPaths.length) {
        chapterPaths = Object.values(manifestItems)
            .filter((p) => /\.(x?html|xml)$/i.test(p))
            .sort();
    }

    if (!chapterPaths.length) {
        throw new Error('No readable chapter files found inside this EPUB archive.');
    }

    const chapterTexts: string[] = [];
    const totalChapters = chapterPaths.length;

    for (let i = 0; i < totalChapters; i++) {
        const chapterPath = chapterPaths[i];
        onProgress?.({
            stage: 'extracting',
            current: i + 1,
            total: totalChapters,
            message: `Reading chapter ${i + 1} of ${totalChapters}...`
        });
        await yieldToMain();

        let file = zip.file(chapterPath) || zip.file(decodeURIComponent(chapterPath));
        if (!file) {
            const match = zip.file(
                new RegExp(
                    '^' + chapterPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$',
                    'i'
                )
            );
            if (match && match.length) file = match[0];
        }

        if (!file) continue;

        const rawHtml = await file.async('text');
        const md = convertHtmlToMarkdown(rawHtml);
        if (md && md.trim().length > 30) {
            chapterTexts.push(md.trim());
        }
    }

    if (!chapterTexts.length) {
        throw new Error('Could not extract any readable chapter text from this EPUB.');
    }

    return `# ${bookTitle}\n\n` + chapterTexts.join('\n\n---\n\n');
}
