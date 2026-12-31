/**
 * @module services/llm/localSamplerProfiles
 * Single source of truth for local-provider (KoboldCPP and Basalt) sampler profiles,
 * shared between wire-payload assembly and prompt-log telemetry.
 */

export interface KoboldSamplerSettings {
    profile: string;
    temperature: number;
    top_p: number;
    top_k: number;
    min_p: number;
    rep_pen: number;
    sampler_order: number[];
    dry_multiplier: number;
    dry_base: number;
    dry_allowed_length: number;
    dry_penalty_last_n: number;
    dry_sequence_breakers: string[];
    xtc_probability: number;
    xtc_threshold: number;
    adaptive_target: number;
    adaptive_decay: number;
}

export interface KoboldSamplerInput {
    isWritingAgent: boolean;
    isCreativeArchitecture: boolean;
    isAudioDramaMode: boolean;
    isSurgicalOrExtraction?: boolean;
    temperature?: number;
    top_p?: number;
    top_k?: number;
    min_p?: number;
    rep_pen?: number;
    sampler_order?: number[];
    dry_multiplier?: number;
    dry_base?: number;
    dry_allowed_length?: number;
    dry_penalty_last_n?: number;
    dry_sequence_breakers?: string[];
    xtc_probability?: number;
    xtc_threshold?: number;
    adaptive_target?: number;
    adaptive_decay?: number;
}

const DEFAULT_KOBOLD_SAMPLER_ORDER = [6, 0, 1, 3, 4, 2, 5];

/**
 * Resolves effective KoboldCPP sampling parameters as the single source of truth for
 * both wire payloads and prompt-log telemetry.
 *
 * Uses KoboldCPP's native field names (`dry_penalty_last_n`, `adaptive_target`,
 * `adaptive_decay`, `rep_pen`, recommended 7-element `sampler_order`), Gemma-safe
 * truncation (`top_k: 64`, `top_p: 0.95`, XTC off by default), standard prose DRY
 * breakers, and disables DRY on precision/surgical calls so verbatim quotes stay intact.
 */
export function buildKoboldSamplerSettings(input: KoboldSamplerInput): KoboldSamplerSettings {
    const {
        isWritingAgent,
        isCreativeArchitecture,
        isAudioDramaMode,
        isSurgicalOrExtraction = false
    } = input;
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
    const isPrecisionMode =
        !isWritingAgent &&
        !isCreativeArchitecture &&
        (isSurgicalOrExtraction || temperature <= 0.3);
    const dry_multiplier =
        input.dry_multiplier !== undefined
            ? input.dry_multiplier
            : isPrecisionMode
              ? 0.0
              : isWritingAgent
                ? 0.5
                : 0.4;
    const dry_sequence_breakers =
        input.dry_sequence_breakers !== undefined
            ? [...input.dry_sequence_breakers]
            : dry_multiplier <= 0
              ? []
              : isWritingAgent
                ? isAudioDramaMode
                    ? ['\n', ':', '"', '*', '[', ']', '(', ')']
                    : ['\n', ':', '"', '*']
                : isCreativeArchitecture
                  ? ['\n', ':', '"', '*', '<', '>', '/', '_']
                  : ['\n', ':', '"', '{', '}', '[', ']', '<', '>', '/', '_'];

    return {
        profile: isWritingAgent
            ? isAudioDramaMode
                ? 'creative_writing_audio_drama'
                : 'creative_writing'
            : isCreativeArchitecture
              ? 'creative_architecture'
              : isPrecisionMode
                ? 'precision_extraction'
                : 'structured_agents',
        temperature,
        top_p: input.top_p !== undefined ? input.top_p : 0.95,
        top_k: input.top_k !== undefined ? input.top_k : 64,
        min_p:
            input.min_p !== undefined
                ? input.min_p
                : isWritingAgent
                  ? 0.05
                  : isCreativeArchitecture
                    ? 0.06
                    : 0.08,
        rep_pen: input.rep_pen !== undefined ? input.rep_pen : 1.0,
        sampler_order: input.sampler_order ? [...input.sampler_order] : [...DEFAULT_KOBOLD_SAMPLER_ORDER],
        dry_multiplier,
        dry_base: input.dry_base !== undefined ? input.dry_base : 1.75,
        dry_allowed_length: input.dry_allowed_length !== undefined ? input.dry_allowed_length : 3,
        dry_penalty_last_n:
            input.dry_penalty_last_n !== undefined ? input.dry_penalty_last_n : 2048,
        dry_sequence_breakers,
        xtc_probability: input.xtc_probability !== undefined ? input.xtc_probability : 0.0,
        xtc_threshold: input.xtc_threshold !== undefined ? input.xtc_threshold : 0.15,
        adaptive_target: input.adaptive_target !== undefined ? input.adaptive_target : 0.0,
        adaptive_decay: input.adaptive_decay !== undefined ? input.adaptive_decay : 0.9
    };
}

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
