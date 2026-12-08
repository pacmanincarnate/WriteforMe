/**
 * @module domain/editorial/manuscriptNlpTelemetry
 * Manuscript-wide telemetry aggregation, character voice centroids, and AuthorVoiceDNA extraction.
 */

import { PROMPTS } from '@/prompts';
import { escapeRegExp, extractTag, extractTagList } from '@/utils';
import type { SlopConfig } from '@/types/slop';
import {
    HARNESS_FORBIDDEN_SLOP_LEXICON,
    escapeHarnessXml,
    getDraftedStoryScenesList,
    type EditorialStoryInput,
    type HarnessLexiconRule
} from './xmlNormalization';
import { computeVoiceDriftDistance } from './characterVoiceVectors';
import { runSceneNlpTelemetry } from './sceneNlpTelemetry';
import {
    VOICE_DIMS,
    type AuthorVoiceDNA,
    type Character8DVoiceVector,
    type EditorialCallAIFn,
    type FullManuscriptTelemetryReport,
    type SceneTelemetryReport
} from './nlpTelemetryTypes';

/** Runs Stage 2A NLP telemetry across all drafted scenes and computes character centroids & drift. */
export function runFullManuscriptNlpTelemetry(
    story: EditorialStoryInput | null | undefined,
    customBannedPhrases: string[] = [],
    slopConfig: Partial<SlopConfig> | null = null
): FullManuscriptTelemetryReport {
    const scenesList = getDraftedStoryScenesList(story);
    const sceneTelemetryMap: Record<string, SceneTelemetryReport> = {};
    const charSceneVectors: Record<
        string,
        Array<{ sceneId: string; vec: Character8DVoiceVector }>
    > = {};

    scenesList.forEach((sc) => {
        const t = runSceneNlpTelemetry(sc, story || {}, customBannedPhrases, slopConfig);
        sceneTelemetryMap[sc.sceneId] = t;
        Object.entries(t.characterVoiceMetrics || {}).forEach(([spkId, vec]) => {
            if (!charSceneVectors[spkId]) charSceneVectors[spkId] = [];
            charSceneVectors[spkId].push({ sceneId: sc.sceneId, vec });
        });
    });

    const characterCentroids: FullManuscriptTelemetryReport['characterCentroids'] = {};
    Object.entries(charSceneVectors).forEach(([spkId, entries]) => {
        const centroid: Record<string, number> = {};
        const std: Record<string, number> = {};
        VOICE_DIMS.forEach((d) => {
            const vals = entries.map((e) => (e.vec[d] as number) || 0);
            const mean = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
            const s = Math.sqrt(
                vals.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / Math.max(1, vals.length)
            );
            centroid[d] = Number(mean.toFixed(3));
            std[d] = Number(Math.max(0.02, s).toFixed(3));
        });
        characterCentroids[spkId] = { centroid, std, scenesSampled: entries.length };

        entries.forEach((e) => {
            const drift = computeVoiceDriftDistance(e.vec, centroid, std);
            if (sceneTelemetryMap[e.sceneId]?.characterVoiceMetrics?.[spkId]) {
                sceneTelemetryMap[e.sceneId].characterVoiceMetrics[spkId].driftDistance = drift;
            }
        });
    });

    return {
        scenesList,
        sceneTelemetryMap,
        characterCentroids
    };
}

/** Extracts `<AuthorVoiceDNA>` from the manuscript's strongest paragraphs and telemetry averages. */
export async function extractAuthorVoiceDNA(
    story: EditorialStoryInput | null | undefined,
    fullTelemetry?: FullManuscriptTelemetryReport | null,
    callAIFn: EditorialCallAIFn | null = null,
    customBannedPhrases: string[] = []
): Promise<AuthorVoiceDNA> {
    const scenesList = fullTelemetry?.scenesList || getDraftedStoryScenesList(story);
    const telemetryMap = fullTelemetry?.sceneTelemetryMap || {};

    let totalMeanWords = 15.2;
    let totalStdWords = 8.4;
    let totalCv = 0.55;
    let totalHypotaxis = 0.38;
    let totalLeftBranch = 0.24;
    let totalPassive = 0.06;
    let totalPd = 2.1;
    let totalFilterRate = 2.8;
    let totalDialogueRatio = 0.38;

    const tValues = Object.values(telemetryMap);
    if (tValues.length > 0) {
        const avg = (fn: (item: SceneTelemetryReport) => number): number =>
            tValues.reduce((acc, x) => acc + fn(x), 0) / tValues.length;
        totalMeanWords = Number(avg((x) => x.meanSentenceWords).toFixed(1));
        totalStdWords = Number(avg((x) => x.stdSentenceWords).toFixed(1));
        totalCv = Number(avg((x) => x.sentenceLengthCV).toFixed(2));
        totalHypotaxis = Number(avg((x) => x.hypotaxisRatio).toFixed(2));
        totalLeftBranch = Number(avg((x) => x.leftBranchingIndex).toFixed(2));
        totalPassive = Number(avg((x) => x.passiveVoiceRate).toFixed(2));
        totalPd = Number(avg((x) => x.meanPsychicDistance).toFixed(2));
        totalFilterRate = Number(avg((x) => x.filterWordDensityPer1k).toFixed(2));
        totalDialogueRatio = Number(avg((x) => x.dialogueRatio).toFixed(2));
    }

    const candidateParagraphs: Array<{
        anchor: string;
        mode: string;
        text: string;
        score: number;
        cv: number;
    }> = [];
    scenesList.forEach((sc) => {
        const scTel = telemetryMap[sc.sceneId];
        sc.normalized.paragraphs.forEach((p) => {
            if (p.wordCount < 35 || p.wordCount > 240) return;
            const hasHardOrCloser = (scTel?.hardSlopViolations || [])
                .concat(scTel?.closerViolations || [])
                .some((v) => v.anchor.startsWith(p.id));
            const hasSlop =
                hasHardOrCloser ||
                (scTel?.slopViolations || []).some((v) => v.anchor.startsWith(p.id));
            const hasFilter = (scTel?.filterWordMatches || []).some((f) =>
                f.anchor.startsWith(p.id)
            );
            if (hasSlop || hasFilter) return;
            const sLens = p.sentences.map((s) => s.wordCount);
            const pMean = sLens.reduce((a, b) => a + b, 0) / Math.max(1, sLens.length);
            const pStd = Math.sqrt(
                sLens.reduce((acc, l) => acc + Math.pow(l - pMean, 2), 0) / Math.max(1, sLens.length)
            );
            const pCv = pMean > 0 ? pStd / pMean : 0.3;
            const score =
                pCv * 40 +
                Math.min(30, p.sentences.length * 5) +
                (p.mode === 'DIALOGUE' ? 12 : 10);
            candidateParagraphs.push({
                anchor: p.id,
                mode: p.mode === 'DIALOGUE' ? 'SUBTEXTUAL_DIALOGUE' : 'ATMOSPHERIC_NARRATION',
                text: p.text,
                score,
                cv: Number(pCv.toFixed(2))
            });
        });
    });

    candidateParagraphs.sort((a, b) => b.score - a.score);
    let exemplars = candidateParagraphs.slice(0, 4).map((c, idx) => ({
        id: `ex_${idx + 1}`,
        source_anchor: c.anchor,
        mode: c.mode,
        verbatimText: c.text,
        stylisticNotes: `High rhythmic variation (CV=${c.cv}), zero filter words, concrete perceptual grounding.`
    }));

    const freqMap: Record<string, number> = {};
    scenesList.forEach((sc) => {
        const words = sc.proseText.toLowerCase().match(/\b[a-z]{6,}\b/g) || [];
        words.forEach((w) => {
            freqMap[w] = (freqMap[w] || 0) + 1;
        });
    });
    const signatureLexicon = Object.entries(freqMap)
        .filter((entry) => entry[1] >= 2 && entry[1] <= 18)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 16)
        .map(([lemma, count]) => ({ lemma, register: 'manuscript_domain', count }));

    if (typeof callAIFn === 'function' && candidateParagraphs.length >= 2) {
        try {
            const topPoolXml = candidateParagraphs
                .slice(0, 8)
                .map(
                    (c) =>
                        `<Candidate anchor="${c.anchor}" mode="${c.mode}" cv="${c.cv}"><![CDATA[${c.text}]]></Candidate>`
                )
                .join('\n');
            const prompt = `<ManuscriptStylometricSummary mean_sentence_words="${totalMeanWords}" cv="${totalCv}" hypotaxis="${totalHypotaxis}" psychic_distance="${totalPd}" />\n<CandidateParagraphPool>\n${topPoolXml}\n</CandidateParagraphPool>\nSelect the 3-4 strongest <ExemplarParagraph> items and 12 <SignatureLexeme> items.`;
            const rawResp = await callAIFn(
                prompt,
                PROMPTS.voiceDnaExtractorAgent,
                false,
                'Editorial Harness: Voice DNA Extractor',
                'review'
            );
            const exBlocks = extractTagList(rawResp, 'ExemplarParagraph') || [];
            if (exBlocks.length > 0) {
                exemplars = exBlocks.map((blk, i) => {
                    const idMatch = blk.match(/id="([^"]+)"/i);
                    const anchorMatch = blk.match(/source_anchor="([^"]+)"/i);
                    const modeMatch = blk.match(/mode="([^"]+)"/i);
                    const vText =
                        extractTag(blk, 'VerbatimText') || candidateParagraphs[i]?.text || '';
                    const sNotes =
                        extractTag(blk, 'StylisticNotes') || 'Curated authorial voice exemplar.';
                    return {
                        id: idMatch ? idMatch[1] : `ex_${i + 1}`,
                        source_anchor: anchorMatch
                            ? anchorMatch[1]
                            : candidateParagraphs[i]?.anchor || 'sc_0_0:p1',
                        mode: modeMatch ? modeMatch[1] : 'NARRATIVE',
                        verbatimText: vText.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim(),
                        stylisticNotes: sNotes.trim()
                    };
                });
            }
        } catch (e) {
            console.warn(
                '[VoiceDNAExtractor] Falling back to deterministic exemplar selection:',
                e
            );
        }
    }

    const combinedSlop: HarnessLexiconRule[] = [
        ...HARNESS_FORBIDDEN_SLOP_LEXICON,
        ...(customBannedPhrases || []).slice(0, 25).map((p) => ({
            phrase: p,
            category: 'STORY_BANNED_LEXICON',
            regex: `\\b${escapeRegExp(p)}\\b`
        }))
    ];

    const xml = `<AuthorVoiceDNA version="1.0" extracted_from_scenes="${scenesList.length}">
  <SyntacticCadenceProfile>
    <SentenceLengthDistribution mean_words="${totalMeanWords}" std_dev_words="${totalStdWords}" coeff_of_variation="${totalCv}" p10_words="5" p50_words="${Math.round(totalMeanWords * 0.9)}" p90_words="${Math.round(totalMeanWords + totalStdWords * 1.3)}" max_run_short_sentences="4" max_run_long_sentences="2" />
    <ClauseTopology hypotaxis_to_parataxis_ratio="${totalHypotaxis}" avg_subordinate_clauses_per_sentence="${(totalHypotaxis * 1.4).toFixed(2)}" participial_opening_max_rate="0.08" left_branching_sentence_ratio="${totalLeftBranch}" passive_voice_baseline_rate="${totalPassive}" />
    <PunctuationSignature em_dash_per_1k="6.5" semicolon_per_1k="2.1" fragment_sentence_ratio="0.09" />
  </SyntacticCadenceProfile>
  <PerceptualAndPsychicProfile>
    <BaselinePsychicDistance value="${totalPd}" />
    <FilterVerbCeiling per_1k_words="${Math.max(3.5, totalFilterRate)}" />
    <FreeIndirectDiscourseDensity per_1k_words="11.5" />
    <DialogueTagDistribution action_beat_anchor_ratio="0.52" bare_said_asked_ratio="0.38" zero_tag_turn_ratio="0.10" adverbial_tag_ceiling="0.01" />
  </PerceptualAndPsychicProfile>
  <LexicalAndSensoryProfile>
    <MovingAverageTypeTokenRatio window_500="0.74" />
    <SignatureLexicon>
${signatureLexicon.map((s) => `      <SignatureLexeme lemma="${escapeHarnessXml(s.lemma)}" register="${escapeHarnessXml(s.register)}" />`).join('\n')}
    </SignatureLexicon>
  </LexicalAndSensoryProfile>
  <GoldStandardExemplars>
${exemplars.map((ex) => `    <ExemplarParagraph id="${escapeHarnessXml(ex.id)}" source_anchor="${escapeHarnessXml(ex.source_anchor)}" mode="${escapeHarnessXml(ex.mode)}">\n      <VerbatimText><![CDATA[${ex.verbatimText}]]></VerbatimText>\n      <StylisticNotes>${escapeHarnessXml(ex.stylisticNotes)}</StylisticNotes>\n    </ExemplarParagraph>`).join('\n')}
  </GoldStandardExemplars>
  <ForbiddenSlopLexicon>
${combinedSlop.map((sl) => `    <SlopPattern phrase="${escapeHarnessXml(sl.phrase)}" category="${escapeHarnessXml(sl.category)}" regex="${escapeHarnessXml(sl.regex)}" />`).join('\n')}
  </ForbiddenSlopLexicon>
</AuthorVoiceDNA>`;

    return {
        extractedFromScenes: scenesList.length,
        syntacticCadence: {
            meanWords: totalMeanWords,
            stdDevWords: totalStdWords,
            coeffOfVariation: totalCv,
            hypotaxisRatio: totalHypotaxis,
            leftBranchingRatio: totalLeftBranch,
            passiveRate: totalPassive
        },
        perceptualProfile: {
            baselinePsychicDistance: totalPd,
            filterVerbRate: totalFilterRate,
            dialogueRatio: totalDialogueRatio
        },
        signatureLexicon,
        exemplars,
        forbiddenSlopLexicon: combinedSlop,
        xml
    };
}
