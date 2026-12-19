/**
 * @module services/llm/koboldcppRequestBuilder
 * KoboldCPP chat-completion payload assembly: role-aware sampling defaults (temperature,
 * DRY, XTC, adaptive-p), tool/grammar injection, and reasoning-effort mapping.
 */

import {
    formatOpenAITools,
    type LlmCallOptions,
    type LlmChatMessage
} from './llmTypes';

export function buildKoboldRequestPayload(input: {
    opts: LlmCallOptions;
    systemPrompt: string;
    prompt: string;
    isJson: boolean;
    modelId: string | undefined;
}): Record<string, unknown> {
    const { opts, systemPrompt, prompt, isJson, modelId } = input;
    const messages: LlmChatMessage[] =
        opts.messages && Array.isArray(opts.messages)
            ? opts.messages
            : [
                  ...(systemPrompt && String(systemPrompt).trim()
                      ? [{ role: 'system', content: systemPrompt }]
                      : []),
                  { role: 'user', content: prompt }
              ];

    let targetMaxTokens = opts.max_tokens || 8192;
    const isThinkingEnabled = Boolean(
        opts.thinking &&
            opts.thinking.enabled &&
            ((opts.thinking.budget || 0) > 0 || opts.thinking.effort)
    );

    if (isThinkingEnabled) {
        const budget = opts.thinking?.budget || 4096;
        targetMaxTokens = Math.max(targetMaxTokens, budget + 5000);
    }

    const logLower = String(opts.logName || '').toLowerCase();
    const isWriting = Boolean(
        opts.isWritingAgent ||
            opts.agentType === 'writing' ||
            (opts.logName &&
                ((opts.logName.includes('Writing Agent') &&
                    !opts.logName.includes('Review') &&
                    !opts.logName.includes('Surgical')) ||
                    opts.logName.includes('Prose Generator') ||
                    opts.logName.includes('Prose Writer')))
    );

    const isAudioDrama = Boolean(
        opts.isAudioDrama ||
            opts.writing_mode === 'audio_drama' ||
            opts.writingMode === 'audio_drama' ||
            (typeof systemPrompt === 'string' &&
                systemPrompt.includes('MANDATORY OVERRIDE: AUDIO DRAMA SCRIPT')) ||
            (typeof prompt === 'string' && prompt.includes('ACOUSTIC SCRIPT CADENCE RULE:'))
    );

    const isCreativeArchitecture =
        !isWriting &&
        Boolean(
            opts.isCreativeArchitecture ||
                opts.agentType === 'architecture' ||
                opts.agentType === 'creative_architecture' ||
                logLower.includes('conceptual') ||
                logLower.includes('character') ||
                logLower.includes('story arc') ||
                logLower.includes('act agent') ||
                logLower.includes('act planner') ||
                logLower.includes('scene agent') ||
                logLower.includes('scene expander') ||
                logLower.includes('scene roster') ||
                logLower.includes('scene weaver') ||
                logLower.includes('sequence agent') ||
                logLower.includes('beat agent') ||
                logLower.includes('directive') ||
                logLower.includes('lore')
        );

    const temperature =
        opts.temperature !== undefined
            ? opts.temperature
            : isWriting
              ? 0.75
              : isCreativeArchitecture
                ? 0.72
                : 0.6;
    const topP =
        opts.top_p !== undefined
            ? opts.top_p
            : isWriting
              ? 1.0
              : isCreativeArchitecture
                ? 0.98
                : 0.95;
    const minP =
        opts.min_p !== undefined
            ? opts.min_p
            : isWriting
              ? 0.05
              : isCreativeArchitecture
                ? 0.06
                : 0.08;
    const dryMultiplier =
        opts.dry_multiplier !== undefined
            ? opts.dry_multiplier
            : isWriting
              ? isAudioDrama
                  ? 0.5
                  : 0.8
              : isCreativeArchitecture
                ? 0.6
                : 0.5;
    const dryBase = opts.dry_base !== undefined ? opts.dry_base : 1.75;
    const dryAllowedLength =
        opts.dry_allowed_length !== undefined
            ? opts.dry_allowed_length
            : isWriting
              ? isAudioDrama
                  ? 3
                  : 2
              : isCreativeArchitecture
                ? 2
                : 3;
    const dryRange = opts.dry_range !== undefined ? opts.dry_range : 2048;
    const drySequenceBreakers =
        opts.dry_sequence_breakers ||
        (isWriting
            ? isAudioDrama
                ? ['\r\n\r\n', '\n\n', '\n', ':', '[', ']', '(', ')', '---', '***', '###']
                : ['\r\n\r\n', '\n\n', '---', '***', '###']
            : isCreativeArchitecture
              ? ['</', '/>', '\n\n', '```']
              : ['\n', ',', ':', '{', '}', '[', ']', '<', '>', '"']);
    const xtcProbability =
        opts.xtc_probability !== undefined
            ? opts.xtc_probability
            : isWriting && !isAudioDrama
              ? 0.5
              : 0.0;
    const xtcThreshold = opts.xtc_threshold !== undefined ? opts.xtc_threshold : 0.1;

    const adaptiveP = opts.adaptive_p !== undefined ? opts.adaptive_p : 0.0;
    const adaptivePDecay = opts.adaptive_p_decay !== undefined ? opts.adaptive_p_decay : 0.9;

    const samplerOrder = opts.sampler_order || [0, 1, 3, 4, 2, 5];

    const isStandardOpenAi = opts.provider === 'basalt';
    const payload: Record<string, unknown> = isStandardOpenAi
        ? {
              model: modelId,
              messages,
              max_tokens: targetMaxTokens,
              temperature,
              top_p: topP
          }
        : {
              model: modelId,
              messages,
              max_tokens: targetMaxTokens,
              temperature,
              top_p: topP,
              min_p: minP,
              sampler_order: samplerOrder,
              order: samplerOrder,
              dry_multiplier: dryMultiplier,
              dry_base: dryBase,
              dry_allowed_length: dryAllowedLength,
              dry_range: dryRange,
              dry_sequence_breakers: drySequenceBreakers
          };

    if (!isStandardOpenAi && xtcProbability > 0) {
        payload.xtc_probability = xtcProbability;
        payload.xtc_threshold = xtcThreshold;
    }

    if (opts.stop && Array.isArray(opts.stop)) {
        payload.stop = opts.stop;
    } else if (!isStandardOpenAi) {
        payload.stop = ['<|im_end|>', '<|endoftext|>', '<|im_start|>'];
    }

    if (!isStandardOpenAi && adaptiveP > 0) {
        payload.adaptive_p = adaptiveP;
        payload.adaptive_p_decay = adaptivePDecay;
    }

    if (opts.tools && Array.isArray(opts.tools) && opts.tools.length > 0) {
        payload.tools = formatOpenAITools(opts.tools);
        if (opts.tool_choice) {
            payload.tool_choice = opts.tool_choice;
        }
    }

    if (isJson && !isThinkingEnabled && (!opts.tools || opts.tools.length === 0)) {
        payload.response_format = { type: 'json_object' };
    }

    const gbnfGrammar = opts.grammar || opts.gbnf;
    if (!isStandardOpenAi && gbnfGrammar && !isThinkingEnabled) {
        payload.grammar = gbnfGrammar;
    }

    if (!isThinkingEnabled) {
        payload.reasoning_effort = 'none';
    } else {
        const budget = opts.thinking?.budget || 0;
        const effort =
            opts.thinking?.effort && opts.thinking.effort !== 'none'
                ? opts.thinking.effort
                : budget <= 2048
                  ? 'low'
                  : budget <= 4096
                    ? 'medium'
                    : 'high';
        payload.reasoning_effort = effort;
        if (!isStandardOpenAi) {
            payload.enable_reasoning = true;
        }
    }
    return payload;
}
