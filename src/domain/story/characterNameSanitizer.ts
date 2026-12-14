/**
 * @module domain/story/characterNameSanitizer
 * Pure helpers for stripping parenthetical staging annotations from `characters_present` entries
 * and filtering collective/background ambiance phrases so they never spawn as cast members.
 */

const COLLECTIVE_OR_BACKGROUND_RE =
    /\b(?:background|off[- ]?screen|crowd|crowds|vendors|passersby|passers[- ]by|customers|patrons|guests|shoppers|pedestrians|bystanders|extras|audience|villagers|townspeople|staff|employees|soldiers|guards|officers|students|neighbors|strangers|people|unspecified|various|several|multiple|everyone|nobody|none|anonymous|unidentified)\b/i;

/** Strips trailing parenthetical stage/channel annotations (e.g. `(phone)`, `(seen across the street)`). */
export function stripCharacterStageDirections(name: string): string {
    let cleaned = String(name || '').trim();
    let prev = '';
    while (cleaned && cleaned !== prev) {
        prev = cleaned;
        cleaned = cleaned.replace(/\s*\([^)]*\)\s*$/, '').trim();
    }
    return cleaned.replace(/\s+/g, ' ').trim();
}

/** Returns `true` if a `characters_present` entry represents a collective/background group rather than an individual cast member. */
export function isCollectiveOrBackgroundName(name: string): boolean {
    const raw = String(name || '').trim();
    if (!raw || raw.length < 2) return true;
    const lower = raw.toLowerCase();
    if (lower === 'null' || lower === 'undefined') return true;
    if (COLLECTIVE_OR_BACKGROUND_RE.test(raw)) return true;
    const stripped = stripCharacterStageDirections(raw);
    if (!stripped || stripped.length < 2) return true;
    return COLLECTIVE_OR_BACKGROUND_RE.test(stripped);
}
