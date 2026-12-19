/**
 * @module domain/slop/slopPatternRules
 * Rhetorical and formatting pattern scanners (em-dash, Not-X-but-Y, triad rhythm, place suffix, smart quotes, custom regex patterns).
 */

import type { SlopConfig, SlopHit, SlopHitSeverity, SlopPattern } from '@/types';
import { PLACE_SUFFIX_EXCLUSIONS } from './slopDefaultConfig';
import type { EffectiveSlopData, StoryGrandfatherSet } from './config';
import { getEmDashMatches, isAtSentenceStart } from './slopTextSpans';

export interface SlopPatternScanContext {
    rawText: string;
    slopConfig: SlopConfig;
    effData: EffectiveSlopData;
    isAudioDrama: boolean;
    hardOnly: boolean;
    grandfather: StoryGrandfatherSet;
    wordCount: number;
    trailingSpan: { start: number; end: number; text: string };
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
    hardHits: SlopHit[];
    closerHits: SlopHit[];
    patternHits: SlopHit[];
}

export function runSlopPatternScans(ctx: SlopPatternScanContext): { emDashCount: number; emDashPer1k: number } {
    const { rawText, slopConfig, effData, isAudioDrama, hardOnly, grandfather, wordCount, trailingSpan, makeHit, hardHits, closerHits, patternHits } = ctx;

    const patMap: Record<string, SlopPattern> = {};
    effData.patterns.forEach((p) => { patMap[p.id] = p; });

    // 3a. Em dash
    const emPat = patMap.em_dash;
    const emMatches = getEmDashMatches(rawText, isAudioDrama);
    const emDashCount = emMatches.length;
    const emDashPer1k = wordCount > 0 ? Number(((emDashCount / wordCount) * 1000).toFixed(2)) : 0;
    if (emPat && emPat.severity !== 'off') {
        const emMode = slopConfig.emDashMode || 'density';
        if (emMode === 'strict' && (!hardOnly || emPat.severity === 'hard')) {
            for (let ei = 0; ei < emMatches.length; ei++) {
                const em = emMatches[ei];
                const emHardHit = makeHit('hard', 'em_dash', emPat.title, em.match, em.start, em.end, emPat.note, false);
                hardHits.push(emHardHit);
                patternHits.push(emHardHit);
            }
        } else if (emMode === 'density' && !hardOnly) {
            const maxPer1k = Number.isFinite(Number(slopConfig.emDashMaxPer1k)) ? Number(slopConfig.emDashMaxPer1k) : 3;
            if (wordCount >= 100 && emDashCount >= 4 && emDashPer1k > maxPer1k) {
                const firstEm = emMatches[0];
                const densEmHit = makeHit(
                    'flag',
                    'em_dash',
                    `${emPat.title} (${emDashPer1k}/1k words > ${maxPer1k})`,
                    `${emDashCount} em dashes`,
                    firstEm.start,
                    firstEm.end,
                    `Exceeded em-dash density cap (${emDashPer1k} per 1k words).`,
                    false
                );
                densEmHit.isClustered = true;
                patternHits.push(densEmHit);
            }
        }
    }

    // 3b. Not X, but Y
    const nxbPat = patMap.not_x_but_y;
    if (nxbPat && nxbPat.severity !== 'off' && (!hardOnly || nxbPat.severity === 'hard')) {
        const nxbRx1 = /\b(?:it\s+wasn['’]t|this\s+wasn['’]t|that\s+wasn['’]t|wasn['’]t\s+just|isn['’]t\s+just|weren['’]t\s+just|not\s+just|not\s+merely|not\s+out\s+of)\b[^.!?;]{1,65}?(?:,|—|--)\s*(?:but|it\s+was|it['’]s|it\s+is|they\s+were)\b/gi;
        const nxbRx2 = /\b(?:it|this|that)\s+(?:wasn['’]t|isn['’]t)\s+[^.!?\n]{2,45}\.\s+(?:it|this|that)\s+(?:was|is)\s+[^.!?\n]{2,45}[.!]/gi;
        const nxbRanges: number[] = [];
        [nxbRx1, nxbRx2].forEach((rx) => {
            let nm: RegExpExecArray | null;
            while ((nm = rx.exec(rawText)) !== null) {
                if (grandfather.has(nm[0])) continue;
                if (nxbRanges.some((r) => Math.abs(r - nm!.index) < 10)) continue;
                nxbRanges.push(nm.index);
                const inEnd = nm.index >= trailingSpan.start && nm.index < trailingSpan.end;
                const nh = makeHit(inEnd ? 'high_closer' : nxbPat.severity, 'not_x_but_y', nxbPat.title, nm[0], nm.index, nm.index + nm[0].length, '', inEnd);
                if (inEnd) closerHits.push(nh);
                if (nxbPat.severity === 'hard') hardHits.push(nh);
                else patternHits.push(nh);
            }
        });
    }

    // 3c. Triad rhythm
    const triPat = patMap.triad;
    if (triPat && triPat.severity !== 'off' && (!hardOnly || triPat.severity === 'hard')) {
        const triRx = /\b(\w+\s+\w+)\s+[^,.]{1,30},\s+\1\s+[^,.]{1,30},\s+(?:and\s+)?\1\b/gi;
        let tm: RegExpExecArray | null;
        const triOffsets: number[] = [];
        while ((tm = triRx.exec(rawText)) !== null) {
            if (grandfather.has(tm[0])) continue;
            triOffsets.push(tm.index);
            const triEnd = tm.index >= trailingSpan.start && tm.index < trailingSpan.end;
            const th = makeHit(triEnd ? 'high_closer' : triPat.severity, 'triad', triPat.title, tm[0], tm.index, tm.index + tm[0].length, '', triEnd);
            if (triEnd) closerHits.push(th);
            if (triPat.severity === 'hard') hardHits.push(th);
            else patternHits.push(th);
        }
        const sRx = /[^.!?\n]+[.!?]+/g;
        const sList: Array<{ stem: string; start: number; end: number; text: string } | null> = [];
        let sm: RegExpExecArray | null;
        while ((sm = sRx.exec(rawText)) !== null) {
            const st = sm[0].trim();
            const two = st.match(/^([A-Za-z]+['’]?[A-Za-z]*\s+[A-Za-z]+['’]?[A-Za-z]*)\b/);
            if (two) sList.push({ stem: two[1].toLowerCase(), start: sm.index, end: sm.index + sm[0].length, text: st });
            else sList.push(null);
        }
        for (let si = 0; si <= sList.length - 3; si++) {
            const a = sList[si];
            const b = sList[si + 1];
            const c = sList[si + 2];
            if (a && b && c && a.stem === b.stem && b.stem === c.stem) {
                if (triOffsets.some((o) => o >= a.start && o <= c.end)) continue;
                const triEnd2 = c.start >= trailingSpan.start && c.start < trailingSpan.end;
                const th2 = makeHit(triEnd2 ? 'high_closer' : triPat.severity, 'triad', triPat.title, `${a.stem} ... (×3 sentences)`, a.start, c.end, '', triEnd2);
                if (triEnd2) closerHits.push(th2);
                if (triPat.severity === 'hard') hardHits.push(th2);
                else patternHits.push(th2);
                si += 2;
            }
        }
    }

    // 3d. Invented place suffix
    const psPat = patMap.place_suffix;
    if (psPat && psPat.severity !== 'off' && (!hardOnly || psPat.severity === 'hard')) {
        const psRx = /\b[A-Z][a-z]+(?:brook|haven|wood|vale|crest|fall|fell|shire|moor|hold|spire)\b/g;
        let pm: RegExpExecArray | null;
        while ((pm = psRx.exec(rawText)) !== null) {
            const wLow = pm[0].toLowerCase();
            if (PLACE_SUFFIX_EXCLUSIONS.has(wLow)) continue;
            if (grandfather.has(pm[0])) continue;
            if (isAtSentenceStart(rawText, pm.index)) continue;
            const psh = makeHit(psPat.severity, 'place_suffix', psPat.title, pm[0], pm.index, pm.index + pm[0].length, '', false);
            if (psPat.severity === 'hard') hardHits.push(psh);
            else patternHits.push(psh);
        }
    }

    // 3e. Synth- or Quantum- names
    const sqPat = patMap.synth_quantum;
    if (sqPat && sqPat.severity !== 'off' && (!hardOnly || sqPat.severity === 'hard')) {
        const sqRx = /\b(?:Synth|Quantum)[A-Za-z]*\b/g;
        let sqm: RegExpExecArray | null;
        while ((sqm = sqRx.exec(rawText)) !== null) {
            if (grandfather.has(sqm[0])) continue;
            const sqh = makeHit(sqPat.severity, 'synth_quantum', sqPat.title, sqm[0], sqm.index, sqm.index + sqm[0].length, '', false);
            if (sqPat.severity === 'hard') hardHits.push(sqh);
            else patternHits.push(sqh);
        }
    }

    // 3f. Smart quotes
    const smartPat = patMap.smart_quotes;
    if (smartPat && smartPat.severity !== 'off' && (!hardOnly || smartPat.severity === 'hard')) {
        const smqRx = /[“”‘’]/g;
        let smqm: RegExpExecArray | null;
        while ((smqm = smqRx.exec(rawText)) !== null) {
            const smqh = makeHit(smartPat.severity, 'smart_quotes', smartPat.title, smqm[0], smqm.index, smqm.index + 1, smartPat.note, false);
            if (smartPat.severity === 'hard') hardHits.push(smqh);
            else patternHits.push(smqh);
        }
    }

    // 3g. Patterns that carry their own regex (the Wikipedia signs, or an imported pack's).
    for (const pat of effData.patterns) {
        if (!pat.regex || pat.severity === 'off' || (hardOnly && pat.severity !== 'hard')) continue;
        let rx: RegExp;
        try {
            const flags = `g${String(pat.flags || '').replace(/[^imsu]/g, '')}`;
            rx = new RegExp(pat.regex, flags);
        } catch {
            continue;
        }
        let found: RegExpExecArray | null;
        let guard = 0;
        while ((found = rx.exec(rawText)) !== null && guard++ < 200) {
            if (found[0].length === 0) {
                rx.lastIndex++;
                continue;
            }
            const start = found.index + (found[0].length - found[0].trimStart().length);
            const hit = makeHit(pat.severity, pat.id, pat.title, found[0].trim(), start, found.index + found[0].length, pat.note, false);
            if (pat.severity === 'hard') hardHits.push(hit);
            else patternHits.push(hit);
        }
    }

    return { emDashCount, emDashPer1k };
}
