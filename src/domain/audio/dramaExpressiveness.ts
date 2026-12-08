/**
 * @module domain/audio/dramaExpressiveness
 * Fast deterministic non-LLM analyzer measuring Drama-3 expressive richness across
 * character turns.
 */

import type {
    AudioDramaExpressivenessReport,
    FlatSingleWordCueSample,
    UntaggedTurnSample
} from './dramaScriptTypes';

const FLAT_DRAMA3_SINGLE_WORD_CUES = new Set([
    'sad',
    'sadly',
    'angry',
    'angrily',
    'mad',
    'happy',
    'happily',
    'nervous',
    'nervously',
    'worried',
    'scared',
    'afraid',
    'fearful',
    'tense',
    'tensely',
    'quiet',
    'quietly',
    'soft',
    'softly',
    'cold',
    'coldly',
    'warm',
    'warmly',
    'flat',
    'flatly',
    'calm',
    'calmly',
    'firm',
    'firmly',
    'sharp',
    'sharply',
    'tired',
    'wearily',
    'weary',
    'bitter',
    'bitterly',
    'defensive',
    'defensively',
    'hesitant',
    'hesitantly',
    'serious',
    'seriously',
    'urgent',
    'urgently',
    'dry',
    'dryly',
    'low',
    'harsh',
    'harshly',
    'gentle',
    'gently',
    'stern',
    'sternly',
    'anxious',
    'anxiously',
    'frustrated',
    'annoyed',
    'surprised',
    'shocked',
    'relieved',
    'excited',
    'confused',
    'suspicious',
    'guarded',
    'measured',
    'whispering',
    'shouting',
    'yelling',
    'murmuring',
    'muttering',
    'deadpan',
    'brightly'
]);

const DRAMA3_SOUND_PAUSE_CUE_RE =
    /^(?:(?:shaky|ragged|short|uneven|deep|sharp|soft|heavy)\s+)?breath(?:ing heavily)?$|^(?:(?:short|long|brief)\s+)?pauses?$|^beat$|^(?:(?:small|quiet|dry|bitter)\s+)?laughs?$|^chuckles?$|^giggles?$|^(?:(?:soft|heavy|deep|long|quiet)\s+)?sighs?$|^gasps?$|^inhales?$|^exhales?$|^coughs?$|^clears?\s+(?:his|her|their\s+)?throat$|^scoffs?$|^sobs?$|^choked sob$|^groans?$|^grunts?$|^sniffs?$|^gulps?$|^snorts?$|^whimpers?$/i;

/**
 * Fast deterministic non-LLM analyzer measuring Fish Audio Drama-3 expressive direction
 * richness across character turns: subtext/physics [cues] vs flat 1-word labels,
 * mid-line emotional pivots, the 7 paired XML prosody tags, and causal sounds/pauses.
 */
export function analyzeAudioDramaExpressiveness(rawScript: unknown): AudioDramaExpressivenessReport {
    const cleanText = String(rawScript || '')
        .replace(/<\/?prose_text>/gi, '')
        .replace(/\r\n/g, '\n');
    const lines = cleanText.split('\n');

    let totalTurns = 0;
    let narratorTurns = 0;
    let characterTurns = 0;
    let directedTurns = 0;
    let richCueTurns = 0;
    let actingCueCount = 0;
    let flatSingleWordCueCount = 0;
    let midLineShiftCount = 0;
    let soundPauseCount = 0;
    let xmlTagCount = 0;

    const xmlTagBreakdown: Record<string, number> = {
        whisper: 0,
        emphasis: 0,
        stress: 0,
        soft: 0,
        fast: 0,
        slow: 0,
        forceful: 0
    };
    const distinctXmlTags = new Set<string>();
    const flatSingleWordCues: FlatSingleWordCueSample[] = [];
    const substantiveUntagged: UntaggedTurnSample[] = [];
    const shortUntagged: UntaggedTurnSample[] = [];

    for (let li = 0; li < lines.length; li++) {
        const line = lines[li].trim();
        if (!line || /^={3,}|^---|^###|^\*\s*\*\s*\*$/i.test(line)) continue;
        const match = line.match(/^([A-Za-z0-9_'\s-]{1,40}?)\s*:\s+([\s\S]+)$/);
        if (!match) continue;
        const speaker = match[1].trim().replace(/^[*_[\]]+|[*_[\]]+$/g, '').trim();
        if (!speaker || /[.!?]$/.test(speaker) || speaker.includes(';')) continue;
        const body = match[2].trim();
        if (!body) continue;

        totalTurns++;
        if (speaker.toLowerCase() === 'narrator') {
            narratorTurns++;
            continue;
        }

        characterTurns++;
        let turnHasActingCue = false;
        let turnHasRichCue = false;
        let turnHasSoundOrPause = false;
        let turnHasXml = false;

        const bracketMatches = [...body.matchAll(/\[([^\]]+)\]/g)];
        for (const bm of bracketMatches) {
            const inner = bm[1].trim();
            if (!inner) continue;
            const innerLower = inner.toLowerCase();
            if (DRAMA3_SOUND_PAUSE_CUE_RE.test(innerLower)) {
                soundPauseCount++;
                turnHasSoundOrPause = true;
                continue;
            }

            actingCueCount++;
            turnHasActingCue = true;

            const bmIndex = bm.index ?? 0;
            const prefixSpoken = body
                .slice(0, bmIndex)
                .replace(/\[[^\]]+\]/g, ' ')
                .replace(/<\/?(?:whisper|emphasis|stress|soft|fast|slow|forceful)\b[^>]*>/gi, ' ')
                .match(/[A-Za-z0-9']+/g);
            if (prefixSpoken && prefixSpoken.length >= 1) {
                midLineShiftCount++;
            }

            const cueWords = inner.split(/\s+/).filter(Boolean);
            const isFlatSingle = cueWords.length === 1 && FLAT_DRAMA3_SINGLE_WORD_CUES.has(innerLower);
            if (isFlatSingle) {
                flatSingleWordCueCount++;
                if (flatSingleWordCues.length < 12) {
                    const spokenPreview = body
                        .replace(/\[[^\]]+\]/g, ' ')
                        .replace(/<\/?(?:whisper|emphasis|stress|soft|fast|slow|forceful)\b[^>]*>/gi, '')
                        .replace(/\s+/g, ' ')
                        .trim()
                        .slice(0, 72);
                    flatSingleWordCues.push({
                        lineNumber: li + 1,
                        speaker,
                        cue: `[${inner}]`,
                        preview: spokenPreview
                    });
                }
            } else if (
                cueWords.length >= 3 ||
                /[,;]|\b(?:but|while|so|until|before|though|hiding|forcing|trying|keeping|through|with)\b/i.test(
                    inner
                ) ||
                (cueWords.length === 2 && !FLAT_DRAMA3_SINGLE_WORD_CUES.has(cueWords[1].toLowerCase()))
            ) {
                turnHasRichCue = true;
            }
        }

        const stack: string[] = [];
        const xmlRe = /<(\/?)(whisper|emphasis|stress|soft|fast|slow|forceful)\b[^>]*>/gi;
        let xm: RegExpExecArray | null;
        while ((xm = xmlRe.exec(body)) !== null) {
            const isClose = xm[1] === '/';
            const tag = xm[2].toLowerCase();
            if (!isClose) {
                stack.push(tag);
            } else {
                const idx = stack.lastIndexOf(tag);
                if (idx !== -1) {
                    stack.splice(idx, 1);
                    xmlTagCount++;
                    xmlTagBreakdown[tag] = (xmlTagBreakdown[tag] || 0) + 1;
                    distinctXmlTags.add(tag);
                    turnHasXml = true;
                }
            }
        }

        if (turnHasActingCue || turnHasSoundOrPause || turnHasXml) {
            directedTurns++;
        }
        if (turnHasRichCue) {
            richCueTurns++;
        }
        if (!turnHasActingCue && !turnHasSoundOrPause && !turnHasXml) {
            const spokenClean = body.replace(/\s+/g, ' ').trim();
            const spokenWordCount = (spokenClean.match(/[A-Za-z0-9']+/g) || []).length;
            const entry: UntaggedTurnSample = {
                lineNumber: li + 1,
                speaker,
                spokenWords: spokenWordCount,
                preview: spokenClean.slice(0, 80)
            };
            if (spokenWordCount >= 6) {
                substantiveUntagged.push(entry);
            } else {
                shortUntagged.push(entry);
            }
        }
    }

    const untaggedTurnSamples = [...substantiveUntagged, ...shortUntagged].slice(0, 12);
    const directedRatio = characterTurns > 0 ? +(directedTurns / characterTurns).toFixed(3) : 1;
    const richCueRatio = characterTurns > 0 ? +(richCueTurns / characterTurns).toFixed(3) : 1;
    const distinctXmlTagCount = distinctXmlTags.size;

    if (characterTurns < 4) {
        const summary = `Short script (${characterTurns} char turns) — auto-pass.`;
        return {
            totalTurns,
            narratorTurns,
            characterTurns,
            directedTurns,
            directedRatio,
            richCueTurns,
            richCueRatio,
            actingCueCount,
            flatSingleWordCueCount,
            midLineShiftCount,
            soundPauseCount,
            xmlTagCount,
            distinctXmlTagCount,
            xmlTagBreakdown,
            flatSingleWordCues,
            untaggedTurnSamples,
            deficits: [],
            score: 100,
            needsDirectionPass: false,
            summary,
            auditBlock: summary
        };
    }

    const targetXmlCount = characterTurns >= 6 ? Math.max(2, Math.floor(characterTurns * 0.22)) : 1;
    const targetMidLineShifts = characterTurns >= 8 ? Math.max(1, Math.floor(characterTurns * 0.12)) : 0;
    const targetSoundPauseCount = characterTurns >= 8 ? Math.max(1, Math.floor(characterTurns * 0.12)) : 0;

    const directedScore = Math.min(25, Math.round((directedRatio / 0.65) * 25));
    const richScore = Math.min(25, Math.round((richCueRatio / 0.45) * 25));
    const xmlCountScore = Math.min(14, Math.round((xmlTagCount / Math.max(1, targetXmlCount)) * 14));
    const xmlDiversityTarget = characterTurns >= 10 ? 2 : 1;
    const xmlDiversityScore = Math.min(6, Math.round((distinctXmlTagCount / xmlDiversityTarget) * 6));
    const xmlScore = xmlCountScore + xmlDiversityScore;
    const pivotScore =
        targetMidLineShifts > 0
            ? Math.min(15, Math.round((midLineShiftCount / targetMidLineShifts) * 15))
            : 15;
    const soundScore =
        targetSoundPauseCount > 0
            ? Math.min(15, Math.round((soundPauseCount / targetSoundPauseCount) * 15))
            : 15;
    const score = Math.max(
        0,
        Math.min(100, directedScore + richScore + xmlScore + pivotScore + soundScore)
    );

    const deficits: string[] = [];
    if (directedRatio < 0.55) {
        deficits.push(
            `Low directed character turns: ${Math.round(directedRatio * 100)}% (${directedTurns}/${characterTurns}, target >= 55%).`
        );
    }
    if (richCueRatio < 0.35 || flatSingleWordCueCount >= 2) {
        deficits.push(
            `Flat or sparse acting directions: ${richCueTurns}/${characterTurns} rich subtext/physics cues (${flatSingleWordCueCount} flat 1-word label(s) detected).`
        );
    }
    if (xmlTagCount < targetXmlCount || (characterTurns >= 10 && distinctXmlTagCount < 2)) {
        deficits.push(
            `Underused 7 paired XML word tags: ${xmlTagCount} used across ${distinctXmlTagCount} tag type(s) (target >= ${targetXmlCount} total${characterTurns >= 10 ? ' across >= 2 distinct tags' : ''}).`
        );
    }
    if (targetMidLineShifts > 0 && midLineShiftCount < targetMidLineShifts) {
        deficits.push(
            `Few mid-line emotional pivots: ${midLineShiftCount} found (target >= ${targetMidLineShifts} inline [pivot] cues mid-sentence).`
        );
    }
    if (targetSoundPauseCount > 0 && soundPauseCount < targetSoundPauseCount) {
        deficits.push(
            `Few paralinguistic sounds/pauses: ${soundPauseCount} found (target >= ${targetSoundPauseCount} causal [sigh]/[laugh]/[small laugh]/[breath]/[shaky breath]/[pause]/[short pause]).`
        );
    }

    const needsDirectionPass =
        score < 68 ||
        deficits.length >= 2 ||
        (characterTurns >= 6 && xmlTagCount === 0) ||
        directedRatio < 0.4;

    const summary = `Score ${score}/100 | Directed ${Math.round(directedRatio * 100)}% (${directedTurns}/${characterTurns}) | Rich cues ${richCueTurns} (flat ${flatSingleWordCueCount}) | Pivots ${midLineShiftCount} | XML ${xmlTagCount} (${distinctXmlTagCount} types) | Sounds/Pauses ${soundPauseCount}`;

    const usedXmlList =
        Object.entries(xmlTagBreakdown)
            .filter(([, c]) => c > 0)
            .map(([t, c]) => `<${t}>:${c}`)
            .join(', ') || 'none';
    const auditLines = [
        `Expressiveness Score: ${score}/100 (${needsDirectionPass ? 'BELOW THRESHOLD - ENHANCEMENT RECOMMENDED' : 'SUFFICIENT'})`,
        `Character Turns: ${characterTurns} | Directed Turns: ${directedTurns} (${Math.round(directedRatio * 100)}%) | Rich Subtext/Physics Cues: ${richCueTurns} | Flat 1-Word Cues: ${flatSingleWordCueCount}`,
        `Mid-Line Emotional Pivots: ${midLineShiftCount} | Paired XML Tags: ${xmlTagCount} (${usedXmlList}) | Sounds & Pauses: ${soundPauseCount}`,
        deficits.length > 0
            ? `Deficits to Address:\n${deficits.map((d) => `- ${d}`).join('\n')}`
            : `Deficits to Address: None (refine selectively only if needed).`,
        flatSingleWordCues.length > 0
            ? `Weak 1-Word Cues to Upgrade into Vocal Physics + Subtext:\n${flatSingleWordCues.map((f) => `- Line ${f.lineNumber} (${f.speaker}): ${f.cue} "${f.preview}"`).join('\n')}`
            : '',
        untaggedTurnSamples.length > 0
            ? `Candidate Untagged Character Turns (skip crisp neutral exchanges, direct emotionally charged lines):\n${untaggedTurnSamples.map((u) => `- Line ${u.lineNumber} (${u.speaker}, ${u.spokenWords}w): "${u.preview}"`).join('\n')}`
            : ''
    ].filter(Boolean);

    return {
        totalTurns,
        narratorTurns,
        characterTurns,
        directedTurns,
        directedRatio,
        richCueTurns,
        richCueRatio,
        actingCueCount,
        flatSingleWordCueCount,
        midLineShiftCount,
        soundPauseCount,
        xmlTagCount,
        distinctXmlTagCount,
        xmlTagBreakdown,
        flatSingleWordCues,
        untaggedTurnSamples,
        deficits,
        score,
        needsDirectionPass,
        summary,
        auditBlock: auditLines.join('\n')
    };
}
