/**
 * @module domain/story/characterNameSanitizer
 * Pure helpers for stripping parenthetical staging annotations from `characters_present` entries
 * and filtering collective/background ambiance phrases so they never spawn as cast members.
 */

const COLLECTIVE_OR_BACKGROUND_RE =
    /\b(?:background|off[- ]?screen|crowd|crowds|mob|mobs|gang|gangs|syndicate|cartel|crew|crews|squad|patrol|patrols|committee|council|guild|union|faction|factions|dockworkers|workers|sailors|guardsmen|thugs|henchmen|enforcers|goons|minions|reporters|journalists|police|detectives|vendors|passersby|passers[- ]by|customers|patrons|guests|shoppers|pedestrians|bystanders|extras|audience|spectators|onlookers|villagers|townspeople|residents|locals|citizens|merchants|traders|staff|employees|waiters|servers|bartenders|clerks|musicians|dancers|soldiers|guards|officers|students|neighbors|strangers|people|unspecified|various|several|multiple|everyone|nobody|none|anonymous|unidentified)\b/i;

/** Matches plural collective labels like "The Dockworkers", "The Sailors", or "A group of thugs" (excluding singular titles like "The Captain" or "-ss" words like "The Boss"). */
const PLURAL_ARTICLE_GROUP_RE =
    /^(?:the|some|several|two|three|four|five|a\s+(?:group|pack|band|bunch|pair|trio|mob|crowd|gang|crew|team)\s+of)\s+[a-z][a-z\s'-]{2,}[a-rt-z]s$/i;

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
    if (COLLECTIVE_OR_BACKGROUND_RE.test(raw) || PLURAL_ARTICLE_GROUP_RE.test(raw)) return true;
    const stripped = stripCharacterStageDirections(raw);
    if (!stripped || stripped.length < 2) return true;
    return COLLECTIVE_OR_BACKGROUND_RE.test(stripped) || PLURAL_ARTICLE_GROUP_RE.test(stripped);
}
