/**
 * @module services/llm/agenticLoop
 * Multi-turn Writing Agent loop supporting native tool calling (Gemini & OpenAI-compatible)
 * plus automatic XML tool-call fallback for legacy local backends, prompt logging,
 * meta-commentary filtering, and Audio Drama normalization.
 */

export * from './agenticLoopTypes';
export * from './agenticLoopSession';
export * from './agenticLoopGeminiRunner';
export * from './agenticLoopOpenAiRunner';
export * from './agenticLoopRunner';
