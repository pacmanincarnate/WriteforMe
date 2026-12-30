/**
 * @module domain/validation/proseIntegrity
 * Zero-LLM prose integrity sanitizer & auditor: leading header stripping,
 * mid-contraction linebreak repair, multi-paragraph block deduplication,
 * aborted sentence restarts, and truncated-line detection.
 */

import { isAudioDramaScriptText } from '@/domain/audio';

/**
 * Strips leaked leading scene/chapter headers (e.g., `# Scene 2.6`, `**Scene 2.6: "Boots"**`,
 * standalone scene title lines, and immediately following `---` dividers) from prose.
 * Preserves Audio Drama `Speaker: ` lines intact.
 */
export function stripLeadingSceneHeader(prose: string, sceneTitle = ''): string {
    const raw = String(prose || '').trim();
    if (!raw) return '';
    if (isAudioDramaScriptText(raw)) return raw;

    const lines = raw.split('\n');
    const cleanTitle = String(sceneTitle || '')
        .trim()
        .replace(/^[*_"'“”]+|[*_"'“”]+$/g, '')
        .toLowerCase();
    const headerRe =
        /^[*_~]{0,3}(?:Scene|Chapter|Sequence|Act|Part)\s+(?:\d+(?:\.\d+)*|[IVXLCDM]+)(?:\s*[:—–-].*)?[*_~]{0,3}$/i;
    const dividerRe = /^[-*_]{3,}\s*$/;

    let idx = 0;
    let strippedHeader = false;
    while (idx < lines.length) {
        const trimmed = lines[idx].trim();
        if (!trimmed) {
            idx++;
            continue;
        }
        if (/^[A-Z][A-Za-z0-9 .'-]{0,30}:\s/.test(trimmed) && !headerRe.test(trimmed)) {
            break;
        }
        if (/^#{1,6}\s+/.test(trimmed) || headerRe.test(trimmed)) {
            strippedHeader = true;
            idx++;
            continue;
        }
        const normalizedLine = trimmed
            .replace(/^[*_~"'“”]+|[*_~"'“”]+$/g, '')
            .replace(/^(?:Scene|Chapter|Sequence)\s+[\d.]+\s*[:—–-]\s*/i, '')
            .replace(/^[*_~"'“”]+|[*_~"'“”]+$/g, '')
            .trim()
            .toLowerCase();
        if (cleanTitle && cleanTitle.length >= 3 && normalizedLine === cleanTitle) {
            strippedHeader = true;
            idx++;
            continue;
        }
        if (strippedHeader && dividerRe.test(trimmed)) {
            idx++;
            continue;
        }
        break;
    }

    return lines.slice(idx).join('\n').trim();
}

export interface ProseIntegrityAudit {
    prose: string;
    repairedMidContractionBreaks: number;
    removedConsecutiveDuplicates: number;
    removedDuplicateBlocks: number;
    nonConsecutiveDuplicateParagraphs: number;
    abortedSentenceRestarts: number;
    truncatedParagraphs: number;
}

const MID_CONTRACTION_BREAK_RE =
    /\b([A-Za-z]{1,12}['’])\r?\n+(t|s|re|ve|ll|d|m)\b/g;

const ABORTED_RESTART_RE =
    /([A-Z][^.!?]{8,80})[—–-]\s*\r?\n+\s*\1/g;

const TRUNCATED_CONTRACTION_END_RE = /\b[A-Za-z]{2,12}['’]\s*$/;

function isNearDuplicateParagraph(a: string, b: string): boolean {
    if (a === b) return true;
    if (a.length < 80 || b.length < 80) return false;
    const tokA = new Set(a.match(/[a-z0-9]{4,}/g) || []);
    const tokB = new Set(b.match(/[a-z0-9]{4,}/g) || []);
    const minSize = Math.min(tokA.size, tokB.size);
    if (minSize < 8) return false;
    let shared = 0;
    for (const t of tokA) if (tokB.has(t)) shared++;
    return shared / minSize >= 0.82;
}

/**
 * Zero-LLM prose integrity sanitizer & auditor:
 * 1. Repairs mid-contraction linebreaks (e.g. `don'\nt` -> `don't`).
 * 2. Strips exact or near-verbatim consecutive duplicate paragraphs and multi-paragraph blocks.
 * 3. Audits non-consecutive duplicate paragraphs, aborted restarts, and truncated lines.
 */
export function sanitizeAndAuditProseIntegrity(prose: string): ProseIntegrityAudit {
    let text = String(prose || '');
    let repairedMidContractionBreaks = 0;
    text = text.replace(MID_CONTRACTION_BREAK_RE, (_m, head: string, tail: string) => {
        repairedMidContractionBreaks += 1;
        return `${head}${tail}`;
    });

    const rawParas = text.split(/\r?\n\s*\r?\n/);
    const normOf = (p: string) => p.trim().toLowerCase().replace(/\s+/g, ' ');
    const norms = rawParas.map(normOf);
    const keep = new Array<boolean>(rawParas.length).fill(true);
    let removedDuplicateBlocks = 0;

    // Strip contiguous repeated multi-paragraph blocks (A..F followed immediately by A'..F').
    for (let i = 0; i < rawParas.length; i++) {
        if (!keep[i] || norms[i].length < 80) continue;
        const maxBlock = Math.min(12, Math.floor((rawParas.length - i) / 2));
        for (let k = maxBlock; k >= 2; k--) {
            let matches = 0;
            for (let j = 0; j < k; j++) {
                if (isNearDuplicateParagraph(norms[i + j], norms[i + k + j])) matches++;
            }
            if (matches === k) {
                for (let j = 0; j < k; j++) keep[i + k + j] = false;
                removedDuplicateBlocks += 1;
                i += k * 2 - 1;
                break;
            }
        }
    }

    const deduped: string[] = [];
    const seenNorms: string[] = [];
    let removedConsecutiveDuplicates = 0;
    let nonConsecutiveDuplicateParagraphs = 0;
    let truncatedParagraphs = 0;
    let prevNorm = '';

    for (let idx = 0; idx < rawParas.length; idx++) {
        if (!keep[idx]) continue;
        const para = rawParas[idx];
        const trimmed = para.trim();
        const norm = norms[idx];
        if (TRUNCATED_CONTRACTION_END_RE.test(trimmed)) truncatedParagraphs += 1;
        if (norm.length >= 80) {
            if (prevNorm && isNearDuplicateParagraph(norm, prevNorm)) {
                removedConsecutiveDuplicates += 1;
                continue;
            }
            if (seenNorms.some((s) => isNearDuplicateParagraph(norm, s))) {
                nonConsecutiveDuplicateParagraphs += 1;
            }
            seenNorms.push(norm);
        }
        prevNorm = norm;
        deduped.push(para);
    }

    const cleaned = deduped.join('\n\n');
    const abortedMatches = cleaned.match(ABORTED_RESTART_RE) || [];
    return {
        prose: cleaned,
        repairedMidContractionBreaks,
        removedConsecutiveDuplicates,
        removedDuplicateBlocks,
        nonConsecutiveDuplicateParagraphs,
        abortedSentenceRestarts: abortedMatches.length,
        truncatedParagraphs
    };
}
