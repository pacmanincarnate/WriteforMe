/**
 * @module domain/story/directiveActionCatalog
 * The kinds of change Request Change can make, what each is aimed at, and manuscript stats.
 */

import type { Story } from '@/types';

export const DIRECTIVE_STRUCTURAL_ACTIONS: ReadonlySet<string> = new Set([
    'MODIFY_ACT',
    'MODIFY_SEQUENCE',
    'MODIFY_SCENE',
    'ADD_SCENE',
    'DELETE_SCENE',
    'ADD_SEQUENCE',
    'DELETE_SEQUENCE',
    'MOVE_SCENE'
]);

/** Changes to the written text of a scene. They leave its outline alone. */
export const DIRECTIVE_TEXT_ACTIONS: ReadonlySet<string> = new Set([
    'SURGICAL_PATCH_PROSE',
    'LINE_EDIT_PROSE',
    'REWRITE_PROSE'
]);

export interface DirectiveActionMeta {
    /** What the change does, as the kind of change is picked: "Change a scene". */
    label: string;
    /** Where it is listed when picking a kind. */
    group: 'Written text' | 'Outline' | 'Cast' | 'Story and world';
    targetMode: 'act' | 'sequence' | 'scene' | 'none';
}

export interface DirectiveStoryStats {
    actCount: number;
    seqCount: number;
    plannedSceneCount: number;
    writtenSceneCount: number;
    undevelopedSeqCount: number;
    firstUnwrittenSeq: { seqIdx: number; number: number; title: string } | null;
    firstDevelopedSeq: { seqIdx: number; number: number; title: string } | null;
    latestWrittenRef: { seqIdx: number; sceneIdx: number; label: string } | null;
    firstCastName: string;
    hasOutline: boolean;
}

export interface DirectiveActionInput {
    action_type?: string;
    target_act_idx?: number | string;
    target_sequence_idx?: number | string;
    target_seq_idx?: number | string;
    target_scene_idx?: number | string;
    target_character_id?: string;
    description?: string;
    details?: Record<string, unknown>;
    [key: string]: unknown;
}

export const DIRECTIVE_ACTION_META: Record<string, DirectiveActionMeta> = {
    SURGICAL_PATCH_PROSE: { label: 'Edit the text of a scene', group: 'Written text', targetMode: 'scene' },
    LINE_EDIT_PROSE: { label: 'Replace words in a scene', group: 'Written text', targetMode: 'scene' },
    REWRITE_PROSE: { label: 'Write or rewrite a scene', group: 'Written text', targetMode: 'scene' },
    MODIFY_SCENE: { label: 'Change a scene', group: 'Outline', targetMode: 'scene' },
    ADD_SCENE: { label: 'Add a scene', group: 'Outline', targetMode: 'sequence' },
    MOVE_SCENE: { label: 'Move a scene', group: 'Outline', targetMode: 'scene' },
    DELETE_SCENE: { label: 'Remove a scene', group: 'Outline', targetMode: 'scene' },
    MODIFY_SEQUENCE: { label: 'Change a sequence', group: 'Outline', targetMode: 'sequence' },
    ADD_SEQUENCE: { label: 'Add a sequence', group: 'Outline', targetMode: 'act' },
    DELETE_SEQUENCE: { label: 'Remove a sequence', group: 'Outline', targetMode: 'sequence' },
    MODIFY_ACT: { label: 'Change an act', group: 'Outline', targetMode: 'act' },
    PERSIST_FUTURE_MANDATE: { label: 'Add a note for later scenes', group: 'Outline', targetMode: 'sequence' },
    ADD_CHARACTER: { label: 'Add a character', group: 'Cast', targetMode: 'none' },
    MODIFY_CHARACTER: { label: 'Change a character', group: 'Cast', targetMode: 'none' },
    DELETE_CHARACTER: { label: 'Remove a character', group: 'Cast', targetMode: 'none' },
    MODIFY_CHARACTER_ARC: { label: 'Change a character arc', group: 'Cast', targetMode: 'none' },
    MODIFY_RELATIONSHIP: { label: 'Change a relationship', group: 'Cast', targetMode: 'none' },
    MODIFY_EPISTEMIC_BELIEF: { label: 'Change what someone knows', group: 'Cast', targetMode: 'none' },
    MODIFY_STORY_METADATA: { label: 'Change the story', group: 'Story and world', targetMode: 'none' },
    ADD_THREAD: { label: 'Add a thread', group: 'Story and world', targetMode: 'none' },
    MODIFY_THREAD: { label: 'Change a thread', group: 'Story and world', targetMode: 'none' },
    DELETE_THREAD: { label: 'Remove a thread', group: 'Story and world', targetMode: 'none' },
    ADD_SECRET: { label: 'Add a secret', group: 'Story and world', targetMode: 'none' },
    MODIFY_SECRET: { label: 'Change a secret', group: 'Story and world', targetMode: 'none' },
    ADD_LORE: { label: 'Add to the world', group: 'Story and world', targetMode: 'none' },
    MODIFY_LORE: { label: 'Change the world', group: 'Story and world', targetMode: 'none' },
    ADD_CONTINUITY_FACT: { label: 'Remember a fact', group: 'Story and world', targetMode: 'scene' },
    ADD_PROPOSITION: { label: 'Add something people can know', group: 'Story and world', targetMode: 'none' }
};

/** What part of the outline the change is aimed at. A note for later can be kept at three levels. */
export function directiveTargetMode(action: DirectiveActionInput = {}): DirectiveActionMeta['targetMode'] {
    if (action.action_type === 'PERSIST_FUTURE_MANDATE') {
        const place = String(action.details?.target_scope || 'auto').trim().toLowerCase();
        return place === 'story_author_note' ? 'none' : place === 'act' ? 'act' : 'sequence';
    }
    return DIRECTIVE_ACTION_META[action.action_type || '']?.targetMode || 'none';
}

/** Computes manuscript development progress summary for the Directive Agent workspace. */
export function computeDirectiveStoryStats(
    story: Partial<Story> & Record<string, unknown> = {}
): DirectiveStoryStats {
    const acts = Array.isArray(story.acts) ? story.acts : [];
    const sequences = Array.isArray(story.sequences) ? story.sequences : [];
    const scenesMap = (story.scenes || {}) as Record<string, Array<{ number?: string | number; title?: string }>>;
    const proseMap = (story.prose || {}) as Record<string, { final?: string } | undefined>;
    let plannedSceneCount = 0;
    let writtenSceneCount = 0;
    let undevelopedSeqCount = 0;
    let firstUnwrittenSeq: DirectiveStoryStats['firstUnwrittenSeq'] = null;
    let firstDevelopedSeq: DirectiveStoryStats['firstDevelopedSeq'] = null;
    let latestWrittenRef: DirectiveStoryStats['latestWrittenRef'] = null;

    sequences.forEach((seq, sIdx) => {
        const seqScenes = Array.isArray(scenesMap[String(sIdx)]) ? scenesMap[String(sIdx)] : [];
        plannedSceneCount += seqScenes.length;
        if (seqScenes.length === 0) {
            undevelopedSeqCount++;
            if (!firstUnwrittenSeq) {
                firstUnwrittenSeq = {
                    seqIdx: sIdx,
                    number: seq.number || sIdx + 1,
                    title: seq.title || `Sequence ${sIdx + 1}`
                };
            }
        } else if (!firstDevelopedSeq) {
            firstDevelopedSeq = {
                seqIdx: sIdx,
                number: seq.number || sIdx + 1,
                title: seq.title || `Sequence ${sIdx + 1}`
            };
        }
        seqScenes.forEach((_sc, scIdx) => {
            if (String(proseMap[`${sIdx}-${scIdx}`]?.final || '').trim()) {
                writtenSceneCount++;
                latestWrittenRef = {
                    seqIdx: sIdx,
                    sceneIdx: scIdx,
                    label: `Scene ${seq.number || sIdx + 1}.${scIdx + 1}`
                };
            }
        });
    });

    return {
        actCount: acts.length,
        seqCount: sequences.length,
        plannedSceneCount,
        writtenSceneCount,
        undevelopedSeqCount,
        firstUnwrittenSeq,
        firstDevelopedSeq,
        latestWrittenRef,
        firstCastName: story.cast?.[0]?.name || '',
        hasOutline: acts.length > 0 || sequences.length > 0
    };
}
