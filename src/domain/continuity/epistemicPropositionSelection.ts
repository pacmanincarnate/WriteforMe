/**
 * @module domain/continuity/epistemicPropositionSelection
 * Prompt-facing selection of active epistemic propositions with root-lie cast scoping.
 */

import { compareSceneCoordinates } from './ledgerCoordinates';
import { normalizeEntityId } from './entityIds';
import type { EpistemicGraph, EpistemicProposition } from './epistemicGraphTypes';

/**
 * Selects active epistemic propositions for prompt injection, prioritizing emergent
 * (non-root) propositions over `HOLDS_ROOT_LIE` / `NEEDS_TRUTH` and scoping root items
 * to `activeCast` so root character-arc entries never crowd out emergent story facts.
 */
export function selectActivePropositionsForPrompt(
    graph: EpistemicGraph,
    activeCast: Array<{ id?: string; name?: string }> = [],
    options?: {
        limit?: number;
        includeRootLies?: boolean;
        excludeSecrets?: boolean;
        targetCoord?: string;
        strictBefore?: boolean;
    }
): EpistemicProposition[] {
    const limit = typeof options?.limit === 'number' ? options.limit : 20;
    const includeRootLies = options?.includeRootLies !== false;
    const excludeSecrets = Boolean(options?.excludeSecrets);
    const targetCoord = options?.targetCoord;
    const strictBefore = Boolean(options?.strictBefore);

    const activeCastIds = new Set<string>();
    (Array.isArray(activeCast) ? activeCast : []).forEach((c) => {
        if (!c) return;
        if (c.id) activeCastIds.add(normalizeEntityId(c.id));
        if (c.name) activeCastIds.add(normalizeEntityId(c.name));
    });

    const isCastRelated = (p: EpistemicProposition): boolean => {
        if (activeCastIds.size === 0) return false;
        const subId = p.subject_id ? normalizeEntityId(p.subject_id) : '';
        const objId = p.object_id ? normalizeEntityId(p.object_id) : '';
        return (Boolean(subId) && activeCastIds.has(subId)) || (Boolean(objId) && activeCastIds.has(objId));
    };

    const validProps = Object.values(graph?.propositions || {}).filter((p) => {
        if (!p) return false;
        if (targetCoord) {
            const fromCoord = p.world_valid_from_scene || '0.0';
            const fromCmp = compareSceneCoordinates(fromCoord, targetCoord);
            if (strictBefore ? (fromCoord !== '0.0' && fromCmp >= 0) : fromCmp > 0) {
                return false;
            }
            if (p.world_valid_to_scene !== null && p.world_valid_to_scene !== undefined) {
                const toCmp = compareSceneCoordinates(p.world_valid_to_scene, targetCoord);
                if (strictBefore ? toCmp < 0 : toCmp <= 0) return false;
            }
        } else if (p.world_valid_to_scene !== null && p.world_valid_to_scene !== undefined) {
            return false;
        }
        if (excludeSecrets && Boolean(p.secret_id)) return false;
        return true;
    });

    const isRootPredicate = (predicate: string): boolean =>
        predicate === 'HOLDS_ROOT_LIE' || predicate === 'NEEDS_TRUTH';

    // Pin active SECRET_TRUTH propositions ahead of emergent facts so 25+ scene facts cannot evict them from Archivist.
    const secretTruths = validProps.filter((p) => p.predicate === 'SECRET_TRUTH');
    const emergent = validProps.filter(
        (p) => !isRootPredicate(p.predicate) && p.predicate !== 'SECRET_TRUTH'
    );
    emergent.sort((a, b) => {
        if (activeCastIds.size > 0) {
            const aRel = isCastRelated(a) ? 1 : 0;
            const bRel = isCastRelated(b) ? 1 : 0;
            if (aRel !== bRel) return bRel - aRel;
        }
        return compareSceneCoordinates(
            b.world_valid_from_scene || '0.0',
            a.world_valid_from_scene || '0.0'
        );
    });

    const scopedRoot = includeRootLies
        ? validProps.filter((p) => {
              if (!isRootPredicate(p.predicate)) return false;
              return activeCastIds.size === 0 || isCastRelated(p);
          })
        : [];

    return [...secretTruths, ...emergent, ...scopedRoot].slice(0, Math.max(0, limit));
}