/**
 * @module domain/editorial/sceneNlpTelemetry
 * Deterministic multi-pass NLP, cadence, psychic distance, echo, and slop telemetry for one scene.
 */

import { escapeRegExp } from '@/utils';
import type { SlopConfig } from '@/types/slop';
import {
    HARNESS_FILTER_VERBS,
    HARNESS_SOMATIC_PATTERNS,
    normalizeSceneToXml,
    type DraftedStorySceneItem,
    type EditorialStoryInput,
    type NormalizedSceneDocument,
    type NormalizedSentence
} from './xmlNormalization';
import { computeCharacter8DVoiceVector } from './characterVoiceVectors';
import { collectSceneSlopTelemetry } from './sceneSlopTelemetry';
import type { Character8DVoiceVector, SceneTelemetryReport } from './nlpTelemetryTypes';

/** Runs deterministic multi-pass NLP & stylometric telemetry for a single normalized scene. */
export function runSceneNlpTelemetry(
    sceneItem: Partial<DraftedStorySceneItem> & { normalized?: NormalizedSceneDocument },
    story: EditorialStoryInput = {},
    customBannedPhrases: string[] = [],
    slopConfig: Partial<SlopConfig> | null = null
): SceneTelemetryReport {
    const normalized =
        sceneItem.normalized ||
        normalizeSceneToXml(
            sceneItem.seqIdx || 0,
            sceneItem.sceneIdx || 0,
            sceneItem.proseText || '',
            story
        );
    const sceneId = normalized.sceneId;
    const allSentences: Array<NormalizedSentence & { paragraphMode: string }> = [];
    normalized.paragraphs.forEach((p) => {
        p.sentences.forEach((s) => allSentences.push({ ...s, paragraphMode: p.mode }));
    });

    const totalWords = Math.max(1, normalized.wordCount);
    const sentenceLengths = allSentences.map((s) => s.wordCount);
    const meanL =
        sentenceLengths.length > 0
            ? sentenceLengths.reduce((a, b) => a + b, 0) / sentenceLengths.length
            : 14.0;
    const varianceL =
        sentenceLengths.length > 1
            ? sentenceLengths.reduce((acc, l) => acc + Math.pow(l - meanL, 2), 0) /
              sentenceLengths.length
            : 25.0;
    const stdL = Math.sqrt(varianceL);
    const cv = meanL > 0 ? stdL / meanL : 0.45;

    const monotonousClusters: SceneTelemetryReport['monotonousClusters'] = [];
    for (let i = 0; i <= allSentences.length - 5; i++) {
        const win = allSentences.slice(i, i + 5);
        const winLens = win.map((s) => s.wordCount);
        const wMean = winLens.reduce((a, b) => a + b, 0) / 5;
        const wStd = Math.sqrt(
            winLens.reduce((acc, l) => acc + Math.pow(l - wMean, 2), 0) / 5
        );
        const wCv = wMean > 0 ? wStd / wMean : 1.0;
        if (wCv < 0.22 && wMean >= 5) {
            monotonousClusters.push({
                start_anchor: win[0].id,
                end_anchor: win[4].id,
                window_cv: Number(wCv.toFixed(3)),
                mean_words: Number(wMean.toFixed(1)),
                excerpt: win
                    .map((s) => s.text)
                    .join(' ')
                    .slice(0, 220)
            });
            i += 3;
        }
    }

    const subordinatingConj =
        /\b(?:although|though|because|since|unless|until|while|whereas|whenever|wherever|whether|after|before|if|once|provided)\b/gi;
    const coordinatingConj = /\b(?:and|but|or|nor|for|yet|so)\b/gi;
    let subCount = 0;
    let coordCount = 0;
    let leftBranchingCount = 0;
    let passiveCount = 0;

    allSentences.forEach((s) => {
        const subs = (s.text.match(subordinatingConj) || []).length;
        const coords = (s.text.match(coordinatingConj) || []).length;
        subCount += subs;
        coordCount += coords;
        if (
            /^(?:Although|Though|Because|Since|While|When|After|Before|If|Unless|Having|Walking|Looking|Turning|Standing|Despite|In\s+spite)\b/i.test(
                s.text.trim()
            )
        ) {
            leftBranchingCount++;
        }
        if (/\b(?:was|were|been|being|is|are)\s+\w+(?:ed|en)\b/i.test(s.text)) {
            passiveCount++;
        }
    });

    const hypotaxisRatio = Number((subCount / Math.max(1, coordCount + subCount)).toFixed(3));
    const leftBranchingIndex = Number(
        (leftBranchingCount / Math.max(1, allSentences.length)).toFixed(3)
    );
    const passiveVoiceRate = Number((passiveCount / Math.max(1, allSentences.length)).toFixed(3));

    const filterWordMatches: SceneTelemetryReport['filterWordMatches'] = [];
    const povHeadHops: SceneTelemetryReport['povHeadHops'] = [];
    const castList = Array.isArray(story?.cast) ? story.cast : [];
    const povName = String(normalized.pov || '').trim();
    const nonPovNames = castList
        .map((c) => c?.name)
        .filter(
            (n): n is string =>
                Boolean(n) &&
                Boolean(povName) &&
                povName.toLowerCase() !== 'omniscient' &&
                !String(n).toLowerCase().includes(povName.toLowerCase()) &&
                !povName.toLowerCase().includes(String(n).toLowerCase())
        );

    let pdSum = 0;
    allSentences.forEach((s) => {
        if (s.speaker_ref) {
            pdSum += 1.6;
            return;
        }
        let sPd = 2.2;
        const lowerS = s.text.toLowerCase();
        for (const fv of HARNESS_FILTER_VERBS) {
            const fvRegex = new RegExp(
                `\\b(?:i|he|she|they|${escapeRegExp(povName.split(/\s+/)[0] || 'character')})\\s+${fv}\\b`,
                'i'
            );
            if (fvRegex.test(s.text)) {
                filterWordMatches.push({ anchor: s.id, verb: fv, text: s.text });
                sPd += 0.85;
            }
        }
        for (const otherName of nonPovNames) {
            const firstOther = otherName.split(/\s+/)[0];
            const hopRegex = new RegExp(
                `\\b${escapeRegExp(firstOther)}\\s+(?:wondered|realized|knew|thought|remembered|regretted|hoped|feared|dreaded|decided)\\b`,
                'i'
            );
            if (
                hopRegex.test(s.text) &&
                !/\b(?:seemed|appeared|looked|as\s+if|must\s+have)\b/i.test(s.text)
            ) {
                povHeadHops.push({
                    anchor: s.id,
                    non_pov_character: otherName,
                    pov_character: povName,
                    text: s.text
                });
            }
        }
        if (/[?—…]/.test(s.text) && !s.speaker_ref) sPd -= 0.45;
        if (/\b(?:century|generation|kingdom|society|humanity|tradition|historians|era)\b/i.test(lowerS)) {
            sPd += 1.1;
        }
        pdSum += Math.max(1.0, Math.min(5.0, sPd));
    });

    const meanPsychicDistance = Number((pdSum / Math.max(1, allSentences.length)).toFixed(2));
    const filterWordDensityPer1k = Number(
        ((filterWordMatches.length / totalWords) * 1000).toFixed(2)
    );

    const stopWords = new Set([
        'the', 'and', 'that', 'have', 'for', 'not', 'with', 'you', 'this', 'but', 'his', 'from', 'they',
        'she', 'her', 'had', 'were', 'was', 'their', 'what', 'said', 'there', 'all', 'would', 'when',
        'into', 'out', 'about', 'who', 'get', 'which', 'make', 'can', 'like', 'time', 'just', 'him',
        'know', 'take', 'people', 'year', 'your', 'good', 'some', 'could', 'them', 'see', 'other', 'than',
        'then', 'now', 'look', 'only', 'come', 'its', 'over', 'think', 'also', 'back', 'after', 'use',
        'two', 'how', 'our', 'work', 'first', 'well', 'way', 'even', 'new', 'want', 'because', 'any',
        'these', 'give', 'day', 'most', 'down', 'hand', 'eyes', 'room', 'voice', 'door', 'head', 'face',
        'away', 'still', 'through', 'before', 'where', 'something', 'nothing', 'around', 'again'
    ]);

    const tokenStream: Array<{
        lemma: string;
        word: string;
        anchor: string;
        tokIdx: number;
        sentenceText: string;
    }> = [];
    const lemmaCounts: Record<string, number> = {};
    allSentences.forEach((s) => {
        const words = s.text.toLowerCase().match(/\b[a-z]{5,}\b/g) || [];
        words.forEach((w) => {
            if (stopWords.has(w)) return;
            const lemma = w.replace(/(?:ing|edly|ed|ly|ness|ments?)$/, '');
            if (lemma.length < 4 || stopWords.has(lemma)) return;
            const tokIdx = tokenStream.length;
            tokenStream.push({ lemma, word: w, anchor: s.id, tokIdx, sentenceText: s.text });
            lemmaCounts[lemma] = (lemmaCounts[lemma] || 0) + 1;
        });
    });

    const lexicalEchoes: SceneTelemetryReport['lexicalEchoes'] = [];
    const lastSeenByLemma: Record<string, (typeof tokenStream)[number]> = {};
    const tau = 150.0;
    tokenStream.forEach((tok) => {
        const prev = lastSeenByLemma[tok.lemma];
        if (prev && tok.tokIdx - prev.tokIdx <= 220 && tok.tokIdx - prev.tokIdx >= 2) {
            const dist = tok.tokIdx - prev.tokIdx;
            const estIdf = Math.min(6.8, 3.8 + Math.min(2.6, (tok.word.length - 5) * 0.32));
            const echoScore = Math.pow(estIdf, 2) * Math.exp(-dist / tau);
            if (echoScore >= 28.0) {
                lexicalEchoes.push({
                    lemma: tok.word,
                    first_anchor: prev.anchor,
                    second_anchor: tok.anchor,
                    token_distance: dist,
                    echo_salience_score: Number(echoScore.toFixed(1)),
                    excerpt: tok.sentenceText
                });
            }
        }
        lastSeenByLemma[tok.lemma] = tok;
    });

    const somaticCrutches: SceneTelemetryReport['somaticCrutches'] = [];
    HARNESS_SOMATIC_PATTERNS.forEach((pat) => {
        const hitAnchors: string[] = [];
        allSentences.forEach((s) => {
            pat.regex.lastIndex = 0;
            if (pat.regex.test(s.text)) {
                hitAnchors.push(s.id);
            }
        });
        if (hitAnchors.length > 0) {
            somaticCrutches.push({
                id: pat.id,
                label: pat.label,
                count: hitAnchors.length,
                anchors: hitAnchors
            });
        }
    });

    const sensoryLexicon =
        /\b(?:cold|warm|heat|chill|damp|wet|dry|rough|smooth|sharp|dull|bitter|sweet|metallic|copper|acrid|smoke|ozone|dust|rust|shadow|glare|flicker|gleam|hum|buzz|rasped|echo|creak|thud|clatter|scent|reek|fragrance|stink|velvet|iron|stone|glass|splinter|grease|sweat|pulse|shiver|weight|pressure)\b/gi;
    const actionVerbs =
        /\b(?:grabbed|lunged|stepped|turned|pulled|pushed|struck|slammed|ran|sprinted|ducked|leapt|dropped|caught|threw|drew|snatched|bolted|stumbled|pivoted|shoved|kick|kicked|pressed|crossed|opened|shut|locked)\b/gi;

    let dialogueWords = 0;
    let sensoryHitsTotal = 0;
    const whiteRoomSpans: SceneTelemetryReport['whiteRoomSpans'] = [];
    let consecutiveZeroSensoryWords = 0;
    let zeroSensoryStartAnchor: string | null = null;

    normalized.paragraphs.forEach((p) => {
        if (p.mode === 'DIALOGUE') dialogueWords += p.wordCount;
        const sHits = (p.text.match(sensoryLexicon) || []).length;
        sensoryHitsTotal += sHits;
        if (sHits === 0) {
            if (!zeroSensoryStartAnchor) zeroSensoryStartAnchor = p.id;
            consecutiveZeroSensoryWords += p.wordCount;
        } else {
            if (consecutiveZeroSensoryWords >= 320 && zeroSensoryStartAnchor) {
                whiteRoomSpans.push({
                    start_anchor: zeroSensoryStartAnchor,
                    end_anchor: p.id,
                    word_span: consecutiveZeroSensoryWords
                });
            }
            consecutiveZeroSensoryWords = 0;
            zeroSensoryStartAnchor = null;
        }
    });
    if (
        consecutiveZeroSensoryWords >= 320 &&
        zeroSensoryStartAnchor &&
        normalized.paragraphs.length > 0
    ) {
        whiteRoomSpans.push({
            start_anchor: zeroSensoryStartAnchor,
            end_anchor: normalized.paragraphs[normalized.paragraphs.length - 1].id,
            word_span: consecutiveZeroSensoryWords
        });
    }

    const dialogueRatio = Number((dialogueWords / totalWords).toFixed(3));
    const sensoryDensityPer1k = Number(((sensoryHitsTotal / totalWords) * 1000).toFixed(2));
    const actionHits = (
        normalized.paragraphs
            .map((p) => p.text)
            .join(' ')
            .match(actionVerbs) || []
    ).length;
    const kineticVelocity = Number(
        Math.min(
            1.0,
            (actionHits / totalWords) * 35 + dialogueRatio * 0.4 + (1 / Math.max(8, meanL)) * 3.5
        ).toFixed(3)
    );

    const {
        hardSlopViolations,
        closerViolations,
        flagSlopViolations,
        rhetoricalViolations,
        punctuationCollapse,
        questionFreeDialogue,
        slopViolations
    } = collectSceneSlopTelemetry(
        normalized,
        sceneItem.proseText,
        allSentences,
        story,
        customBannedPhrases,
        slopConfig
    );

    const speakerSlices: Record<string, NormalizedSentence[]> = {};
    allSentences.forEach((s) => {
        if (!s.speaker_ref || s.speaker_ref === 'dialogue_speaker') return;
        if (!speakerSlices[s.speaker_ref]) speakerSlices[s.speaker_ref] = [];
        speakerSlices[s.speaker_ref].push(s);
    });

    const characterVoiceMetrics: Record<string, Character8DVoiceVector> = {};
    Object.entries(speakerSlices).forEach(([spkId, sents]) => {
        characterVoiceMetrics[spkId] = computeCharacter8DVoiceVector(sents);
    });

    const somaticTotalHits = somaticCrutches.reduce((sum, sc) => sum + (sc.count || 0), 0);
    const xml = `<SceneProseTelemetry scene_id="${sceneId}" word_count="${totalWords}">
  <RhythmAndSyntax mean_sentence_words="${meanL.toFixed(1)}" std_sentence_words="${stdL.toFixed(1)}" cv="${cv.toFixed(3)}" hypotaxis_ratio="${hypotaxisRatio}" left_branching_index="${leftBranchingIndex}" passive_rate="${passiveVoiceRate}" />
  <PsychicDistanceAndPOV mean_pd="${meanPsychicDistance}" filter_words_per_1k="${filterWordDensityPer1k}" head_hop_count="${povHeadHops.length}" />
  <DiscourseAndPacing dialogue_ratio="${dialogueRatio}" sensory_per_1k="${sensoryDensityPer1k}" kinetic_velocity="${kineticVelocity}" white_room_count="${whiteRoomSpans.length}" />
  <Anomalies slop_count="${slopViolations.length}" hard_slop_count="${hardSlopViolations.length}" closer_count="${closerViolations.length}" rhetorical_count="${rhetoricalViolations.length}" somatic_crutch_count="${somaticTotalHits}" echo_count="${lexicalEchoes.length}" monotonous_cluster_count="${monotonousClusters.length}" />
</SceneProseTelemetry>`;

    return {
        sceneId,
        proseKey: normalized.proseKey,
        wordCount: totalWords,
        meanSentenceWords: Number(meanL.toFixed(2)),
        stdSentenceWords: Number(stdL.toFixed(2)),
        sentenceLengthCV: Number(cv.toFixed(3)),
        hypotaxisRatio,
        leftBranchingIndex,
        passiveVoiceRate,
        meanPsychicDistance,
        filterWordDensityPer1k,
        filterWordMatches,
        povHeadHops,
        lexicalEchoes,
        somaticCrutches,
        dialogueRatio,
        sensoryDensityPer1k,
        kineticVelocity,
        whiteRoomSpans,
        monotonousClusters,
        slopViolations,
        hardSlopViolations,
        closerViolations,
        flagSlopViolations,
        rhetoricalViolations,
        punctuationCollapse,
        questionFreeDialogue,
        characterVoiceMetrics,
        xml
    };
}
