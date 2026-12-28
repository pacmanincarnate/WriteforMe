/**
 * @module domain/story/clueCastPresence
 * Pure helper checking whether every cast member explicitly named in a secret-vault clue
 * directive is present on-stage in a given scene.
 */

import { findCastMember, type CastEntityLike } from '@/domain/continuity/castMemberMatching';

const HONORIFIC_PREFIXES = new Set([
    'dr',
    'mr',
    'mrs',
    'ms',
    'miss',
    'sir',
    'lady',
    'lord',
    'captain',
    'capt',
    'detective',
    'officer',
    'agent',
    'professor',
    'prof',
    'father',
    'mother',
    'king',
    'queen',
    'prince',
    'princess',
    'general',
    'colonel',
    'major',
    'sergeant',
    'inspector',
    'reverend',
    'sister',
    'brother'
]);

function escapeRegexLiteral(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function primaryGivenName(fullName: string): string {
    const tokens = fullName
        .trim()
        .split(/\s+/)
        .map((t) => t.replace(/^[("'[]+|[)"'.,;:!?]+$/g, ''))
        .filter(Boolean);
    const first = tokens.find((t) => !HONORIFIC_PREFIXES.has(t.toLowerCase()));
    return first || '';
}

function extractScenePresentNames(sceneObj?: Record<string, unknown> | null): string[] {
    if (!sceneObj || typeof sceneObj !== 'object') return [];
    const raw: string[] = [];
    const cp = sceneObj.characters_present;
    if (Array.isArray(cp)) {
        cp.forEach((v) => {
            const s = String(v || '').trim();
            if (s) raw.push(s);
        });
    } else if (typeof cp === 'string' && cp.trim()) {
        cp.split(/[,;\n]+/).forEach((v) => {
            const s = v.trim();
            if (s) raw.push(s);
        });
    }
    const pov = typeof sceneObj.pov_character === 'string' ? sceneObj.pov_character.trim() : '';
    if (pov) raw.push(pov);
    return raw;
}

/**
 * Checks whether every cast member explicitly named in `clueDirective` is present on-stage in
 * `sceneObj`. Returns `true` when `sceneObj` or `cast` is omitted, when the scene declares no
 * present roster, or when the clue does not name any specific cast member.
 */
export function clueMatchesSceneCast(
    clueDirective: unknown,
    cast: ReadonlyArray<CastEntityLike> | null | undefined,
    sceneObj?: Record<string, unknown> | null
): boolean {
    const directive = typeof clueDirective === 'string' ? clueDirective.trim() : '';
    if (!directive || !sceneObj || !Array.isArray(cast) || cast.length === 0) return true;

    const presentRaw = extractScenePresentNames(sceneObj);
    if (presentRaw.length === 0) return true;

    const presentMatched = new Set<CastEntityLike>();
    const presentLower = new Set<string>();
    for (const label of presentRaw) {
        presentLower.add(label.toLowerCase());
        const given = primaryGivenName(label);
        if (given.length >= 3) presentLower.add(given.toLowerCase());
        const found = findCastMember(label, cast);
        if (found) presentMatched.add(found);
    }

    for (const member of cast) {
        const fullName = typeof member?.name === 'string' ? member.name.trim() : '';
        if (!fullName) continue;
        const given = primaryGivenName(fullName);
        const fullRegex = new RegExp(`\\b${escapeRegexLiteral(fullName)}\\b`);
        const givenRegex =
            given.length >= 3 ? new RegExp(`\\b${escapeRegexLiteral(given)}\\b`) : null;
        const mentioned =
            fullRegex.test(directive) || (givenRegex !== null && givenRegex.test(directive));
        if (!mentioned) continue;

        const isPresent =
            presentMatched.has(member) ||
            presentLower.has(fullName.toLowerCase()) ||
            (given.length >= 3 && presentLower.has(given.toLowerCase()));
        if (!isPresent) return false;
    }

    return true;
}
