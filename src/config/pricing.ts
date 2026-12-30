/**
 * @module config/pricing
 * List prices for the cloud providers that do not publish them through an API the app already
 * calls (Anthropic, Gemini and OpenAI's image models). OpenRouter and nano-GPT prices come from
 * their own model catalogs instead, so they are not kept here. Used only to show an approximate
 * cost in the log; nothing is billed or blocked from these numbers.
 *
 * Image models are billed by token like the rest: `input` is the text prompt and `output` is
 * the image.
 *
 * To update: read the pricing pages below, change the rows, and move the date.
 *   https://platform.claude.com/docs/en/about-claude/pricing
 *   https://aistudio.google.com/docs/pricing
 *   https://developers.openai.com/api/docs/pricing
 */

/** The day these rows were last read against the providers' pricing pages. */
export const PRICES_CHECKED_ON = '2026-12-24';

/** US dollars per million tokens. */
export interface ModelPrice {
    input: number;
    /** Response tokens, thinking included. */
    output: number;
    /** Input read back from the prompt cache. Defaults to the provider's usual share of `input`. */
    cacheRead?: number;
    /** Input written to the prompt cache. Defaults to the provider's usual multiple of `input`. */
    cacheWrite?: number;
}

export interface PricedModel extends ModelPrice {
    /** A prompt with more tokens than this is billed at the `long` rates. */
    longPromptOver?: number;
    long?: ModelPrice;
    /** A price change the provider has already announced, taking effect on `from` (ISO date). */
    next?: ModelPrice & { from: string };
}

export interface ProviderPriceList {
    /** Cache read price as a share of input, where a row gives none. */
    cacheReadShare: number;
    /** Cache write price as a multiple of input, where a row gives none. */
    cacheWriteMultiple: number;
    /** True when the provider counts thinking tokens apart from response tokens. */
    thinkingBilledApart: boolean;
    models: Readonly<Record<string, PricedModel>>;
}

export const MODEL_PRICES: Readonly<Record<string, ProviderPriceList>> = {
    anthropic: {
        cacheReadShare: 0.1,
        // The app writes five-minute cache entries, which cost 1.25 times the input price.
        cacheWriteMultiple: 1.25,
        thinkingBilledApart: false,
        models: {
            'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
            'claude-mythos-5-2': { input: 8, output: 40, cacheRead: 0.2 },
            'claude-fable-5-1': { input: 10, output: 50, cacheRead: 0.25 },
            'claude-mythos-5-1': { input: 10, output: 50, cacheRead: 0.25 },
            'claude-fable-5': { input: 10, output: 50, cacheRead: 1 },
            'claude-mythos-5': { input: 10, output: 50, cacheRead: 1 },
            'claude-opus-5-6': { input: 4, output: 20, cacheRead: 0.2 },
            'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
            'claude-opus-5': { input: 5, output: 25 },
            'claude-opus-4-8': { input: 5, output: 25 },
            'claude-opus-4-7': { input: 5, output: 25 },
            'claude-opus-4-6': { input: 5, output: 25 },
            'claude-opus-4-5': { input: 5, output: 25 },
            'claude-sonnet-5-6': { input: 2, output: 10, cacheRead: 0.1 },
            'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
            'claude-sonnet-5': { input: 2, output: 10 },
            'claude-sonnet-4-6': { input: 3, output: 15 },
            'claude-sonnet-4-5': { input: 3, output: 15 },
            'claude-haiku-5-5': {
                input: 0.1,
                output: 0.5,
                longPromptOver: 100_000,
                long: { input: 0.5, output: 2.5 }
            },
            'claude-haiku-4-5': { input: 1, output: 5 }
        }
    },
    gemini: {
        cacheReadShare: 0.1,
        // Implicit caching has no write fee: the first pass is billed as plain input.
        cacheWriteMultiple: 1,
        // candidatesTokenCount leaves thoughts out; both are billed at the output price.
        thinkingBilledApart: true,
        models: {
            'gemini-4-carbon': {
                input: 4,
                output: 20,
                cacheRead: 0.2,
                next: { from: '2027-01-12', input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 }
            },
            'gemini-4-neon': {
                input: 3,
                output: 15,
                cacheRead: 0.15,
                next: { from: '2027-01-12', input: 3, output: 15, cacheRead: 0.15, cacheWrite: 3.75 }
            },
            'gemini-4-hydrogen': {
                input: 1.5,
                output: 7.5,
                cacheRead: 0.075,
                next: { from: '2027-01-12', input: 1.5, output: 7.5, cacheRead: 0.075, cacheWrite: 1.875 }
            },
            'gemini-helium': { input: 1.5, output: 7.5, cacheRead: 0.075 },
            'gemini-3.8-flash': {
                input: 0.75,
                output: 3.75,
                next: { from: '2027-01-01', input: 1.5, output: 7.5 }
            },
            // Requests to 3.7 Flash are served by 3.8 Flash.
            'gemini-3.7-flash': {
                input: 0.75,
                output: 3.75,
                next: { from: '2027-01-01', input: 1.5, output: 7.5 }
            },
            'gemini-3.6-flash': {
                input: 0.75,
                output: 3.75,
                next: { from: '2027-01-01', input: 1.5, output: 7.5 }
            },
            'gemini-3.5-flash': { input: 1.5, output: 9 },
            'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
            'gemini-3.1-pro': {
                input: 2,
                output: 12,
                longPromptOver: 200_000,
                long: { input: 4, output: 18 }
            },
            'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
            'gemini-3-flash': { input: 0.5, output: 3 },
            'gemini-2.5-pro': {
                input: 1.25,
                output: 10,
                longPromptOver: 200_000,
                long: { input: 2.5, output: 15 }
            },
            'gemini-2.5-flash': { input: 0.3, output: 2.5 },
            'gemini-2.5-flash-lite': { input: 0.1, output: 0.4 },
            // Image models. A 1K image is about 1,120 output tokens.
            'gemini-nano-banana-3': { input: 1.5, output: 30 },
            'gemini-nano-banana-2.1': { input: 1.5, output: 30 },
            'gemini-3.1-flash-image': { input: 0.5, output: 60 },
            'gemini-3.1-flash-lite-image': { input: 0.25, output: 30 },
            'gemini-3-pro-image': { input: 2, output: 120 },
            'gemini-2.5-flash-image': { input: 0.3, output: 30 }
        }
    },
    // Image models only: the app has no OpenAI text provider.
    openai: {
        cacheReadShare: 0.25,
        cacheWriteMultiple: 1,
        thinkingBilledApart: false,
        models: {
            'gpt-image-2.6-flare': { input: 5, output: 30 },
            'gpt-image-2.6-sunburst': { input: 5, output: 30 },
            'gpt-image-2.5-flare': { input: 5, output: 30 },
            'gpt-image-2.5-sunburst': { input: 5, output: 30 }
        }
    }
};
