/**
 * @module domain/editing/surgicalEditApplier
 * Prose and structural XML surgical edit application engine with boundary spacing protection.
 */

import { decodeXmlEntities } from '@/utils';
import { isAudioDramaScriptText } from '@/domain/audio';
import {
    editSummary,
    locateNeedle,
    parseSurgicalEditXmlBlocks,
    type ParsedSurgicalEdit,
    type SurgicalEditReport
} from './surgicalEditParser';

const VALID_CONTRACTION_SUFFIX_RE = /^(?:s|t|re|ve|ll|d|m|clock|all|em|til|tis|twas)$/i;

/** Detects malformed internal apostrophes inside non-contraction words (e.g. `ca'll`, `do'or`, `th'e`) newly introduced by a surgical patch. */
function introducesMalformedInternalApostrophe(before: string, after: string): boolean {
    const tokenRx = /\b([a-z]{2,})['’]([a-z]{2,})\b/g;
    const beforeLower = before.toLowerCase();
    let match: RegExpExecArray | null;
    while ((match = tokenRx.exec(after)) !== null) {
        const full = match[0];
        const suffix = match[2];
        if (VALID_CONTRACTION_SUFFIX_RE.test(suffix)) continue;
        if (beforeLower.includes(full.toLowerCase())) continue;
        return true;
    }
    return false;
}

/** Sequentially applies parsed prose surgical edits with boundary spacing protection. */
export function applyParsedEdits(
    originalText: string,
    edits: ParsedSurgicalEdit[]
): SurgicalEditReport {
    const report: SurgicalEditReport = {
        text: originalText,
        edits: edits as Array<Record<string, unknown>>,
        applied: [],
        failed: [],
        summary: ''
    };
    const fields: Record<string, [keyof ParsedSurgicalEdit, (keyof ParsedSurgicalEdit)?]> = {
        rewrite_passage: ['original', 'rewritten'],
        insert_after: ['anchor', 'content'],
        delete_passage: ['target'],
        search_replace: ['search', 'replace']
    };
    const ordered = [...edits];
    for (const edit of ordered) {
        const names = Object.prototype.hasOwnProperty.call(fields, edit.type)
            ? fields[edit.type]
            : null;
        const needle = names ? String(edit[names[0]] || '') : '';
        const fail = (reason: string): void => {
            report.failed.push({ index: edit.index, type: edit.type, needle, reason });
        };
        if (!names) {
            fail('unsupported edit type');
            continue;
        }
        if (!needle || !needle.trim()) {
            fail('missing or empty needle');
            continue;
        }
        const replacementKey = names[1];
        if (replacementKey && edit[replacementKey] === undefined) {
            fail(`missing ${String(replacementKey)}`);
            continue;
        }
        const match = locateNeedle(
            report.text,
            needle,
            edit.type === 'rewrite_passage' || edit.type === 'delete_passage'
        );
        if (!match) {
            fail('needle not found');
            continue;
        }
        const { start, end } = match;
        const before = report.text.slice(start, end);
        let after = edit.type === 'delete_passage' || !replacementKey ? '' : String(edit[replacementKey] ?? '');
        if (edit.type === 'insert_after') {
            let insertedContent = after;
            if (!needle.startsWith('\n') && !needle.startsWith('\r\n') && /^\r?\n[ \t]*/.test(insertedContent)) {
                insertedContent = insertedContent.replace(/^\r?\n[ \t]*/, '');
            }
            if (!needle.endsWith('\n') && !needle.endsWith('\r\n') && /\r?\n[ \t]*$/.test(insertedContent)) {
                insertedContent = insertedContent.replace(/\r?\n[ \t]*$/, '');
            }
            const trimmedInserted = insertedContent.replace(/^\s+/, '');
            const isInsertedSpeakerTurn = /^[A-Za-z0-9_'\s-]{1,40}:\s+/.test(trimmedInserted);
            const isBeforeAudioLine =
                /^[A-Za-z0-9_'\s-]{1,40}:\s+/.test(before.trim()) &&
                isAudioDramaScriptText(report.text);
            if (isInsertedSpeakerTurn || isBeforeAudioLine) {
                after = before.replace(/\s+$/, '') + '\n\n' + trimmedInserted;
            } else if (!/\s$/.test(before) && !/^\s/.test(insertedContent)) {
                after = before + ' ' + insertedContent;
            } else {
                after = before + insertedContent;
            }
        }

        if (typeof after === 'string' && after.length > 0) {
            if (!needle.startsWith('\n') && !needle.startsWith('\r\n') && /^\r?\n[ \t]*/.test(after)) {
                after = after.replace(/^\r?\n[ \t]*/, '');
            }
            if (!needle.endsWith('\n') && !needle.endsWith('\r\n') && /\r?\n[ \t]*$/.test(after)) {
                after = after.replace(/\r?\n[ \t]*$/, '');
            }
        }

        let pre = report.text.slice(0, start);
        let post = report.text.slice(end);

        if (after && after.length > 0) {
            if (start > 0) {
                if (/\w$/.test(pre) && /^\w/.test(after)) {
                    after = ' ' + after;
                } else if (/[.!?]["'”’]?$/.test(pre) && !/\s$/.test(pre) && /^[A-Za-z"'“‘]/.test(after)) {
                    after = ' ' + after;
                } else if (/[,;:]$/.test(pre) && !/\s$/.test(pre) && /^[A-Za-z0-9"'“‘]/.test(after)) {
                    after = ' ' + after;
                } else if (/\s$/.test(pre) && /^\s/.test(after)) {
                    after = after.replace(/^\s+/, ' ');
                    if (/\s$/.test(pre) && after.startsWith(' ')) {
                        after = after.slice(1);
                    }
                }
            }

            if (end < report.text.length) {
                if (/\w$/.test(after) && /^\w/.test(post)) {
                    after = after + ' ';
                } else if (/[.!?]["'”’]?$/.test(after) && !/^\s/.test(post) && /^[A-Za-z"'“‘]/.test(post)) {
                    after = after + ' ';
                } else if (/[,;:]$/.test(after) && !/^\s/.test(post) && /^[A-Za-z0-9"'“‘]/.test(post)) {
                    after = after + ' ';
                } else if (/\s$/.test(after) && /^\s/.test(post)) {
                    after = after.replace(/\s+$/, '');
                }
            }
        } else if (edit.type === 'delete_passage' || after === '') {
            if (start > 0 && end < report.text.length) {
                if (/\w$/.test(pre) && /^\w/.test(post)) {
                    pre = pre + ' ';
                } else if (/\s$/.test(pre) && /^\s/.test(post)) {
                    post = post.replace(/^\s+/, '');
                } else if (/[.!?]["'”’]?$/.test(pre) && !/\s$/.test(pre) && /^[A-Za-z"'“‘]/.test(post)) {
                    pre = pre + ' ';
                } else if (/[,;:]$/.test(pre) && !/\s$/.test(pre) && /^[A-Za-z0-9"'“‘]/.test(post)) {
                    pre = pre + ' ';
                }
            }
        }

        if (before === after) {
            fail('edit makes no change');
            continue;
        }
        if (after && introducesMalformedInternalApostrophe(before, after)) {
            fail('malformed internal apostrophe in replacement');
            continue;
        }
        report.text = pre + after + post;
        report.applied.push({
            index: edit.index,
            type: edit.type,
            matchedVia: match.via,
            before,
            after
        });
    }
    report.summary = editSummary(report.applied.length, report.failed.length);
    return report;
}

/** Applies `<structural_edit>` XML commands (replace, delete, insert_after, truncate_after) to XML outlines. */
export function applyStructuralEdits(
    originalText: string,
    blocksText: string
): SurgicalEditReport {
    const report: SurgicalEditReport = {
        text: originalText,
        edits: [],
        applied: [],
        failed: [],
        summary: ''
    };
    const editRegex = /<structural_edit>([\s\S]*?)<\/structural_edit>/gi;
    let match: RegExpExecArray | null;
    let index = 0;

    while ((match = editRegex.exec(blocksText)) !== null) {
        const block = match[1];
        const field = (name: string): string | undefined => {
            const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i').exec(block);
            if (!m) return undefined;
            const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(m[1]);
            return cdata ? cdata[1] : decodeXmlEntities(m[1]);
        };

        const action = (field('action') || 'replace').trim().toLowerCase();
        const targetTag = (field('target_tag') || '').trim();
        const idTag = (field('target_identifier_tag') || '').trim();
        const idValue = (field('target_identifier_value') || '').trim();
        const newContent = field('new_content') || '';

        const editObj = {
            index: index++,
            type: action,
            needle: `<${targetTag}>...<${idTag}>${idValue}</${idTag}>...</${targetTag}>`
        };
        report.edits.push(editObj);

        if (!targetTag || !idTag || !idValue) {
            report.failed.push({
                ...editObj,
                reason: 'Missing required tags (target_tag, target_identifier_tag, target_identifier_value).'
            });
            continue;
        }

        const elementRegex = new RegExp(
            `<${targetTag}(?:\\s+[^>]*)?>(?:[\\s\\S]*?)</${targetTag}>`,
            'gi'
        );
        let found = false;

        if (action === 'truncate_after' || action === 'delete_all_after') {
            let pastTarget = false;
            report.text = report.text.replace(elementRegex, (elementMatch) => {
                if (pastTarget) {
                    return '';
                }
                const idMatchRegex = new RegExp(
                    `<${idTag}>\\s*${idValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*</${idTag}>`,
                    'i'
                );
                if (idMatchRegex.test(elementMatch)) {
                    found = true;
                    pastTarget = true;
                    return elementMatch;
                }
                return elementMatch;
            });
            if (found) {
                report.text = report.text.replace(
                    /<has_more>\s*true\s*<\/has_more>/gi,
                    '<has_more>false</has_more>'
                );
                report.applied.push({
                    index: editObj.index,
                    type: editObj.type,
                    matchedVia: 'structural_truncate',
                    before: '',
                    after: `Truncated all <${targetTag}> nodes after ${idValue}`
                });
            } else {
                report.failed.push({
                    ...editObj,
                    reason: `Could not find <${targetTag}> containing <${idTag}>${idValue}</${idTag}>`
                });
            }
            continue;
        }

        const cleanNew = newContent.trim();
        const escapedIdVal = idValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const idTagsToTry =
            targetTag.toLowerCase() === 'scene' &&
            (idTag.toLowerCase() === 'number' || idTag.toLowerCase() === 'scene_id')
                ? [idTag, idTag.toLowerCase() === 'number' ? 'scene_id' : 'number']
                : [idTag];
        report.text = report.text.replace(elementRegex, (elementMatch) => {
            const matchedId = idTagsToTry.some((tag) =>
                new RegExp(`<${tag}>\\s*${escapedIdVal}\\s*</${tag}>`, 'i').test(elementMatch)
            );
            if (matchedId) {
                found = true;
                if (action === 'delete') {
                    return '';
                } else if (action === 'replace') {
                    return cleanNew;
                } else if (action === 'insert_before') {
                    return cleanNew + '\n' + elementMatch;
                } else if (action === 'insert_after') {
                    return elementMatch + '\n' + cleanNew;
                }
            }
            return elementMatch;
        });

        if (found) {
            report.applied.push({
                index: editObj.index,
                type: editObj.type,
                matchedVia: 'structural_id',
                before: '',
                after: newContent
            });
        } else {
            report.failed.push({
                ...editObj,
                reason: `Could not find <${targetTag}> containing <${idTag}>${idValue}</${idTag}>`
            });
        }
    }
    report.summary = editSummary(report.applied.length, report.failed.length);
    return report;
}

/** Dispatches structural or prose XML edit blocks and returns a detailed application report. */
export function applySurgicalEditsDetailed(
    originalText: string,
    blocksText: string
): SurgicalEditReport {
    if (typeof blocksText === 'string' && /<structural_edit>/i.test(blocksText)) {
        return applyStructuralEdits(originalText, blocksText);
    }
    const edits = parseSurgicalEditXmlBlocks(blocksText);
    return applyParsedEdits(originalText, edits);
}
