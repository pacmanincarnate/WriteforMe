/**
 * @module pipeline/archivistJsonSanitizer
 * Deterministic JSON repair helpers for post-scene Archivist LLM responses:
 * strips out-of-string JS comments (`/* ... * /`, `// ...`), stray markdown tokens (`**]`),
 * missing opening quotes on keys, trailing commas, and unescaped interior quotes/newlines.
 */

/**
 * Strips `/* ... * /` block comments, `// ...` line comments, and stray markdown bold/italic
 * asterisks (`**` before `]` / `}`) strictly outside JSON double-quoted string literals.
 */
function stripOutsideStringNoise(input: string): string {
    let out = '';
    let inString = false;
    let escaped = false;
    for (let i = 0; i < input.length; i += 1) {
        const ch = input[i];
        const next = i + 1 < input.length ? input[i + 1] : '';
        if (inString) {
            out += ch;
            if (escaped) {
                escaped = false;
            } else if (ch === '\\') {
                escaped = true;
            } else if (ch === '"') {
                inString = false;
            }
            continue;
        }
        if (ch === '"') {
            inString = true;
            out += ch;
            continue;
        }
        if (ch === '/' && next === '*') {
            const closeIdx = input.indexOf('*/', i + 2);
            if (closeIdx !== -1) {
                i = closeIdx + 1;
                continue;
            }
        }
        if (ch === '/' && next === '/') {
            const nlIdx = input.indexOf('\n', i + 2);
            if (nlIdx === -1) break;
            i = nlIdx - 1;
            continue;
        }
        if (ch === '*') {
            let j = i;
            while (j < input.length && input[j] === '*') j += 1;
            let k = j;
            while (k < input.length && (input[k] === ' ' || input[k] === '\t')) k += 1;
            if (k < input.length && (input[k] === ']' || input[k] === '}')) {
                i = j - 1;
                continue;
            }
        }
        out += ch;
    }
    return out;
}

/**
 * Escapes unescaped interior double-quotes and raw newlines/tabs inside JSON string literals
 * produced by local/hosted LLMs (e.g. `"quote_evidence": "He said "no" quietly."`).
 */
function repairUnescapedJsonStrings(input: string): string {
    let out = '';
    let inString = false;
    let escaped = false;
    for (let i = 0; i < input.length; i += 1) {
        const ch = input[i];
        if (!inString) {
            if (ch === '"') inString = true;
            out += ch;
            continue;
        }
        if (escaped) {
            out += ch;
            escaped = false;
            continue;
        }
        if (ch === '\\') {
            out += ch;
            escaped = true;
            continue;
        }
        if (ch === '\n') {
            out += '\\n';
            continue;
        }
        if (ch === '\r') {
            continue;
        }
        if (ch === '\t') {
            out += '\\t';
            continue;
        }
        if (ch === '"') {
            let j = i + 1;
            while (
                j < input.length &&
                (input[j] === ' ' || input[j] === '\t' || input[j] === '\r' || input[j] === '\n')
            ) {
                j += 1;
            }
            const next = j < input.length ? input[j] : '';
            const isClosingQuote =
                next === '' || next === ',' || next === '}' || next === ']' || next === ':';
            if (isClosingQuote) {
                inString = false;
                out += ch;
            } else {
                out += '\\"';
            }
            continue;
        }
        out += ch;
    }
    return out;
}

/**
 * Deterministic cleanup for LLM JSON punctuation artifacts:
 * out-of-string JS comments, stray markdown asterisks before brackets, missing opening quotes
 * on property keys, duplicate quote-comma glitches, trailing commas, and unescaped inner quotes.
 */
export function sanitizeArchivistJsonCandidate(candidate: string): string {
    const quoteBalanced = candidate.replace(/([{,]\s*)([a-zA-Z_][a-zA-Z0-9_]*)":/g, '$1"$2":');
    const noiseCleaned = stripOutsideStringNoise(quoteBalanced)
        .replace(/",\s*",(?=\s*\r?\n\s*"[a-zA-Z0-9_]+"\s*:)/g, '",')
        .replace(/,\s*([}\]])/g, '$1');
    return repairUnescapedJsonStrings(noiseCleaned);
}

/** Parses JSON strictly first, falling back once to deterministic punctuation cleanup. */
export function tryParseJsonWithSanitize<T>(candidate: string): T | null {
    const trimmed = candidate.trim();
    if (!trimmed) return null;
    try {
        return JSON.parse(trimmed) as T;
    } catch {
        try {
            return JSON.parse(sanitizeArchivistJsonCandidate(trimmed)) as T;
        } catch {
            return null;
        }
    }
}
