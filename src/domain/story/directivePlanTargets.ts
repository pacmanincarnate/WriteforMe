/**
 * @module domain/story/directivePlanTargets
 * Each step of a plan names its scene by position, counted after the steps before it: with a
 * scene added at 2, the old scene 2 is 3 for every later step. Here each step is paired with the
 * outline it will find, so what it shows as "before" is the scene it will really change.
 */

import type { DirectiveActionInput } from './directiveActionCatalog';
import { isDirectiveChangeEmpty, type ChangeStory } from './directiveChange';
import type { DirectiveActionItem } from './directiveCastResolver';
import { hasLaterTextChange, isActionBlockedByProtection, type WrittenSceneRules } from './directiveProtection';
import { resolveDirectiveSceneIndex, type SceneLayoutMutation } from './directiveSceneTarget';

type Rec = Record<string, unknown>;

interface OutlineSequence {
    sequence: Rec;
    scenes: Array<{ scene: Rec; prose: unknown }>;
}

export interface PlannedChange {
    /** The step, aimed at the scene it will change. */
    action: DirectiveActionInput;
    /** The story with the outline as this step finds it. Numbers are still the ones shown now. */
    story: ChangeStory;
    isApplied: boolean;
    /** It has nothing to change yet. */
    isEmpty: boolean;
    /** It would change a written part that the author wants left as it is, so it asks first. */
    isBlocked: boolean;
    /** The scene it changes is written, and Apply edits that text to match. */
    editsText: boolean;
    /** Applying the plan makes this change. */
    isIncluded: boolean;
}

const isWritten = (story: ChangeStory, sceneId: string): boolean =>
    Boolean((story.prose as Record<string, { final?: string } | undefined> | undefined)?.[sceneId]?.final);

const toOutline = (story: ChangeStory): OutlineSequence[] =>
    ((story.sequences || []) as unknown as Rec[]).map((sequence, seqIdx) => ({
        sequence,
        scenes: ((story.scenes?.[String(seqIdx)] || []) as unknown as Rec[]).map((scene, sceneIdx) => ({
            scene,
            prose: (story.prose as Rec | undefined)?.[`${seqIdx}-${sceneIdx}`]
        }))
    }));

function withOutline(story: ChangeStory, outline: OutlineSequence[]): ChangeStory {
    const scenes: Record<string, Rec[]> = {};
    const prose: Rec = {};
    outline.forEach((entry, seqIdx) => {
        scenes[String(seqIdx)] = entry.scenes.map((item) => item.scene);
        entry.scenes.forEach((item, sceneIdx) => {
            if (item.prose !== undefined) prose[`${seqIdx}-${sceneIdx}`] = item.prose;
        });
    });
    return { ...story, sequences: outline.map((entry) => entry.sequence), scenes, prose } as unknown as ChangeStory;
}

const at = (value: unknown, otherwise: number): number => {
    const parsed = parseInt(String(value ?? ''), 10);
    return Number.isFinite(parsed) ? parsed : otherwise;
};

/** Moves the outline on as the step will. */
function applyLayout(outline: OutlineSequence[], action: DirectiveActionInput, sceneIdx: number): void {
    const seqIdx = at(action.target_sequence_idx ?? action.target_seq_idx, 0);
    const scenes = outline[seqIdx]?.scenes;
    const d = action.details || {};
    switch (action.action_type) {
        case 'ADD_SCENE':
            scenes?.splice(at(d.insert_at_idx, scenes.length), 0, {
                scene: { title: d.title, isPlannedNew: true },
                prose: undefined
            });
            break;
        case 'DELETE_SCENE':
            scenes?.splice(sceneIdx, 1);
            break;
        case 'MOVE_SCENE': {
            const moved = scenes?.splice(sceneIdx, 1) || [];
            scenes?.splice(at(d.to_idx, sceneIdx), 0, ...moved);
            break;
        }
        case 'ADD_SEQUENCE':
            outline.splice(at(d.insert_at_idx, outline.length), 0, {
                sequence: { title: d.title, isPlannedNew: true },
                scenes: []
            });
            break;
        case 'DELETE_SEQUENCE':
            outline.splice(seqIdx, 1);
            break;
        default:
    }
}

/** Every step of the plan with what it will find. A step that is left out moves nothing. */
export function plannedChanges(
    actions: readonly DirectiveActionInput[],
    story: ChangeStory,
    rules: WrittenSceneRules = {}
): PlannedChange[] {
    const outline = toOutline(story);
    const mutations: SceneLayoutMutation[] = [];
    let current = story;
    return actions.map((action, step) => {
        const seqIdx = at(action.target_sequence_idx ?? action.target_seq_idx, 0);
        const sceneIdx = resolveDirectiveSceneIndex(
            (current.scenes?.[String(seqIdx)] || []) as unknown as Rec[],
            action as unknown as DirectiveActionItem,
            action.details || {},
            at(action.target_scene_idx, 0),
            mutations
        );
        const aimed: DirectiveActionInput = { ...action, target_scene_idx: sceneIdx };
        const isApplied = (action.result as { status?: string } | undefined)?.status === 'applied';
        const isEmpty = !isApplied && isDirectiveChangeEmpty(aimed, current);
        const isBlocked = !isApplied && isActionBlockedByProtection(aimed, current, rules);
        const isWanted = action.skipped !== true && !isEmpty && (!isBlocked || action.allow_protected === true);
        const planned: PlannedChange = {
            action: aimed,
            story: current,
            isApplied,
            isEmpty,
            isBlocked,
            isIncluded: isApplied || isWanted,
            editsText:
                action.action_type === 'MODIFY_SCENE' &&
                !isApplied &&
                isWanted &&
                rules.cascadeSceneChanges !== false &&
                isWritten(current, `${seqIdx}-${sceneIdx}`) &&
                !hasLaterTextChange(actions, step, `${seqIdx}-${sceneIdx}`)
        };
        if (planned.isIncluded && /^(ADD|DELETE|MOVE)_(SCENE|SEQUENCE)$/.test(action.action_type || '')) {
            applyLayout(outline, action, sceneIdx);
            mutations.push({ type: 'add', at: sceneIdx });
            current = withOutline(story, outline);
        }
        return planned;
    });
}

/** What a finished run made, in words. Changes the author left out are not counted. */
export function changesMadeText(made: number, wanted: number): string {
    if (made < wanted) return `${made} of ${wanted} changes made`;
    return made === 1 ? 'Change made' : `${made} changes made`;
}
