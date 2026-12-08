/**
 * @module domain/audio/voiceReferenceText
 * Voice reference WAV path validation, reference transcript sanitization/estimation,
 * interview quoted-speech extraction, and per-character reference text resolution.
 */

import { isCastFieldLocked } from '@/domain/cast';
import { resolveCharacter } from '@/domain/story';
import type { CastMember } from '@/types';
import { extractSpokenLines, stripInterviewQuestions } from './spokenLines';
import { RAIN_SENTENCE, VOICE_REFERENCE_MIN_SECONDS } from './voiceProfileTypes';
import type {
    AudioStoryLike,
    ResolvedCastMemberResult,
    VoiceCastMember
} from './voiceProfileTypes';

export function isValidVoiceRefPath(p: unknown): p is string {
    return (
        typeof p === 'string' &&
        p.length > 3 &&
        !p.startsWith('./') &&
        !p.startsWith('../') &&
        !p.startsWith('data:') &&
        (/^[a-zA-Z]:[\\/]/ .test(p) || p.startsWith('/'))
    );
}

/**
 * Cleans candidate TTS voice reference text by removing XML/interview wrappers,
 * quotation marks, Audio.cpp control tokens, and markdown formatting while preserving
 * internal apostrophes in contractions and possessives.
 */
export function sanitizeVoiceReferenceText(rawText: unknown): string {
    if (!rawText || typeof rawText !== 'string') return '';
    let text = String(rawText).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

    const trimmedRaw = text.trim();
    if (
        /^\{[\s\S]*\}$/.test(trimmedRaw) &&
        /"(?:name|id|vocal_cadence|first_person_interview)"\s*:/.test(trimmedRaw)
    ) {
        return '';
    }
    if (/<first_person_interview>/i.test(text)) {
        const closedMatch = text.match(/<first_person_interview>([\s\S]*?)<\/first_person_interview>/i);
        if (closedMatch) {
            text = closedMatch[1];
        } else {
            const openMatch = text.match(/<first_person_interview>([\s\S]*)$/i);
            if (openMatch) text = openMatch[1];
        }
    } else if (/<(?:response|character_registry)\b/i.test(text)) {
        return '';
    }

    text = text
        .replace(/<\|(?:im_start|im_end|voice|text|interleave|speaker:\d+|semantic:[^|>]*)\|>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/^#+\s+/gm, '')
        .replace(/^\s*[-*•]\s+/gm, '')
        .replace(/!\[.*?\]\(.*?\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/\*\*([^*\n]+)\*\*/g, '$1')
        .replace(/\*([^*\n]+)\*/g, '$1')
        .replace(/__([^_\n]+)__/g, '$1')
        .replace(/_([^_\n]+)_/g, '$1')
        .replace(/`([^`\n]+)`/g, '$1');

    text = text.replace(/["\u201c\u201d\u00ab\u00bb\u201e]/g, '');

    for (let pass = 0; pass < 2; pass++) {
        text = text.replace(
            /(^|[\s([—–-])['\u2018]([^'\u2018\u2019\n]{1,180}?)['\u2019](?=$|[\s.,!?;:\])—–-])/g,
            '$1$2'
        );
    }
    text = text
        .replace(/(^|[\s([—–-])['\u2018\u2019]+(?=\S)/g, '$1')
        .replace(/([^sS\w]|[^sS])['\u2018\u2019]+(?=$|[\s.,!?;:\])—–-])/g, '$1')
        .replace(/(^|\s)['\u2018\u2019]+(?=\s|$)/g, '$1');

    return text.replace(/\s+/g, ' ').trim();
}

/**
 * Estimates spoken duration (in seconds) of a reference transcript at normal
 * Breeze 2 calibration cadence (~2.7 words/sec plus punctuation pauses).
 */
export function estimateReferenceTextSeconds(text: unknown): number {
    const clean = sanitizeVoiceReferenceText(text);
    if (!clean) return 0;
    const words = (clean.match(/\b[\w'’]+\b/g) || []).length;
    if (words === 0) return 0;
    const internalPauses = (clean.match(/[,;:\u2014\u2013]/g) || []).length;
    const sentencePauses = (clean.match(/[.!?\u2026]+/g) || []).length;
    return +(words / 2.7 + internalPauses * 0.1 + sentencePauses * 0.22).toFixed(2);
}

/**
 * Splits cleaned prose into full sentences without breaking on common abbreviations,
 * initials, or decimal numbers.
 */
export function splitReferenceTextIntoSentences(cleanedText: unknown): string[] {
    const clean = sanitizeVoiceReferenceText(cleanedText);
    if (!clean) return [];

    const DOT_TOKEN = '__REF_DOT__';
    const shielded = clean
        .replace(/(\d)\.(\d)/g, `$1${DOT_TOKEN}$2`)
        .replace(
            /\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Capt|Lt|Sgt|Col|Gen|Rev|Hon|Pres|Gov|Sen|Rep|vs|etc|approx|est)\./gi,
            `$1${DOT_TOKEN}`
        )
        .replace(/\b(e\.g|i\.e|U\.S|U\.K|a\.m|p\.m)\./gi, (m) => m.replace(/\./g, DOT_TOKEN))
        .replace(/\b([A-Z])\.(?=\s+[A-Z])/g, `$1${DOT_TOKEN}`);

    const parts = shielded
        .split(/(?<=[.!?\u2026])\s+/)
        .map((s) => s.replace(new RegExp(DOT_TOKEN, 'g'), '.').trim())
        .filter(Boolean);

    return parts.length > 0 ? parts : [clean];
}

/**
 * Extracts quoted first-person speech spans from mixed interview text (preserving double
 * quotes while stripping XML/markdown/stage-direction wrappers), joining consecutive spans
 * with clean sentence punctuation before final sanitization.
 */
function extractQuotedSpeechFromInterview(rawText: unknown): string {
    if (!rawText || typeof rawText !== 'string') return '';
    let text = String(rawText).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

    if (/<first_person_interview>/i.test(text)) {
        const closedMatch = text.match(/<first_person_interview>([\s\S]*?)<\/first_person_interview>/i);
        if (closedMatch) {
            text = closedMatch[1];
        } else {
            const openMatch = text.match(/<first_person_interview>([\s\S]*)$/i);
            if (openMatch) text = openMatch[1];
        }
    } else if (/<(?:response|character_registry)\b/i.test(text)) {
        return '';
    }

    text = text
        .replace(/<\|(?:im_start|im_end|voice|text|interleave|speaker:\d+|semantic:[^|>]*)\|>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/^#+\s+/gm, '')
        .replace(/^\s*[-*•]\s+/gm, '')
        .replace(/\*\*([^*\n]+)\*\*/g, '$1')
        .replace(/\*([^*\n]+)\*/g, '$1')
        .replace(/__([^_\n]+)__/g, '$1')
        .replace(/_([^_\n]+)_/g, '$1')
        .replace(/`([^`\n]+)`/g, '$1');

    const spans: string[] = [];
    const quotePattern = /"([^"\r\n]+)"|\u201C([^\u201D\r\n]+)\u201D/g;
    let match: RegExpExecArray | null;
    while ((match = quotePattern.exec(text)) !== null) {
        const segment = String(match[1] ?? match[2] ?? '').replace(/\s+/g, ' ').trim();
        if (segment) spans.push(segment);
    }
    if (spans.length === 0) return '';

    let joined = spans[0];
    for (let i = 1; i < spans.length; i++) {
        const next = spans[i];
        if (!next) continue;
        const startsLower = /^[a-z]/.test(next);
        if (joined.endsWith(',')) {
            joined = (startsLower ? joined : `${joined.slice(0, -1)}.`) + ` ${next}`;
        } else if (/[.?!\u2026\u2014\u2013;]$/.test(joined)) {
            joined = `${joined} ${next}`;
        } else {
            joined = `${joined}. ${next}`;
        }
    }

    return sanitizeVoiceReferenceText(joined);
}

/**
 * Extracts enough full sentences of spoken dialogue from a character's interview
 * to reach at least ~15 seconds of speech without cutting mid-sentence.
 */
export function extractPersonalizedReferenceTextFromInterview(
    interviewText: unknown,
    options: { minSeconds?: number; characterName?: string } = {}
): string {
    const minSeconds =
        typeof options?.minSeconds === 'number' && options.minSeconds > 0
            ? options.minSeconds
            : VOICE_REFERENCE_MIN_SECONDS;

    // The character's own quoted speech first. Narration and the interviewer's questions are
    // only used when the interview has too little quoted speech to calibrate a voice from.
    const spoken = extractSpokenLines(interviewText);
    const fromSpoken = takeSentencesUntil(spoken, minSeconds);
    if (fromSpoken) return fromSpoken;
    if (estimateReferenceTextSeconds(spoken) >= minSeconds * SPOKEN_ONLY_MIN_SHARE) {
        return sanitizeVoiceReferenceText(spoken);
    }

    const selectSentencesFrom = (sentences: string[], startIndex: number): string => {
        let reachedMin = false;
        const selected: string[] = [];
        for (let i = startIndex; i < sentences.length; i++) {
            selected.push(sentences[i]);
            if (estimateReferenceTextSeconds(selected.join(' ')) >= minSeconds) {
                reachedMin = true;
                break;
            }
        }
        return reachedMin ? selected.join(' ').trim() : '';
    };

    const quotedSpeech = extractQuotedSpeechFromInterview(interviewText);
    if (quotedSpeech) {
        const quotedSentences = splitReferenceTextIntoSentences(quotedSpeech);
        if (quotedSentences.length > 0) {
            const quotedResult = selectSentencesFrom(quotedSentences, 0);
            if (quotedResult) return quotedResult;
        }
    }

    const sentences = splitReferenceTextIntoSentences(stripInterviewQuestions(interviewText));
    if (sentences.length === 0) return '';

    const rawName = String(options?.characterName || '').trim();
    const firstName = rawName.split(/\s+/)[0] || '';
    const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const namePrefixRegex = rawName
        ? new RegExp(
              `^(?:${escapeRegex(rawName)}${
                  firstName && firstName.toLowerCase() !== rawName.toLowerCase()
                      ? `|${escapeRegex(firstName)}`
                      : ''
              })\\b`,
              'i'
          )
        : null;

    let firstSpokenIdx = 0;
    while (firstSpokenIdx < sentences.length) {
        const s = sentences[firstSpokenIdx];
        const hasFirstPerson = /\b(?:I|I'm|I've|I'd|I'll|my|me|mine|myself|we|we're|our|us)\b/i.test(
            s
        );
        const mentionsObserver = /\b(?:interviewer|questioner|recorder|microphone|camera)\b/i.test(s);
        const startsWithCharName = Boolean(namePrefixRegex && namePrefixRegex.test(s));
        if (!hasFirstPerson && (mentionsObserver || startsWithCharName)) {
            firstSpokenIdx++;
        } else {
            break;
        }
    }

    if (firstSpokenIdx > 0 && firstSpokenIdx < sentences.length) {
        const trimmedLeadResult = selectSentencesFrom(sentences, firstSpokenIdx);
        if (trimmedLeadResult) return trimmedLeadResult;
    }

    return selectSentencesFrom(sentences, 0);
}

/** Below the full length, quoted speech is still used alone once it reaches this share of it. */
const SPOKEN_ONLY_MIN_SHARE = 0.6;

function takeSentencesUntil(text: string, minSeconds: number): string {
    const selected: string[] = [];
    for (const sentence of splitReferenceTextIntoSentences(text)) {
        selected.push(sentence);
        if (estimateReferenceTextSeconds(selected.join(' ')) >= minSeconds) {
            return selected.join(' ').trim();
        }
    }
    return '';
}

/**
 * Resolves the freshest cast member record from `story.cast` (or `story.characters`)
 * before falling back to any passed object.
 */
export function resolveCastMemberForSpeaker(
    speakerName: VoiceCastMember | string | null | undefined,
    story: AudioStoryLike | null | undefined
): ResolvedCastMemberResult {
    const passedObj =
        typeof speakerName === 'object' && speakerName !== null
            ? (speakerName as VoiceCastMember)
            : null;
    const cleanName = String(passedObj ? passedObj.name || '' : speakerName || '').trim();
    const castList: VoiceCastMember[] =
        Array.isArray(story?.cast) && story.cast.length > 0
            ? story.cast
            : Array.isArray(story?.characters) && story.characters.length > 0
              ? story.characters
              : [];

    let found: VoiceCastMember | null = null;
    if (passedObj?.id) {
        found = castList.find((c) => c && c.id === passedObj.id) || null;
    }
    if (!found && cleanName) {
        found = resolveCharacter(cleanName, castList as CastMember[]) as VoiceCastMember | null;
    }
    if (!found && cleanName) {
        const lowerClean = cleanName.toLowerCase();
        found =
            castList.find((c) => c && c.name && c.name.toLowerCase() === lowerClean) ||
            castList.find((c) => {
                if (!c || !c.name) return false;
                const cLower = c.name.toLowerCase();
                return (
                    cLower.startsWith(lowerClean + ' ') ||
                    lowerClean.startsWith(cLower + ' ') ||
                    cLower.includes(lowerClean)
                );
            }) ||
            null;
    }
    const fromCastList = Boolean(found);
    if (
        !found &&
        passedObj &&
        (passedObj.name ||
            passedObj.vocal_cadence ||
            passedObj.voice_seed !== undefined ||
            passedObj.reference_text ||
            passedObj.details)
    ) {
        found = passedObj;
    }
    return { found, fromCastList, castList, cleanName, passedObj };
}

/**
 * Resolves the TTS Master Voice referenceText for a speaker ("Narrator" or cast member).
 */
export function getVoiceReferenceTextForCharacter(
    speakerName: VoiceCastMember | string | null | undefined,
    story: AudioStoryLike | null | undefined
): string {
    const cleanName =
        typeof speakerName === 'object' && speakerName !== null
            ? String(speakerName.name || '').trim()
            : String(speakerName || '').trim();

    if (!cleanName || cleanName.toLowerCase() === 'narrator') {
        const customNarratorRef = sanitizeVoiceReferenceText(story?.narrator_reference_text || '');
        return customNarratorRef || RAIN_SENTENCE;
    }

    const { found } = resolveCastMemberForSpeaker(speakerName, story);

    if (found) {
        const isCustom = isCastFieldLocked(story, found, 'reference_text');
        const storedRef = sanitizeVoiceReferenceText(found.reference_text || '');
        if (isCustom && storedRef) {
            return storedRef;
        }

        const interviewSource = found.details?.deep_profile || '';
        const extracted = extractPersonalizedReferenceTextFromInterview(interviewSource, {
            characterName: found.name
        });
        if (extracted) return extracted;

        if (storedRef && estimateReferenceTextSeconds(storedRef) >= VOICE_REFERENCE_MIN_SECONDS) {
            return storedRef;
        }
    }

    return RAIN_SENTENCE;
}
