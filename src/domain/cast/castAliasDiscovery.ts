/**
 * @module domain/cast/castAliasDiscovery
 * Extracts full-name candidates discovered during Story Arc generation (e.g., "Vanessa Zhan"
 * for 1-token cast member "Vanessa") and records them in `member.aliases` without mutating
 * the canonical `name`.
 */

import { findCastMember, type CastEntityLike } from '@/domain/continuity/castMemberMatching';
import { splitCharacterNameList } from '@/domain/story/clues';

export type CastMemberWithAliases = CastEntityLike & {
    aliases?: string[];
};

const DISQUALIFYING_CHARS_RE = /[()[\]:/\\0-9]/;

/** Extracts candidate character names from raw Story Arc XML (`<char_id>`, `<known_by>`, `<hidden_from>`). */
export function extractArcCharacterNameCandidates(rawXml: string): string[] {
    const raw = String(rawXml || '');
    if (!raw.trim()) return [];
    const candidates: string[] = [];

    const charIdTagRe = /<char_id>\s*([\s\S]*?)\s*<\/char_id>/gi;
    let m: RegExpExecArray | null;
    while ((m = charIdTagRe.exec(raw)) !== null) {
        const val = m[1].trim();
        if (val) candidates.push(val);
    }

    const charIdAttrRe = /\bchar_id=["']([^"']+)["']/gi;
    while ((m = charIdAttrRe.exec(raw)) !== null) {
        const val = m[1].trim();
        if (val) candidates.push(val);
    }

    const listTagRe =
        /<(known_by|known_by_characters|hidden_from|concealed_from|concealed_from_characters)(?:\s+[^>]*)?>([\s\S]*?)<\/\1>/gi;
    while ((m = listTagRe.exec(raw)) !== null) {
        const items = splitCharacterNameList(m[2]);
        for (const item of items) {
            if (item) candidates.push(item);
        }
    }

    return Array.from(new Set(candidates));
}

function tokenizeWords(value: string): string[] {
    return value
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .map((t) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
        .filter(Boolean);
}

/**
 * Merges newly discovered multi-token name variants (such as surname expansions) into
 * matching cast members' `aliases` while keeping canonical `name` unchanged.
 */
export function mergeDiscoveredCastAliases<T extends CastMemberWithAliases>(
    cast: readonly T[],
    candidateNames: readonly string[]
): { cast: T[]; added: Array<{ canonicalName: string; alias: string }> } {
    if (!Array.isArray(cast) || cast.length === 0 || !candidateNames.length) {
        return { cast: Array.isArray(cast) ? [...cast] : [], added: [] };
    }

    const updatedCast = cast.map((member) => ({
        ...member,
        ...(Array.isArray(member.aliases) ? { aliases: [...member.aliases] } : {})
    }));
    const added: Array<{ canonicalName: string; alias: string }> = [];

    for (const rawCandidate of candidateNames) {
        const candidate = String(rawCandidate || '').replace(/\s+/g, ' ').trim();
        if (!candidate || DISQUALIFYING_CHARS_RE.test(candidate)) continue;

        const candidateTokens = tokenizeWords(candidate);
        if (candidateTokens.length < 2 || candidateTokens.length > 3) continue;

        const resolved = findCastMember(candidate, updatedCast);
        if (!resolved?.name) continue;
        if (candidate.toLowerCase() === resolved.name.trim().toLowerCase()) continue;

        const canonicalTokens = tokenizeWords(resolved.name);
        if (canonicalTokens.length === 0 || candidateTokens.length <= canonicalTokens.length) {
            continue;
        }

        // Every canonical name token must appear as a word in the discovered candidate.
        const candidateTokenSet = new Set(candidateTokens);
        if (!canonicalTokens.every((tok) => candidateTokenSet.has(tok))) continue;

        // Ensure candidate does not collide with another cast member's canonical name or alias.
        const collidesWithOther = updatedCast.some((other) => {
            if (other === resolved) return false;
            const otherNames = [
                other.name,
                ...(Array.isArray(other.aliases) ? other.aliases : [])
            ].filter(Boolean);
            return otherNames.some((n) => n.trim().toLowerCase() === candidate.toLowerCase());
        });
        if (collidesWithOther) continue;

        const resolvedMember = updatedCast.find(
            (m) => m.name?.trim().toLowerCase() === resolved.name.trim().toLowerCase()
        );
        if (!resolvedMember) continue;

        const existingAliases: string[] = Array.isArray(resolvedMember.aliases)
            ? resolvedMember.aliases.map((x: unknown) => String(x))
            : [];
        if (existingAliases.some((a: string) => a.trim().toLowerCase() === candidate.toLowerCase())) {
            continue;
        }

        resolvedMember.aliases = [...existingAliases, candidate];
        added.push({ canonicalName: resolvedMember.name || resolved.name, alias: candidate });
    }

    return { cast: updatedCast, added };
}
