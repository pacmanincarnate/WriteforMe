/**
 * @module domain/editing/voiceDirectorSurgicalEdits
 * Per-edit deterministic validator for the Audio Drama Voice Director Surgical Pass.
 */

import {
    analyzeAudioDramaScriptFormatting,
    normalizeAudioDramaScriptWithReport
} from '@/domain/audio';
import { applyParsedEdits } from './surgicalEditApplier';
import {
    editSummary,
    locateNeedle,
    parseSurgicalEditXmlBlocks,
    type ParsedSurgicalEdit,
    type VoiceDirectorEditReport
} from './surgicalEditParser';

/**
 * Per-edit deterministic validator for the Audio Drama Voice Director Surgical Pass.
 * Enforces Narrator turn lock, 100% spoken-word invariance, and zero physical blocking
 * or malformed XML/parenthetical tags before committing each edit independently.
 */
export function applyVoiceDirectorSurgicalEdits(
    originalText: unknown,
    blocksText: unknown
): VoiceDirectorEditReport {
    const edits = parseSurgicalEditXmlBlocks(blocksText);
    const report: VoiceDirectorEditReport = {
        text: String(originalText || ''),
        edits,
        applied: [],
        rejected: [],
        failed: [],
        summary: ''
    };
    if (!edits.length || !report.text) {
        report.summary = editSummary(0, 0, 'performance note');
        return report;
    }

    const extractSpokenWordTokens = (str: string): string[] => {
        const stripped = String(str || '')
            .replace(/\[[^\]]*\]/g, ' ')
            .replace(/<\/?(?:whisper|emphasis|stress|soft|fast|slow|forceful)\b[^>]*>/gi, '')
            .replace(/[\u2018\u2019]/g, "'")
            .replace(/[\u201C\u201D]/g, '"');
        return stripped.toLowerCase().match(/[a-z0-9]+(?:'[a-z0-9]+)*/g) || [];
    };

    const extractNarratorLines = (str: string): string[] =>
        String(str || '')
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => /^Narrator:\s*/i.test(l));

    for (const edit of edits) {
        if (edit.type !== 'search_replace' && edit.type !== 'rewrite_passage') {
            report.rejected.push({
                index: edit.index,
                type: edit.type,
                needle: edit.anchor || edit.target || '',
                reason: 'unsupported_for_voice_director'
            });
            continue;
        }

        const isRewrite = edit.type === 'rewrite_passage';
        const needle = isRewrite ? edit.original : edit.search;
        const rawAfter = isRewrite ? edit.rewritten : edit.replace;
        if (!needle || !needle.trim()) {
            report.failed.push({
                index: edit.index,
                type: edit.type,
                needle: '',
                reason: 'missing or empty needle'
            });
            continue;
        }
        if (rawAfter === undefined) {
            report.failed.push({
                index: edit.index,
                type: edit.type,
                needle,
                reason: `missing ${isRewrite ? 'rewritten' : 'replace'}`
            });
            continue;
        }

        const match = locateNeedle(report.text, needle, isRewrite);
        if (!match) {
            report.failed.push({
                index: edit.index,
                type: edit.type,
                needle,
                reason: 'needle not found'
            });
            continue;
        }

        const before = report.text.slice(match.start, match.end);
        let candidateAfter = String(rawAfter || '');
        if (!needle.startsWith('\n') && !needle.startsWith('\r\n') && /^\r?\n[ \t]*/.test(candidateAfter)) {
            candidateAfter = candidateAfter.replace(/^\r?\n[ \t]*/, '');
        }
        if (!needle.endsWith('\n') && !needle.endsWith('\r\n') && /\r?\n[ \t]*$/.test(candidateAfter)) {
            candidateAfter = candidateAfter.replace(/\r?\n[ \t]*$/, '');
        }

        const beforeNarr = extractNarratorLines(before);
        const afterNarr = extractNarratorLines(candidateAfter);
        const touchesNarrator =
            /^Narrator:\s*/i.test(before.trim()) ||
            /^Narrator:\s*/i.test(candidateAfter.trim()) ||
            beforeNarr.length !== afterNarr.length ||
            beforeNarr.some((line, i) => line !== afterNarr[i]);
        if (touchesNarrator) {
            report.rejected.push({
                index: edit.index,
                type: edit.type,
                needle,
                reason: 'narrator_turn_protected'
            });
            continue;
        }

        const fmtBefore = analyzeAudioDramaScriptFormatting(before);
        const fmtRawAfter = analyzeAudioDramaScriptFormatting(candidateAfter);
        if (fmtRawAfter.physicalBracketTags.length > fmtBefore.physicalBracketTags.length) {
            report.rejected.push({
                index: edit.index,
                type: edit.type,
                needle,
                reason: `physical_or_xml_violation: physical bracket cue (${fmtRawAfter.physicalBracketTags.join(', ')})`
            });
            continue;
        }

        const normEnv = normalizeAudioDramaScriptWithReport(
            `Narrator: __VD_ANCHOR__\n\n${candidateAfter}`
        );
        let cleanedAfter = normEnv.text.replace(/^Narrator:\s*__VD_ANCHOR__\s*/i, '').trim();
        if (!cleanedAfter) cleanedAfter = candidateAfter.trim();
        const fmtNormAfter = analyzeAudioDramaScriptFormatting(cleanedAfter);

        const introducedSyntaxViolation =
            normEnv.stats.physicalBracketsSplit > 0 ||
            fmtNormAfter.physicalBracketTags.length > fmtBefore.physicalBracketTags.length ||
            fmtNormAfter.invalidXmlTags.length > fmtBefore.invalidXmlTags.length ||
            fmtNormAfter.invalidParenTags.length > fmtBefore.invalidParenTags.length ||
            fmtNormAfter.foleyOrStageViolations > fmtBefore.foleyOrStageViolations;
        if (introducedSyntaxViolation) {
            report.rejected.push({
                index: edit.index,
                type: edit.type,
                needle,
                reason: 'physical_or_xml_violation'
            });
            continue;
        }

        const wordsBefore = extractSpokenWordTokens(before);
        const wordsAfter = extractSpokenWordTokens(cleanedAfter);
        const wordsIdentical =
            wordsBefore.length > 0 &&
            wordsBefore.length === wordsAfter.length &&
            wordsBefore.every((w, i) => w === wordsAfter[i]);
        if (!wordsIdentical) {
            report.rejected.push({
                index: edit.index,
                type: edit.type,
                needle,
                reason: `spoken_words_altered (${wordsBefore.length}w -> ${wordsAfter.length}w)`
            });
            continue;
        }

        const validatedEdit: ParsedSurgicalEdit = isRewrite
            ? { index: edit.index, type: 'rewrite_passage', original: before, rewritten: cleanedAfter }
            : { index: edit.index, type: 'search_replace', search: before, replace: cleanedAfter };
        const step = applyParsedEdits(report.text, [validatedEdit]);
        if (step.applied.length > 0) {
            report.text = step.text;
            report.applied.push(...step.applied);
        } else {
            report.failed.push(...step.failed);
        }
    }

    report.summary = editSummary(
        report.applied.length,
        report.rejected.length + report.failed.length,
        'performance note'
    );
    return report;
}
