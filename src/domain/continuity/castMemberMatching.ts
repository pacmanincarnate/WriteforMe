/**
 * @module domain/continuity/castMemberMatching
 * Canonical entity IDs and the matching that turns whatever a model wrote in a "who knows this"
 * field ("Marisol Vega (has guessed from one glimpsed page)") back into the cast member it names.
 */

export interface CastEntityLike {
    id?: unknown;
    name?: unknown;
    aliases?: unknown;
}

const TYPE_PREFIX = /^(?:char|obj|loc|meta|world|place|conn|group)_/;

/** Normalizes any entity name or ID into a canonical prefixed entity ID. */
export function normalizeEntityId(rawIdOrName: unknown): string {
    if (!rawIdOrName) return 'entity_unknown';
    const clean = String(rawIdOrName)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_');
    return TYPE_PREFIX.test(clean) ? clean : `char_${clean}`;
}

export function nameTokens(value: unknown): string[] {
    return normalizeEntityId(value).replace(TYPE_PREFIX, '').split('_').filter(Boolean);
}

/** A remark is sentence-like: long enough that it cannot be the rest of somebody's name. */
const MIN_REMARK_TOKENS = 3;

const MULTI_WORD_TITLES: ReadonlyArray<readonly string[]> = [
    ['vice', 'president'],
    ['prime', 'minister'],
    ['chief', 'executive'],
    ['lieutenant', 'colonel'],
    ['major', 'general'],
    ['rear', 'admiral'],
    ['secretary', 'general']
];

const SINGLE_WORD_TITLES = new Set([
    'mr',
    'mrs',
    'ms',
    'miss',
    'mx',
    'dr',
    'doctor',
    'prof',
    'professor',
    'sir',
    'lady',
    'lord',
    'dame',
    'president',
    'vp',
    'ceo',
    'director',
    'captain',
    'capt',
    'colonel',
    'col',
    'general',
    'gen',
    'major',
    'maj',
    'lieutenant',
    'lt',
    'sergeant',
    'sgt',
    'detective',
    'det',
    'inspector',
    'insp',
    'officer',
    'chief',
    'mayor',
    'senator',
    'sen',
    'governor',
    'gov',
    'judge',
    'reverend',
    'rev',
    'father',
    'brother',
    'sister',
    'agent',
    'counselor',
    'chancellor',
    'king',
    'queen',
    'prince',
    'princess',
    'duke',
    'duchess'
]);

interface StrippedNameTokens {
    title: string | null;
    rest: string[];
}

function stripLeadingTitle(tokens: readonly string[]): StrippedNameTokens {
    for (const multi of MULTI_WORD_TITLES) {
        if (
            tokens.length > multi.length &&
            multi.every((part, idx) => tokens[idx] === part)
        ) {
            return { title: multi.join('_'), rest: tokens.slice(multi.length) };
        }
    }
    if (tokens.length > 1 && SINGLE_WORD_TITLES.has(tokens[0])) {
        return { title: tokens[0], rest: tokens.slice(1) };
    }
    return { title: null, rest: [...tokens] };
}

function hasConflictingTitle(a: string | null, b: string | null): boolean {
    return Boolean(a && b && a !== b);
}

function getMemberAliases(member: CastEntityLike): string[] {
    if (!Array.isArray(member.aliases)) return [];
    return member.aliases
        .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        .map((a) => a.trim());
}

function getMemberNameCandidates(member: CastEntityLike): string[] {
    const out: string[] = [];
    if (member.name) out.push(String(member.name).trim());
    out.push(...getMemberAliases(member));
    return out.filter(Boolean);
}

/**
 * Finds the cast member a raw name or ID refers to. Matches, in order: the member's id, name,
 * or alias; the member's name followed by a remark ("Name (suspects)", "Name has guessed the
 * rest"); title-stripped exact name/alias matches without conflicting honorifics; and a shortened
 * name or unique surname that fits exactly one member ("Cass Whitley" for `Cassandra "Cass"
 * Whitley`, "Vance" for `Elena Vance`).
 */
export function findCastMember<T extends CastEntityLike>(
    rawIdOrName: unknown,
    cast: readonly T[] | null | undefined
): T | undefined {
    if (!rawIdOrName || !Array.isArray(cast)) return undefined;
    if (/^(?:obj|loc|meta|world|place|conn|group)_/i.test(String(rawIdOrName).trim())) return undefined;
    const members = cast.filter((c) => c && (c.id || c.name));
    const raw = String(rawIdOrName).trim();
    const strippedParen = raw.replace(/\s*\([^)]*\)\s*$/g, '').trim();
    const effectiveRaw = strippedParen || raw;
    const cleanId = normalizeEntityId(effectiveRaw);

    const exact = members.find(
        (c) =>
            (c.id && normalizeEntityId(c.id) === cleanId) ||
            (c.name && normalizeEntityId(c.name) === cleanId) ||
            getMemberAliases(c).some((alias) => normalizeEntityId(alias) === cleanId)
    );
    if (exact) return exact;

    const tokens = nameTokens(effectiveRaw);

    let best: T | undefined;
    let bestLength = 0;
    members.forEach((c) => {
        const name = String(c.name || '').trim();
        const nameParts = nameTokens(name);
        if (nameParts.length === 0 || nameParts.length <= bestLength) return;
        if (nameParts.length >= tokens.length) return;
        if (!nameParts.every((part, idx) => tokens[idx] === part)) return;
        const rest = tokens.slice(nameParts.length);
        // "Marisol Vega's sister" is somebody else.
        if (rest[0] === 's') return;
        const punctuated =
            raw.toLowerCase().startsWith(name.toLowerCase()) &&
            /^\s*[([,:;–—-]/.test(raw.slice(name.length));
        if (!punctuated && rest.length < MIN_REMARK_TOKENS) return;
        best = c;
        bestLength = nameParts.length;
    });
    if (best) return best;

    const { title: queryTitle, rest: queryRest } = stripLeadingTitle(tokens);
    if (queryRest.length === 0) return undefined;

    const titleStrippedExact = members.filter((c) =>
        getMemberNameCandidates(c).some((candidate) => {
            const { title: memberTitle, rest: memberRest } = stripLeadingTitle(
                nameTokens(candidate)
            );
            if (hasConflictingTitle(queryTitle, memberTitle)) return false;
            return (
                memberRest.length === queryRest.length &&
                memberRest.every((part, idx) => part === queryRest[idx])
            );
        })
    );
    if (titleStrippedExact.length === 1) return titleStrippedExact[0];

    if (queryRest.length >= 2) {
        const partial = members.filter((c) =>
            getMemberNameCandidates(c).some((candidate) => {
                const { title: memberTitle, rest: memberRest } = stripLeadingTitle(
                    nameTokens(candidate)
                );
                if (hasConflictingTitle(queryTitle, memberTitle)) return false;
                return queryRest.every((t) => memberRest.includes(t));
            })
        );
        if (partial.length === 1) return partial[0];
        if (partial.length > 1) return undefined;

        // First-name-only cast entry (e.g. "Vanessa") matched by a full-name query ("Vanessa Zhan")
        if (queryRest[1] !== 's') {
            const firstTok = queryRest[0];
            const firstNameCastMatches = members.filter((c) =>
                getMemberNameCandidates(c).some((candidate) => {
                    const { title: memberTitle, rest: memberRest } = stripLeadingTitle(
                        nameTokens(candidate)
                    );
                    if (hasConflictingTitle(queryTitle, memberTitle)) return false;
                    return memberRest.length === 1 && memberRest[0] === firstTok;
                })
            );
            const anyOtherSharesFirst = members.some(
                (c) =>
                    !firstNameCastMatches.includes(c) &&
                    getMemberNameCandidates(c).some((candidate) => {
                        const { rest: memberRest } = stripLeadingTitle(nameTokens(candidate));
                        return memberRest[0] === firstTok;
                    })
            );
            if (firstNameCastMatches.length === 1 && !anyOtherSharesFirst) {
                return firstNameCastMatches[0];
            }
        }
        return undefined;
    }

    const singleToken = queryRest[0];
    const uniqueSingleToken = members.filter((c) =>
        getMemberNameCandidates(c).some((candidate) => {
            const { title: memberTitle, rest: memberRest } = stripLeadingTitle(
                nameTokens(candidate)
            );
            if (hasConflictingTitle(queryTitle, memberTitle)) return false;
            return memberRest.includes(singleToken);
        })
    );
    return uniqueSingleToken.length === 1 ? uniqueSingleToken[0] : undefined;
}

function resolveEndpointList(
    rawEndpoint: unknown,
    cast: readonly CastEntityLike[] | null | undefined
): string[] {
    const trimmed = String(rawEndpoint ?? '').trim();
    if (!trimmed || /^(?:obj|loc|meta)_/i.test(trimmed)) return [];

    const splitParts = trimmed
        .split(/\s+(?:and|&)\s+|,\s*/i)
        .map((part) => part.trim())
        .filter(Boolean);
    if (splitParts.length > 1) {
        const resolved: string[] = [];
        for (const part of splitParts) {
            const member = findCastMember(part, cast);
            if (!member) continue;
            const canonical = String(member.name || part).trim();
            if (canonical && !resolved.includes(canonical)) {
                resolved.push(canonical);
            }
        }
        if (resolved.length > 0) return resolved;
        return [];
    }

    const direct = findCastMember(trimmed, cast);
    if (direct) {
        const canonical = String(direct.name || trimmed).trim();
        return canonical ? [canonical] : [];
    }
    return [];
}

/**
 * Resolves relationship `from` and `to` strings into canonical individual cast names, splitting
 * compound endpoints like `"Brittany Cox and Riko Tanaka"` when individual members exist in
 * `cast` and returning empty arrays for unresolvable collective phrases like `"The Six Women"`.
 */
export function resolveRelationshipEndpoints(
    rawFrom: unknown,
    rawTo: unknown,
    cast: readonly CastEntityLike[] | null | undefined
): { from: string[]; to: string[] } {
    return {
        from: resolveEndpointList(rawFrom, cast),
        to: resolveEndpointList(rawTo, cast)
    };
}

/** The canonical graph ID for a raw name or ID: cast member first, then unified memory entities. */
export function resolveEntityId(
    rawIdOrName: unknown,
    cast: readonly CastEntityLike[] | null | undefined,
    memory?: import('@/types/memory').UnifiedStoryMemory | null
): string {
    const member = findCastMember(rawIdOrName, cast);
    if (member) return normalizeEntityId(member.id || member.name);

    const raw = String(rawIdOrName ?? '').trim();
    if (raw && memory?.entities) {
        const follow = (id: string): string => {
            let cur = id;
            const seen = new Set<string>();
            while (cur && !seen.has(cur)) {
                seen.add(cur);
                const ent = memory.entities[cur];
                if (!ent?.merged_into_id) return cur;
                cur = ent.merged_into_id;
            }
            return cur;
        };
        if (memory.entities[raw]) return follow(raw);
        const lower = raw.toLowerCase();
        const match = Object.values(memory.entities).find((ent) => {
            if (!ent || ent.merged_into_id) return false;
            if (ent.canonical_name.toLowerCase() === lower) return true;
            return ent.aliases.some((al) => al.toLowerCase() === lower);
        });
        if (match) return follow(match.id);
    }

    return normalizeEntityId(rawIdOrName);
}
