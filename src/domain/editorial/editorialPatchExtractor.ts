/**
 * @module domain/editorial/editorialPatchExtractor
 * Patch payload extraction, quote balance check, and deterministic voice-safe surgical fallback.
 */

import { denormalizeSceneFromXml, normalizePreservingNewlines, splitProseIntoSentences, type NormalizedSceneDocument } from './xmlNormalization';
import type { SceneTelemetryReport } from './nlpTelemetryTypes';

export interface EditorialPatchPayload {
    hasLLMOutput: boolean;
    originalSpanVerifier: string;
    replacementSpan: string;
    operationType: 'REPLACE_SPAN' | 'INSERT_AFTER' | 'DELETE_SPAN' | string;
    parseSuccess: boolean;
}

export interface GateFeedbackContext {
    diagnostic?: string;
    correction?: string;
}

export interface ManuscriptPatchResult {
    success: boolean;
    error?: string;
    /**
     * The span this edit targets is no longer in the scene (an earlier edit or the author changed
     * it). Retrying cannot help, so the harness skips the transaction instead of burning rounds.
     */
    stale?: boolean;
    /** The model replied, but without a usable <ReplacementSpan>. The next round is told so. */
    unreadableReply?: boolean;
    patchSource?: 'LLM_SURGICAL' | 'DETERMINISTIC_FALLBACK';
    operationType?: string;
    matchedVia?: string;
    beforeSpan?: string;
    afterSpan?: string;
    updatedFullProse?: string;
    updatedNormalized?: NormalizedSceneDocument;
    precedingContext?: string;
    followingContext?: string;
}

export interface VerificationGateReport {
    gate: string;
    passed: boolean;
    wordDeltaRatio?: number;
    slopCount?: number;
    hardSlopCount?: number;
    closerCount?: number;
    remainingSlopPhrases?: string[];
    headHopCount?: number;
    echoCount?: number;
    psychicDistance?: number;
    postDivergence?: number;
    voiceFidelityScore?: number;
    retryDirective?: string;
    details: string;
}

export interface FourGateSuiteResult {
    allPassed: boolean;
    gates: VerificationGateReport[];
    postTelemetry: SceneTelemetryReport;
    retryDirective: string;
}

/** Checks straight and typographic quotation mark parity for Gate 1 dialogue safety. */
export function hasBalancedQuotes(text: unknown): boolean {
    if (!text || typeof text !== 'string') return true;
    const straightQuotes = (text.match(/"/g) || []).length;
    const curlyOpen = (text.match(/“/g) || []).length;
    const curlyClose = (text.match(/”/g) || []).length;
    return straightQuotes % 2 === 0 && curlyOpen === curlyClose;
}

/** Extracts and normalizes surgical XML patch payloads from specialist LLM responses. */
export function extractEditorialPatchPayload(
    rawPatchOutput: unknown,
    transaction: Record<string, unknown> = {}
): EditorialPatchPayload {
    if (!rawPatchOutput || typeof rawPatchOutput !== 'string' || !rawPatchOutput.trim()) {
        return {
            hasLLMOutput: false,
            originalSpanVerifier: String(transaction.verbatimOriginal || '').trim(),
            replacementSpan: '',
            operationType: 'REPLACE_SPAN',
            parseSuccess: false
        };
    }

    let cleaned = rawPatchOutput.trim();
    cleaned = cleaned.replace(/^```(?:xml)?\s*\n?([\s\S]*?)\n?```$/i, '$1').trim();

    let operationType = 'REPLACE_SPAN';
    const opTypeMatch =
        cleaned.match(/<PatchOperation[^>]*\btype=["'](REPLACE_SPAN|INSERT_AFTER|DELETE_SPAN)["']/i) ||
        cleaned.match(/<OperationType>(REPLACE_SPAN|INSERT_AFTER|DELETE_SPAN)<\/OperationType>/i);
    if (opTypeMatch) {
        operationType = opTypeMatch[1].toUpperCase();
    }

    let originalSpanVerifier = '';
    const origVerifierMatch =
        cleaned.match(/<OriginalSpanVerifier>([\s\S]*?)<\/OriginalSpanVerifier>/i) ||
        cleaned.match(/<SearchBlock>([\s\S]*?)<\/SearchBlock>/i) ||
        cleaned.match(/<OriginalSpan>([\s\S]*?)<\/OriginalSpan>/i);
    if (origVerifierMatch) {
        const rawOrig = origVerifierMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1');
        originalSpanVerifier = rawOrig.trim();
    }
    if (!originalSpanVerifier && transaction.verbatimOriginal) {
        originalSpanVerifier = String(transaction.verbatimOriginal).trim();
    }

    let replacementSpan = '';
    let parseSuccess = false;
    const repMatch =
        cleaned.match(/<ReplacementSpan>([\s\S]*?)<\/ReplacementSpan>/i) ||
        cleaned.match(/<ReplaceBlock>([\s\S]*?)<\/ReplaceBlock>/i) ||
        cleaned.match(/<Replacement>([\s\S]*?)<\/Replacement>/i);
    if (repMatch) {
        const rawRep = repMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1');

        if (/<(?:p|s|SceneDocument)\b/i.test(rawRep)) {
            const wrapped = /<SceneDocument>/i.test(rawRep)
                ? rawRep
                : `<SceneDocument>${rawRep}</SceneDocument>`;
            const denorm = denormalizeSceneFromXml(wrapped);
            if (denorm && denorm.trim().length > 0) {
                replacementSpan = denorm.trim();
                parseSuccess = true;
            }
        }
        if (!replacementSpan) {
            const stripped = normalizePreservingNewlines(
                rawRep
                    .replace(/<!--[\s\S]*?-->/g, '')
                    .replace(/<br\s*\/?>/gi, '\n')
                    .replace(/<\/?[a-zA-Z0-9_:-]+(?:\s+[^>]*)?>/g, '')
            );
            if (stripped.length > 0) {
                replacementSpan = stripped;
                parseSuccess = true;
            }
        }
    }

    if (operationType === 'DELETE_SPAN') {
        replacementSpan = '';
        parseSuccess = Boolean(originalSpanVerifier);
    }

    return {
        hasLLMOutput: true,
        originalSpanVerifier,
        replacementSpan,
        operationType,
        parseSuccess
    };
}

const IRREGULAR_PAST: Record<string, string> = {
    be: 'was', begin: 'began', break: 'broke', bring: 'brought', choose: 'chose', come: 'came',
    cry: 'cried', do: 'did', draw: 'drew', drink: 'drank', drive: 'drove', eat: 'ate', fall: 'fell',
    feel: 'felt', fight: 'fought', find: 'found', fly: 'flew', forget: 'forgot', get: 'got',
    give: 'gave', go: 'went', grin: 'grinned', grow: 'grew', have: 'had', hear: 'heard',
    hide: 'hid', hold: 'held', keep: 'kept', know: 'knew', laugh: 'laughed', leave: 'left',
    let: 'let', lie: 'lay', lose: 'lost', make: 'made', mean: 'meant', meet: 'met', nod: 'nodded',
    put: 'put', read: 'read', ride: 'rode', ring: 'rang', rise: 'rose', run: 'ran', say: 'said',
    see: 'saw', seek: 'sought', shake: 'shook', shrug: 'shrugged', shut: 'shut', sing: 'sang',
    sink: 'sank', sit: 'sat', sleep: 'slept', slip: 'slipped', speak: 'spoke', spin: 'spun',
    stand: 'stood', step: 'stepped', stop: 'stopped', swear: 'swore', swim: 'swam', take: 'took',
    tear: 'tore', tell: 'told', think: 'thought', throw: 'threw', wake: 'woke', wear: 'wore',
    weep: 'wept', win: 'won', write: 'wrote'
};

/** Simple past of a bare English verb ("smile" -> "smiled", "run" -> "ran", "cry" -> "cried"). */
export function toSimplePast(verb: string): string {
    const lower = verb.toLowerCase();
    let past = IRREGULAR_PAST[lower];
    if (!past) {
        if (/e$/.test(lower)) past = `${lower}d`;
        else if (/[^aeiou]y$/.test(lower)) past = `${lower.slice(0, -1)}ied`;
        else if (/ed$/.test(lower)) past = lower;
        else past = `${lower}ed`;
    }
    return /^[A-Z]/.test(verb) ? past.charAt(0).toUpperCase() + past.slice(1) : past;
}

/** True when `offset` in `text` is the start of a sentence (start of text, or after . ! ? and space). */
function startsSentence(text: string, offset: number): boolean {
    const before = text.slice(0, offset).replace(/["'“‘(\s]+$/, '');
    return before.length === 0 || /[.!?…]["'”’)]*$/.test(before);
}

/** Sentence openers that can be lowercased when two sentences are joined with ", and". */
const JOINABLE_OPENERS = new Set([
    'The', 'A', 'An', 'He', 'She', 'It', 'They', 'We', 'You', 'His', 'Her', 'Its', 'Their', 'Our',
    'This', 'That', 'These', 'Those', 'There', 'Then', 'Now', 'Somewhere', 'Something', 'Nothing',
    'Everything', 'Someone', 'Nobody', 'Outside', 'Inside', 'Below', 'Above'
]);

/** Deterministic offline/fallback voice-safe surgical repair with attempt-based escalation. */
export function buildDeterministicSurgicalRepair(
    originalText: unknown,
    _transaction?: Record<string, unknown>,
    attempt = 1,
    _priorFeedback: GateFeedbackContext | null = null
): string {
    void _transaction;
    void _priorFeedback;
    let text = String(originalText || '').trim();
    if (!text) return text;

    if (/\ba\s+testament\s+to\b/i.test(text)) {
        text = text
            .replace(/\bwas\s+a\s+testament\s+to\b/gi, 'exposed')
            .replace(/\ba\s+testament\s+to\b/gi, 'proof of');
    }
    if (/\ba\s+tapestry\s+of\b|\btapestry\s+of\b/i.test(text)) {
        text = text.replace(/\ba\s+tapestry\s+of\s+/gi, 'a ').replace(/\btapestry\s+of\s+/gi, '');
    }
    if (/\bcouldn['’]t\s+help\s+but\s+(\w+)/i.test(text)) {
        text = text.replace(/\bcouldn['’]t\s+help\s+but\s+(\w+)/gi, (_m, verb: string) =>
            toSimplePast(verb)
        );
    }
    if (/\b(?:the\s+)?palpable\s+tension\b/i.test(text)) {
        text = text.replace(/\b(?:the\s+)?palpable\s+tension\b/gi, 'the silence between them');
    }
    if (/\ba\s+shiver\s+ran\s+down\s+\w+\s+spine\b/i.test(text)) {
        text = text.replace(
            /\ba\s+shiver\s+ran\s+down\s+\w+\s+spine\b/gi,
            'the air turned cold against the back of the neck'
        );
    }
    text = text
        .replace(/^(?:Certainly!|Absolutely!|Of course!|Great question[!.])\s*/i, '')
        .replace(
            /^(?:Here is the (?:revised|polished|updated)\s+(?:passage|paragraph|prose|scene)[^:\n]*:\s*)/i,
            ''
        );

    text = text
        .replace(
            /\b(?:He|She|They|I)\s+(?:saw|noticed|watched|observed)\s+(?:that\s+)?the\s+/gi,
            (_match: string, offset: number, whole: string) =>
                startsSentence(whole, offset) ? 'The ' : 'the '
        )
        .replace(/\b(?:he|she|they|i)\s+felt\s+a\s+sudden\s+/gi, 'a sharp ')
        .replace(/\b(?:He|She|They)\s+realized\s+that\s+/gi, '');

    if (attempt >= 2) {
        text = text
            .replace(/\b(?:he|she|they|i)\s+(?:wondered|seemed|knew|sensed|thought)\s+(?:if|that)?\s*/gi, '')
            .replace(/\b(?:just|really|quite|very|suddenly|almost|somewhat)\s+/gi, '')
            .replace(/\b(?:started|began)\s+to\s+(\w+)/gi, (_m, verb: string) =>
                toSimplePast(verb)
            );
    }

    if (text === String(originalText || '').trim()) {
        const restructureLine = (line: string): string => {
            const sents = splitProseIntoSentences(line);
            if (sents.length >= 2) {
                if (attempt === 3) {
                    // Joining two sentences means lowercasing the second one's first word, which
                    // is only safe for ordinary function words. "I" and names stay capitalised,
                    // so in that case leave the sentences as they are.
                    const firstWord = (sents[1].match(/^[A-Za-z]+/) || [''])[0];
                    if (!/^[.!?]$/.test(sents[0].trim().slice(-1)) || !JOINABLE_OPENERS.has(firstWord)) {
                        return line;
                    }
                    sents[0] = sents[0].replace(/[.!?]\s*$/, ', and ');
                    let combined = sents[0] + sents[1].charAt(0).toLowerCase() + sents[1].slice(1);
                    if (sents.length > 2) combined += ' ' + sents.slice(2).join(' ');
                    return combined;
                }
                sents[0] = sents[0]
                    .replace(/\s+very\s+/gi, ' ')
                    .replace(/\s+suddenly\s+/gi, ' ');
                return sents.join(' ');
            } else if (attempt >= 2 && line.length > 20) {
                return line.replace(/,\s*(?:feeling|knowing|wondering)\s+[^.!?]+([.!?])$/i, '$1');
            }
            return line;
        };
        text = text.includes('\n')
            ? text
                  .split('\n')
                  .map((part) => (part.trim() ? restructureLine(part) : ''))
                  .join('\n')
            : restructureLine(text);
    }

    return normalizePreservingNewlines(text);
}
