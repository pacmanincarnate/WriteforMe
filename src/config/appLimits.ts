/**
 * @module config/appLimits
 * Operational timeouts, retry counts, UI debounce/transition delays,
 * cache TTLs, audio DSP/encoding defaults, and RAG/chunking/prompt limits.
 */

export const TIMEOUTS_MS = {
    defaultFetch: 120000,
    embedding: 30000,
    audioCppQueue: 60000,
    masteringWorker: 120000,
    updateManifest: 6000,
    updateGithub: 8000,
    koboldPreflight: 2000,
    mcpSetupSettle: 120
} as const;

export const RETRY_LIMITS = {
    apiMaxRetries: 3,
    embeddingMaxRetries: 3,
    escalationMaxAttempts: 3,
    editorialHarnessMaxAttempts: 3
} as const;

export const UI_DELAYS_MS = {
    searchDebounce: 300,
    textareaDebounce: 350,
    /** How long typing must pause before a cover redraws its title. */
    coverTitleSettle: 600,
    sceneTransition: 420,
    scrollRetry: 60
} as const;

export const CACHE_TTLS_MS = {
    openRouterSmartRouting: 30 * 60 * 1000,
    openRouterStickyPin: 60 * 60 * 1000
} as const;

export const AUDIO_DSP_DEFAULTS = {
    defaultSampleRate: 44100,
    fallbackTtsSampleRate: 24000,
    standardSampleRates: [16000, 22050, 24000, 32000, 44100, 48000] as readonly number[],
    mp3BitrateKbps: 128,
    highPassHz: 75,
    fadeMs: 15,
    narratorTargetLufs: -16.5,
    dialogueTargetLufs: -18.0,
    peakLimitDb: -1.5,
    silenceGateLufs: -70
} as const;

export const RAG_LIMITS = {
    chunkTargetSize: 1800,
    chunkMaxSize: 2500,
    loreTitleMaxChars: 60,
    bm25K1: 1.2,
    bm25Weights: { topic: 4.0, detail: 1.0, related: 2.0 },
    queryExpansionLexical: 6,
    queryExpansionVector: 8,
    /** Lore entries a search returns, before related topics. */
    loreResults: 3,
    /** Related topics added after the results. */
    loreNeighbors: 3,
    /** Candidates each of the two searches hands to the merge. */
    hybridPool: 8,
    /** How far under the similarity threshold an entry may be when the word search also finds it. */
    hybridNearMiss: 0.15,
    rrfK: 60,
    distillRawFallbackChars: 10000,
    distillSectionFallbackChars: 2000,
    distillMaxReduceInputChars: 20000,
    distillClusterFallbackChars: 4000
} as const;

/** Recalling earlier scenes for the scene being written. See docs/SCENE_RECALL.md. */
export const SCENE_RECALL = {
    /** Earlier scenes added to the writing prompt. */
    limit: 8,
    /** Cosine similarity an earlier scene needs to count as relevant by meaning. */
    minSimilarity: 0.5,
    /** Word-search score (0 to 1) an earlier scene needs to count as relevant by words. */
    minWordScore: 0.35,
    /** A word match is worth this much of an equal meaning match. */
    wordScoreScale: 0.8,
    bothBonus: 0.05,
    /** Used for scenes written before importance was recorded. */
    defaultImportance: 5,
    /** Relevance of an earlier step of a thread the new scene moves, when nothing else matched it. */
    threadRelevance: 0.5,
    weights: { relevance: 0.7, importance: 0.2, cast: 0.1, thread: 0.15 },
    /** Scene notes embedded per scene written, so a long imported story indexes over a few scenes. */
    indexBatch: 40,
    indexConcurrency: 4
} as const;

/** Condensing a character's story events. See docs/CHARACTER_HISTORY.md. */
export const CAST_DIGEST = {
    /** New story events a character needs before the older ones are condensed. */
    every: 10,
    /** Characters condensed after one scene, so a busy scene adds at most this many calls. */
    perScene: 2,
    maxWords: 160
} as const;

export const LOG_AND_PROMPT_LIMITS = {
    promptLogCap: 250,
    responseSnippetChars: 300
} as const;
