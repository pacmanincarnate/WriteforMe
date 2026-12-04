/**
 * @module domain/continuity/entityIds
 * Canonical entity IDs for the epistemic graph, and the matching that turns whatever a model
 * wrote in a "who knows this" field ("Marisol Vega (has guessed from one glimpsed page)") back
 * into the cast member it names.
 */

export interface CastEntityLike {
    id?: unknown;
    name?: unknown;
    aliases?: unknown;
}

const TYPE_PREFIX = /^(?:char|obj|loc|meta)_/;

/** Normalizes any entity name or ID into a canonical `char_*` / `obj_*` / `loc_*` / `meta_*` ID. */
export function normalizeEntityId(rawIdOrName: unknown): string {
    if (!rawIdOrName) return 'entity_unknown';
    const clean = String(rawIdOrName)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_');
    return TYPE_PREFIX.test(clean) ? clean : `char_${clean}`;
}

function nameTokens(value: unknown): string[] {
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
    if (/^(?:obj|loc|meta)_/i.test(String(rawIdOrName).trim())) return undefined;
    const members = cast.filter((c) => c && (c.id || c.name));
    const cleanId = normalizeEntityId(rawIdOrName);

    const exact = members.find(
        (c) =>
            (c.id && normalizeEntityId(c.id) === cleanId) ||
            (c.name && normalizeEntityId(c.name) === cleanId) ||
            getMemberAliases(c).some((alias) => normalizeEntityId(alias) === cleanId)
    );
    if (exact) return exact;

    const tokens = nameTokens(rawIdOrName);
    const raw = String(rawIdOrName).trim();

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
        return partial.length === 1 ? partial[0] : undefined;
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

/** The canonical graph ID for a raw name or ID: the cast member's when it names one. */
export function resolveEntityId(
    rawIdOrName: unknown,
    cast: readonly CastEntityLike[] | null | undefined
): string {
    const member = findCastMember(rawIdOrName, cast);
    return member ? normalizeEntityId(member.id || member.name) : normalizeEntityId(rawIdOrName);
}

interface HolderEdgeLike {
    id?: string;
    holder_id: string;
    proposition_id: string;
    source_type?: string;
    source_agent_id?: string | null;
    acquired_at_scene?: unknown;
    invalidated_at_scene?: unknown;
}

interface ObserverEdgeLike {
    id?: string;
    observer_id: string;
    target_agent_id: string;
    proposition_id: string;
    acquired_at_scene?: unknown;
}

export interface RepairableGraph<H extends HolderEdgeLike, S extends ObserverEdgeLike> {
    entities: Record<string, unknown>;
    propositions: Record<
        string,
        {
            id?: string;
            subject_id: string;
            object_id: string;
            claim_text?: string;
            since_scene?: string;
            last_reaffirmed_scene?: string;
        }
    >;
    holds: H[];
    secondOrder: S[];
    cascadeLog?: Array<Record<string, unknown>>;
}

function compareSimpleSceneCoord(a: unknown, b: unknown): number {
    const parse = (v: unknown): [number, number] => {
        const parts = String(v ?? '0.0')
            .trim()
            .split('.');
        return [Number(parts[0]) || 0, Number(parts[1]) || 0];
    };
    const [aSeq, aScn] = parse(a);
    const [bSeq, bScn] = parse(b);
    if (aSeq !== bSeq) return aSeq - bSeq;
    return aScn - bScn;
}

function pickMoreRecentCoord(a: unknown, b: unknown): string | undefined {
    const sa = typeof a === 'string' && a.trim() ? a.trim() : '';
    const sb = typeof b === 'string' && b.trim() ? b.trim() : '';
    if (!sa) return sb || undefined;
    if (!sb) return sa;
    return compareSimpleSceneCoord(sa, sb) >= 0 ? sa : sb;
}

/**
 * Repoints IDs that an earlier build derived from a remark instead of a name
 * (`char_marisol_vega_has_guessed_the_contents...`) at the cast member they name, drops the
 * duplicates that leaves, and removes the "believes the cover story" seed that a character who
 * knows the secret was given while their name went unrecognised. Returns the repaired edge lists.
 */
export function repairEntityIds<H extends HolderEdgeLike, S extends ObserverEdgeLike>(
    graph: RepairableGraph<H, S>,
    cast: readonly CastEntityLike[] | null | undefined
): { holds: H[]; secondOrder: S[] } {
    const moved = new Map<string, string>();
    const remap = (id: string | null | undefined): string | null | undefined => {
        if (!id || !id.startsWith('char_') || graph.entities[id]) return id;
        const known = moved.get(id);
        if (known) return known;
        const resolved = resolveEntityId(id, cast);
        if (resolved !== id) moved.set(id, resolved);
        return resolved;
    };
    const rename = (edgeId: string | undefined, from: string, to: string) =>
        edgeId && edgeId.endsWith(from) ? `${edgeId.slice(0, -from.length)}${to}` : edgeId;

    Object.values(graph.propositions).forEach((p) => {
        if (!p) return;
        p.subject_id = remap(p.subject_id) || p.subject_id;
        p.object_id = remap(p.object_id) || p.object_id;
    });

    const propMoved = new Map<string, string>();
    const ROOT_PROP_PREFIXES = ['prop_core_lie_', 'prop_truth_needed_'] as const;
    const resolveRootCharId = (rawSuffix: string, fallbackSubjectId: string): string => {
        if (graph.entities[rawSuffix]) return rawSuffix;
        const fromSuffix = resolveEntityId(rawSuffix, cast);
        if (fromSuffix !== rawSuffix || graph.entities[fromSuffix]) return fromSuffix;
        const suffixTokens = nameTokens(rawSuffix);
        if (suffixTokens.length === 1 && Array.isArray(cast)) {
            const uniqueMatch = cast.filter((c) =>
                nameTokens(c?.name).includes(suffixTokens[0])
            );
            if (uniqueMatch.length === 1) {
                return normalizeEntityId(uniqueMatch[0].id || uniqueMatch[0].name);
            }
        }
        if (fallbackSubjectId && fallbackSubjectId.startsWith('char_')) {
            const fromSubj = resolveEntityId(fallbackSubjectId, cast);
            if (fromSubj !== fallbackSubjectId || graph.entities[fromSubj]) return fromSubj;
        }
        return fromSuffix;
    };
    Object.keys(graph.propositions).forEach((propId) => {
        const prefix = ROOT_PROP_PREFIXES.find((pfx) => propId.startsWith(pfx));
        if (!prefix) return;
        const prop = graph.propositions[propId];
        if (!prop) return;
        const suffix = propId.slice(prefix.length);
        const canonicalCharId = resolveRootCharId(suffix, prop.subject_id);
        const canonicalPropId = `${prefix}${canonicalCharId}`;
        if (canonicalPropId === propId) return;

        propMoved.set(propId, canonicalPropId);
        const existing = graph.propositions[canonicalPropId];
        if (existing) {
            const latestSince = pickMoreRecentCoord(existing.since_scene, prop.since_scene);
            const latestReaffirmed = pickMoreRecentCoord(
                existing.last_reaffirmed_scene,
                prop.last_reaffirmed_scene
            );
            if (latestSince !== undefined) existing.since_scene = latestSince;
            if (latestReaffirmed !== undefined) {
                existing.last_reaffirmed_scene = latestReaffirmed;
            }
            if (!existing.claim_text && prop.claim_text) {
                existing.claim_text = prop.claim_text;
            }
        } else {
            graph.propositions[canonicalPropId] = {
                ...prop,
                id: canonicalPropId,
                subject_id: canonicalCharId,
                object_id: canonicalCharId
            };
        }
        delete graph.propositions[propId];
    });

    const remapProp = (propId: string): string => propMoved.get(propId) || propId;

    let holds: H[] = [];
    const seenRootHolds = new Map<string, number>();
    graph.holds.forEach((edge) => {
        const propId = remapProp(edge.proposition_id);
        const isRootProp = ROOT_PROP_PREFIXES.some((pfx) => propId.startsWith(pfx));
        const rawHolder = remap(edge.holder_id) || edge.holder_id;
        const holder =
            isRootProp && !graph.entities[rawHolder]
                ? resolveRootCharId(rawHolder, graph.propositions[propId]?.subject_id || '')
                : rawHolder;
        const source = remap(edge.source_agent_id);

        if (isRootProp) {
            const rootKey = `${holder}::${propId}`;
            const existingIdx = seenRootHolds.get(rootKey);
            if (existingIdx !== undefined) {
                const prevEdge = holds[existingIdx];
                if (compareSimpleSceneCoord(edge.acquired_at_scene, prevEdge.acquired_at_scene) > 0) {
                    edge.id = rename(edge.id, edge.holder_id, holder);
                    edge.holder_id = holder;
                    edge.source_agent_id = source;
                    edge.proposition_id = propId;
                    holds[existingIdx] = edge;
                }
                return;
            }
            seenRootHolds.set(rootKey, holds.length);
        }

        if (holder === edge.holder_id && source === edge.source_agent_id && propId === edge.proposition_id) {
            holds.push(edge);
            return;
        }
        const duplicate = holds.some(
            (other) =>
                other !== edge &&
                other.holder_id === holder &&
                other.proposition_id === propId &&
                other.acquired_at_scene === edge.acquired_at_scene
        );
        if (duplicate) return;
        edge.id = rename(edge.id, edge.holder_id, holder);
        edge.holder_id = holder;
        edge.source_agent_id = source;
        edge.proposition_id = propId;
        holds.push(edge);
    });

    let secondOrder: S[] = [];
    graph.secondOrder.forEach((edge) => {
        const observer = remap(edge.observer_id) || edge.observer_id;
        const target = remap(edge.target_agent_id) || edge.target_agent_id;
        const propId = remapProp(edge.proposition_id);
        if (
            observer === edge.observer_id &&
            target === edge.target_agent_id &&
            propId === edge.proposition_id
        ) {
            secondOrder.push(edge);
            return;
        }
        const duplicate = secondOrder.some(
            (other) =>
                other !== edge &&
                other.observer_id === observer &&
                other.target_agent_id === target &&
                other.proposition_id === propId
        );
        if (duplicate || observer === target) return;
        edge.id = edge.id
            ?.replace(edge.observer_id, observer)
            .replace(edge.target_agent_id, target);
        edge.observer_id = observer;
        edge.target_agent_id = target;
        edge.proposition_id = propId;
        secondOrder.push(edge);
    });

    if (Array.isArray(graph.cascadeLog) && propMoved.size > 0) {
        graph.cascadeLog.forEach((entry) => {
            if (!entry || typeof entry !== 'object') return;
            if (typeof entry.proposition_id === 'string') {
                entry.proposition_id = remapProp(entry.proposition_id);
            }
            if (Array.isArray(entry.affected_proposition_ids)) {
                entry.affected_proposition_ids = entry.affected_proposition_ids.map((id) =>
                    typeof id === 'string' ? remapProp(id) : id
                );
            }
        });
    }

    // Someone who knows a secret from the start was never told its cover story.
    new Set(moved.values()).forEach((holder) => {
        holds
            .filter(
                (e) =>
                    e.holder_id === holder &&
                    e.acquired_at_scene === '0.0' &&
                    e.source_type === 'DIRECT_OBSERVATION' &&
                    /^prop_.+_truth$/.test(e.proposition_id)
            )
            .forEach((truthEdge) => {
                const secretId = truthEdge.proposition_id.slice(5, -6);
                holds = holds.filter(
                    (e) => !(e.id === `hb_${secretId}_cover_${holder}` && !e.invalidated_at_scene)
                );
                secondOrder = secondOrder.filter(
                    (e) =>
                        !(
                            e.target_agent_id === holder &&
                            e.proposition_id === truthEdge.proposition_id &&
                            e.acquired_at_scene === '0.0' &&
                            String(e.id || '').startsWith(`sob_${secretId}_`)
                        )
                );
            });
    });

    return { holds, secondOrder };
}
