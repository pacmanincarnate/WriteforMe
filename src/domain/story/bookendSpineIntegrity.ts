/**
 * @module domain/story/bookendSpineIntegrity
 * Programmatic integrity audit and per-target neighbor boundary formatting for Bookends
 * `planSpine` rounds so sequence anchors never duplicate each other, open on the closing scene,
 * open/close on the same event, or rewind to a non-adjacent earlier sequence.
 */

import { escapeXml } from '@/utils';
import type { BookendsShape, SpineEntry, StoryDestination } from './bookends';

export type SpineIntegrityViolationKind =
    | 'opens_on_closing_scene'
    | 'duplicate_anchor'
    | 'static_sequence'
    | 'non_adjacent_rewind';

export interface SpineIntegrityViolation {
    kind: SpineIntegrityViolationKind;
    sequenceNumber: number;
    conflictingSequence?: number;
    detail: string;
}

const AUDIT_STOPWORDS = new Set(
    (
        'about above after again against also among another around because been before being below between both ' +
        'could does doing down during each every from further have having here hers herself himself into itself ' +
        'just more most much must never once only other ours ourselves over same shall should some such than that ' +
        'their theirs them themselves then there these they this those through under until upon very were what ' +
        'when where which while whom whose will with within without would your yours yourself opens closes scene sequence'
    ).split(' ')
);

const CONTENT_TOKEN = /[a-z0-9]{4,}/g;

function stemToken(word: string): string {
    return word.replace(/ies$/, 'y').replace(/(?:ing|ed|es|s|'s|’s)$/, '');
}

function contentTokenSet(text: string): Set<string> {
    const normalized = String(text || '').toLowerCase().replace(/['’]s\b/g, '');
    const tokens = new Set<string>();
    for (const raw of normalized.match(CONTENT_TOKEN) || []) {
        if (AUDIT_STOPWORDS.has(raw)) continue;
        const stemmed = stemToken(raw);
        if (stemmed.length >= 3) tokens.add(stemmed);
    }
    return tokens;
}

function tokenOverlap(a: Set<string>, b: Set<string>): { ratio: number; minSize: number } {
    const minSize = Math.min(a.size, b.size);
    if (minSize === 0) return { ratio: 0, minSize: 0 };
    let shared = 0;
    for (const tok of a) {
        if (b.has(tok)) shared += 1;
    }
    return { ratio: shared / minSize, minSize };
}

/**
 * Audits candidate spine entries from a `planSpine` round against `existingSpine`, `destination`,
 * and `shape`. Short synthetic fixtures (`minSize < 4`) are skipped to avoid false positives.
 */
export function auditBookendSpineIntegrity(
    entries: readonly SpineEntry[],
    existingSpine: readonly SpineEntry[],
    destination: StoryDestination,
    shape: BookendsShape
): SpineIntegrityViolation[] {
    const violations: SpineIntegrityViolation[] = [];
    const closingTokens = contentTokenSet(destination.closing.event);
    const firstTurnTokens = contentTokenSet(destination.opening.event);

    const byNumber = new Map<number, SpineEntry>();
    for (const e of existingSpine) byNumber.set(e.number, e);
    for (const e of entries) byNumber.set(e.number, e);
    const allEntries = [...byNumber.values()].sort((a, b) => a.number - b.number);

    const tokensByNumber = new Map<number, { opens: Set<string>; closes: Set<string>; both: Set<string> }>();
    for (const e of allEntries) {
        tokensByNumber.set(e.number, {
            opens: contentTokenSet(e.opens),
            closes: contentTokenSet(e.closes),
            both: contentTokenSet(`${e.opens} ${e.closes}`)
        });
    }

    const flaggedDuplicates = new Set<string>();

    for (const entry of entries) {
        const entryToks = tokensByNumber.get(entry.number);
        if (!entryToks) continue;

        // 1. Opening on the book's closing scene
        const closingMatch = tokenOverlap(entryToks.opens, closingTokens);
        if (closingMatch.minSize >= 4 && closingMatch.ratio >= 0.55) {
            violations.push({
                kind: 'opens_on_closing_scene',
                sequenceNumber: entry.number,
                detail: `Sequence ${entry.number} <opens> prematurely stages <closing_scene> instead of opening on an earlier setup event.`
            });
        }

        // 2. Static sequence (opens and closes on the same event)
        const staticMatch = tokenOverlap(entryToks.opens, entryToks.closes);
        if (staticMatch.minSize >= 4 && staticMatch.ratio >= 0.75) {
            violations.push({
                kind: 'static_sequence',
                sequenceNumber: entry.number,
                detail: `Sequence ${entry.number} opens and closes on essentially the same event instead of advancing the plot.`
            });
        }

        // 3. Duplicate anchor with any other sequence
        for (const other of allEntries) {
            if (other.number === entry.number) continue;
            const pairKey = `${Math.min(entry.number, other.number)}:${Math.max(entry.number, other.number)}`;
            if (flaggedDuplicates.has(pairKey)) continue;
            const otherToks = tokensByNumber.get(other.number);
            if (!otherToks) continue;

            const opensDup = tokenOverlap(entryToks.opens, otherToks.opens);
            const closesDup = tokenOverlap(entryToks.closes, otherToks.closes);
            const combinedDup = tokenOverlap(entryToks.both, otherToks.both);
            const isAdjacent = Math.abs(entry.number - other.number) === 1;

            // Two distinct sequences must never open on the same event OR close on the same event,
            // even if their opposite ends differ.
            const opensMatch = opensDup.minSize >= 4 && opensDup.ratio >= 0.60;
            const closesMatch = closesDup.minSize >= 4 && closesDup.ratio >= 0.60;
            // Adjacent sequences legitimately share their seam (N.opens continues from (N-1).closes),
            // so only flag combined overlap on non-adjacent sequences; on adjacent pairs also catch A->B / B->A loops.
            const adjacentLoop =
                isAdjacent &&
                (() => {
                    const cross1 = tokenOverlap(entryToks.opens, otherToks.closes);
                    const cross2 = tokenOverlap(entryToks.closes, otherToks.opens);
                    return (
                        cross1.minSize >= 4 &&
                        cross2.minSize >= 4 &&
                        cross1.ratio >= 0.60 &&
                        cross2.ratio >= 0.60
                    );
                })();
            const combinedMatch = !isAdjacent && combinedDup.minSize >= 6 && combinedDup.ratio >= 0.72;

            if (opensMatch || closesMatch || adjacentLoop || combinedMatch) {
                flaggedDuplicates.add(pairKey);
                violations.push({
                    kind: 'duplicate_anchor',
                    sequenceNumber: entry.number,
                    conflictingSequence: other.number,
                    detail: `Sequence ${entry.number} duplicates Sequence ${other.number}'s ${opensMatch && !closesMatch ? '<opens>' : closesMatch && !opensMatch ? '<closes>' : 'anchor'} instead of covering its own distinct arc.`
                });
            }
        }

        // 4. Non-adjacent rewind (e.g. Sequence 3 opening on Sequence 1/first_turn or Sequence N opening on N-2)
        if (entry.number > shape.first) {
            const firstTurnRewind = tokenOverlap(entryToks.opens, firstTurnTokens);
            if (firstTurnRewind.minSize >= 4 && firstTurnRewind.ratio >= 0.60) {
                violations.push({
                    kind: 'non_adjacent_rewind',
                    sequenceNumber: entry.number,
                    conflictingSequence: shape.first,
                    detail: `Sequence ${entry.number} <opens> rewinds to <first_turn> (Sequence ${shape.first}) instead of advancing from Sequence ${entry.number - 1}.`
                });
                continue;
            }
        }

        const prevAdjacent = byNumber.get(entry.number - 1);
        const prevAdjacentCloses = prevAdjacent ? tokensByNumber.get(prevAdjacent.number)?.closes : undefined;
        const matchesAdjacentPrev = prevAdjacentCloses
            ? (() => {
                  const m = tokenOverlap(entryToks.opens, prevAdjacentCloses);
                  return m.minSize >= 4 && m.ratio >= 0.60;
              })()
            : false;

        if (!matchesAdjacentPrev) {
            for (const earlier of allEntries) {
                if (earlier.number >= entry.number - 1) continue;
                const earlierCloses = tokensByNumber.get(earlier.number)?.closes;
                if (!earlierCloses) continue;
                const rewindMatch = tokenOverlap(entryToks.opens, earlierCloses);
                if (rewindMatch.minSize >= 4 && rewindMatch.ratio >= 0.60) {
                    violations.push({
                        kind: 'non_adjacent_rewind',
                        sequenceNumber: entry.number,
                        conflictingSequence: earlier.number,
                        detail: `Sequence ${entry.number} <opens> rewinds to Sequence ${earlier.number}'s <closes> instead of continuing forward from Sequence ${entry.number - 1}.`
                    });
                    break;
                }
            }
        }
    }

    return violations;
}

/**
 * Formats explicit per-target neighbor contracts (`<anchor_boundaries>`) for a `planSpine` round
 * so the model sees exact `<opens_must>` and `<closes_must>` boundaries for every requested sequence,
 * including Trigger-vs-Reaction seam handoffs and intra-round chronological chaining.
 */
export function formatRoundTargetsXml(
    round: readonly number[],
    existingSpine: readonly SpineEntry[],
    destination: StoryDestination,
    shape: BookendsShape
): string {
    if (round.length === 0) return '';
    const byNum = new Map<number, SpineEntry>(existingSpine.map((e) => [e.number, e]));
    const roundSet = new Set(round);
    const targets = round.map((num) => {
        const prev = byNum.get(num - 1);
        const next = byNum.get(num + 1);
        let opensMust: string;
        if (num === shape.first) {
            opensMust = `Open directly on <first_turn>: "${destination.opening.event}"`;
        } else if (prev) {
            opensMust = `Continue directly from Sequence ${num - 1}'s <closes> in its immediate aftermath/reaction without re-staging that trigger event: "${prev.closes}"`;
        } else if (roundSet.has(num - 1)) {
            opensMust = `Continue directly from Sequence ${num - 1}'s <closes> (anchored above in this round) in its immediate aftermath/reaction without re-staging that trigger event.`;
        } else {
            opensMust = `Open on a distinct event AFTER Sequence ${shape.first} and BEFORE Sequence ${num}'s <closes> (never on <closing_scene> or an earlier non-adjacent sequence).`;
        }

        let closesMust: string;
        if (num === shape.count) {
            closesMust = `Close directly on <closing_scene>: "${destination.closing.event}"`;
        } else if (num === shape.midpoint) {
            closesMust = `Close directly on <midpoint>: "${destination.midpoint.event}"`;
        } else if (next) {
            closesMust = `Lead directly into Sequence ${num + 1}'s <opens> as the trigger beat: "${next.opens}"`;
        } else if (roundSet.has(num + 1)) {
            closesMust = `Close on a distinct trigger beat that leads directly into Sequence ${num + 1}'s <opens> below.`;
        } else {
            closesMust = `Close on a distinct turning-point trigger BEFORE Sequence ${num + 1} (distinct from <opens>).`;
        }

        return `  <target sequence="${num}">
    <opens_must>${escapeXml(opensMust)}</opens_must>
    <closes_must>${escapeXml(closesMust)}</closes_must>
  </target>`;
    });

    return `<anchor_boundaries>
${targets.join('\n')}
  <never_do>Never open any sequence on <closing_scene>, never duplicate another sequence's <opens> or <closes>, never open and close on the same event, and never rewind to a non-adjacent earlier sequence.</never_do>
</anchor_boundaries>`;
}

const AFTERMATH_PREFIX_RE = /^(?:in the immediate aftermath|immediately following|picking up (?:directly )?after|moments after|following the)\b/i;

/**
 * Deterministic post-pass run before saving `story.bookends.spine`.
 * 1. Drops any residual duplicate/looping later anchor that would trap downstream planners.
 * 2. Prevents verbatim seam cloning (`N.opens` === `(N-1).closes`) from causing double-dramatization
 *    by framing identical seam openings as the immediate aftermath/reaction.
 */
export function reconcileSpineSeams(
    spine: readonly SpineEntry[],
    destination: StoryDestination,
    shape: BookendsShape
): SpineEntry[] {
    if (spine.length === 0) return [];
    const sorted = [...spine]
        .sort((a, b) => a.number - b.number)
        .map((e) => ({ ...e }));

    const kept: SpineEntry[] = [];
    for (const entry of sorted) {
        const violations = auditBookendSpineIntegrity([entry], kept, destination, shape);
        const hasFatal = violations.some(
            (v) =>
                v.kind === 'opens_on_closing_scene' ||
                v.kind === 'duplicate_anchor' ||
                v.kind === 'static_sequence' ||
                v.kind === 'non_adjacent_rewind'
        );
        if (hasFatal) continue;

        const prev = kept.find((k) => k.number === entry.number - 1);
        if (prev && !AFTERMATH_PREFIX_RE.test(entry.opens.trim())) {
            const seamMatch = tokenOverlap(contentTokenSet(entry.opens), contentTokenSet(prev.closes));
            const exactSame =
                entry.opens.trim().toLowerCase() === prev.closes.trim().toLowerCase();
            if (exactSame || (seamMatch.minSize >= 5 && seamMatch.ratio >= 0.90)) {
                entry.opens = `In the immediate aftermath of Sequence ${prev.number}'s closing turn — without re-staging it — ${entry.opens.trim().charAt(0).toLowerCase()}${entry.opens.trim().slice(1)}`;
            }
        }
        kept.push(entry);
    }

    return kept;
}
