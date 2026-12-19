/**
 * @module domain/audio/dramaNarratorCombiner
 * Collapses adjacent narrator blocks/segments in raw scripts and parsed turn sequences
 * to reduce vocal variation during exposition.
 */

import { normalizeAudioDramaScript } from './dramaScriptNormalizer';
import type { ParsedDramaChunk } from './dramaScriptTypes';

interface ScriptTextBlock {
    type: 'divider' | 'speaker';
    text: string;
    speaker?: string;
    emotion?: string | null;
}

/**
 * Combines adjacent Narrator text blocks in an audio drama script into single, cohesive narration blocks
 * before saving or displaying.
 */
export function combineAdjacentNarratorScriptBlocks(rawText: unknown): string {
    if (!rawText) return '';
    let text = String(rawText).replace(/\r\n/g, '\n');
    if (!text.trim()) return text;

    text = normalizeAudioDramaScript(text);

    const hasSpeakerLines = /^[\p{L}\p{N}_'\s[\]()*.\-&/]{1,50}:\s+.+/mu.test(text);
    if (!hasSpeakerLines) return text;

    const lines = text.split('\n');
    const isDividerOrHeader = (line: string): boolean => {
        const t = line.trim();
        return (
            /^={3,}|^---|^###|^===|^\*\s*\*\s*\*$/i.test(t) ||
            /^(?:ACT|SEQUENCE|SCENE)\s+[0-9IVXLCDM]+/i.test(t)
        );
    };

    const isNarratorSpeaker = (spk: string | undefined | null): boolean => {
        if (!spk) return true;
        const s = String(spk)
            .trim()
            .toLowerCase()
            .replace(/^[*_[]+|[*_\]]+$/g, '');
        return s === 'narrator';
    };

    const joinTextWithPunct = (a: string, b: string): string => {
        const cleanA = String(a || '').trim();
        const cleanB = String(b || '').trim();
        if (!cleanA) return cleanB;
        if (!cleanB) return cleanA;
        const needsPunct = !/[.?!:;—–"']$/.test(cleanA);
        return cleanA + (needsPunct ? '. ' : ' ') + cleanB;
    };

    const parseSpeakerPrefix = (
        line: string
    ): { speaker: string; emotion: string | null; content: string } | null => {
        const trimmed = line.trim();
        if (!trimmed || isDividerOrHeader(trimmed)) return null;
        const clean = trimmed.replace(/^[-*•]\s+/, '');
        const colonMatch = clean.match(/^([\p{L}\p{N}_'\s[\]()*.\-&/]{1,60}?)\s*:\s*(.*)$/u);
        if (!colonMatch) return null;
        let prefix = colonMatch[1].trim();
        const content = colonMatch[2].trim();
        prefix = prefix.replace(/^[*_]+|[*_]+$/g, '').trim();

        let speaker = prefix;
        let emotion: string | null = null;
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
                speaker = parenTrail[1].trim();
                emotion = parenTrail[2].trim() || null;
            } else {
                const singleBracket = prefix.match(/^\[([^\]]+)\]$/);
                if (singleBracket) speaker = singleBracket[1].trim();
            }
        }
        speaker = speaker.replace(/^[*_[\s]+|[*_\]\s]+$/g, '').trim();
        if (speaker.length > 40 || /[.!?]$/.test(speaker) || speaker.includes(';')) {
            return null;
        }
        return { speaker, emotion, content };
    };

    const blocks: ScriptTextBlock[] = [];
    let currentBlock: ScriptTextBlock | null = null;

    const flushCurrent = (): void => {
        if (!currentBlock) return;
        blocks.push(currentBlock);
        currentBlock = null;
    };

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        if (!trimmed) continue;

        if (isDividerOrHeader(trimmed)) {
            flushCurrent();
            blocks.push({ type: 'divider', text: trimmed });
            continue;
        }

        const parsed = parseSpeakerPrefix(line);
        if (parsed) {
            const { speaker, emotion, content } = parsed;
            const isNarr = isNarratorSpeaker(speaker);

            if (isNarr && currentBlock && isNarratorSpeaker(currentBlock.speaker)) {
                let piece = content;
                if (emotion) {
                    piece = `[${emotion}] ${content}`;
                }
                currentBlock.text = joinTextWithPunct(currentBlock.text, piece);
            } else {
                flushCurrent();
                currentBlock = {
                    type: 'speaker',
                    speaker: isNarr ? 'Narrator' : speaker,
                    emotion: emotion || null,
                    text: content
                };
            }
        } else {
            if (currentBlock && isNarratorSpeaker(currentBlock.speaker)) {
                currentBlock.text = joinTextWithPunct(currentBlock.text, trimmed);
            } else {
                flushCurrent();
                currentBlock = {
                    type: 'speaker',
                    speaker: 'Narrator',
                    emotion: null,
                    text: trimmed
                };
            }
        }
    }

    flushCurrent();

    const output: string[] = [];
    for (const b of blocks) {
        if (b.type === 'divider') {
            output.push(b.text);
        } else {
            const emoStr = b.emotion ? `[${b.emotion}] ` : '';
            output.push(`${b.speaker}: ${emoStr}${b.text}`);
        }
    }

    return output.join('\n\n');
}

/**
 * Combines adjacent narrator segments across the script turn sequence.
 * Reduces vocal variation during exposition while strictly preserving character dialogue boundaries.
 */
export function combineAdjacentNarratorSegments<T extends Partial<ParsedDramaChunk>>(
    chunks: T[],
    maxWords = Infinity
): Array<T & ParsedDramaChunk> {
    if (!Array.isArray(chunks) || chunks.length === 0) return [];

    const isNarrator = (speaker: unknown): boolean =>
        !speaker || String(speaker).trim().toLowerCase() === 'narrator';
    const localCountWords = (str: unknown): number =>
        (String(str || '').match(/\b\w+\b/g) || []).length;

    const formatFullLine = (speaker: string, emotion: string | null | undefined, text: string): string => {
        const spk = speaker || 'Narrator';
        return emotion ? `${spk}: [${emotion}] ${text}` : `${spk}: ${text}`;
    };

    const joinSpoken = (a: string, b: string): string => {
        const cleanA = String(a || '').trim();
        const cleanB = String(b || '').trim();
        if (!cleanA) return cleanB;
        if (!cleanB) return cleanA;
        const needsPunct = !/[.?!:;—–"']$/.test(cleanA);
        return cleanA + (needsPunct ? '. ' : ' ') + cleanB;
    };

    const combined: Array<T & ParsedDramaChunk> = [];
    let currentNarrator: (T & ParsedDramaChunk) | null = null;
    let currentNarratorFollowsPriorNarrator = false;

    const flushNarrator = (): void => {
        if (!currentNarrator) return;
        combined.push(currentNarrator);
        currentNarrator = null;
    };

    for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        if (!chunk) continue;

        if (isNarrator(chunk.speaker)) {
            const chunkSpoken = chunk.spokenText || chunk.text || '';
            const chunkWords = localCountWords(chunkSpoken);

            if (!currentNarrator) {
                const spk = chunk.speaker || 'Narrator';
                const emo = chunk.emotion ?? null;
                const txt = chunk.text || chunkSpoken;
                currentNarrator = {
                    ...chunk,
                    index: combined.length,
                    speaker: spk,
                    emotion: emo,
                    text: txt,
                    spokenText: chunkSpoken,
                    rawSpoken: chunk.rawSpoken || chunkSpoken,
                    breezeText: chunk.breezeText || chunkSpoken,
                    drama3Text: chunk.drama3Text || chunk.rawSpoken || chunkSpoken,
                    isContinuation: currentNarratorFollowsPriorNarrator || Boolean(chunk.isContinuation),
                    wordCount: chunkWords,
                    paragraphIndex: chunk.paragraphIndex ?? 0,
                    sourceLineIndex: chunk.sourceLineIndex ?? 0,
                    fullLine: formatFullLine(spk, emo, txt)
                };
            } else {
                const combinedSpoken = joinSpoken(currentNarrator.spokenText, chunkSpoken);
                const combinedText = joinSpoken(currentNarrator.text, chunk.text || chunkSpoken);
                const combinedRaw = joinSpoken(
                    currentNarrator.rawSpoken || currentNarrator.spokenText,
                    chunk.rawSpoken || chunkSpoken
                );
                const combinedBreeze = joinSpoken(
                    currentNarrator.breezeText || currentNarrator.spokenText,
                    chunk.breezeText || chunkSpoken
                );
                const combinedDrama3 = joinSpoken(
                    currentNarrator.drama3Text || currentNarrator.rawSpoken || currentNarrator.spokenText,
                    chunk.drama3Text || chunk.rawSpoken || chunkSpoken
                );
                const combinedWords = localCountWords(combinedSpoken);

                if (maxWords === Infinity || !maxWords || combinedWords <= maxWords) {
                    currentNarrator.text = combinedText;
                    currentNarrator.spokenText = combinedSpoken;
                    currentNarrator.rawSpoken = combinedRaw;
                    currentNarrator.breezeText = combinedBreeze;
                    currentNarrator.drama3Text = combinedDrama3;
                    currentNarrator.wordCount = combinedWords;
                    if (!currentNarrator.emotion && chunk.emotion) {
                        currentNarrator.emotion = chunk.emotion;
                    }
                    currentNarrator.fullLine = formatFullLine(
                        currentNarrator.speaker,
                        currentNarrator.emotion,
                        currentNarrator.text
                    );
                } else {
                    flushNarrator();
                    currentNarratorFollowsPriorNarrator = true;
                    const spk = chunk.speaker || 'Narrator';
                    const emo = chunk.emotion ?? null;
                    const txt = chunk.text || chunkSpoken;
                    currentNarrator = {
                        ...chunk,
                        index: combined.length,
                        speaker: spk,
                        emotion: emo,
                        text: txt,
                        spokenText: chunkSpoken,
                        rawSpoken: chunk.rawSpoken || chunkSpoken,
                        breezeText: chunk.breezeText || chunkSpoken,
                        drama3Text: chunk.drama3Text || chunk.rawSpoken || chunkSpoken,
                        isContinuation: true,
                        wordCount: chunkWords,
                        paragraphIndex: chunk.paragraphIndex ?? 0,
                        sourceLineIndex: chunk.sourceLineIndex ?? 0,
                        fullLine: formatFullLine(spk, emo, txt)
                    };
                }
            }
        } else {
            flushNarrator();
            currentNarratorFollowsPriorNarrator = false;
            combined.push({ ...(chunk as T & ParsedDramaChunk) });
        }
    }

    flushNarrator();

    return combined.map((c, idx) => ({
        ...c,
        index: idx
    }));
}
