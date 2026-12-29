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

export interface BasaltSamplerSummary {
    profile: string;
    temperature: number;
    top_p: number;
    top_k: number;
    min_p: number;
    xtc_probability: number;
    repetition_penalty?: number;
    presence_penalty?: number;
    frequency_penalty?: number;
}

/**
 * Resolves effective Basalt sampling parameters matching `buildKoboldRequestPayload`
 * so prompt-log telemetry stays in exact sync with the wire payload.
 */
export function buildBasaltSamplerSummary(input: {
    isWritingAgent: boolean;
    isCreativeArchitecture: boolean;
    isSurgicalOrExtraction: boolean;
    temperature?: number;
    top_p?: number;
    top_k?: number;
    min_p?: number;
    xtc_probability?: number;
    repetition_penalty?: number;
    presence_penalty?: number;
    frequency_penalty?: number;
}): BasaltSamplerSummary {
    const { isWritingAgent, isCreativeArchitecture, isSurgicalOrExtraction } = input;
    const temperature =
        input.temperature !== undefined
            ? input.temperature
            : isWritingAgent
              ? 0.75
              : isCreativeArchitecture
                ? 0.72
                : isSurgicalOrExtraction
                  ? 0.25
                  : 0.6;
    const top_p = input.top_p !== undefined ? input.top_p : 0.95;
    const top_k = input.top_k !== undefined ? input.top_k : 64;
    const min_p =
        input.min_p !== undefined
            ? input.min_p
            : isWritingAgent
              ? 0.05
              : isCreativeArchitecture
                ? 0.06
                : 0.08;
    const xtc_probability = input.xtc_probability !== undefined ? input.xtc_probability : 0.0;
    const needsNeutralPenalties =
        temperature > 0 && (isSurgicalOrExtraction || temperature <= 0.3);
    const repetition_penalty =
        input.repetition_penalty !== undefined
            ? input.repetition_penalty
            : needsNeutralPenalties
              ? 1.0
              : undefined;
    const presence_penalty =
        input.presence_penalty !== undefined
            ? input.presence_penalty
            : needsNeutralPenalties
              ? 0
              : undefined;
    const frequency_penalty =
        input.frequency_penalty !== undefined
            ? input.frequency_penalty
            : needsNeutralPenalties
              ? 0
              : undefined;

    return {
        profile: isWritingAgent
            ? 'basalt_writing'
            : isCreativeArchitecture
              ? 'basalt_architecture'
              : isSurgicalOrExtraction
                ? 'basalt_precision'
                : 'basalt_structured',
        temperature,
        top_p,
        top_k,
        min_p,
        xtc_probability,
        ...(repetition_penalty !== undefined ? { repetition_penalty } : {}),
        ...(presence_penalty !== undefined ? { presence_penalty } : {}),
        ...(frequency_penalty !== undefined ? { frequency_penalty } : {})
    };
}

export function buildKoboldRequestPayload(input: {
    opts: LlmCallOptions;
    systemPrompt: string;
    prompt: string;
    isJson: boolean;
    modelId: string | undefined;
}): Record<string, unknown> {
    const { opts, systemPrompt, prompt, isJson, modelId } = input;
    const isBasalt = opts.provider === 'basalt';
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

    const isSurgicalOrExtraction =
        !isWriting &&
        Boolean(
            logLower.includes('surgical') ||
                logLower.startsWith('archivist') ||
                logLower.includes('canon gate') ||
                logLower.includes('continuity auditor') ||
                isJson
        );

    const temperature =
        opts.temperature !== undefined
            ? opts.temperature
            : isWriting
              ? 0.75
              : isCreativeArchitecture
                ? 0.72
                : isSurgicalOrExtraction
                  ? 0.25
                  : 0.6;
    const topP =
        opts.top_p !== undefined
            ? opts.top_p
            : isBasalt
              ? 0.95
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
              ? ['</', '/>', '<', '>', '/', '_', '\n', '\n\n', '```']
              : ['\n', ',', ':', '{', '}', '[', ']', '<', '>', '/', '_', '"']);
    // On Basalt, keep XTC off by default: XTC drops high-probability subwords (which
    // causes spelling/contraction glitches on SentencePiece models like Gemma 4) and
    // requires `--more-samplers on`. Callers can still opt in via `opts.xtc_probability`.
    const xtcProbability =
        opts.xtc_probability !== undefined
            ? opts.xtc_probability
            : !isBasalt && isWriting && !isAudioDrama
              ? 0.3
              : 0.0;
    const xtcThreshold = opts.xtc_threshold !== undefined ? opts.xtc_threshold : 0.15;

    const adaptiveP = opts.adaptive_p !== undefined ? opts.adaptive_p : 0.0;
    const adaptivePDecay = opts.adaptive_p_decay !== undefined ? opts.adaptive_p_decay : 0.9;

    const topK = opts.top_k !== undefined ? opts.top_k : isBasalt ? 64 : undefined;
    const samplerOrder = opts.sampler_order || [0, 1, 3, 4, 2, 5];

    const needsBasaltNeutralPenalties =
        isBasalt && temperature > 0 && (isSurgicalOrExtraction || temperature <= 0.3);
    const basaltRepetitionPenalty =
        opts.repetition_penalty !== undefined
            ? opts.repetition_penalty
            : needsBasaltNeutralPenalties
              ? 1.0
              : undefined;
    const basaltPresencePenalty =
        opts.presence_penalty !== undefined
            ? opts.presence_penalty
            : needsBasaltNeutralPenalties
              ? 0
              : undefined;
    const basaltFrequencyPenalty =
        opts.frequency_penalty !== undefined
            ? opts.frequency_penalty
            : needsBasaltNeutralPenalties
              ? 0
              : undefined;

    const payload: Record<string, unknown> = {
        model: modelId,
        messages,
        max_tokens: targetMaxTokens,
        temperature,
        top_p: topP,
        ...(topK !== undefined ? { top_k: topK } : {}),
        min_p: minP,
        ...(isBasalt && basaltRepetitionPenalty !== undefined
            ? { repetition_penalty: basaltRepetitionPenalty }
            : {}),
        ...(isBasalt && basaltPresencePenalty !== undefined
            ? { presence_penalty: basaltPresencePenalty }
            : {}),
        ...(isBasalt && basaltFrequencyPenalty !== undefined
            ? { frequency_penalty: basaltFrequencyPenalty }
            : {}),
        ...(!isBasalt
            ? {
                  sampler_order: samplerOrder,
                  order: samplerOrder,
                  dry_multiplier: dryMultiplier,
                  dry_base: dryBase,
                  dry_allowed_length: dryAllowedLength,
                  dry_range: dryRange,
                  dry_sequence_breakers: drySequenceBreakers
              }
            : {})
    };

    if (xtcProbability > 0) {
        payload.xtc_probability = xtcProbability;
        payload.xtc_threshold = xtcThreshold;
    }

    if (opts.stop && Array.isArray(opts.stop)) {
        payload.stop = opts.stop;
    } else if (!isBasalt) {
        payload.stop = ['<|im_end|>', '<|endoftext|>', '<|im_start|>'];
    }

    if (!isBasalt && adaptiveP > 0) {
        payload.adaptive_p = adaptiveP;
        payload.adaptive_p_decay = adaptivePDecay;
    }

    const hasTools = Boolean(opts.tools && Array.isArray(opts.tools) && opts.tools.length > 0);
    if (hasTools && opts.tools) {
        payload.tools = formatOpenAITools(opts.tools);
        if (opts.tool_choice) {
            payload.tool_choice = opts.tool_choice;
        }
    }

    if (isJson && !isThinkingEnabled && !hasTools) {
        payload.response_format = { type: 'json_object' };
    }

    const gbnfGrammar = opts.grammar || opts.gbnf;
    if (gbnfGrammar && !isThinkingEnabled && (!isBasalt || !hasTools)) {
        payload.grammar = gbnfGrammar;
    }

    if (!isThinkingEnabled) {
        payload.reasoning_effort = 'none';
        if (isBasalt) {
            payload.enable_thinking = false;
            payload.chat_template_kwargs = { enable_thinking: false };
        }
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
        if (isBasalt) {
            payload.enable_thinking = true;
            payload.chat_template_kwargs = { enable_thinking: true };
            if (budget > 0) {
                payload.reasoning_budget_tokens = budget;
            }
        } else {
            payload.enable_reasoning = true;
        }
    }
    return payload;
}

const BASALT_EXTENDED_SAMPLER_GROUPS: ReadonlyArray<{
    pattern: RegExp;
    keys: readonly string[];
}> = [
    { pattern: /\bxtc_/i, keys: ['xtc_probability', 'xtc_threshold'] },
    {
        pattern: /\bdry_/i,
        keys: [
            'dry_multiplier',
            'dry_base',
            'dry_allowed_length',
            'dry_range',
            'dry_sequence_breakers'
        ]
    },
    { pattern: /\badaptive_p/i, keys: ['adaptive_p', 'adaptive_p_decay'] },
    { pattern: /\bsampler_order\b/i, keys: ['sampler_order', 'order'] }
];

/**
 * Strips extended sampler fields from a Basalt request payload when the server rejects
 * them because `--more-samplers` is not enabled. Returns the cloned payload without the
 * rejected keys and the list of keys that were actually removed.
 */
export function stripBasaltUnsupportedSamplers(
    payload: Record<string, unknown>,
    errorText: string
): { nextPayload: Record<string, unknown>; strippedKeys: string[] } {
    if (!/--more-samplers/i.test(errorText)) {
        return { nextPayload: payload, strippedKeys: [] };
    }

    const keysToStrip = new Set<string>();
    for (const group of BASALT_EXTENDED_SAMPLER_GROUPS) {
        if (group.pattern.test(errorText)) {
            for (const key of group.keys) keysToStrip.add(key);
        }
    }

    // If the error mentions --more-samplers without naming a specific parameter family,
    // fall back to stripping all extended sampler families (XTC, DRY, adaptive-p).
    if (keysToStrip.size === 0) {
        for (const group of BASALT_EXTENDED_SAMPLER_GROUPS.slice(0, 3)) {
            for (const key of group.keys) keysToStrip.add(key);
        }
    }

    const nextPayload: Record<string, unknown> = { ...payload };
    const strippedKeys: string[] = [];
    for (const key of keysToStrip) {
        if (key in nextPayload) {
            delete nextPayload[key];
            strippedKeys.push(key);
        }
    }

    return {
        nextPayload: strippedKeys.length > 0 ? nextPayload : payload,
        strippedKeys
    };
}
