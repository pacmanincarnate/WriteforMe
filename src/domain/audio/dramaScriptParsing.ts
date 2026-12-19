/**
 * @module domain/audio/dramaScriptParsing
 * Deterministic Audio Drama script parsing into structured multi-voice lines with
 * speaker attribution, inline vocal tags, and spoken text.
 */

import { cleanDialogueSpokenText, splitSpokenTextIntoTtsSubchunks } from './textNormalization';
import { classifyParentheticalTag, extractSpokenAndTags } from './dramaChunker';
import {
    combineAdjacentNarratorScriptBlocks,
    combineAdjacentNarratorSegments
} from './dramaNarratorCombiner';
import { normalizeAudioDramaScript } from './dramaScriptNormalizer';
import type { ParsedDramaChunk, ParseAudioDramaOptions } from './dramaScriptTypes';

/**
 * Deterministically parses an Audio Drama script into structured multi-voice lines.
 * Extracts speaker attribution, optional inline vocal emotion tag(s), and spoken text.
 */
export function parseAudioDramaScript(
    rawText: unknown,
    options: ParseAudioDramaOptions = { raw: false, collapseNarrator: false }
): ParsedDramaChunk[] {
    if (!rawText) return [];
    let text: string;
    if (typeof rawText === 'object' && rawText !== null) {
        const rec = rawText as Record<string, unknown>;
        text = String(rec.final || rec.draft || rec.text || rec.content || '');
    } else {
        text = String(rawText || '');
    }

    if (!text.trim()) return [];

    text = text.replace(/<prose_text>([\s\S]*?)<\/prose_text>/gi, '$1');
    text = text.replace(/```[a-z]*\n([\s\S]*?)```/gi, '$1');
    text = text.replace(/<(?!\/?(?:whisper|emphasis|stress|soft|fast|slow|forceful)\b)[^>]+>/gi, '');
    text = text.replace(/\r\n/g, '\n');

    const shouldCollapseNarrator = Boolean(options && options.collapseNarrator);
    if (shouldCollapseNarrator) {
        text = combineAdjacentNarratorScriptBlocks(text);
    } else {
        text = normalizeAudioDramaScript(text);
    }

    const rawLines = text.split('\n');
    const parsedChunks: ParsedDramaChunk[] = [];
    let lastSpeaker = 'Narrator';

    let paragraphIdx = 0;
    const isRawMode = Boolean(options && options.raw);

    const pushSpokenAsChunks = (
        speakerName: string,
        emotionTag: string | null,
        spokenStr: string,
        pIdx = 0,
        lIdx = 0,
        rawSpokenText: string | null = null
    ): void => {
        if (!spokenStr || !/[a-zA-Z0-9]/.test(spokenStr)) return;
        let cleanEmotion: string | null = null;
        if (emotionTag) {
            const stripped = emotionTag.replace(/^[[(*]+|[\])*]+$/g, '').trim();
            if (
                /^(?:pause|beat|silence|long\s+pause|short\s+pause|brief\s+pause|hesitates?|hesitation|moment|waits?|after\s+a\s+beat|break|gap|breath|takes?\s+a\s+breath|deep\s+breath)$/i.test(
                    stripped
                )
            ) {
                cleanEmotion = null;
            } else if (stripped.length > 25 || /\.\s+/.test(stripped)) {
                cleanEmotion = stripped;
            } else {
                const parts = stripped
                    .split(/[,;/]+/)
                    .map((p) => p.trim())
                    .filter(
                        (p) =>
                            p &&
                            !/^(?:pause|beat|silence|long\s+pause|short\s+pause|brief\s+pause|hesitates?|hesitation|moment|waits?|after\s+a\s+beat|break|gap|breath|takes?\s+a\s+breath|deep\s+breath)$/i.test(
                                p
                            )
                    );
                if (parts.length > 0) {
                    cleanEmotion = parts.join(', ');
                }
            }
        }

        const sourceRaw = rawSpokenText || spokenStr;
        const hasLeadingBracket = /^\s*\[[^\]]+\]/.test(sourceRaw);
        const drama3InputRaw =
            cleanEmotion && !hasLeadingBracket ? `[${cleanEmotion}] ${sourceRaw}` : sourceRaw;
        const tagInfo = extractSpokenAndTags(drama3InputRaw);
        const breezeStr = tagInfo?.breezeText || drama3InputRaw;
        const drama3Str = tagInfo?.drama3Text || drama3InputRaw;

        if (isRawMode || (speakerName && speakerName.toLowerCase() === 'narrator')) {
            parsedChunks.push({
                index: parsedChunks.length,
                speaker: speakerName,
                emotion: cleanEmotion || null,
                text: spokenStr,
                spokenText: spokenStr,
                rawSpoken: drama3InputRaw,
                breezeText: breezeStr,
                drama3Text: drama3Str,
                isContinuation: false,
                fullLine: `${speakerName}: ${drama3Str}`,
                wordCount:
                    (spokenStr.match(/\b\w+\b/g) || breezeStr.match(/\b\w+\b/g) || []).length || 1,
                paragraphIndex: pIdx,
                sourceLineIndex: lIdx
            });
            return;
        }

        const subchunks = splitSpokenTextIntoTtsSubchunks(spokenStr, 120);
        subchunks.forEach((subText, subIdx) => {
            const subRaw =
                subchunks.length === 1
                    ? drama3InputRaw
                    : subIdx === 0 && cleanEmotion
                      ? `[${cleanEmotion}] ${subText}`
                      : subText;
            const subTagInfo =
                subchunks.length === 1 && tagInfo ? tagInfo : extractSpokenAndTags(subRaw);
            const subBreeze = subTagInfo?.breezeText || subRaw;
            const subDrama3 = subTagInfo?.drama3Text || subRaw;

            parsedChunks.push({
                index: parsedChunks.length,
                speaker: speakerName,
                emotion: cleanEmotion || null,
                text: subText,
                spokenText: subText,
                rawSpoken: subRaw,
                breezeText: subBreeze,
                drama3Text: subDrama3,
                isContinuation: subIdx > 0,
                fullLine: `${speakerName}: ${subDrama3}`,
                wordCount:
                    (subText.match(/\b\w+\b/g) || subBreeze.match(/\b\w+\b/g) || []).length || 1,
                paragraphIndex: pIdx,
                sourceLineIndex: lIdx
            });
        });
    };

    rawLines.forEach((line, lineIdx) => {
        const trimmed = line.trim();
        if (!trimmed) {
            paragraphIdx++;
            return;
        }
        if (/^={3,}|^---|^###|^===|^\*\s*\*\s*\*$/i.test(trimmed)) return;
        if (/^(?:ACT|SEQUENCE|SCENE)\s+[0-9IVXLCDM]+/i.test(trimmed)) return;

        const cleanLine = trimmed.replace(/^[-*•]\s+/, '');
        const colonMatch = cleanLine.match(/^(.{1,60}?)\s*:\s*(.*)$/);
        let matchedValidSpeakerPrefix = false;

        if (colonMatch) {
            let prefix = colonMatch[1].trim();
            const spoken = colonMatch[2].trim();

            prefix = prefix.replace(/^[*_]+|[*_]+$/g, '').trim();

            let emotion: string | null = null;
            let speaker = prefix;

            const doubleBracket = prefix.match(/^\[([^\]]+)\]\s*(?:\[([^\]]+)\]|\(([^)]+)\))$/);
            if (doubleBracket) {
                speaker = doubleBracket[1].trim();
                emotion = (doubleBracket[2] || doubleBracket[3] || '').trim() || null;
            } else {
                const bracketTrail = prefix.match(/^(.+?)\s*\[([^\]]+)\]$/);
                const parenTrail = prefix.match(/^(.+?)\s*\(([^)]+)\)$/);
                if (bracketTrail && !prefix.startsWith('[')) {
                    speaker = bracketTrail[1].trim();
                    emotion = bracketTrail[2].trim() || null;
                } else if (parenTrail && !prefix.startsWith('[')) {
                    const candidateEmotion = parenTrail[2].trim();
                    if (
                        /^(?:whisper(?:ing|s)?|softly|quietly|loudly|angry|angrily|sadly|gently|firmly|coldly|warmly|tiredly|wearily|aside|internal|o\.s\.|v\.o\.|slowly|gravelly|in chorus|resolute|somber|measured|[a-z]{3,20}ly)$/i.test(
                            candidateEmotion
                        )
                    ) {
                        speaker = parenTrail[1].trim();
                        emotion = candidateEmotion;
                    } else {
                        speaker = prefix;
                    }
                } else {
                    const dashEmotion = prefix.match(
                        /^(.+?)\s*(?:[-—–]|\s*,)\s*(?:\[([^\]]+)\]|\(([^)]+)\)|([a-zA-Z\s,.'"-]{3,40}))$/
                    );
                    if (dashEmotion && !prefix.startsWith('[')) {
                        speaker = dashEmotion[1].trim();
                        emotion =
                            (dashEmotion[2] || dashEmotion[3] || dashEmotion[4] || '').trim() || null;
                    } else {
                        const singleBracket = prefix.match(/^\[([^\]]+)\]$/);
                        if (singleBracket) {
                            speaker = singleBracket[1].trim();
                        }
                    }
                }
            }

            speaker = speaker.replace(/^[*_[\s]+|[*_\]\s]+$/g, '').trim();

            if (speaker && speaker.length <= 40 && !/[.!?]$/.test(speaker) && !speaker.includes(';')) {
                matchedValidSpeakerPrefix = true;
                lastSpeaker = speaker;

                let remainingSpoken = spoken;
                while (remainingSpoken) {
                    const postEmotion = remainingSpoken.match(/^(?:\[([^\]]+)\]|\(([^)]+)\))\s*(.*)$/);
                    if (!postEmotion) break;
                    const tagContent = (postEmotion[1] || postEmotion[2] || '').trim();
                    const rest = (postEmotion[3] || '').trim();

                    const isVocal = postEmotion[2]
                        ? classifyParentheticalTag(`(${tagContent})`)?.kind === 'vocal_event'
                        : false;
                    if (isVocal) break;

                    if (!rest && postEmotion[2]) break;
                    if (tagContent) {
                        emotion = emotion ? `${emotion}, ${tagContent}` : tagContent;
                    }
                    remainingSpoken = rest;
                }

                const cleanedSpoken = cleanDialogueSpokenText(remainingSpoken);
                const hasSpeakable =
                    (cleanedSpoken && /[a-zA-Z0-9]/.test(cleanedSpoken)) ||
                    (remainingSpoken && /[a-zA-Z0-9]/.test(remainingSpoken));
                if (hasSpeakable) {
                    pushSpokenAsChunks(
                        speaker,
                        emotion,
                        cleanedSpoken || remainingSpoken,
                        paragraphIdx,
                        lineIdx,
                        spoken
                    );
                }
            }
        }

        if (!matchedValidSpeakerPrefix) {
            let remainingSpoken = trimmed;
            let emotion: string | null = null;
            let hadLeadingTag = false;
            while (remainingSpoken) {
                const bracketMatch = remainingSpoken.match(/^(?:\[([^\]]+)\]|\(([^)]+)\))\s*(.*)$/);
                if (!bracketMatch) break;
                const rest = (bracketMatch[3] || '').trim();

                const isVocal = bracketMatch[2]
                    ? classifyParentheticalTag(`(${bracketMatch[2].trim()})`)?.kind === 'vocal_event'
                    : false;
                if (isVocal) break;

                if (!rest && bracketMatch[2]) break;
                hadLeadingTag = true;
                const extractedEmo = (bracketMatch[1] || bracketMatch[2] || '').trim();
                if (extractedEmo) {
                    emotion = emotion ? `${emotion}, ${extractedEmo}` : extractedEmo;
                }
                remainingSpoken = rest;
            }
            const speaker = hadLeadingTag ? lastSpeaker : 'Narrator';
            const cleanedSpoken = cleanDialogueSpokenText(remainingSpoken);
            const hasSpeakable =
                (cleanedSpoken && /[a-zA-Z0-9]/.test(cleanedSpoken)) ||
                (remainingSpoken && /[a-zA-Z0-9]/.test(remainingSpoken));
            if (hasSpeakable) {
                pushSpokenAsChunks(
                    speaker,
                    emotion,
                    cleanedSpoken || remainingSpoken,
                    paragraphIdx,
                    lineIdx,
                    trimmed
                );
            }
        }
    });

    if (isRawMode || !shouldCollapseNarrator) {
        return parsedChunks;
    }
    return combineAdjacentNarratorSegments(parsedChunks, Infinity);
}
