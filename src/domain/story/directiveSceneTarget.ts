/**
 * @module domain/story/directiveSceneTarget
 * Resolves live scene indices for multi-action Directive Plans when earlier
 * ADD_SCENE / DELETE_SCENE / MOVE_SCENE actions shift array positions.
 */

import type { DirectiveActionItem } from './directiveCastResolver';

export interface SceneLayoutMutation {
    type: 'add' | 'delete' | 'move';
    at: number;
    to?: number;
}

const asString = (value: unknown): string => (value == null ? '' : String(value));

const SCENE_TARGETED_ACTIONS = new Set([
    'MODIFY_SCENE',
    'DELETE_SCENE',
    'MOVE_SCENE',
    'SURGICAL_PATCH_PROSE',
    'LINE_EDIT_PROSE',
    'REWRITE_PROSE'
]);

/**
 * Resolves the live `sceneIdx` inside `seqScenes` for a directive action, preventing
 * off-by-one / unshifted-index clobbering after earlier layout mutations in the same plan.
 */
export function resolveDirectiveSceneIndex(
    seqScenes: Array<Record<string, unknown>>,
    action: DirectiveActionItem & Record<string, unknown>,
    details: Record<string, unknown>,
    rawSceneIdx: number,
    seqMutations: readonly SceneLayoutMutation[] = []
): number {
    if (!Array.isArray(seqScenes) || seqScenes.length === 0) return rawSceneIdx;
    if (!SCENE_TARGETED_ACTIONS.has(action.action_type)) return rawSceneIdx;

    const explicitTitle = asString(
        action.target_scene_title ?? details.target_scene_title
    ).trim();
    const explicitNumber = asString(
        action.target_scene_number ?? details.target_scene_number
    ).trim();

    if (explicitNumber) {
        const byNum = seqScenes.findIndex(
            (sc) =>
                asString(sc?.number).trim() === explicitNumber ||
                asString(sc?.parsed_scene_id).trim() === explicitNumber ||
                asString(sc?.id).trim() === explicitNumber
        );
        if (byNum !== -1) return byNum;
    }

    if (explicitTitle) {
        const lower = explicitTitle.toLowerCase();
        const byTitle = seqScenes.findIndex(
            (sc) => asString(sc?.title).trim().toLowerCase() === lower
        );
        if (byTitle !== -1) return byTitle;
    }

    if (action.action_type === 'MODIFY_SCENE' && seqMutations.length > 0) {
        const detailsTitle = asString(details.title).trim().toLowerCase();
        if (detailsTitle) {
            const currentAtRaw = asString(seqScenes[rawSceneIdx]?.title)
                .trim()
                .toLowerCase();
            if (currentAtRaw !== detailsTitle) {
                const matchIdx = seqScenes.findIndex(
                    (sc, idx) =>
                        idx !== rawSceneIdx &&
                        asString(sc?.title).trim().toLowerCase() === detailsTitle
                );
                if (matchIdx !== -1) return matchIdx;
            }
        }
    }

    return rawSceneIdx;
}
