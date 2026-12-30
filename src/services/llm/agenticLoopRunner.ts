/**
 * @module services/llm/agenticLoopRunner
 * Multi-turn Writing Agent orchestration: session start, provider dispatch (Gemini vs
 * OpenAI-compatible), and final prose cleanup with Audio Drama normalization.
 */

import {
    isAudioDramaScriptText,
    isMetaCommentaryText,
    normalizeAudioDramaScript
} from '@/domain/audio';
import { stripLeadingSceneHeader } from '@/domain/validation';
import { runGeminiAgenticLoop } from './agenticLoopGeminiRunner';
import { runOpenAiCompatAgenticLoop } from './agenticLoopOpenAiRunner';
import { createAgenticLoopSession } from './agenticLoopSession';
import type { AgenticLoopParams, AgenticLoopResult } from './agenticLoopTypes';

export async function callAgenticLoop(params: AgenticLoopParams): Promise<AgenticLoopResult> {
    const session = createAgenticLoopSession(params);
    const { state, isAudioDramaMode } = session;

    if (session.effectiveProvider === 'gemini') {
        await runGeminiAgenticLoop(session);
    } else {
        await runOpenAiCompatAgenticLoop(session);
    }
    let candidateProse = state.finalProseResult;
    if (
        (!candidateProse || isMetaCommentaryText(candidateProse)) &&
        state.latestDraftProse &&
        !isMetaCommentaryText(state.latestDraftProse)
    ) {
        candidateProse = state.latestDraftProse;
    } else if (!candidateProse) {
        candidateProse = state.latestDraftProse || '';
    }
    const preserveDrama3Tags = Boolean(isAudioDramaMode || isAudioDramaScriptText(candidateProse));
    let cleanProse = candidateProse
        .replace(/<｜.*?｜>/g, '')
        .replace(/<\|.*?\|>/g, '')
        .replace(/<tool_call[\s\S]*?<\/tool_call>/gi, '')
        .replace(/<tool_response[\s\S]*?<\/tool_response>/gi, '')
        .replace(/<publish_draft\b[^>]*\/?>(?:\s*<\/publish_draft>)?/gi, '')
        .replace(/<draft_prose>([\s\S]*?)<\/draft_prose>/gi, '$1')
        .replace(/<prose_text>([\s\S]*?)<\/prose_text>/gi, '$1')
        .trim();

    if (cleanProse && preserveDrama3Tags) {
        cleanProse = normalizeAudioDramaScript(cleanProse);
    }
    cleanProse = cleanProse
        .replace(
            preserveDrama3Tags
                ? /<(?!\/?(?:whisper|emphasis|stress|soft|fast|slow|forceful)\b)\/?[a-z0-9_-]+>/gi
                : /<\/?[a-z0-9_-]+>/gi,
            ''
        )
        .replace(/▁|｜/g, '')
        .trim();

    console.log(
        `[Pipeline - Writing Agent] Completed drafting. Produced ${cleanProse.length} chars (~${
            cleanProse.split(/\s+/).filter(Boolean).length
        } words).`
    );

    if (cleanProse && (isAudioDramaMode || isAudioDramaScriptText(cleanProse))) {
        cleanProse = normalizeAudioDramaScript(cleanProse);
    } else if (cleanProse) {
        cleanProse = stripLeadingSceneHeader(cleanProse);
    }

    return {
        prose: cleanProse,
        turnsCompleted: state.currentTurn
    };
}
