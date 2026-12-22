/**
 * @module services/llm/agenticLoopDraftHandler
 * Shared Two-Stage XML draft/revision/publish turn interpreter for both Gemini and
 * OpenAI-compatible Writing Agent runners.
 */

import { applyParsedEdits, parseSurgicalEditXmlBlocks } from '@/domain/editing';
import { isMetaCommentaryText, type AgenticLoopSession } from './agenticLoopTypes';
import { runDraftDiagnostics } from './writingToolDraftDiagnostics';

export interface DraftTurnOutcome {
    done: boolean;
    followUpMessage?: string;
}

/** Extracts `<draft_prose>...</draft_prose>` if present in a turn's text. */
export function extractDraftIfPresent(text: string): string | null {
    const match = /<draft_prose>([\s\S]*?)<\/draft_prose>/i.exec(text);
    if (match && match[1].trim()) {
        return match[1].trim();
    }
    return null;
}

export interface InlineDraftCheck {
    shouldFinalize: boolean;
    isRepeated: boolean;
    diagnostics?: string;
}

function normalizeDraftForCompare(text: string): string {
    return String(text || '').replace(/\s+/g, ' ').trim();
}

/**
 * Tracks an inline `<draft_prose>` emitted alongside tool calls across both runners.
 * Increments `state.draftCount` for new drafts and stops repeated identical `<draft_prose>`
 * loops (Scene 3.4 bug) by finalizing once `draftCount >= 2`, `currentTurn >= maxTurns`,
 * or an identical draft is resubmitted.
 */
export function recordInlineDraftWithTools(
    inlineDraft: string | null,
    session: AgenticLoopSession,
    isFinalTurnNext: boolean
): InlineDraftCheck {
    if (!inlineDraft) return { shouldFinalize: false, isRepeated: false };
    const { state, maxTurns, context } = session;
    const isRepeated =
        Boolean(state.latestDraftProse) &&
        normalizeDraftForCompare(inlineDraft) === normalizeDraftForCompare(state.latestDraftProse);
    state.latestDraftProse = inlineDraft;
    if (!isRepeated) {
        state.draftCount += 1;
    }
    if (isRepeated || state.draftCount >= 2 || state.currentTurn >= maxTurns) {
        state.finalProseResult = inlineDraft;
        return { shouldFinalize: true, isRepeated };
    }
    return {
        shouldFinalize: false,
        isRepeated: false,
        diagnostics: runDraftDiagnostics(inlineDraft, context, isFinalTurnNext)
    };
}

/**
 * Interprets a non-tool Writing Agent response according to the Two-Stage XML contract:
 * 1. `<publish_draft/>` -> commits `state.latestDraftProse`
 * 2. `<edits>...</edits>` -> applies surgical edits to `state.latestDraftProse`
 * 3. `<draft_prose>...</draft_prose>` -> stores draft & returns `<author_self_check>` (up to 1 revision loop)
 * 4. `<prose_text>...</prose_text>` -> 1-shot or full rewrite commit
 * 5. Plain text fallback
 */
export function handleDraftOrFinalText(
    text: string,
    session: AgenticLoopSession
): DraftTurnOutcome {
    const { state, maxTurns, context } = session;
    const raw = String(text || '');

    // 1. <publish_draft/>
    if (/<publish_draft\b[^>]*\/?>(?:\s*<\/publish_draft>)?/i.test(raw) && state.latestDraftProse) {
        state.finalProseResult = state.latestDraftProse;
        return { done: true };
    }

    // 2. <edits> or <edit> against latestDraftProse
    if (
        state.latestDraftProse &&
        (/<edits>[\s\S]*?<\/edits>/i.test(raw) || /<edit>[\s\S]*?<\/edit>/i.test(raw))
    ) {
        const parsed = parseSurgicalEditXmlBlocks(raw);
        if (parsed.length > 0) {
            const report = applyParsedEdits(state.latestDraftProse, parsed);
            state.latestDraftProse = report.text;
            if (report.applied.length > 0 && report.failed.length === 0) {
                state.finalProseResult = report.text;
                return { done: true };
            }
            if (report.failed.length > 0 && state.currentTurn < maxTurns) {
                const failedLines = report.failed
                    .map((f) => `- Could not match "${f.needle.slice(0, 80)}": ${f.reason}`)
                    .join('\n');
                return {
                    done: false,
                    followUpMessage: `<edit_feedback>\nApplied ${report.applied.length} edit(s), but ${report.failed.length} edit(s) did not match exact text in the draft:\n${failedLines}\n\nPlease resend exact <edits><edit><search>exact quote</search><replace>new wording</replace></edit></edits>, reply <publish_draft/> to keep the current draft as-is, or output a full <prose_text>...</prose_text>.\n</edit_feedback>`
                };
            }
            state.finalProseResult = report.text;
            return { done: true };
        }
    }

    // 3. <draft_prose>...</draft_prose>
    const draftProse = extractDraftIfPresent(raw);
    if (draftProse) {
        state.latestDraftProse = draftProse;
        state.draftCount += 1;
        if (state.currentTurn >= maxTurns || state.draftCount >= 2) {
            state.finalProseResult = draftProse;
            return { done: true };
        }
        const diagnostics = runDraftDiagnostics(
            draftProse,
            context,
            state.currentTurn >= maxTurns - 1
        );
        return {
            done: false,
            followUpMessage: diagnostics
        };
    }

    // 4. <prose_text>...</prose_text> (1-shot or revised full scene)
    const proseMatch = /<prose_text>([\s\S]*?)<\/prose_text>/i.exec(raw);
    if (proseMatch && proseMatch[1].trim()) {
        const finalProse = proseMatch[1].trim();
        state.latestDraftProse = finalProse;
        state.finalProseResult = finalProse;
        return { done: true };
    }

    // 5. Plain text fallback
    if (raw.trim() && (!isMetaCommentaryText(raw) || !state.latestDraftProse)) {
        state.finalProseResult = raw.trim();
        return { done: true };
    }
    if (state.latestDraftProse) {
        state.finalProseResult = state.latestDraftProse;
        return { done: true };
    }
    state.finalProseResult = raw.trim();
    return { done: true };
}
