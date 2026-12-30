/**
 * @module utils/xml
 * XML escaping, decoding, tag/attribute extraction, and structured
 * object-to-XML serialization helpers used across the agent pipeline.
 */

/** Escapes XML reserved characters (`&`, `<`, `>`, `"`, `'`). */
export function escapeXml(str: unknown): string {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

/** Decodes standard named, decimal, numeric, and malformed `&amp` XML entities. */
export function decodeXmlEntities(str: unknown): string {
    if (!str) return '';
    return String(str)
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, (_match, dec: string) => String.fromCharCode(parseInt(dec, 10)))
        .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => String.fromCharCode(parseInt(hex, 16)))
        .replace(/&amp(?![a-zA-Z0-9#])/g, '&');
}

/**
 * Reads a quote-matched XML attribute value from an attribute string, preserving
 * apostrophes inside double-quoted values and double quotes inside single-quoted values.
 */
export function readXmlAttr(attrStr: string, attrName: string): string {
    if (!attrStr || !attrName) return '';
    const escaped = attrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const doubleQuoted = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*"([^"]*)"`, 'i').exec(attrStr);
    if (doubleQuoted) return decodeXmlEntities(doubleQuoted[1].trim());
    const singleQuoted = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*'([^']*)'`, 'i').exec(attrStr);
    if (singleQuoted) return decodeXmlEntities(singleQuoted[1].trim());
    return '';
}

/** Strips XML tags and normalizes whitespace for clean plain-text display. */
export function stripXmlTags(str: unknown): string {
    if (!str || typeof str !== 'string') return '';
    return decodeXmlEntities(str)
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

const LIST_ITEM_TAG = /<\/?(?:item|li|ul|ol|list|point|bullet)\b[^>]*>/gi;

const BULLET = /^[-*\u2022]\s+/;

function hasListMarkup(value: string): boolean {
    LIST_ITEM_TAG.lastIndex = 0;
    if (LIST_ITEM_TAG.test(value)) return true;
    const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    return lines.length > 1 && lines.every((line) => BULLET.test(line));
}

/**
 * Splits a text value into its list entries, one clean line each. A model sometimes answers a
 * prose field with `<item>...</item>` elements or a bulleted list. Text with no list markup comes
 * back as its non-empty lines.
 */
export function listLines(value: unknown): string[] {
    if (typeof value !== 'string' || !value.trim()) return [];
    const marked = hasListMarkup(value);
    const lines = (marked ? value.replace(LIST_ITEM_TAG, '\n') : value)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    return marked ? lines.map((line) => line.replace(BULLET, '')).filter(Boolean) : lines;
}

/** A prose value with any list markup flattened to one entry per line. Plain prose is only trimmed. */
export function listText(value: unknown): string {
    if (typeof value !== 'string') return '';
    return hasListMarkup(value) ? listLines(value).join('\n') : value.trim();
}

/** True for a value that holds several entries, one per line, and not paragraphs of prose. */
export function isListValue(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    const text = listText(value);
    return text.includes('\n') && !/\n\s*\n/.test(text);
}

/**
 * A stored value as it goes into a prompt: several entries become a dash list on their own lines,
 * prose is passed through. Dashes, not `<item>` tags, so the model is not taught to answer in them.
 */
export function promptList(value: unknown): string {
    if (!isListValue(value)) return typeof value === 'string' ? listText(value) : '';
    return `\n${listLines(value)
        .map((line) => `- ${line}`)
        .join('\n')}\n`;
}

/**
 * Recovers inner text for `<tag>` when a local LLM mutates the closing tag name
 * (e.g. `<status_quo>...</status_opoulos>\n<character_briefs>`). Only fires when
 * exact `</tag>` is absent and a mismatched closing tag sits outside any open child tag
 * right before another tag or end-of-text.
 */
function extractTagWithTypoClose(text: string, tag: string): string {
    const openRe = new RegExp('<' + tag + '(?:\\s+[^>]*)?>', 'i');
    const openMatch = openRe.exec(text);
    if (!openMatch) return '';
    const startIdx = openMatch.index + openMatch[0].length;
    const rest = text.slice(startIdx);
    const tokenRe = /<(\/?)([a-zA-Z_][a-zA-Z0-9_-]*)(?:\s+[^>]*)?(\/?)>/g;
    const openChildren: string[] = [];
    let tok: RegExpExecArray | null;
    while ((tok = tokenRe.exec(rest)) !== null) {
        const isClose = tok[1] === '/';
        const name = tok[2].toLowerCase();
        const isSelfClose = tok[3] === '/';
        if (isSelfClose) continue;
        if (!isClose) {
            // Re-opening the same top-level tag means the previous one was never closed cleanly.
            if (name === tag.toLowerCase() && openChildren.length === 0) break;
            openChildren.push(name);
            continue;
        }
        const childIdx = openChildren.lastIndexOf(name);
        if (childIdx !== -1) {
            openChildren.splice(childIdx);
            continue;
        }
        if (openChildren.length === 0) {
            const after = rest.slice(tok.index + tok[0].length);
            if (/^\s*(?:<[a-zA-Z/]|$)/.test(after)) {
                const candidate = rest.slice(0, tok.index).trim();
                return candidate ? decodeXmlEntities(candidate) : '';
            }
        }
    }
    return '';
}

/** Extracts the trimmed inner content of the first matching `<tag>...</tag>` element. */
export function extractTag(text: string, tag: string): string {
    if (!text || !tag) return '';
    const regex = new RegExp('<' + tag + '(?:\\s+[^>]*)?>([\\s\\S]*?)</' + tag + '\\s*>', 'i');
    const match = text.match(regex);
    if (match) return decodeXmlEntities(match[1].trim());
    return extractTagWithTypoClose(text, tag);
}

/** Extracts an attribute value from the opening `<tag ... attr="...">` element. */
export function extractTagAttribute(text: string, tag: string, attrName: string): string {
    if (!text || !tag || !attrName) return '';
    const regex = new RegExp('<' + tag + '[^>]*\\b' + attrName + '=["\']([^"\']*)["\'][^>]*>', 'i');
    const match = regex.exec(text);
    return match ? decodeXmlEntities(match[1].trim()) : '';
}

/** Extracts inner content for every matching `<tag>...</tag>` occurrence (recovering typoed closing tags). */
export function extractAllTags(text: string, tag: string): string[] {
    if (!text || !tag) return [];
    const exactRegex = new RegExp('<' + tag + '(?:\\s+[^>]*)?>([\\s\\S]*?)</' + tag + '\\s*>', 'gi');
    const exactMatches = [...text.matchAll(exactRegex)];
    const openRegex = new RegExp('<' + tag + '(?:\\s+[^>]*)?>', 'gi');
    const openMatches = [...text.matchAll(openRegex)];
    if (openMatches.length <= exactMatches.length) {
        return exactMatches.map((m) => decodeXmlEntities(m[1].trim()));
    }
    // Recover blocks whose closing tag was typoed (e.g. </seed_anchor> for <sequence_anchor>).
    const results: string[] = [];
    for (let i = 0; i < openMatches.length; i++) {
        const start = openMatches[i].index ?? 0;
        const end = i + 1 < openMatches.length ? (openMatches[i + 1].index ?? text.length) : text.length;
        const slice = text.slice(start, end);
        const extracted = extractTag(slice, tag);
        if (extracted) results.push(extracted);
    }
    return results;
}

/**
 * Extracts `<childTag>` elements inside `<parentTag>...</parentTag>`.
 * Supports both 2-argument `(text, childTag)` and 3-argument `(text, parentTag, childTag)` calls.
 */
export function extractTagList(
    text: string,
    parentOrChildTag: string,
    childTag: string | null = null
): string[] {
    if (!text || !parentOrChildTag) return [];
    if (!childTag) {
        return extractAllTags(text, parentOrChildTag);
    }
    const pMatch = new RegExp(
        '<' + parentOrChildTag + '(?:\\s+[^>]*)?>([\\s\\S]*?)</' + parentOrChildTag + '\\s*>',
        'i'
    ).exec(text);
    return pMatch ? extractAllTags(pMatch[1], childTag) : extractAllTags(text, childTag);
}

/**
 * Domain-aware object/array to XML serializer used by agent prompts and reviewers.
 */
export function formatObjectToXml(obj: unknown, itemTag: string | null = null): string {
    if (obj === null || obj === undefined) return '';
    if (typeof obj === 'string') return obj;
    if (typeof obj === 'number' || typeof obj === 'boolean') return String(obj);

    if (Array.isArray(obj)) {
        if (obj.length === 0) return '';
        return obj
            .map((item) => {
                if (!item || typeof item !== 'object') {
                    const tag = itemTag || 'item';
                    return `  <${tag}>${escapeXml(String(item))}</${tag}>`;
                }
                const rec = item as Record<string, unknown>;

                // Domain: Character profile
                if (
                    rec.id &&
                    (rec.core_flaw !== undefined ||
                        rec.core_desire !== undefined ||
                        rec.vocal_cadence !== undefined ||
                        rec.role !== undefined)
                ) {
                    return `  <character_profile>\n    <id>${escapeXml(rec.id)}</id>\n    <name>${escapeXml(rec.name || 'Unnamed')}</name>\n    <role>${escapeXml(rec.role || '')}</role>\n${rec.corner_role ? `    <corner_role>${escapeXml(rec.corner_role)}</corner_role>\n` : ''}    <core_flaw>${escapeXml(rec.core_flaw || '')}</core_flaw>\n    <core_desire>${escapeXml(rec.core_desire || '')}</core_desire>\n    <vocal_cadence>${escapeXml(rec.vocal_cadence || rec.voice_sample || 'Standard')}</vocal_cadence>\n  </character_profile>`;
                }
                // Domain: Thread
                if (rec.id && (rec.name !== undefined || rec.description !== undefined) && !rec.core_flaw) {
                    return `  <thread>\n    <thread_id>${escapeXml(rec.id)}</thread_id>\n    <name>${escapeXml(rec.name || '')}</name>\n    <description>${escapeXml(rec.description || '')}</description>\n  </thread>`;
                }
                // Domain: Character arc
                if (
                    rec.char_id ||
                    rec.lie_believed !== undefined ||
                    rec.truth_needed !== undefined ||
                    rec.arc_catalyst !== undefined
                ) {
                    return `  <arc>\n    <char_id>${escapeXml(rec.char_id || rec.id || '')}</char_id>\n${rec.corner_role ? `    <corner_role>${escapeXml(rec.corner_role)}</corner_role>\n` : ''}    <lie_believed>${escapeXml(rec.lie_believed || '')}</lie_believed>\n    <truth_needed>${escapeXml(rec.truth_needed || '')}</truth_needed>\n    <arc_catalyst>${escapeXml(rec.arc_catalyst || '')}</arc_catalyst>\n    <arc_description>${escapeXml(rec.description || rec.arc_description || '')}</arc_description>\n${rec.web_pressure ? `    <web_pressure>${escapeXml(rec.web_pressure)}</web_pressure>\n` : ''}  </arc>`;
                }
                // Generic object inside array
                const tag = itemTag || 'item';
                const inner = Object.entries(rec)
                    .filter(([, v]) => v !== undefined && v !== null && typeof v !== 'function')
                    .map(
                        ([k, v]) =>
                            `    <${k}>${typeof v === 'object' ? formatObjectToXml(v) : escapeXml(String(v))}</${k}>`
                    )
                    .join('\n');
                return `  <${tag}>\n${inner}\n  </${tag}>`;
            })
            .join('\n');
    }

    if (typeof obj === 'object') {
        const inner = Object.entries(obj as Record<string, unknown>)
            .filter(([, v]) => v !== undefined && v !== null && typeof v !== 'function')
            .map(([k, v]) => {
                if (Array.isArray(v)) {
                    return `  <${k}>\n${formatObjectToXml(v)}\n  </${k}>`;
                }
                if (typeof v === 'object') {
                    return `  <${k}>\n${formatObjectToXml(v)}\n  </${k}>`;
                }
                return `  <${k}>${escapeXml(String(v))}</${k}>`;
            })
            .join('\n');
        return itemTag ? `<${itemTag}>\n${inner}\n</${itemTag}>` : inner;
    }

    return String(obj);
}
