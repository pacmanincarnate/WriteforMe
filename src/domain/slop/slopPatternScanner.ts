/**
 * @module domain/slop/slopPatternScanner
 * Full AI-slop text audit scanner, cluster/surgical-gate evaluator, and prompt formatter.
 */

import type {
    SlopAuditReport,
    SlopConfig,
    SlopHit,
    SlopHitSeverity,
    Story
} from '@/types';
import {
    AMBIGUOUS_SENTENCE_START_NAMES,
    ASSISTANT_NARRATION_ONLY_ITEMS,
    DEFAULT_SLOP_CONFIG,
    NO_DERIVATIVE_NAME_CATS,
    PERSON_NAME_CATS,
    PREFIX_DERIVATIVE_NAME_CATS
} from './slopDefaultConfig';
import { buildEffectiveSlopData, buildStoryGrandfatherSet } from './config';
import {
    buildNarrationOnlyText,
    extractSentenceAt,
    extractTrailingSentenceSpan,
    findBoundaryMatches,
    isAtSentenceStart,
    isPlaceOrThing,
    lineOfPos,
    snippetAt
} from './slopTextSpans';
import { runSlopPatternScans } from './slopPatternRules';
import { runSlopDensityChecks } from './slopDensityChecks';

export interface ScanTextForSlopOptions {
    slopConfig?: SlopConfig | null;
    customBannedPhrases?: string[] | null;
    isAudioDrama?: boolean;
    hardOnly?: boolean;
    story?: Partial<Story> | null;
    scene?: Record<string, unknown> | null;
    grandfatherCast?: boolean;
}

export function scanTextForSlop(text: string, options?: ScanTextForSlopOptions): SlopAuditReport {
    const opts = options || {};
    const rawText = String(text || '');
    const slopConfig = opts.slopConfig || DEFAULT_SLOP_CONFIG;
    const effData = buildEffectiveSlopData(slopConfig, opts.customBannedPhrases);
    const isAudioDrama = Boolean(opts.isAudioDrama);
    const hardOnly = Boolean(opts.hardOnly);
    const grandfather = buildStoryGrandfatherSet(opts.story, {
        includeCast: opts.grandfatherCast !== false,
        scene: opts.scene
    });

    const wordsAll = rawText.match(/[A-Za-z'’]+/g) || [];
    const wordCount = wordsAll.length;
    const narrationOnlyText = buildNarrationOnlyText(rawText, isAudioDrama);
    const trailingSpan = extractTrailingSentenceSpan(rawText, 2);

    const hardHits: SlopHit[] = [];
    const closerHits: SlopHit[] = [];
    const flagHits: SlopHit[] = [];
    const patternHits: SlopHit[] = [];
    const densityHits: SlopHit[] = [];
    let hitSeq = 0;

    function makeHit(
        severity: SlopHitSeverity,
        catId: string,
        catTitle: string,
        matchStr: string,
        start: number,
        end: number,
        note: string | undefined,
        isTrailingCloser: boolean
    ): SlopHit {
        hitSeq++;
        return {
            id: `slop_${hitSeq}_${catId}`,
            severity,
            categoryId: catId,
            categoryTitle: catTitle,
            match: matchStr,
            line: lineOfPos(rawText, start),
            start,
            end,
            sentence: extractSentenceAt(rawText, start),
            context: snippetAt(rawText, start, end, 48),
            note: note || '',
            isTrailingCloser: Boolean(isTrailingCloser),
            isClustered: false
        };
    }

    // 1. Category scans
    for (let ci = 0; ci < effData.categories.length; ci++) {
        const cat = effData.categories[ci];
        if (!cat || cat.severity === 'off') continue;
        if (hardOnly && cat.severity !== 'hard') continue;
        const allowDeriv = PREFIX_DERIVATIVE_NAME_CATS.has(cat.id) && !NO_DERIVATIVE_NAME_CATS.has(cat.id);

        for (let ii = 0; ii < (cat.items || []).length; ii++) {
            const item = cat.items[ii];
            if (!item) continue;
            const itemLow = item.toLowerCase();
            const useNarrationOnly = ((cat.id === 'assistant_voice' || cat.id === 'wiki_chatbot') && ASSISTANT_NARRATION_ONLY_ITEMS.has(itemLow));
            const scanTarget = useNarrationOnly ? narrationOnlyText : rawText;

            const found = findBoundaryMatches(scanTarget, item, cat.match, allowDeriv);
            for (let fi = 0; fi < found.length; fi++) {
                const f = found[fi];
                if (grandfather.has(f.match) || grandfather.has(item)) continue;
                if (cat.id === 'names_word' && isAtSentenceStart(rawText, f.start)) continue;
                if (cat.match === 'name' && AMBIGUOUS_SENTENCE_START_NAMES.has(item) && isAtSentenceStart(rawText, f.start)) continue;
                if (NO_DERIVATIVE_NAME_CATS.has(cat.id) && f.match.length > item.length) continue;
                if (PERSON_NAME_CATS.has(cat.id) && AMBIGUOUS_SENTENCE_START_NAMES.has(item) && isPlaceOrThing(rawText, f.start, f.end)) continue;

                const inTrailing = f.start >= trailingSpan.start && f.start < trailingSpan.end;
                const isCloser = (cat.id === 'scene_closers' && inTrailing);
                const hit = makeHit(
                    isCloser ? 'high_closer' : (cat.severity || 'flag'),
                    cat.id,
                    cat.title,
                    f.match,
                    f.start,
                    f.end,
                    cat.note,
                    isCloser
                );
                if (isCloser) closerHits.push(hit);
                else if (cat.severity === 'hard') hardHits.push(hit);
                else flagHits.push(hit);
            }
        }
    }

    // 2. Trailing 2-sentence moralizing/summary closer check (2E)
    const sceneClosersCat = effData.categories.find((c) => c.id === 'scene_closers');
    if (!hardOnly && (!sceneClosersCat || sceneClosersCat.severity !== 'off') && trailingSpan.text) {
        const moralCloserRx = /\b(?:for the first time in|she knew then|he knew then|they knew then|it was only the beginning|whatever came next|the start of something|changed forever|would never be the same|all that mattered now|and somehow,?\s+that|ready for whatever)\b/gi;
        let mc: RegExpExecArray | null;
        while ((mc = moralCloserRx.exec(trailingSpan.text)) !== null) {
            const absStart = trailingSpan.start + mc.index;
            const absEnd = absStart + mc[0].length;
            if (grandfather.has(mc[0])) continue;
            if (closerHits.some((ch) => Math.abs(ch.start - absStart) < 8)) continue;
            closerHits.push(makeHit(
                'high_closer',
                'scene_closers',
                'Stock scene endings',
                mc[0],
                absStart,
                absEnd,
                'Moralizing/summary closer inside final 2 sentences.',
                true
            ));
        }
    }

    const { emDashCount, emDashPer1k } = runSlopPatternScans({
        rawText,
        slopConfig,
        effData,
        isAudioDrama,
        hardOnly,
        grandfather,
        wordCount,
        trailingSpan,
        makeHit,
        hardHits,
        closerHits,
        patternHits
    });

    if (!hardOnly) {
        runSlopDensityChecks({
            rawText,
            effData,
            isAudioDrama,
            grandfather,
            makeHit,
            densityHits
        });
    }

    // 5. Clustering & Gate logic
    const phraseCounts: Record<string, number> = {};
    const categoryCounts: Record<string, number> = {};
    const paraFlagCounts: Record<number, number> = {};
    for (let hi = 0; hi < flagHits.length; hi++) {
        const fh = flagHits[hi];
        const beforeText = rawText.slice(0, fh.start || 0);
        const paraMatches = beforeText.match(/\n\s*\n/g);
        const pIdx = paraMatches ? paraMatches.length : 0;
        fh._paraIdx = pIdx;
        const pKey = `${fh.categoryId}::${fh.match.toLowerCase()}`;
        phraseCounts[pKey] = (phraseCounts[pKey] || 0) + 1;
        categoryCounts[fh.categoryId] = (categoryCounts[fh.categoryId] || 0) + 1;
        paraFlagCounts[pIdx] = (paraFlagCounts[pIdx] || 0) + 1;
    }
    const clusteredFlagHits: SlopHit[] = [];
    for (let hj = 0; hj < flagHits.length; hj++) {
        const fhj = flagHits[hj];
        const pKey2 = `${fhj.categoryId}::${fhj.match.toLowerCase()}`;
        if (phraseCounts[pKey2] >= 2 || categoryCounts[fhj.categoryId] >= 3 || paraFlagCounts[fhj._paraIdx || 0] >= 2) {
            fhj.isClustered = true;
            clusteredFlagHits.push(fhj);
        }
        delete fhj._paraIdx;
    }

    const notXCount = patternHits.filter((p) => p.categoryId === 'not_x_but_y').length;
    const triadCount = patternHits.filter((p) => p.categoryId === 'triad').length;
    const emClusterCount = patternHits.filter((p) => p.categoryId === 'em_dash' && p.isClustered).length;

    const reasons: string[] = [];
    if (hardHits.length > 0) reasons.push(`${hardHits.length} hard defect(s)`);
    if (closerHits.length > 0) reasons.push(`${closerHits.length} scene-closing tell(s) in final 2 sentences`);
    if (clusteredFlagHits.length > 0) reasons.push(`${clusteredFlagHits.length} clustered flag hit(s)`);
    if (notXCount >= 3) reasons.push(`${notXCount} "Not X, but Y" constructions`);
    if (triadCount >= 2) reasons.push(`${triadCount} triad rhythms`);

    const shouldTriggerSurgicalGate = (
        hardHits.length >= 1 ||
        closerHits.length >= 1 ||
        clusteredFlagHits.length >= 1 ||
        notXCount >= 3 ||
        triadCount >= 2
    );
    const hasActionableItems = shouldTriggerSurgicalGate || patternHits.length > 0 || densityHits.length > 0;

    const allHits = hardHits.concat(
        closerHits,
        flagHits,
        patternHits.filter((p) => p.severity !== 'hard' && !p.isTrailingCloser),
        densityHits
    );
    const rank: Record<string, number> = { hard: 0, high_closer: 1, flag: 2 };
    allHits.sort((a, b) => {
        const ra = rank[a.severity] !== undefined ? rank[a.severity] : 3;
        const rb = rank[b.severity] !== undefined ? rank[b.severity] : 3;
        if (ra !== rb) return ra - rb;
        return a.start - b.start;
    });

    return {
        hardHits,
        closerHits,
        flagHits,
        clusteredFlagHits,
        patternHits,
        densityHits,
        allHits,
        phraseCounts,
        categoryCounts,
        summary: {
            wordCount,
            hardCount: hardHits.length,
            closerCount: closerHits.length,
            flagCount: flagHits.length,
            clusteredFlagCount: clusteredFlagHits.length,
            patternCount: patternHits.length,
            densityCount: densityHits.length,
            emDashCount,
            emDashPer1k,
            emClusterCount,
            shouldTriggerSurgicalGate,
            hasActionableItems,
            reasons
        }
    };
}

export function formatSlopAuditForPrompt(
    auditReport?: Partial<SlopAuditReport> | null,
    options?: { maxItems?: number; includeSentences?: boolean }
): string {
    if (!auditReport) return '';
    const opts = options || {};
    const maxItems = opts.maxItems || 15;
    const includeSentences = opts.includeSentences !== false;
    const lines: string[] = [];
    const seen = new Set<string>();

    function pushLine(tag: string, hit: SlopHit) {
        if (lines.length >= maxItems) return;
        // Curly quotes are straightened deterministically in code and must never crowd out
        // real prose findings or trigger LLM search/replace rewrites.
        if (hit.categoryId === 'smart_quotes') return;
        const key = `${tag}::${hit.categoryId}::${hit.match.toLowerCase()}::${hit.line}`;
        if (seen.has(key)) return;
        seen.add(key);
        const sentPart = (includeSentences && hit.sentence) ? ` | Sentence: "${hit.sentence.slice(0, 220)}"` : '';
        const notePart = hit.note ? ` (${hit.note})` : '';
        lines.push(`- [${tag} | ${hit.categoryTitle}] "${hit.match}"${notePart}${sentPart}`);
    }

    (auditReport.hardHits || []).forEach((h) => { pushLine('HARD DEFECT - MUST REPLACE', h); });
    (auditReport.closerHits || []).forEach((h) => { pushLine('SCENE CLOSER - FINAL 2 SENTENCES', h); });
    (auditReport.clusteredFlagHits || []).forEach((h) => { pushLine('FLAG CLUSTER - REWORK REPETITION', h); });
    (auditReport.patternHits || []).forEach((h) => {
        if (h.severity !== 'hard' && !h.isTrailingCloser) pushLine('RHETORICAL/STYLE PATTERN', h);
    });
    (auditReport.densityHits || []).forEach((h) => { pushLine('DENSITY WARNING', h); });
    return lines.join('\n');
}
