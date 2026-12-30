/**
 * @module domain/editorial/editorialGateFeedback
 * Gate 4 PatchArbiterVerdict parser and structured multi-gate failure diagnostics for retry rounds.
 */

import { extractTag } from '@/utils';
import type { FourGateSuiteResult, ManuscriptPatchResult } from './editorialPatchExtractor';

/** Lowest voice-fidelity score (0-10) the arbiter can give and still have the edit commit. */
export const ARBITER_MIN_VOICE_SCORE = 5;

export interface PatchArbiterVerdict {
    approved: boolean;
    reason: 'approved' | 'rejected' | 'unresolved' | 'low_voice_score' | 'unreadable';
    reasonText: string;
    voiceFidelityScore: number | null;
    retryDirective: string;
}

/**
 * Reads a <PatchArbiterVerdict>. Approval needs an explicit APPROVE_COMMIT, a ticket the arbiter
 * agrees was resolved, and a voice score of at least ARBITER_MIN_VOICE_SCORE. A reply with no
 * verdict is a rejection: before, it silently approved the edit with a made-up score of 9.
 */
export function parsePatchArbiterVerdict(raw: unknown): PatchArbiterVerdict {
    const text = typeof raw === 'string' ? raw : '';
    const verdictMatch = text.match(/verdict=["'](APPROVE_COMMIT|REJECT_ROLLBACK)["']/i);
    const scoreMatch = text.match(/score_0_to_10=["'](\d+(?:\.\d+)?)["']/i);
    const resolvedMatch = text.match(/<TicketResolutionCheck[^>]*\bresolved=["'](TRUE|FALSE)["']/i);
    const voiceFidelityScore = scoreMatch ? Math.max(0, Math.min(10, Number(scoreMatch[1]))) : null;
    const retryDirective = (extractTag(text, 'RetryDirectiveForEditor') || '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .trim();
    const base = { voiceFidelityScore, retryDirective };

    if (!verdictMatch) {
        return { ...base, approved: false, reason: 'unreadable', reasonText: 'no verdict in reply' };
    }
    if (verdictMatch[1].toUpperCase() === 'REJECT_ROLLBACK') {
        return { ...base, approved: false, reason: 'rejected', reasonText: 'verdict REJECT_ROLLBACK' };
    }
    if (resolvedMatch && resolvedMatch[1].toUpperCase() === 'FALSE') {
        return {
            ...base,
            approved: false,
            reason: 'unresolved',
            reasonText: 'approved, but says the ticket is not resolved',
            retryDirective: retryDirective || 'The edit does not resolve the ticket yet. Address the stated problem directly.'
        };
    }
    if (voiceFidelityScore !== null && voiceFidelityScore < ARBITER_MIN_VOICE_SCORE) {
        return {
            ...base,
            approved: false,
            reason: 'low_voice_score',
            reasonText: `voice fidelity ${voiceFidelityScore}/10 is below ${ARBITER_MIN_VOICE_SCORE}`,
            retryDirective:
                retryDirective || "Match the author's sentence rhythm and word choice more closely."
        };
    }
    return { ...base, approved: true, reason: 'approved', reasonText: 'approved' };
}

/** Compiles structured failure diagnostics and correction directives for retry rounds. */
export function compileGateFailureFeedback(
    gateSuite: Partial<FourGateSuiteResult> | null | undefined,
    _patchRes?: ManuscriptPatchResult | null,
    _attempt?: number
): { diagnostic: string; correction: string } {
    void _patchRes;
    void _attempt;
    if (!gateSuite || !Array.isArray(gateSuite.gates)) {
        return {
            diagnostic: 'Verification failed without detailed gate telemetry.',
            correction:
                'Review the ticket directive and provide an alternative phrasing resolving the defect.'
        };
    }

    const failed = gateSuite.gates.filter((g) => !g.passed);
    const diagnostics: string[] = [];
    const corrections: string[] = [];

    failed.forEach((g) => {
        diagnostics.push(`${g.gate}: ${g.details}`);
        if (/Gate 1/i.test(g.gate)) {
            if (/no usable <ReplacementSpan>/i.test(g.details)) {
                corrections.push(
                    'Reply with exactly one <ManuscriptPatchTransaction> containing a non-empty <ReplacementSpan> of revised prose.'
                );
            } else if (/OriginalSpanVerifier> in the editor reply does not match/i.test(g.details)) {
                corrections.push(
                    'Copy <OriginalSpanVerifier> character for character from the target text; do not paraphrase or trim it.'
                );
            } else if (/no change applied/i.test(g.details)) {
                corrections.push(
                    'Your replacement was identical to the original. You must actively modify the wording to resolve the issue.'
                );
            } else if (/unclosed dialogue quotation/i.test(g.details)) {
                corrections.push(
                    'Ensure all opening quotation marks have matching closing quotation marks.'
                );
            } else if (/leaked xml/i.test(g.details)) {
                corrections.push(
                    'Do not include XML tags or code fences inside <ReplacementSpan>; emit only clean prose text.'
                );
            } else if (/asked to keep/i.test(g.details)) {
                corrections.push(`${g.details.replace(/^Gate 1 failed: /, '')} Edit around it.`);
            } else if (/exceeds 35%/i.test(g.details)) {
                corrections.push(
                    'Keep the revision surgical; avoid deleting or rewriting paragraphs outside the target sentence.'
                );
            }
        } else if (/Gate 2/i.test(g.gate)) {
            if (/Ticket not resolved/i.test(g.details)) {
                corrections.push(
                    `Remove the flagged phrase(s) themselves: ${(g.remainingSlopPhrases || []).map((p) => `"${p}"`).join(', ')}. Rewording around them does not resolve the ticket.`
                );
            } else if ((g.slopCount || 0) > 0 || (g.hardSlopCount || 0) > 0) {
                const phraseHint =
                    Array.isArray(g.remainingSlopPhrases) && g.remainingSlopPhrases.length > 0
                        ? ` Remaining flagged item(s): ${g.remainingSlopPhrases.map((p) => `"${p}"`).join(', ')}.`
                        : '';
                corrections.push(
                    `Eliminate all generic LLM clichés, hard slop defects, and passive sensory filter phrases.${phraseHint}`
                );
            }
            if ((g.echoCount || 0) > 0) {
                corrections.push(
                    'Avoid repeating nouns or uncommon descriptors that appear in adjacent sentences.'
                );
            }
            if ((g.headHopCount || 0) > 0) {
                corrections.push(
                    'Maintain strict single-POV psychic focus; do not narrate feelings of non-POV characters.'
                );
            }
        } else if (/Gate 3/i.test(g.gate)) {
            corrections.push(
                'Preserve the core emotional turning point and dramatic expectation of the scene contract.'
            );
        } else if (/Gate 4/i.test(g.gate)) {
            if (g.retryDirective) {
                corrections.push(g.retryDirective);
            } else {
                corrections.push(
                    'Avoid on-the-nose exposition. Convey emotional motives through behavioral evasion and physical micro-actions rather than dialogue.'
                );
            }
        }
    });

    return {
        diagnostic:
            diagnostics.join(' | ') || 'Quality gates rejected the candidate replacement.',
        correction:
            corrections.join(' ') ||
            gateSuite.retryDirective ||
            'Provide a fresh, voice-locked surgical replacement addressing the defect.'
    };
}
