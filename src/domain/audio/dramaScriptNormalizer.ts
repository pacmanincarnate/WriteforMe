/**
 * @module domain/audio/dramaScriptNormalizer
 * 7-pass deterministic programmatic normalizer for Fish Audio Drama-3 scripts: repairs
 * speaker prefixes, banned control tokens, SFX labels, emphasis markup, tag synonyms,
 * physical-action brackets, unbalanced XML stacks, and whitespace hygiene.
 */

import {
    CANONICAL_AUDIO_DRAMA_VOCAL_TAGS,
    DRAMA3_ACOUSTIC_IDIOM_ALLOWLIST_RE,
    DRAMA3_ACOUSTIC_IDIOM_ALLOWLIST_RE_G,
    DRAMA3_SCOPED_TAGS,
    DRAMA3_XML_TAG_SYNONYMS,
    VOCAL_EVENT_SYNONYM_MAP,
    hasPhysicalStagingInBracket
} from './dramaVocalTags';
import { _formatPhysicalClauseAsNarratorSentence } from './dramaStagingVerbs';
import type { NormalizedDramaScriptResult, NormalizedDramaScriptStats } from './dramaScriptTypes';

/**
 * 7-Pass Deterministic Programmatic Normalizer for Fish Audio Drama-3 scripts.
 * Repairs speaker prefixes, banned control tokens, SFX labels, *emotes*, legacy (...) tags,
 * markdown emphasis (**...** -> <emphasis>, *...* -> <stress>), synonym/invalid XML tags,
 * physical-action bracket clauses (programmatically split into past-tense Narrator: lines),
 * unbalanced XML tag stacks, adjacent brackets, and whitespace hygiene.
 */
export function normalizeAudioDramaScriptWithReport(rawText: unknown): NormalizedDramaScriptResult {
    const stats: NormalizedDramaScriptStats = {
        linesNormalized: 0,
        parensConverted: 0,
        asteriskEmotesConverted: 0,
        markdownTagsConverted: 0,
        xmlSynonymsMapped: 0,
        invalidXmlConverted: 0,
        xmlAutoBalanced: 0,
        physicalBracketsSplit: 0,
        sfxRepaired: 0
    };
    if (!rawText || typeof rawText !== 'string') {
        return { text: typeof rawText === 'string' ? rawText : '', changed: false, stats };
    }
    let text = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    if (!text.trim()) return { text, changed: text !== rawText, stats };

    const colonLines = text.match(/^[A-Za-z0-9_'\s[\]()*.\-&/]{1,50}:\s+.+/gm) || [];
    const bracketSpeakerTags =
        text.match(
            /\[(?:NARRATOR|[A-Z][A-Za-z0-9_'.-]*(?:\s+[A-Z][A-Za-z0-9_'.-]*){0,2})\](?=\s*(?:\(|\[|[A-Z"“‘'¡¿<]))/g
        ) || [];
    const hasExplicitNarrator = /(?:^|\s)(?:\[NARRATOR\]|\*{0,2}Narrator\s*:)/im.test(text);
    const hasAudioMarker =
        hasExplicitNarrator || colonLines.length >= 2 || bracketSpeakerTags.length >= 2;
    if (!hasAudioMarker) {
        return { text: rawText, changed: false, stats };
    }

    // PASS 1: Typographic hygiene, forbidden Audio.cpp control token scrubbing, & structural speaker prefixes
    text = text
        .replace(/<\|(?:im_start|im_end|voice|text|interleave|speaker:\d+|semantic:[^|>]*)\|>/gi, '')
        .replace(/^\s*PACETIMES\s*:\s*[0-9.]+\s*\]\.?\s*/i, '')
        .replace(
            /(^|\n)\*{1,2}([A-Za-z][A-Za-z0-9_'\s.-]{0,35}?)\s*(?::\*{1,2}|\*{1,2}:)\s+/g,
            '$1$2: '
        )
        .replace(/--+/g, '—')
        .replace(
            /\[NARRATOR\][ \t]*(?:\((?:\d{1,2}[:.]\d{2}(?:\s*[AP]M)?|\d+\.\d+)\)[ \t]*)?(?=\[(?!SFX\b)[A-Z][A-Za-z0-9_'.-]*(?:\s+[A-Z][A-Za-z0-9_'.-]*){0,2}\])/gi,
            ''
        )
        .replace(
            /(^|\n)\[(NARRATOR|[A-Za-z][A-Za-z0-9_'.-]*(?:\s+[A-Za-z][A-Za-z0-9_'.-]*){0,2})\]\s*\n+\s*(\([^()\n]{1,160}\)|\[[^\]\n]{1,240}\])\s*\n+\s*(?=[^\n])/g,
            (m, p1: string, spk: string, tag: string) =>
                /^(?:SFX|FX|Audio|Sound|Music)\b/i.test(spk) ? m : `${p1}[${spk}] ${tag} `
        )
        .replace(
            /(^|\n)\[(NARRATOR|[A-Za-z][A-Za-z0-9_'.-]*(?:\s+[A-Za-z][A-Za-z0-9_'.-]*){0,2})\]\s*\n+\s*(?=[^\n])/g,
            (m, p1: string, spk: string) =>
                /^(?:SFX|FX|Audio|Sound|Music)\b/i.test(spk) ? m : `${p1}[${spk}] `
        )
        .replace(
            /([.!?…"”’])\s+\[(NARRATOR|[A-Z][A-Za-z0-9_'.-]*(?:\s+[A-Z][A-Za-z0-9_'.-]*){0,2})\](?=\s*(?:\([^()\n]{1,160}\)|\[[^\]\n]{1,300}\])?\s+[A-Za-z0-9"“‘'¡¿<])/g,
            (m, p1: string, spk: string) =>
                /^(?:SFX|FX|Audio|Sound|Music)\b/i.test(spk) ? m : `${p1}\n\n[${spk}]`
        )
        .replace(/([^\n])\s*\bnarrator\s*:\s+([A-Z"“‘'¡¿([])/gi, (m, prev: string, nextCh: string) =>
            /[A-Z"“‘'¡¿([]/.test(nextCh) ? `${prev}\n\nNarrator: ${nextCh}` : m
        )
        .replace(
            /([.!?…"”’])\s*([A-Z]{2,}(?:\s+[A-Z]{2,}){0,2})\s*:\s+(?=[A-Z"“‘'¡¿([<])/g,
            (m, p1: string, spk: string) =>
                /^(?:AM|PM|OK|US|UK|TV|ID|VP|CEO|CFO|HR|HQ|AI)$/i.test(spk)
                    ? m
                    : `${p1}\n\n${spk}: `
        )
        .replace(
            /([.!?…"”’])\s+([A-Z][A-Za-z0-9_'.-]*(?:\s+[A-Z][A-Za-z0-9_'.-]*){0,2})\s*:\s+(?=(?:\[|\(|<|"|“))/g,
            (m, p1: string, spk: string) =>
                /^(?:Note|Warning|Update|Result|Reason|Answer|Question|Rule|Fact|Truth|Problem|Tip|Example|Summary|Verdict|AM|PM|OK|US|UK|TV|ID|VP|CEO|CFO|HR|HQ|AI)$/i.test(
                    spk
                )
                    ? m
                    : `${p1}\n\n${spk}: `
        );

    const normalizeSpeakerCase = (rawSpeaker: string): string => {
        const s = String(rawSpeaker || '').trim();
        if (!s) return 'Narrator';
        if (s.toLowerCase() === 'narrator') return 'Narrator';
        if (/[A-Z]{2,}/.test(s) && !/[a-z]/.test(s)) {
            return s.replace(
                /\b([A-Z])([A-Z0-9_']*)\b/g,
                (_, first: string, rest: string) => first + rest.toLowerCase()
            );
        }
        return s;
    };
    const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const isLikelyCueParenthetical = (inner: string, atTurnStart = false): boolean => {
        const key = inner.trim().toLowerCase();
        if (!key || /^\d+$/.test(key) || /^(?:i\.e\.|e\.g\.|etc\.|vs\.)$/i.test(key)) return false;
        if (CANONICAL_AUDIO_DRAMA_VOCAL_TAGS.has(key)) return true;
        if (Object.prototype.hasOwnProperty.call(VOCAL_EVENT_SYNONYM_MAP, key)) return true;
        if (DRAMA3_ACOUSTIC_IDIOM_ALLOWLIST_RE.test(key)) return true;
        const words = key.split(/\s+/).filter(Boolean);
        if (atTurnStart && words.length <= 8) return true;
        if (words.length === 1 && /ly$/.test(key) && key.length >= 4) return true;
        if (
            words.length <= 4 &&
            /\b(?:voice|tone|breath|sigh|laugh|gasp|whisper|pause|beat|soft|quiet|cold|warm|tight|harsh|faint|tear|chok)\b/i.test(
                key
            )
        ) {
            return true;
        }
        return false;
    };

    const rawLines = text.split('\n');
    const outLines: string[] = [];

    for (const rawLine of rawLines) {
        let line = rawLine.trim();
        if (!line) continue;

        if (
            /^\[[^\]]+\]$/.test(line) &&
            !line.includes(':') &&
            !/^\[(?:SFX|FX|Audio|Sound|Music):/i.test(line)
        ) {
            const inner = line.slice(1, -1).trim();
            if (hasPhysicalStagingInBracket(inner) || /^[A-Z][a-z]+\s+/.test(inner)) {
                const sent = _formatPhysicalClauseAsNarratorSentence(inner, '');
                if (sent) {
                    stats.sfxRepaired++;
                    outLines.push(`Narrator: ${sent}`);
                    continue;
                }
            }
        }
        const sfxLineMatch = line.match(/^\[(?:SFX|FX|Audio|Sound|Music)\s*:\s*([^\]]+)\]$/i);
        if (sfxLineMatch) {
            const desc = sfxLineMatch[1].trim();
            const sent = _formatPhysicalClauseAsNarratorSentence(desc, '');
            if (sent) {
                stats.sfxRepaired++;
                outLines.push(`Narrator: ${sent}`);
            }
            continue;
        }

        // Convert line-initial [SpeakerName] to SpeakerName:
        line = line.replace(
            /^\[((?:NARRATOR|[A-Z][A-Za-z0-9_'.-]*(?:\s+[A-Z][A-Za-z0-9_'.-]*){0,2}))\]\s*:?\s+([\s\S]+)$/,
            (m, spk: string, rest: string) =>
                /^(?:SFX|FX|Audio|Sound|Music)\b/i.test(spk) ? m : `${spk}: ${rest}`
        );

        const prefixMatch = line.match(/^([A-Za-z][A-Za-z0-9_'\s.-]{0,35}?)\s*:\s+([\s\S]+)$/);
        if (!prefixMatch) {
            outLines.push(line);
            continue;
        }

        stats.linesNormalized++;
        const speaker = normalizeSpeakerCase(prefixMatch[1]);
        let body = prefixMatch[2].trim();

        const spkRe = new RegExp(
            `^((?:\\([^)\\n]*\\)\\s*|\\[[^\\]\\n]*\\]\\s*)?)(?:\\[${escapeRe(speaker)}\\]\\s*:?|\\b${escapeRe(speaker)}\\s*:)\\s*([\\s\\S]+)$`,
            'i'
        );
        for (let pass = 0; pass < 3; pass++) {
            body = body
                .replace(
                    /^\((?:\d{1,2}[:.]\d{2}(?:\s*[AP]M)?|\d+\.\d+(?:\s*[AP]M)?|\d{1,2}\s*[AP]M)\)\s*/i,
                    ''
                )
                .replace(
                    /^\((?:\d{1,2}[:.]\d{2}(?:\s*[AP]M)?|\d+\.\d+(?:\s*[AP]M)?|\d{1,2}\s*[AP]M)\s*[,;:-]\s*([^)]+)\)\s*/i,
                    '($1) '
                )
                .trim();
            const dupMatch = body.match(spkRe);
            if (dupMatch) {
                const keptPrefix = (dupMatch[1] || '').trim();
                const restAfterDup = dupMatch[2]
                    .trim()
                    .replace(
                        /^\((?:\d{1,2}[:.]\d{2}(?:\s*[AP]M)?|\d+\.\d+(?:\s*[AP]M)?|\d{1,2}\s*[AP]M)\)\s*/i,
                        ''
                    )
                    .replace(
                        /^\((?:\d{1,2}[:.]\d{2}(?:\s*[AP]M)?|\d+\.\d+(?:\s*[AP]M)?|\d{1,2}\s*[AP]M)\s*[,;:-]\s*([^)]+)\)\s*/i,
                        '($1) '
                    )
                    .trim();
                body = keptPrefix ? `${keptPrefix} ${restAfterDup}` : restAfterDup;
            }
        }

        // PASS 2: Inline SFX cleanup, *emotes*, markdown **bold** / *italic* -> XML, and legacy (...) -> [...]
        body = body.replace(/\[(?:SFX|FX|Audio|Sound|Music)\s*:\s*([^\]]+)\]/gi, (_, inner: string) => {
            stats.sfxRepaired++;
            return `[${inner.trim()}]`;
        });

        body = body.replace(/\*\*([^*\n]{1,160}?)\*\*/g, (_, inner: string) => {
            stats.markdownTagsConverted++;
            return speaker === 'Narrator' ? inner : `<emphasis>${inner}</emphasis>`;
        });

        body = body.replace(/\*([^*\n]{1,80}?)\*/g, (_m, inner: string) => {
            const key = inner.trim().toLowerCase();
            if (
                CANONICAL_AUDIO_DRAMA_VOCAL_TAGS.has(key) ||
                Object.prototype.hasOwnProperty.call(VOCAL_EVENT_SYNONYM_MAP, key) ||
                DRAMA3_ACOUSTIC_IDIOM_ALLOWLIST_RE.test(key)
            ) {
                stats.asteriskEmotesConverted++;
                if (speaker === 'Narrator') return '';
                const mapped = VOCAL_EVENT_SYNONYM_MAP[key] || key;
                return `[${mapped}]`;
            }
            stats.markdownTagsConverted++;
            return speaker === 'Narrator' ? inner : `<stress>${inner}</stress>`;
        });

        if (speaker === 'Narrator') {
            body = body
                .replace(/<\/?(?:whisper|emphasis|stress|soft|fast|slow|forceful|[a-z]+)\b[^>]*>/gi, '')
                .replace(/\[[^\]]+\]/g, ' ')
                .replace(/^\(([^)\n]+)\)$/, '$1');
            body = body.replace(/\s{2,}/g, ' ').trim();
            if (body) outLines.push(`Narrator: ${body}`);
            continue;
        }

        const idxOffset = 0;
        body = body.replace(/\(([^()\n]{1,120})\)/g, (m, inner: string, offset: number) => {
            const atStart = offset <= 2 || /^[\s[\]A-Za-z,'"-]{0,4}$/.test(body.slice(idxOffset, offset));
            if (!isLikelyCueParenthetical(inner, atStart)) return m;
            stats.parensConverted++;
            const key = inner.trim().toLowerCase();
            if (CANONICAL_AUDIO_DRAMA_VOCAL_TAGS.has(key)) return `[${key}]`;
            if (Object.prototype.hasOwnProperty.call(VOCAL_EVENT_SYNONYM_MAP, key)) {
                return `[${VOCAL_EVENT_SYNONYM_MAP[key]}]`;
            }
            return `[${inner.trim()}]`;
        });

        // PASS 3: XML synonym normalization & unsupported <tag> -> [tag] conversion
        body = body.replace(/<(\/?)([A-Za-z][A-Za-z0-9_-]*)\b[^>]*>/g, (_m, slash: string, rawTag: string) => {
            const lower = rawTag.toLowerCase();
            if (DRAMA3_SCOPED_TAGS.has(lower)) return `<${slash}${lower}>`;
            if (Object.prototype.hasOwnProperty.call(DRAMA3_XML_TAG_SYNONYMS, lower)) {
                stats.xmlSynonymsMapped++;
                return `<${slash}${DRAMA3_XML_TAG_SYNONYMS[lower]}>`;
            }
            stats.invalidXmlConverted++;
            return slash ? '' : `[${lower}] `;
        });

        // PASS 4: Programmatic Physical-Action & Blocking Splitter out of [...] brackets into Narrator: lines
        const preNarratorSentences: string[] = [];
        body = body.replace(/\[([^\]]+)\]/g, (fullTag, rawInner: string) => {
            if (!hasPhysicalStagingInBracket(rawInner)) return fullTag;
            const shielded: string[] = [];
            const tempInner = rawInner.replace(DRAMA3_ACOUSTIC_IDIOM_ALLOWLIST_RE_G, (idiom) => {
                const token = `__IDIOM_${shielded.length}__`;
                shielded.push(idiom);
                return token;
            });
            const rawClauses = tempInner
                .split(/\s*(?:,|;|\.\s+|\bas\b(?=\s+(?:he|she|they|[A-Z][a-z]+)))\s*/)
                .filter(Boolean);
            const keptAcoustic: string[] = [];
            let extractedCount = 0;
            for (const clause of rawClauses) {
                const restored = clause.replace(
                    /__IDIOM_(\d+)__/g,
                    (_, i: string) => shielded[Number(i)] || ''
                );
                const hasAcousticIdiom = /__IDIOM_\d+__/.test(clause);
                const hasAcousticTerm =
                    /\b(?:voice|tone|pitch|tempo|cadence|whisper|breathy|hoarse|rasp|projection|volume|diction|mic|hear|listen|loud|quiet|soft|hush|audible|inaudible|muffl|echo|murmur|mutter|shout|yell|call(?:ing)?)\b/i.test(
                        restored
                    );
                const isPhysical = hasPhysicalStagingInBracket(restored);
                if (isPhysical && !hasAcousticIdiom && !hasAcousticTerm) {
                    const sent = _formatPhysicalClauseAsNarratorSentence(restored, speaker);
                    if (sent) {
                        preNarratorSentences.push(sent);
                        extractedCount++;
                        continue;
                    }
                }
                if (restored.trim()) keptAcoustic.push(restored.trim());
            }
            if (extractedCount > 0) {
                stats.physicalBracketsSplit += extractedCount;
                return keptAcoustic.length > 0 ? `[${keptAcoustic.join(', ')}]` : '';
            }
            return fullTag;
        });

        // PASS 5: XML Tag Stack Auto-Balancer per line (auto-close open tags LIFO, drop unmatched closers)
        const stack: string[] = [];
        let balancedBody = '';
        let cursor = 0;
        const tagScanRe = /<(\/?)(whisper|emphasis|stress|soft|fast|slow|forceful)>/g;
        let tm: RegExpExecArray | null;
        while ((tm = tagScanRe.exec(body)) !== null) {
            balancedBody += body.slice(cursor, tm.index);
            const isClose = tm[1] === '/';
            const tag = tm[2];
            if (!isClose) {
                if (!stack.includes(tag)) {
                    stack.push(tag);
                    balancedBody += `<${tag}>`;
                } else {
                    stats.xmlAutoBalanced++;
                }
            } else {
                const idx = stack.lastIndexOf(tag);
                if (idx !== -1) {
                    while (stack.length - 1 > idx) {
                        const top = stack.pop();
                        balancedBody += `</${top}>`;
                        stats.xmlAutoBalanced++;
                    }
                    stack.pop();
                    balancedBody += `</${tag}>`;
                } else {
                    stats.xmlAutoBalanced++;
                }
            }
            cursor = tm.index + tm[0].length;
        }
        balancedBody += body.slice(cursor);
        while (stack.length > 0) {
            balancedBody += `</${stack.pop()}>`;
            stats.xmlAutoBalanced++;
        }
        body = balancedBody;

        // PASS 6: Merge adjacent acting [cue1] [cue2] while keeping discrete sound/pause events separate
        const isDiscreteVocalCue = (txt: string): boolean => {
            const lower = txt.trim().toLowerCase();
            return (
                CANONICAL_AUDIO_DRAMA_VOCAL_TAGS.has(lower) ||
                Object.prototype.hasOwnProperty.call(VOCAL_EVENT_SYNONYM_MAP, lower) ||
                /^(?:(?:shaky|ragged|short|uneven|deep|sharp)\s+)?breath$|^choked sob$|^sharp intake of breath$|^(?:(?:small|quiet|dry|bitter)\s+)?laughs?$|^(?:(?:soft|heavy|deep|long)\s+)?sighs?$|^(?:(?:long|soft|sharp)\s+)?exhale$|^(?:(?:short|long|brief)\s+)?pause$|^beat$/i.test(
                    lower
                )
            );
        };
        body = body
            .replace(/\[([^\]]{1,120})\]\s+\[([^\]]{1,120})\]/g, (m, a: string, b: string) => {
                const left = a.trim();
                const right = b.trim();
                if (left.toLowerCase() === right.toLowerCase()) return `[${left}]`;
                if (isDiscreteVocalCue(left) || isDiscreteVocalCue(right)) return m;
                if (left.split(/\s+/).length + right.split(/\s+/).length <= 14) {
                    return `[${left}, ${right}]`;
                }
                return m;
            })
            .replace(/\[([^\]]+)\]/g, (_m, inner: string) => {
                const words = inner.trim().split(/\s+/).filter(Boolean);
                if (words.length <= 28) {
                    return `[${inner.trim().replace(/^[,;\s]+|[,;\s]+$/g, '')}]`;
                }
                const clauses = inner.split(/\s*,\s*/);
                const kept: string[] = [];
                let count = 0;
                for (const c of clauses) {
                    const cw = c.trim().split(/\s+/).length;
                    if (count + cw <= 24 || kept.length === 0) {
                        kept.push(c.trim());
                        count += cw;
                    }
                }
                return `[${kept.join(', ')}]`;
            });

        // PASS 7: Final empty delimiter & spacing hygiene
        body = body
            .replace(/\[\s*[,;.]*\s*\]/g, '')
            .replace(/\(\s*\)/g, '')
            .replace(/<(whisper|emphasis|stress|soft|fast|slow|forceful)>\s*<\/\1>/g, '')
            .replace(/\[\s*,\s*/g, '[')
            .replace(/\s*,\s*\]/g, ']')
            .replace(/([\]>])\s{2,}/g, '$1 ')
            .replace(/\s{2,}/g, ' ')
            .trim();

        if (preNarratorSentences.length > 0) {
            outLines.push(`Narrator: ${preNarratorSentences.join(' ')}`);
        }
        if (body) {
            outLines.push(`${speaker}: ${body}`);
        }
    }

    const finalOutput = outLines.join('\n\n').trim();
    return {
        text: finalOutput,
        changed: finalOutput !== rawText.trim(),
        stats
    };
}

/** Normalizes a raw Audio Drama script into clean Drama-3 syntax. */
export function normalizeAudioDramaScript(rawText: unknown): string {
    return normalizeAudioDramaScriptWithReport(rawText).text;
}
