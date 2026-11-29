/**
 * @module domain/continuity/entityIds
 * Canonical entity IDs for the epistemic graph, and the matching that turns whatever a model
 * wrote in a "who knows this" field ("Marisol Vega (has guessed from one glimpsed page)") back
 * into the cast member it names.
 */

export interface CastEntityLike {
    id?: unknown;
    name?: unknown;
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

/**
 * Finds the cast member a raw name or ID refers to. Matches, in order: the member's id or name;
 * the member's name followed by a remark ("Name (suspects)", "Name has guessed the rest"); and a
 * shortened name that fits exactly one member ("Cass Whitley" for `Cassandra "Cass" Whitley`).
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
            (c.name && normalizeEntityId(c.name) === cleanId)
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

    if (tokens.length < 2) return undefined;
    const partial = members.filter((c) => {
        const nameParts = nameTokens(c.name);
        return tokens.every((t) => nameParts.includes(t));
    });
    return partial.length === 1 ? partial[0] : undefined;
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
    propositions: Record<string, { subject_id: string; object_id: string }>;
    holds: H[];
    secondOrder: S[];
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

    let holds: H[] = [];
    graph.holds.forEach((edge) => {
        const holder = remap(edge.holder_id) || edge.holder_id;
        const source = remap(edge.source_agent_id);
        if (holder === edge.holder_id && source === edge.source_agent_id) {
            holds.push(edge);
            return;
        }
        const duplicate = graph.holds.some(
            (other) =>
                other !== edge &&
                other.holder_id === holder &&
                other.proposition_id === edge.proposition_id &&
                other.acquired_at_scene === edge.acquired_at_scene
        );
        if (duplicate) return;
        edge.id = rename(edge.id, edge.holder_id, holder);
        edge.holder_id = holder;
        edge.source_agent_id = source;
        holds.push(edge);
    });

    let secondOrder: S[] = [];
    graph.secondOrder.forEach((edge) => {
        const observer = remap(edge.observer_id) || edge.observer_id;
        const target = remap(edge.target_agent_id) || edge.target_agent_id;
        if (observer === edge.observer_id && target === edge.target_agent_id) {
            secondOrder.push(edge);
            return;
        }
        const duplicate = graph.secondOrder.some(
            (other) =>
                other !== edge &&
                other.observer_id === observer &&
                other.target_agent_id === target &&
                other.proposition_id === edge.proposition_id
        );
        if (duplicate || observer === target) return;
        edge.id = edge.id
            ?.replace(edge.observer_id, observer)
            .replace(edge.target_agent_id, target);
        edge.observer_id = observer;
        edge.target_agent_id = target;
        secondOrder.push(edge);
    });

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
