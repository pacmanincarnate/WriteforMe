/**
 * @module domain/editorial/sceneSlopTelemetry
 * Maps AI-slop scanner hits onto normalized scene sentence/paragraph anchors for telemetry.
 */

import type { SlopConfig } from '@/types/slop';
import { isAudioDramaScriptText } from '@/domain/audio';
import { DEFAULT_SLOP_CONFIG, scanTextForSlop } from '@/domain/slop';
import type { EditorialStoryInput, NormalizedSceneDocument, NormalizedSentence } from './xmlNormalization';
import type { SlopViolationItem } from './nlpTelemetryTypes';

export interface SceneSlopTelemetryResult {
    hardSlopViolations: SlopViolationItem[];
    closerViolations: SlopViolationItem[];
    flagSlopViolations: SlopViolationItem[];
    rhetoricalViolations: SlopViolationItem[];
    punctuationCollapse: SlopViolationItem[];
    questionFreeDialogue: SlopViolationItem[];
    slopViolations: SlopViolationItem[];
}

export function collectSceneSlopTelemetry(
    normalized: NormalizedSceneDocument,
    proseText: unknown,
    allSentences: Array<NormalizedSentence & { paragraphMode: string }>,
    story: EditorialStoryInput,
    customBannedPhrases: string[],
    slopConfig: Partial<SlopConfig> | null
): SceneSlopTelemetryResult {
    const hardSlopViolations: SlopViolationItem[] = [];
    const closerViolations: SlopViolationItem[] = [];
    const flagSlopViolations: SlopViolationItem[] = [];
    const rhetoricalViolations: SlopViolationItem[] = [];
    const punctuationCollapse: SlopViolationItem[] = [];
    const questionFreeDialogue: SlopViolationItem[] = [];
    const slopViolations: SlopViolationItem[] = [];

    const rawSceneTextForSlop = String(
        proseText || normalized.paragraphs.map((p) => p.text).join('\n\n')
    );
    const isAudioDramaScene =
        story?.writing_mode === 'audio_drama' || isAudioDramaScriptText(rawSceneTextForSlop);

    const findAnchorForSlopHit = (hit: {
        match?: string;
        sentence?: string;
        isTrailingCloser?: boolean;
        start?: number;
    }) => {
        const matchLow = String(hit.match || '').toLowerCase();
        const sentLow = String(hit.sentence || '').toLowerCase();
        if (hit.isTrailingCloser && allSentences.length > 0) {
            const tailSents = allSentences.slice(-2);
            const exactTail = tailSents.find(
                (s) => matchLow && s.text.toLowerCase().includes(matchLow)
            );
            if (exactTail) return exactTail;
            return tailSents[tailSents.length - 1];
        }
        if (sentLow) {
            const sentMatch = allSentences.find(
                (s) =>
                    s.text.toLowerCase().includes(sentLow.slice(0, 48)) ||
                    sentLow.includes(s.text.toLowerCase().slice(0, 48))
            );
            if (sentMatch) return sentMatch;
        }
        if (matchLow) {
            const byMatch = allSentences.find((s) => s.text.toLowerCase().includes(matchLow));
            if (byMatch) return byMatch;
        }
        const ratio =
            rawSceneTextForSlop.length > 0
                ? Math.min(0.99, Math.max(0, (hit.start || 0) / rawSceneTextForSlop.length))
                : 0;
        const approxIdx = Math.min(
            Math.max(0, Math.floor(ratio * allSentences.length)),
            Math.max(0, allSentences.length - 1)
        );
        return (
            allSentences[approxIdx] || {
                id: `${normalized.sceneId}:p1:s1`,
                paragraphId: `${normalized.sceneId}:p1`,
                text: hit.sentence || ''
            }
        );
    };

    const slopScan = scanTextForSlop(rawSceneTextForSlop, {
        slopConfig: slopConfig ? ({ ...DEFAULT_SLOP_CONFIG, ...slopConfig } as SlopConfig) : DEFAULT_SLOP_CONFIG,
        customBannedPhrases,
        story: story as Record<string, unknown>,
        isAudioDrama: isAudioDramaScene
    });

    const seenViolKeys = new Set<string>();
    const mapHit = (h: {
        match: string;
        sentence: string;
        categoryTitle: string;
        categoryId: string;
        severity: string;
        isClustered?: boolean;
        isTrailingCloser?: boolean;
        note?: string;
        start?: number;
    }): SlopViolationItem => {
        const anc = findAnchorForSlopHit(h);
        return {
            anchor: anc.id,
            paragraphId: anc.paragraphId || String(anc.id).split(':s')[0],
            phrase: h.match,
            category: h.categoryTitle || h.categoryId,
            categoryId: h.categoryId,
            severity: h.severity,
            isClustered: Boolean(h.isClustered),
            isTrailingCloser: Boolean(h.isTrailingCloser),
            note: h.note || '',
            text: anc.text || h.sentence || ''
        };
    };

    (slopScan.hardHits || []).forEach((h) => {
        const mapped = mapHit(h);
        hardSlopViolations.push(mapped);
        const k = `${mapped.anchor}::${mapped.phrase.toLowerCase()}`;
        if (!seenViolKeys.has(k)) {
            seenViolKeys.add(k);
            slopViolations.push(mapped);
        }
    });
    (slopScan.closerHits || []).forEach((h) => {
        const mapped = mapHit(h);
        closerViolations.push(mapped);
        const k = `${mapped.anchor}::${mapped.phrase.toLowerCase()}`;
        if (!seenViolKeys.has(k)) {
            seenViolKeys.add(k);
            slopViolations.push(mapped);
        }
    });
    (slopScan.flagHits || []).forEach((h) => {
        const mapped = mapHit(h);
        flagSlopViolations.push(mapped);
        if (mapped.isClustered) {
            const k = `${mapped.anchor}::${mapped.phrase.toLowerCase()}`;
            if (!seenViolKeys.has(k)) {
                seenViolKeys.add(k);
                slopViolations.push(mapped);
            }
        }
    });
    (slopScan.patternHits || []).forEach((h) => {
        if (h.severity !== 'hard' && !h.isTrailingCloser) {
            rhetoricalViolations.push(mapHit(h));
        }
    });
    (slopScan.densityHits || []).forEach((h) => {
        const mapped = mapHit(h);
        if (h.categoryId === 'punctuation_collapse') punctuationCollapse.push(mapped);
        else if (h.categoryId === 'question_free_dialogue') questionFreeDialogue.push(mapped);
    });
    return {
        hardSlopViolations,
        closerViolations,
        flagSlopViolations,
        rhetoricalViolations,
        punctuationCollapse,
        questionFreeDialogue,
        slopViolations
    };
}
