/**
 * @module services/llm/agenticLoopTypes
 * Shared types, tool-argument parsing, and progress labels for the multi-turn
 * Writing Agent loop.
 */

import { LOG_AND_PROMPT_LIMITS } from '@/config';
import { isMetaCommentaryText } from '@/domain/audio';
import type { LocalToolContext } from './tools';
import type { LlmCallOptions, LlmSuccessMetadata } from './llmTypes';

export const DEFAULT_PROMPT_LOG_CAP = LOG_AND_PROMPT_LIMITS.promptLogCap;

export interface AgenticLoopParams {
    provider?: string;
    model?: string;
    apiKey?: string;
    baseUrl?: string;
    prompt?: string;
    systemPrompt?: string;
    context?: LocalToolContext;
    maxTurns?: number;
    options?: LlmCallOptions;
    onProgress?: ((message: string) => void) | null;
}

export interface AgenticLoopResult {
    prose: string;
    turnsCompleted: number;
}

export { isMetaCommentaryText };

export function parseToolArgs(raw: unknown): Record<string, unknown> {
    if (typeof raw === 'object' && raw !== null) return raw as Record<string, unknown>;
    let s = String(raw || '').trim();
    if (s.startsWith('```')) {
        s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    }
    try {
        const parsed = JSON.parse(s) as unknown;
        return typeof parsed === 'object' && parsed !== null
            ? (parsed as Record<string, unknown>)
            : {};
    } catch {
        return {};
    }
}

const quoted = (value: unknown): string => {
    const text = String(value || '').trim();
    return text.length > 40 ? `“${text.slice(0, 40).trimEnd()}…”` : `“${text}”`;
};

/** What the header says between two looks into the story, as the caller said it before the first. */
export const WRITING_PROGRESS = 'Writing the text';

/** What the header says while the writer looks something up. */
export function getToolProgressLabel(toolName: string, args: Record<string, unknown>): string {
    const labels: Record<string, string> = {
        lookup_world_bible: `Looking up ${quoted(args.query)}`,
        read_earlier_scene: args.scene_coord
            ? `Reading scene ${String(args.scene_coord)} again`
            : args.query
              ? `Looking for the scene with ${quoted(args.query)}`
              : 'Reading an earlier scene again',
        lookup_character_dossier: args.character_name
            ? `Looking up ${String(args.character_name)}`
            : 'Looking up a character',
        search_story_record: `Looking for ${quoted(args.query)} in the story so far`,
        check_upcoming_scene: 'Reading the plan of the next scene',
        draw_scene_complication: 'Looking for a complication'
    };
    return labels[toolName] || WRITING_PROGRESS;
}

/** Mutable per-call loop state shared between the session and the provider runners. */
export interface AgenticLoopMutableState {
    currentTurn: number;
    finalProseResult: string | null;
    latestDraftProse: string;
    draftCount: number;
}

/** Everything the provider turn-runners and post-processing need from a started session. */
export interface AgenticLoopSession {
    effectiveProvider: string;
    prompt: string;
    systemPrompt: string;
    apiKey: string;
    model: string;
    baseUrl: string;
    context: LocalToolContext;
    maxTurns: number;
    onProgress: ((message: string) => void) | null;
    enrichedOptions: LlmCallOptions;
    toolXmlDocumentation: string;
    isAudioDramaMode: boolean;
    state: AgenticLoopMutableState;
    waitForToolStep: () => Promise<void>;
    runLoggedAgenticTurn: <TResult>(
        turnNum: number,
        turnPromptText: string,
        execFn: (turnOnSuccess: (metadata?: LlmSuccessMetadata) => void) => Promise<TResult>
    ) => Promise<TResult>;
}
