/**
 * @module domain/slop/slopDensityChecks
 * Echo-chamber, repeated-phrase, dialogue-shape, punctuation-collapse, and question-free-dialogue density checks.
 */

import type { SlopDensityRule, SlopHit, SlopHitSeverity } from '@/types';
import { STOP_WORDS_SLOP } from './slopDefaultConfig';
import type { EffectiveSlopData, StoryGrandfatherSet } from './config';
import { detectDialogueEchoes, detectDialoguePingPong } from './dialogueShape';
import { detectRepeatedPhrases } from './phrases';
import { isAtSentenceStart } from './slopTextSpans';

export interface SlopDensityCheckContext {
    rawText: string;
    effData: EffectiveSlopData;
    isAudioDrama: boolean;
    grandfather: StoryGrandfatherSet;
    makeHit: (
        severity: SlopHitSeverity,
        catId: string,
        catTitle: string,
        matchStr: string,
        start: number,
        end: number,
        note: string | undefined,
        isTrailingCloser: boolean
    ) => SlopHit;
    densityHits: SlopHit[];
}

export function runSlopDensityChecks(ctx: SlopDensityCheckContext): void {
    const { rawText, effData, isAudioDrama, grandfather, makeHit, densityHits } = ctx;

        const densMap: Record<string, SlopDensityRule> = {};
        effData.density.forEach((d) => { densMap[d.id] = d; });
        const wordTokens: Array<{ lower: string; start: number; end: number }> = [];
        const wtRx = /[A-Za-z']+/g;
        let wtm: RegExpExecArray | null;
        while ((wtm = wtRx.exec(rawText)) !== null) {
            wordTokens.push({ lower: wtm[0].toLowerCase(), start: wtm.index, end: wtm.index + wtm[0].length });
        }

        const echoRule = densMap.echo_chamber;
        if (echoRule && echoRule.severity !== 'off' && wordTokens.length > 0) {
            const echoWin = echoRule.window || 200;
            const echoNeed = echoRule.count || 3;
            const positions: Record<string, number[]> = {};
            for (let wi = 0; wi < wordTokens.length; wi++) {
                const wt = wordTokens[wi];
                if (STOP_WORDS_SLOP.has(wt.lower) || wt.lower.length < 4) continue;
                const rawChar = rawText[wt.start];
                if (rawChar && rawChar === rawChar.toUpperCase() && rawChar !== rawChar.toLowerCase() && !isAtSentenceStart(rawText, wt.start)) continue;
                if (grandfather.has(wt.lower)) continue;
                if (!positions[wt.lower]) positions[wt.lower] = [];
                positions[wt.lower].push(wi);
            }
            const echoSeen = new Set<string>();
            Object.keys(positions).forEach((wKey) => {
                const idxArr = positions[wKey];
                for (let j = 0; j <= idxArr.length - echoNeed; j++) {
                    if (idxArr[j + echoNeed - 1] - idxArr[j] < echoWin) {
                        const bucket = `${wKey}::${Math.floor(idxArr[j] / echoWin)}`;
                        if (!echoSeen.has(bucket)) {
                            echoSeen.add(bucket);
                            const eStart = wordTokens[idxArr[j]].start;
                            const eEnd = wordTokens[idxArr[j + echoNeed - 1]].end;
                            densityHits.push(makeHit(echoRule.severity, 'echo_chamber', echoRule.title, wKey, eStart, eEnd, '', false));
                        }
                        break;
                    }
                }
            });
        }

        const phraseRule = densMap.repeated_phrase;
        if (phraseRule && phraseRule.severity !== 'off' && wordTokens.length > 0) {
            const repeats = detectRepeatedPhrases([{ id: 'scene', text: rawText }], {
                minimum: phraseRule.count || 3,
                ignoreWords: grandfather.tokenLower
            });
            for (const repeat of repeats.slice(0, 8)) {
                const first = repeat.spans[0];
                densityHits.push(
                    makeHit(phraseRule.severity, 'repeated_phrase', phraseRule.title, repeat.phrase, first.start, first.end, `used ${repeat.count} times`, false)
                );
            }
        }

        // Paragraph-shape habits. Audio drama is all turns and echoes on purpose, so prose only.
        if (!isAudioDrama) {
            const pingRule = densMap.dialogue_ping_pong;
            if (pingRule && pingRule.severity !== 'off') {
                const runs = detectDialoguePingPong(rawText, { minTurns: pingRule.count, maxWords: pingRule.window });
                for (const run of runs.slice(0, 4)) {
                    densityHits.push(
                        makeHit(pingRule.severity, 'dialogue_ping_pong', pingRule.title, `${run.turns} short spoken lines in a row`, run.start, run.end, `${run.bareTurns} with no tag or beat`, false)
                    );
                }
            }
            const echoDialogueRule = densMap.dialogue_echo;
            if (echoDialogueRule && echoDialogueRule.severity !== 'off') {
                const echoes = detectDialogueEchoes(rawText, { ignoreWords: grandfather.tokenLower });
                if (echoes.length >= (echoDialogueRule.count || 3)) {
                    for (const echo of echoes.slice(0, 8)) {
                        densityHits.push(
                            makeHit(echoDialogueRule.severity, 'dialogue_echo', echoDialogueRule.title, echo.phrase, echo.start, echo.end, 'repeats the line before', false)
                        );
                    }
                }
            }
        }

        const puncRule = densMap.punctuation_collapse;
        if (puncRule && puncRule.severity !== 'off' && wordTokens.length > 0) {
            const pWin = puncRule.window || 500;
            const step = Math.max(50, Math.floor(pWin / 2));
            for (let pi = 0; pi <= wordTokens.length - pWin; pi += step) {
                const chunk = wordTokens.slice(pi, pi + pWin);
                if (chunk.length < pWin) break;
                const span = rawText.slice(chunk[0].start, chunk[chunk.length - 1].end);
                if (!/[;:?]|\.\.\.|…/.test(span)) {
                    densityHits.push(makeHit(puncRule.severity, 'punctuation_collapse', puncRule.title, `${pWin} words`, chunk[0].start, chunk[chunk.length - 1].end, '', false));
                    break;
                }
            }
        }

        const qRule = densMap.question_free_dialogue;
        if (qRule && qRule.severity !== 'off' && rawText.trim().length > 80) {
            const dialogueChunks = isAudioDrama
                ? (rawText.match(/^[A-Z][A-Za-z0-9\s.'-]{1,30}:\s+.+$/gm) || []).filter((l) => !/^Narrator:/i.test(l))
                : (rawText.match(/["“][^"”\n]{2,}["”]/g) || []);
            if (dialogueChunks.length >= 3 && rawText.indexOf('?') === -1) {
                densityHits.push(makeHit(qRule.severity, 'question_free_dialogue', qRule.title, `${dialogueChunks.length} dialogue turns, 0 "?"`, 0, Math.min(rawText.length, 60), '', false));
            }
        }
}
