/**
 * @module utils/plainError
 * Services answer a failed call with JSON, and it ends up inside the error message. This keeps the
 * sentence in it and drops the rest.
 */

function sentenceIn(value: unknown): string {
    if (typeof value === 'string') return value.trim();
    if (!value || typeof value !== 'object') return '';
    const { error, message } = value as { error?: unknown; message?: unknown };
    return sentenceIn(message) || sentenceIn(error);
}

/** The message with a JSON answer in it replaced by that answer's own message. */
export function plainErrorText(message: string): string {
    const start = message.indexOf('{');
    const end = message.lastIndexOf('}');
    if (start < 0 || end < start) return message;
    try {
        const sentence = sentenceIn(JSON.parse(message.slice(start, end + 1)));
        return sentence ? `${message.slice(0, start)}${sentence}${message.slice(end + 1)}` : message;
    } catch {
        return message;
    }
}

const SERVICE =
    /OpenRouter|nano-GPT|Anthropic|Gemini|OpenAI|KoboldCPP|ComfyUI|Basalt|Codex Bridge|Claude Code|Audio\.cpp|Drama-3/;
/** Services that are programs on the author's computer: they are off, not out of reach. */
const ON_THIS_COMPUTER = /KoboldCPP|ComfyUI|Basalt|Codex Bridge|Claude Code|Audio\.cpp|Drama-3/;

/** The status of an answer, wherever the client that threw it put the number. */
function statusIn(message: string): number {
    const found = /\((\d{3})\)|\b(?:HTTP|Error|failed|status)\b:?\s*(\d{3})\b/i.exec(message);
    return Number(found?.[1] || found?.[2]) || 0;
}

/** What the service itself said, without the words that the client put in front. */
function reasonIn(message: string): string {
    const told =
        /Details: (.+)$/s.exec(message) || /(?:\(\d{3}\)[:.]? |\b\d{3} - |\bfailed: )(.+)$/s.exec(message);
    const reason = (told?.[1] || '')
        .replace(/^\d{3}\s+/, '')
        .replace(/^model: /, '')
        .trim();
    return reason.length > 200 ? `${reason.slice(0, 200)}…` : reason;
}

/** The ways a call fails, the first that fits. `because` is ": " and the service's reason, or ''. */
const FAILURES: Array<{
    status?: (status: number) => boolean;
    said?: RegExp;
    told: (service: string, because: string, status: number) => string;
}> = [
    {
        said: /api key is missing/i,
        told: (service) => `${service} needs a key, which goes in Settings`
    },
    {
        status: (status) => status === 401,
        said: /authorization failed|api key not valid|(invalid|incorrect) (x-)?api[- ]key/i,
        told: (service) => `${service} refused the key`
    },
    {
        status: (status) => status === 402,
        said: /insufficient credits|out of credits?\b|credit balance is too low/i,
        told: (service) => `${service} is out of credit`
    },
    {
        status: (status) => status === 429,
        said: /rate limit/i,
        told: (service) => `${service} is getting too many requests, so try again in a minute`
    },
    { said: /request timed out|timed out waiting/i, told: (service) => `${service} took too long to answer` },
    {
        said: /thinking budget|token budget|thinking phase/i,
        told: () => 'the model used up its whole answer on thinking'
    },
    { said: /cut off at token limit|token limit/i, told: () => 'the answer got too long and was cut off' },
    {
        said: /failed to fetch|could not connect|connection (error|refused)|networkerror|load failed/i,
        told: (service) =>
            ON_THIS_COMPUTER.test(service) ? `${service} is not running` : `${service} cannot be reached`
    },
    {
        said: /returned (an? )?(invalid JSON|empty|no content)|response as JSON/i,
        told: () => 'the model sent no answer that can be used'
    },
    { said: /no image returned/i, told: (service) => `${service} sent no picture` },
    {
        status: (status) => status === 404,
        told: (service, because) => `${service} does not have this model${because}`
    },
    {
        status: (status) => status >= 500,
        told: (service, _, status) => `${service} has a fault of its own (${status})`
    },
    {
        status: (status) => status >= 400,
        said: /\bAPI failed: /,
        told: (service, because) => `${service} refused the request${because}`
    }
];

/** A sentence as the end of another one: "The disk is full." becomes "the disk is full". */
export const asSentenceEnd = (sentence: string): string =>
    sentence
        .trim()
        .replace(/\.$/, '')
        .replace(/^(The|This|There|No|All|It|A|An) /, (word) => word.toLowerCase());

/**
 * Why something did not work, in words for the end of a sentence: "The scene was not written:
 * OpenRouter refused the key". A failed call is known by the text of its error, which the logs keep
 * as it came. Anything else is told in its own words.
 */
export function problemInWords(error: unknown): string {
    const said = plainErrorText(error instanceof Error ? error.message : String(error ?? ''));
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : '';
    const status = statusIn(said);
    const failure = FAILURES.find((kind) => kind.status?.(status) || kind.said?.test(said));
    const reason = (status && plainErrorText(cause)) || reasonIn(said);
    const service = SERVICE.exec(said)?.[0] || 'the service';
    const told = failure ? failure.told(service, reason ? `: ${reason}` : '', status) : said;
    return asSentenceEnd(told);
}
