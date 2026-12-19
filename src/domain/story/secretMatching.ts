/**
 * @module domain/story/secretMatching
 * Shared helpers for matching secret references (IDs, proposition IDs, parenthetical
 * labels, or titles) and detecting whether a scene stages a secret reveal.
 */

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Returns true when `rawRef` (e.g. `"sec_1"`, `"prop_sec_1_truth"`,
 * `"sec_1 (the tally in the bathroom cabinet)"`, `"The Text That Opened the Door (sec_2)"`,
 * or a secret title) refers to `sec`.
 */
export function matchesSecretReference(
    rawRef: unknown,
    sec: { id?: unknown; title?: unknown } | null | undefined
): boolean {
    if (!sec) return false;
    const ref = String(rawRef || '').trim().toLowerCase();
    if (!ref) return false;

    const secId = String(sec.id || '').trim().toLowerCase();
    if (secId) {
        if (ref === secId || ref === `prop_${secId}_truth` || ref === `prop_${secId}_cover`) {
            return true;
        }
        const idBoundary = new RegExp(`\\b${escapeRegex(secId)}\\b`, 'i');
        if (idBoundary.test(ref)) {
            return true;
        }
    }

    const secTitle = String(sec.title || '').trim().toLowerCase();
    if (secTitle.length >= 8 && (ref === secTitle || ref.includes(secTitle))) {
        return true;
    }

    return false;
}

/**
 * Returns true when a scene's planned `target_epistemic_deltas` or `plot_commitments`
 * explicitly stages the on-page reveal of `sec`.
 */
export function sceneStagesSecretReveal(
    scene: Record<string, unknown> | null | undefined,
    sec: { id?: unknown; title?: unknown } | null | undefined
): boolean {
    if (!scene || !sec) return false;

    const deltas = Array.isArray(scene.target_epistemic_deltas)
        ? (scene.target_epistemic_deltas as Array<Record<string, unknown>>)
        : [];
    const hasRevealDelta = deltas.some((d) => {
        if (!d || typeof d !== 'object') return false;
        const op = String(d.operation || '').toUpperCase();
        const stance = String(d.to_stance || '').toUpperCase();
        const conf = Number(d.to_confidence || 0);
        if (op !== 'ACQUIRE' && stance !== 'BELIEVES_TRUE' && conf < 0.8) return false;
        return matchesSecretReference(d.proposition_id || d.proposition, sec);
    });
    if (hasRevealDelta) return true;

    const commitments = Array.isArray(scene.plot_commitments)
        ? (scene.plot_commitments as unknown[])
        : [];
    return commitments.some((pc) => {
        if (!pc || typeof pc !== 'object') return false;
        const rec = pc as Record<string, unknown>;
        if (String(rec.kind || '').trim().toLowerCase() !== 'reveal') return false;
        return (
            matchesSecretReference(rec.target, sec) ||
            matchesSecretReference(rec.description, sec)
        );
    });
}
