/**
 * @module domain/story/outlineCoherenceAudits
 * Pure deterministic coherence checks for Sequence and Scene planning gates:
 * 1. Prevents non-final sequences from copying Bookends `<closing_scene>`.
 * 2. Prevents Sequence 1 (`status_quo`) from preempting `<first_turn>` / `<inciting_incident>`.
 * 3. Flags consecutive scenes inside a sequence that duplicate the same `<exit_hook>`.
 */

import type { StoryForm } from '@/types';
import { bookendsShape, storyBookends } from './bookends';
import { formOf } from './form';

const STOPWORDS = new Set(
    (
        'about above after again against also among another around because been before being below between both ' +
        'could does doing down during each every from further have having here hers herself himself into itself ' +
        'just more most much must never once only other ours ourselves over same shall should some such than that ' +
        'their theirs them themselves then there these they this those through under until upon very were what ' +
        'when where which while whom whose will with within without would your yours yourself scene sequence'
    ).split(' ')
);

const WORD_RE = /[a-z0-9]{4,}/g;

function stem(word: string): string {
    return word.replace(/ies$/, 'y').replace(/(?:ing|ed|es|s|'s|’s)$/, '');
}

function contentTokens(text: unknown): Set<string> {
    const normalized = String(text || '').toLowerCase().replace(/['’]s\b/g, '');
    const out = new Set<string>();
    for (const raw of normalized.match(WORD_RE) || []) {
        if (STOPWORDS.has(raw)) continue;
        const s = stem(raw);
        if (s.length >= 3) out.add(s);
    }
    return out;
}

function overlap(a: Set<string>, b: Set<string>): { ratio: number; minSize: number } {
    const minSize = Math.min(a.size, b.size);
    if (minSize === 0) return { ratio: 0, minSize: 0 };
    let shared = 0;
    for (const tok of a) {
        if (b.has(tok)) shared += 1;
    }
    return { ratio: shared / minSize, minSize };
}

export interface SequenceCoherenceAuditOptions {
    /** Earlier planned sequences from prior batches for cross-act duplication, rewind, and seam checks. */
    plannedBefore?: ReadonlyArray<Record<string, unknown>>;
}

/**
 * Deterministic coherence audit for parsed Sequence Agent output.
 * Returns an array of actionable violation strings (empty when clean).
 */
export function auditSequencePlanCoherence(
    sequences: ReadonlyArray<Record<string, unknown>>,
    story: Record<string, unknown> | null | undefined,
    explicitForm?: StoryForm,
    options: SequenceCoherenceAuditOptions = {}
): string[] {
    if (!Array.isArray(sequences) || sequences.length === 0) return [];
    const form = explicitForm || formOf(story as object);
    const shape = bookendsShape(form);
    const bookends = storyBookends(story);
    const issues: string[] = [];

    const closingTokens = bookends ? contentTokens(bookends.destination.closing.event) : new Set<string>();
    const firstTurnSource =
        bookends?.destination.opening.event || String(story?.inciting_incident || '').trim();
    const firstTurnTokens = contentTokens(firstTurnSource);

    for (const seq of sequences) {
        const num = Number(seq?.number || 0);
        if (!Number.isFinite(num) || num <= 0) continue;

        // 1. Pre-final sequences must never clone <closing_scene> into starting_state or ending_hook.
        if (closingTokens.size >= 5 && num < shape.count) {
            const startMatch = overlap(contentTokens(seq.starting_state), closingTokens);
            const endMatch = overlap(contentTokens(seq.ending_hook), closingTokens);
            if ((startMatch.minSize >= 5 && startMatch.ratio >= 0.65) || (endMatch.minSize >= 5 && endMatch.ratio >= 0.65)) {
                issues.push(
                    `Sequence ${num} prematurely copies <closing_scene> into its starting_state or ending_hook; reserve <closing_scene> strictly for Sequence ${shape.count}'s ending_hook and give Sequence ${num} its own distinct escalation.`
                );
            }
        }

        // 2. Unanchored Sequence 1 status quo must not open or climax on Sequence 2's inciting incident.
        if (shape.first > 1 && num === 1 && firstTurnTokens.size >= 5) {
            const startMatch = overlap(contentTokens(seq.starting_state), firstTurnTokens);
            const climaxMatch = overlap(contentTokens(seq.sequence_climax), firstTurnTokens);
            if ((startMatch.minSize >= 5 && startMatch.ratio >= 0.65) || (climaxMatch.minSize >= 5 && climaxMatch.ratio >= 0.65)) {
                issues.push(
                    `Sequence 1 prematurely stages Sequence ${shape.first}'s inciting incident inside its starting_state or sequence_climax; rebuild Sequence 1 around an ordinary status-quo pursuit that only reaches the threshold of Sequence ${shape.first} at its closing ending_hook.`
                );
            }
        }

        // 3. Pre-final sequences must not copy a later sequence's spine closing anchor into ending_hook.
        if (bookends?.spine && bookends.spine.length > 0) {
            const ownSpine = bookends.spine.find((e) => e.number === num);
            const endToks = contentTokens(seq.ending_hook);
            const matchesOwn = ownSpine
                ? (() => {
                      const m = overlap(endToks, contentTokens(ownSpine.closes));
                      return m.minSize >= 5 && m.ratio >= 0.65;
                  })()
                : false;
            if (!matchesOwn && endToks.size >= 5) {
                for (const later of bookends.spine) {
                    if (later.number <= num) continue;
                    const laterCloseMatch = overlap(endToks, contentTokens(later.closes));
                    if (laterCloseMatch.minSize >= 5 && laterCloseMatch.ratio >= 0.72) {
                        issues.push(
                            `Sequence ${num} prematurely copies Sequence ${later.number}'s closing anchor into its ending_hook; land Sequence ${num} on its own distinct closing event.`
                        );
                        break;
                    }
                }
            }
        }
    }

    // 4. Cross-sequence duplication & rewind checks within the batch AND against plannedBefore.
    const plannedBefore = Array.isArray(options.plannedBefore) ? options.plannedBefore : [];
    const activeNums = new Set(sequences.map((s) => Number(s?.number || 0)).filter((n) => n > 0));
    const combinedByNum = new Map<number, Record<string, unknown>>();
    for (const prev of plannedBefore) {
        const n = Number(prev?.number || 0);
        if (n > 0) combinedByNum.set(n, prev);
    }
    for (const cur of sequences) {
        const n = Number(cur?.number || 0);
        if (n > 0) combinedByNum.set(n, cur);
    }
    const sorted = [...combinedByNum.entries()]
        .sort(([a], [b]) => a - b)
        .map(([, seq]) => seq);

    for (let i = 0; i < sorted.length; i++) {
        const a = sorted[i];
        const numA = Number(a?.number || 0);
        if (!numA) continue;
        const endA = contentTokens(a.ending_hook);
        const climaxA = contentTokens(a.sequence_climax);
        const startA = contentTokens(a.starting_state);
        for (let j = i + 1; j < sorted.length; j++) {
            const b = sorted[j];
            const numB = Number(b?.number || 0);
            if (!numB || numB === numA) continue;
            // Never re-flag historical pairs wholly inside earlier accepted batches.
            if (!activeNums.has(numA) && !activeNums.has(numB)) continue;

            const endDup = overlap(endA, contentTokens(b.ending_hook));
            if (endDup.minSize >= 5 && endDup.ratio >= 0.72) {
                issues.push(
                    `Sequence ${numA} and Sequence ${numB} share near-identical ending_hook events; give each sequence its own distinct closing event.`
                );
            }
            const climaxDup = overlap(climaxA, contentTokens(b.sequence_climax));
            if (climaxDup.minSize >= 5 && climaxDup.ratio >= 0.72) {
                issues.push(
                    `Sequence ${numA} and Sequence ${numB} duplicate the same sequence_climax; give each sequence a distinct dramatic turn.`
                );
            }
            const startDup = overlap(startA, contentTokens(b.starting_state));
            if (startDup.minSize >= 5 && startDup.ratio >= 0.72) {
                issues.push(
                    `Sequence ${numA} and Sequence ${numB} duplicate the same starting_state; each sequence must open where the preceding sequence closed.`
                );
            }

            // 5. Non-adjacent rewind: Sequence B must not open on a non-adjacent earlier Sequence A's ending_hook.
            if (numB - numA >= 2) {
                const startB = contentTokens(b.starting_state);
                const rewind = overlap(startB, endA);
                const prevB = sorted.find((s) => Number(s?.number || 0) === numB - 1);
                const matchesPrev = prevB
                    ? (() => {
                          const m = overlap(startB, contentTokens(prevB.ending_hook));
                          return m.minSize >= 5 && m.ratio >= 0.65;
                      })()
                    : false;
                if (!matchesPrev && rewind.minSize >= 5 && rewind.ratio >= 0.65) {
                    issues.push(
                        `Sequence ${numB} starting_state rewinds to non-adjacent Sequence ${numA}'s ending_hook; open Sequence ${numB} in the immediate aftermath of Sequence ${numB - 1}'s ending_hook instead.`
                    );
                }
            }
        }
    }

    // 6. Cross-batch seam check: active batch's opening sequence must not replay the prior sequence's starting_state.
    if (plannedBefore.length > 0 && activeNums.size > 0) {
        const firstActiveNum = Math.min(...activeNums);
        const firstActive = combinedByNum.get(firstActiveNum);
        const prevSeq = combinedByNum.get(firstActiveNum - 1);
        if (firstActive && prevSeq && !activeNums.has(firstActiveNum - 1)) {
            const seamStartDup = overlap(
                contentTokens(prevSeq.starting_state),
                contentTokens(firstActive.starting_state)
            );
            if (seamStartDup.minSize >= 5 && seamStartDup.ratio >= 0.72) {
                issues.push(
                    `Sequence ${firstActiveNum} starting_state repeats Sequence ${firstActiveNum - 1}'s starting_state instead of advancing from Sequence ${firstActiveNum - 1}'s ending_hook.`
                );
            }
        }
    }

    return issues;
}

const CONTINUOUS_TRANSITION_RE =
    /\b(?:continuous|immediate(?:ly)?|seconds later|moments later|without a break|picks up right where)\b/i;

/**
 * Deterministic coherence audit for parsed Scene Agent output.
 * Returns an array of actionable violation strings (empty when clean).
 */
export function auditScenePlanCoherence(
    scenes: ReadonlyArray<Record<string, unknown>>,
    story: Record<string, unknown> | null | undefined,
    currentSeqNum: number,
    explicitForm?: StoryForm
): string[] {
    if (!Array.isArray(scenes) || scenes.length === 0) return [];
    const form = explicitForm || formOf(story as object);
    const shape = bookendsShape(form);
    const bookends = storyBookends(story);
    const issues: string[] = [];

    const storySequences = Array.isArray(story?.sequences)
        ? (story.sequences as Array<Record<string, unknown>>)
        : [];
    const currentSeq = storySequences.find((s) => Number(s?.number || 0) === currentSeqNum);
    const nextSeq = storySequences.find((s) => Number(s?.number || 0) === currentSeqNum + 1);

    // 1. Sequence 1 scenes before the final threshold scene must not stage the inciting incident early.
    if (currentSeqNum < shape.first && scenes.length >= 3) {
        const firstTurnSource =
            bookends?.destination.opening.event || String(story?.inciting_incident || '').trim();
        const firstTurnTokens = contentTokens(firstTurnSource);
        if (firstTurnTokens.size >= 5) {
            for (let i = 0; i < scenes.length - 1; i++) {
                const sc = scenes[i];
                const body = `${String(sc?.goal || sc?.objective || '')} ${String(sc?.scene_events || '')}`;
                const match = overlap(contentTokens(body), firstTurnTokens);
                if (match.minSize >= 5 && match.ratio >= 0.68) {
                    issues.push(
                        `Scene ${currentSeqNum}.${i + 1} prematurely stages the inciting incident reserved for Sequence ${shape.first}; keep Scenes ${currentSeqNum}.1–${currentSeqNum}.${scenes.length - 1} inside the ordinary status-quo mini-arc.`
                    );
                    break;
                }
            }
        }
    }

    // 2. Non-final scenes must not prematurely stage the sequence's own ending_hook.
    if (scenes.length >= 3 && currentSeq?.ending_hook) {
        const seqEndTokens = contentTokens(currentSeq.ending_hook);
        if (seqEndTokens.size >= 5) {
            for (let i = 0; i < scenes.length - 1; i++) {
                const sc = scenes[i];
                const body = `${String(sc?.scene_events || '')} ${String(sc?.exit_hook || '')}`;
                const match = overlap(contentTokens(body), seqEndTokens);
                if (match.minSize >= 5 && match.ratio >= 0.72) {
                    issues.push(
                        `Scene ${currentSeqNum}.${i + 1} prematurely stages Sequence ${currentSeqNum}'s ending_hook; reserve the sequence's closing turn for the final scene (${currentSeqNum}.${scenes.length}).`
                    );
                    break;
                }
            }
        }
    }

    // 3. Enforce next-sequence boundary across ALL scenes (including N.last): never stage nextSeq's climax early.
    if (nextSeq?.sequence_climax) {
        const nextClimaxTokens = contentTokens(nextSeq.sequence_climax);
        if (nextClimaxTokens.size >= 5) {
            for (let i = 0; i < scenes.length; i++) {
                const sc = scenes[i];
                const body = `${String(sc?.goal || sc?.objective || '')} ${String(sc?.scene_events || '')} ${String(sc?.exit_hook || '')}`;
                const match = overlap(contentTokens(body), nextClimaxTokens);
                if (match.minSize >= 5 && match.ratio >= 0.68) {
                    issues.push(
                        `Scene ${currentSeqNum}.${i + 1} crosses the Sequence ${currentSeqNum + 1} boundary by staging Sequence ${currentSeqNum + 1}'s climax early; hold that turn strictly for Sequence ${currentSeqNum + 1}.`
                    );
                    break;
                }
            }
        }
    }

    // 4a. Scenes within a sequence (adjacent or non-adjacent) must not repeat near-identical exit hooks.
    for (let i = 0; i < scenes.length; i++) {
        const hookA = contentTokens(scenes[i]?.exit_hook);
        if (hookA.size < 5) continue;
        for (let j = i + 1; j < scenes.length; j++) {
            const hookB = contentTokens(scenes[j]?.exit_hook);
            const dup = overlap(hookA, hookB);
            if (dup.minSize >= 5 && dup.ratio >= 0.78) {
                issues.push(
                    `Scene ${currentSeqNum}.${i + 1} and Scene ${currentSeqNum}.${j + 1} end on near-identical exit hooks; vary the tactical obstacle, arena, and outcome so scenes escalate instead of looping.`
                );
            }
        }
    }

    // 4b. Continuous transitions must not teleport between unrelated settings without a departure/travel cue.
    for (let i = 0; i < scenes.length - 1; i++) {
        const scA = scenes[i];
        const scB = scenes[i + 1];
        const transB = String(scB?.transition_from_prev || '').trim();
        if (CONTINUOUS_TRANSITION_RE.test(transB)) {
            const setA = contentTokens(scA?.setting);
            const setB = contentTokens(scB?.setting);
            if (setA.size >= 3 && setB.size >= 3 && overlap(setA, setB).ratio === 0) {
                const exitBridgeTokens = contentTokens(
                    `${String(scA?.exit_hook || '')} ${String(scA?.exit_conditions || '')} ${transB}`
                );
                if (overlap(exitBridgeTokens, setB).ratio === 0) {
                    issues.push(
                        `Scene ${currentSeqNum}.${i + 2} declares a continuous transition from Scene ${currentSeqNum}.${i + 1} but jumps from "${String(scA?.setting || '')}" to unrelated setting "${String(scB?.setting || '')}" without a travel or departure beat; align the setting or specify a time-and-travel transition.`
                    );
                }
            }
        }
    }

    return issues;
}
