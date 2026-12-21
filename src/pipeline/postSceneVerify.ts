/**
 * @module pipeline/postSceneVerify
 * Universal deterministic verification & usage-feedback helpers for post-scene archival:
 * quote-evidence grounding, custody-target mismatch warnings, and canon salience feedback.
 */

import { textMatchesEntityLabel } from '@/domain/memory';
import { searchTokens } from '@/domain/lore/searchTokens';
import type { TrackedEntity, UnifiedStoryMemory } from '@/types';

/** Normalizes quotes, dashes, punctuation, and whitespace for fuzzy verbatim checks. */
export function normalizeForQuoteMatch(text: string): string {
    return String(text || '')
        .toLowerCase()
        .replace(/[‘’`]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/[—–]/g, ' ')
        .replace(/[^a-z0-9'\s]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export type QuoteGroundingStatus = 'empty' | 'grounded' | 'paraphrase' | 'ungrounded';

const QUOTE_STOP_WORDS = new Set([
    'the', 'and', 'for', 'that', 'this', 'with', 'from', 'was', 'were', 'are',
    'his', 'her', 'its', 'their', 'she', 'him', 'has', 'had', 'have', 'not',
    'but', 'into', 'out', 'off', 'over', 'back', 'then', 'than'
]);

/**
 * Classifies how strongly `quote` is grounded in `proseText`:
 * - `empty`: omitted quote (backward-compatible pass)
 * - `grounded`: exact normalized substring, ordered ellipsis match, or >= 75% local window hit
 * - `paraphrase`: 40–74% content-token overlap in a local window (warn, do not drop)
 * - `ungrounded`: < 40% overlap (likely fabricated — safe to reject)
 */
export function assessQuoteEvidenceInProse(
    quote: string | null | undefined,
    proseText: string
): QuoteGroundingStatus {
    const raw = String(quote || '').trim();
    if (!raw) return 'empty';
    const normProse = normalizeForQuoteMatch(proseText);
    if (!normProse) return 'ungrounded';

    const segments = raw
        .split(/\s*(?:\.{3}|…)\s*/)
        .map(normalizeForQuoteMatch)
        .filter((s) => s.length >= 4);
    if (segments.length === 0) return 'empty';

    let searchFrom = 0;
    let allExact = true;
    for (const seg of segments) {
        const idx = normProse.indexOf(seg, searchFrom);
        if (idx === -1) {
            allExact = false;
            break;
        }
        searchFrom = idx + seg.length;
    }
    if (allExact) return 'grounded';

    const allTokens = normalizeForQuoteMatch(raw)
        .split(' ')
        .filter((t) => t.length >= 3);
    const contentTokens = allTokens.filter((t) => !QUOTE_STOP_WORDS.has(t));
    const qTokens = contentTokens.length > 0 ? contentTokens : allTokens;
    if (qTokens.length === 0) return 'empty';

    const pTokens = normProse.split(' ');
    const qSet = new Set(qTokens);
    const windowSize = Math.max(allTokens.length * 3, 28);
    let bestHits = 0;

    if (pTokens.length <= windowSize) {
        const pSet = new Set(pTokens);
        for (const t of qSet) {
            if (pSet.has(t)) bestHits++;
        }
    } else {
        const counts = new Map<string, number>();
        let matched = 0;
        for (let i = 0; i < pTokens.length; i++) {
            const addTok = pTokens[i];
            if (qSet.has(addTok)) {
                const c = counts.get(addTok) || 0;
                counts.set(addTok, c + 1);
                if (c === 0) matched++;
            }
            if (i >= windowSize) {
                const remTok = pTokens[i - windowSize];
                if (qSet.has(remTok)) {
                    const c = (counts.get(remTok) || 1) - 1;
                    counts.set(remTok, c);
                    if (c === 0) matched--;
                }
            }
            if (matched > bestHits) bestHits = matched;
        }
    }

    const ratio = bestHits / qSet.size;
    if (ratio >= 0.75) return 'grounded';
    if (ratio >= 0.4) return 'paraphrase';
    return 'ungrounded';
}

/** Returns true unless `quote` is strictly `ungrounded` in `proseText` (avoids dropping valid paraphrases). */
export function verifyQuoteEvidenceInProse(
    quote: string | null | undefined,
    proseText: string
): boolean {
    return assessQuoteEvidenceInProse(quote, proseText) !== 'ungrounded';
}

/**
 * Checks whether a `custody_transfer`'s quote names a different tracked entity than the
 * chosen holder (warning only, never dropping valid pronoun-based transfers).
 */
export function checkCustodyQuoteMismatch(
    memory: UnifiedStoryMemory,
    objectEnt: TrackedEntity,
    toHolderEnt: TrackedEntity,
    fromHolderId: string | null,
    quote: string | undefined,
    diagnostics: string[]
): void {
    const cleanQuote = String(quote || '').trim();
    if (cleanQuote.length < 8) return;

    const targetAncestors = new Set<string>([toHolderEnt.id, objectEnt.id]);
    if (fromHolderId) targetAncestors.add(fromHolderId);
    let cur: string | null | undefined = toHolderEnt.parent_place_id;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
        seen.add(cur);
        targetAncestors.add(cur);
        const parentEnt: TrackedEntity | undefined = memory.entities[cur];
        cur = parentEnt?.parent_place_id;
    }

    const mentionsEntity = (ent: TrackedEntity): boolean =>
        [ent.canonical_name, ...ent.aliases].some((lbl) => textMatchesEntityLabel(cleanQuote, lbl));

    if (mentionsEntity(toHolderEnt)) return;

    for (const ent of Object.values(memory.entities)) {
        if (!ent || ent.merged_into_id || targetAncestors.has(ent.id)) continue;
        if (ent.primitive !== 'place' && ent.primitive !== 'character_ref') continue;
        if (mentionsEntity(ent)) {
            diagnostics.push(
                `Custody target check: ${objectEnt.id} transferred to ${toHolderEnt.id}, but quote names ${ent.id} ("${cleanQuote.slice(0, 60)}").`
            );
            return;
        }
    }
}

const USAGE_FEEDBACK_STOP_WORDS = new Set([
    'about', 'across', 'after', 'again', 'against', 'almost', 'along', 'already', 'always',
    'another', 'anyone', 'anything', 'arms', 'around', 'back', 'because', 'before', 'behind',
    'beside', 'between', 'body', 'call', 'called', 'calls', 'close', 'closed', 'closes',
    'cold', 'dark', 'days', 'door', 'down', 'early', 'enough', 'even', 'evening', 'every',
    'everyone', 'everything', 'eyes', 'face', 'feel', 'feels', 'feet', 'felt', 'first',
    'floor', 'foot', 'front', 'give', 'gives', 'glass', 'hand', 'hands', 'head', 'here',
    'hold', 'holding', 'home', 'hour', 'hours', 'house', 'inside', 'into', 'keep', 'keeps',
    'knew', 'know', 'knows', 'last', 'late', 'left', 'legs', 'light', 'line', 'long', 'look',
    'looked', 'looking', 'made', 'make', 'makes', 'minute', 'minutes', 'more', 'morning',
    'much', 'need', 'needs', 'never', 'next', 'night', 'nobody', 'nothing', 'once', 'only',
    'onto', 'open', 'opens', 'other', 'outside', 'over', 'people', 'place', 'places', 'quiet',
    'right', 'road', 'room', 'said', 'same', 'says', 'seem', 'seems', 'side', 'since', 'sits',
    'sitting', 'someone', 'something', 'stands', 'standing', 'still', 'table', 'take', 'takes',
    'taking', 'tell', 'tells', 'than', 'that', 'their', 'them', 'then', 'there', 'they',
    'thing', 'things', 'this', 'through', 'time', 'today', 'told', 'tomorrow', 'tonight',
    'turn', 'turned', 'turns', 'under', 'very', 'voice', 'walk', 'walks', 'walking', 'wall',
    'want', 'wanted', 'wants', 'warm', 'week', 'were', 'what', 'when', 'where', 'which',
    'while', 'with', 'without', 'work', 'worked', 'would', 'yesterday'
]);

/**
 * Updates `times_injected`, `times_referenced`, `last_used_coord`, and gentle salience
 * feedback on canon entries that were injected into the scene prompt before drafting.
 * Excludes generic narrative stopwords and active cast names to prevent inflated counts.
 */
export function updateCanonUsageFeedback(
    memory: UnifiedStoryMemory,
    injectedCanonIds: readonly string[],
    proseText: string,
    sceneCoord: string,
    castNames: readonly string[] = []
): number {
    if (!Array.isArray(injectedCanonIds) || injectedCanonIds.length === 0) return 0;
    const proseTokens = new Set(searchTokens(proseText || ''));
    const ignored = new Set<string>(USAGE_FEEDBACK_STOP_WORDS);
    for (const fullName of castNames) {
        for (const tok of searchTokens(fullName)) {
            if (tok.length >= 3) ignored.add(tok);
        }
    }
    let referencedCount = 0;
    const uniqueIds = new Set(injectedCanonIds);

    for (const id of uniqueIds) {
        const entry = memory.canon_entries.find((c) => c.id === id && c.status === 'active');
        if (!entry) continue;
        entry.times_injected = (entry.times_injected || 0) + 1;

        const keyTokens = Array.from(
            new Set(
                searchTokens(`${entry.topic || ''} ${entry.statement}`).filter(
                    (t) => t.length >= 4 && !ignored.has(t)
                )
            )
        );
        if (keyTokens.length === 0 || proseTokens.size === 0) continue;

        let shared = 0;
        for (const tok of keyTokens) {
            if (proseTokens.has(tok)) shared++;
        }
        const minNeeded = Math.min(3, keyTokens.length);
        const ratio = shared / keyTokens.length;
        if (shared >= minNeeded && (ratio >= 0.35 || shared >= 4)) {
            entry.times_referenced = (entry.times_referenced || 0) + 1;
            entry.last_used_coord = sceneCoord;
            entry.salience = Math.min(1, Number(((entry.salience || 0.55) + 0.03).toFixed(3)));
            referencedCount++;
        } else if (
            entry.authority === 'prose_derived' &&
            (entry.times_injected || 0) >= 6 &&
            (entry.times_referenced || 0) === 0
        ) {
            entry.salience = Math.max(0.2, Number(((entry.salience || 0.55) - 0.02).toFixed(3)));
        }
    }
    return referencedCount;
}
