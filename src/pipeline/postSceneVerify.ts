/**
 * @module pipeline/postSceneVerify
 * Universal deterministic verification & usage-feedback helpers for post-scene archival:
 * quote-evidence grounding, custody-target mismatch warnings, and canon salience feedback.
 */

import { commitSlotUpdate, resolvePinnedFlag, textMatchesEntityLabel } from '@/domain/memory';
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
 * Escapes unescaped interior double-quotes and raw newlines/tabs inside JSON string literals
 * produced by local/hosted LLMs (e.g. `"quote_evidence": "He said "no" quietly."`).
 */
function repairUnescapedJsonStrings(input: string): string {
    let out = '';
    let inString = false;
    let escaped = false;
    for (let i = 0; i < input.length; i += 1) {
        const ch = input[i];
        if (!inString) {
            if (ch === '"') inString = true;
            out += ch;
            continue;
        }
        if (escaped) {
            out += ch;
            escaped = false;
            continue;
        }
        if (ch === '\\') {
            out += ch;
            escaped = true;
            continue;
        }
        if (ch === '\n') {
            out += '\\n';
            continue;
        }
        if (ch === '\r') {
            continue;
        }
        if (ch === '\t') {
            out += '\\t';
            continue;
        }
        if (ch === '"') {
            // Peek ahead past spaces/tabs/newlines to determine if this closes the JSON string.
            let j = i + 1;
            while (j < input.length && (input[j] === ' ' || input[j] === '\t' || input[j] === '\r' || input[j] === '\n')) {
                j += 1;
            }
            const next = j < input.length ? input[j] : '';
            const isClosingQuote =
                next === '' || next === ',' || next === '}' || next === ']' || next === ':';
            if (isClosingQuote) {
                inString = false;
                out += ch;
            } else {
                out += '\\"';
            }
            continue;
        }
        out += ch;
    }
    return out;
}

/** Minimal deterministic cleanup for stray LLM JSON punctuation artifacts (e.g. `",",`, trailing commas, unescaped inner quotes). */
export function sanitizeArchivistJsonCandidate(candidate: string): string {
    const punctCleaned = candidate
        .replace(/",\s*",(?=\s*\r?\n\s*"[a-zA-Z0-9_]+"\s*:)/g, '",')
        .replace(/,\s*([}\]])/g, '$1');
    return repairUnescapedJsonStrings(punctCleaned);
}

/** Parses JSON strictly first, falling back once to deterministic punctuation cleanup. */
export function tryParseJsonWithSanitize<T>(candidate: string): T | null {
    const trimmed = candidate.trim();
    if (!trimmed) return null;
    try {
        return JSON.parse(trimmed) as T;
    } catch {
        try {
            return JSON.parse(sanitizeArchivistJsonCandidate(trimmed)) as T;
        } catch {
            return null;
        }
    }
}

const RESTORED_SLOT_DEFAULTS: Readonly<Record<string, ReadonlySet<string>>> = {
    access_state: new Set(['open']),
    passability: new Set(['open']),
    condition: new Set(['intact']),
    structural_condition: new Set(['intact'])
};

const HAZARD_TRAIT_CANON_RX =
    /\b(?:stuck|jammed|locked|barricaded|sealed|blocked|obstructed|impassable|broken|damaged|disabled|collapsed|flooded|burned|ruined|closed|unopened)\b/i;

/**
 * Resolves open `hazard` flags and supersedes conflicting `prose_derived` `item_trait` canon
 * anchored to `entityId` when a state slot reverts to an open/intact baseline value.
 * Never mutates `user_canon`.
 */
export function retireContradictedHazardsAndCanon(
    memory: UnifiedStoryMemory,
    entityId: string,
    slotKey: string,
    newValue: string,
    sceneCoord: string,
    diagnostics: string[]
): void {
    const restoredSet = RESTORED_SLOT_DEFAULTS[slotKey];
    if (!restoredSet || !restoredSet.has(String(newValue || '').trim().toLowerCase())) return;

    for (const flag of memory.pinned_flags) {
        if (flag.resolved_at_coord !== null) continue;
        if (flag.entity_id !== entityId || flag.flag_kind !== 'hazard') continue;
        resolvePinnedFlag(memory, flag.id, sceneCoord);
        diagnostics.push(
            `Auto-resolved hazard flag ${flag.id} after ${entityId}.${slotKey}=${newValue}.`
        );
    }
    for (const entry of memory.canon_entries) {
        if (entry.status !== 'active' || entry.authority !== 'prose_derived') continue;
        if (entry.primary_entity_id !== entityId || entry.facet !== 'item_trait') continue;
        if (!HAZARD_TRAIT_CANON_RX.test(`${entry.topic || ''} ${entry.statement}`)) continue;
        entry.status = 'superseded';
        diagnostics.push(
            `Auto-superseded stale item_trait canon ${entry.id} after ${entityId}.${slotKey}=${newValue}.`
        );
    }
}

/** Computes token Jaccard overlap between two flag statements (tokens >= 3 chars). */
export function statementTokenJaccard(a: string, b: string): number {
    const tok = (s: string) =>
        new Set(
            String(s || '')
                .toLowerCase()
                .split(/[^a-z0-9]+/)
                .filter((t) => t.length >= 3)
        );
    const sa = tok(a);
    const sb = tok(b);
    if (sa.size === 0 || sb.size === 0) return 0;
    let shared = 0;
    for (const w of sa) if (sb.has(w)) shared++;
    return shared / (sa.size + sb.size - shared);
}

/** Reconciles open `custody_state='carried'` to `'stored'` when transferred onto a place entity. */
export function reconcileCustodySlotAfterPlaceTransfer(
    memory: UnifiedStoryMemory,
    objectId: string,
    holderId: string,
    custodyStateSetThisScene: ReadonlySet<string>,
    sceneCoord: string,
    effectiveStoryDay: number,
    quoteEvidence: string | undefined,
    diagnostics: string[]
): void {
    const holderEnt = memory.entities[holderId];
    if (holderEnt?.primitive !== 'place' || custodyStateSetThisScene.has(objectId)) return;
    const headId = memory.active_heads[`${objectId}::custody_state`];
    const curSlot = headId ? memory.state_slots.find((s) => s.id === headId) : undefined;
    if (!curSlot || curSlot.valid_until_coord !== null || curSlot.value !== 'carried') return;
    commitSlotUpdate(
        memory,
        {
            entity_id: objectId,
            slot_key: 'custody_state',
            value: 'stored',
            detail_note: `Placed at ${holderEnt.canonical_name}`,
            quote_evidence: quoteEvidence
        },
        sceneCoord,
        effectiveStoryDay
    );
    diagnostics.push(`Reconciled ${objectId}.custody_state carried -> stored after transfer to ${holderId}.`);
}

/** Logs diagnostics when Call 2 explicitly marks an object `'carried'` while attached to a place. */
export function warnCustodyStateMismatches(
    memory: UnifiedStoryMemory,
    custodyStateSetThisScene: ReadonlySet<string>,
    diagnostics: string[]
): void {
    for (const oid of custodyStateSetThisScene) {
        const ent = memory.entities[oid];
        const headId = memory.active_heads[`${oid}::custody_state`];
        const curSlot = headId ? memory.state_slots.find((s) => s.id === headId) : undefined;
        const holderEnt = ent?.attached_to ? memory.entities[ent.attached_to] : undefined;
        if (curSlot?.value === 'carried' && holderEnt?.primitive === 'place') {
            diagnostics.push(`Custody/state mismatch: ${oid}.custody_state=carried while attached_to=${holderEnt.id}.`);
        }
    }
}

const AWAY_STATUS_VALUES = new Set(['traveling', 'absent', 'detained', 'missing', 'deceased']);

/** Collects object IDs with a same-scene `custody_transfer` targeting a `character_ref`. */
export function collectSameSceneCharTransferIds(
    memory: UnifiedStoryMemory,
    transfers: ReadonlyArray<{ object_id?: string; to_holder_id?: string }> | undefined,
    resolveEntity: (rawId?: string | null) => string | null
): Set<string> {
    const ids = new Set<string>();
    for (const tr of Array.isArray(transfers) ? transfers : []) {
        const oid = resolveEntity(tr.object_id);
        const hid = resolveEntity(tr.to_holder_id);
        if (oid && hid && memory.entities[hid]?.primitive === 'character_ref') ids.add(oid);
    }
    return ids;
}

/**
 * Prevents impossible `custody_state='carried'` writes: vehicles cannot be carried,
 * and place-attached objects cannot be marked carried unless a same-scene custody transfer
 * moves them to a character (or container carried by one).
 */
export function canSetCustodyCarried(
    memory: UnifiedStoryMemory,
    targetEnt: TrackedEntity,
    sameSceneCharTransferIds: ReadonlySet<string>
): { ok: boolean; reason?: string } {
    if (targetEnt.subtype === 'vehicle') {
        return {
            ok: false,
            reason: `Rejected slot_update (${targetEnt.id}.custody_state=carried): vehicles cannot be carried.`
        };
    }
    const holder = targetEnt.attached_to ? memory.entities[targetEnt.attached_to] : undefined;
    if (holder?.primitive === 'place' && !sameSceneCharTransferIds.has(targetEnt.id)) {
        return {
            ok: false,
            reason: `Rejected slot_update (${targetEnt.id}.custody_state=carried): still attached to place ${holder.id} with no character pickup transfer.`
        };
    }
    return { ok: true };
}

/** Returns the active non-present `away_status` value for a character entity, or null when present/unspecified. */
export function getEntityAwayStatus(memory: UnifiedStoryMemory, entityId: string): string | null {
    const ent = memory.entities[entityId];
    if (!ent || ent.primitive !== 'character_ref') return null;
    const headId = memory.active_heads[`${entityId}::away_status`];
    if (!headId) return null;
    const slot = memory.state_slots.find((s) => s.id === headId && s.valid_until_coord === null);
    if (!slot) return null;
    const val = String(slot.value || '').trim().toLowerCase();
    return AWAY_STATUS_VALUES.has(val) ? val : null;
}

/** Returns true when `quote` explicitly names `ent` via canonical name or any registered alias. */
export function quoteMentionsEntity(quote: string | undefined, ent: TrackedEntity): boolean {
    const cleanQuote = String(quote || '').trim();
    if (!cleanQuote) return false;
    return [ent.canonical_name, ...ent.aliases].some((lbl) => textMatchesEntityLabel(cleanQuote, lbl));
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
        } else if (entry.authority === 'prose_derived') {
            const injected = entry.times_injected || 0;
            const referenced = entry.times_referenced || 0;
            if (injected >= 6 && referenced === 0) {
                entry.salience = Math.max(0.15, Number(((entry.salience || 0.55) - 0.04).toFixed(3)));
            } else if (injected >= 10 && referenced / injected <= 0.1) {
                entry.salience = Math.max(0.15, Number(((entry.salience || 0.55) - 0.03).toFixed(3)));
            }
        }
    }
    return referencedCount;
}
