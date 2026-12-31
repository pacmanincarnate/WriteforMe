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
import { buildKoboldSamplerSettings } from './localSamplerProfiles';

export {
    buildBasaltSamplerSummary,
    buildKoboldSamplerSettings,
    type BasaltSamplerSummary,
    type KoboldSamplerInput,
    type KoboldSamplerSettings
} from './localSamplerProfiles';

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

    const koboldSampler = buildKoboldSamplerSettings({
        isWritingAgent: isWriting,
        isCreativeArchitecture,
        isAudioDramaMode: isAudioDrama,
        isSurgicalOrExtraction,
        temperature: opts.temperature,
        top_p: opts.top_p,
        top_k: opts.top_k,
        min_p: opts.min_p,
        rep_pen: opts.rep_pen ?? opts.repetition_penalty,
        sampler_order: opts.sampler_order,
        dry_multiplier: opts.dry_multiplier,
        dry_base: opts.dry_base,
        dry_allowed_length: opts.dry_allowed_length,
        dry_penalty_last_n: opts.dry_penalty_last_n ?? opts.dry_range,
        dry_sequence_breakers: opts.dry_sequence_breakers,
        xtc_probability: opts.xtc_probability,
        xtc_threshold: opts.xtc_threshold,
        adaptive_target: opts.adaptive_target ?? opts.adaptive_p,
        adaptive_decay: opts.adaptive_decay ?? opts.adaptive_p_decay
    });
    const temperature = koboldSampler.temperature;
    const topP = koboldSampler.top_p;
    const topK = koboldSampler.top_k;
    const minP = koboldSampler.min_p;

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
        top_k: topK,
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
                  rep_pen: koboldSampler.rep_pen,
                  sampler_order: koboldSampler.sampler_order,
                  dry_multiplier: koboldSampler.dry_multiplier,
                  ...(koboldSampler.dry_multiplier > 0
                      ? {
                            dry_base: koboldSampler.dry_base,
                            dry_allowed_length: koboldSampler.dry_allowed_length,
                            dry_penalty_last_n: koboldSampler.dry_penalty_last_n,
                            dry_sequence_breakers: koboldSampler.dry_sequence_breakers
                        }
                      : {})
              }
            : {})
    };

    if (koboldSampler.xtc_probability > 0) {
        payload.xtc_probability = koboldSampler.xtc_probability;
        payload.xtc_threshold = koboldSampler.xtc_threshold;
    }

    if (opts.stop && Array.isArray(opts.stop)) {
        payload.stop = opts.stop;
    }

    if (!isBasalt && koboldSampler.adaptive_target > 0) {
        payload.adaptive_target = koboldSampler.adaptive_target;
        payload.adaptive_decay = koboldSampler.adaptive_decay;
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
            'dry_penalty_last_n',
            'dry_range',
            'dry_sequence_breakers'
        ]
    },
    {
        pattern: /\badaptive_(?:p|target|decay)\b/i,
        keys: ['adaptive_target', 'adaptive_decay', 'adaptive_p', 'adaptive_p_decay']
    },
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
