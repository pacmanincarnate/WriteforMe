/**
 * @module domain/editorial/characterVoiceVectors
 * 8-dimensional speaker dialogue voice vectors and stylometric drift distance computation.
 */

import { VOICE_DIMS, type Character8DVoiceVector } from './nlpTelemetryTypes';

/** Computes the 8-dimensional linguistic feature vector for a speaker's dialogue turns. */
export function computeCharacter8DVoiceVector(
    sentenceObjs: ReadonlyArray<{ text: string }> = []
): Character8DVoiceVector {
    if (!Array.isArray(sentenceObjs) || sentenceObjs.length === 0) {
        return {
            turnCount: 0,
            avg_dialogue_turn_words: 10.0,
            contraction_rate: 0.05,
            question_ratio: 0.15,
            exclamation_ratio: 0.05,
            lexical_diversity: 0.7,
            latinate_ratio: 0.15,
            subordinate_clause_rate: 0.15,
            colloquial_marker_rate: 0.08
        };
    }
    const totalTurns = sentenceObjs.length;
    const allText = sentenceObjs.map((s) => s.text).join(' ');
    const words = allText.toLowerCase().match(/\b[a-z'’]+\b/g) || [];
    const wordCount = Math.max(1, words.length);
    const uniqueWords = new Set(words.map((w) => w.replace(/['’].*$/, ''))).size;

    const contractions = (allText.match(/\b\w+['’](?:t|re|ve|ll|d|m|s)\b/gi) || []).length;
    const questions = sentenceObjs.filter((s) => s.text.includes('?')).length;
    const exclamations = sentenceObjs.filter((s) => s.text.includes('!')).length;
    const latinateWords = words.filter(
        (w) => /(?:tion|sion|ment|ence|ance|ity|ive|ous|al|ize|ate)$/.test(w) && w.length >= 7
    ).length;
    const subClauses = (
        allText.match(
            /\b(?:although|though|because|since|unless|until|while|whereas|if|when|after|before)\b/gi
        ) || []
    ).length;
    const colloquial = (
        allText.match(
            /\b(?:yeah|nah|hell|damn|gonna|wanna|gotta|ain't|look|listen|well|just|maybe|sorta|kinda)\b|—|\.\.\.|…/gi
        ) || []
    ).length;

    return {
        turnCount: totalTurns,
        avg_dialogue_turn_words: Number((wordCount / totalTurns).toFixed(2)),
        contraction_rate: Number((contractions / wordCount).toFixed(3)),
        question_ratio: Number((questions / totalTurns).toFixed(3)),
        exclamation_ratio: Number((exclamations / totalTurns).toFixed(3)),
        lexical_diversity: Number((uniqueWords / Math.sqrt(2 * wordCount)).toFixed(3)),
        latinate_ratio: Number((latinateWords / wordCount).toFixed(3)),
        subordinate_clause_rate: Number((subClauses / totalTurns).toFixed(3)),
        colloquial_marker_rate: Number((colloquial / totalTurns).toFixed(3))
    };
}

/** Computes normalized Euclidean distance `D_self(c, k)` from a scene vector to a character centroid. */
export function computeVoiceDriftDistance(
    sceneVec: Partial<Character8DVoiceVector> | null | undefined,
    globalCentroid: Record<string, number> | null | undefined,
    globalStd?: Record<string, number> | null
): number {
    if (!sceneVec || !globalCentroid || (sceneVec.turnCount || 0) < 2) return 0.0;
    const defaultScale: Record<string, number> = {
        avg_dialogue_turn_words: 5.5,
        contraction_rate: 0.045,
        question_ratio: 0.18,
        exclamation_ratio: 0.12,
        lexical_diversity: 0.35,
        latinate_ratio: 0.08,
        subordinate_clause_rate: 0.16,
        colloquial_marker_rate: 0.18
    };
    let sumSq = 0;
    const vecRecord = sceneVec as unknown as Record<string, number | undefined>;
    VOICE_DIMS.forEach((d) => {
        const diff = (vecRecord[d] || 0) - (globalCentroid[d] || 0);
        const scale = Math.max(defaultScale[d] * 0.6, (globalStd && globalStd[d]) || defaultScale[d]);
        sumSq += Math.pow(diff / scale, 2);
    });
    return Number(Math.sqrt(sumSq / VOICE_DIMS.length).toFixed(3));
}
