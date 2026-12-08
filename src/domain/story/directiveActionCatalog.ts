/**
 * @module domain/story/directiveActionCatalog
 * Directive Agent action metadata catalog, scope classification, and manuscript stats.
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
    'MOVE_SCENE',
    'REWRITE_PROSE'
]);

export const DIRECTIVE_PROSE_SAFE_ACTIONS: ReadonlySet<string> = new Set([
    'SURGICAL_PATCH_PROSE',
    'LINE_EDIT_PROSE'
]);

export interface DirectiveActionMeta {
    label: string;
    scopeBadge: string;
    category: 'mandate' | 'blueprint' | 'destructive' | 'prose' | 'entity' | string;
    targetMode: 'act' | 'sequence' | 'scene' | 'none';
    colorClass: string;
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

export interface DirectiveActionDiffItem {
    label: string;
    before: string;
    after: string;
    mode: 'append' | 'modify' | 'add' | 'remove';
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
    PERSIST_FUTURE_MANDATE: { label: 'Persist Future Mandate', scopeBadge: 'Future Mandate', category: 'mandate', targetMode: 'sequence', colorClass: 'bg-iris-tint text-iris-800 border-iris-edge' },
    MODIFY_ACT: { label: 'Modify Act', scopeBadge: 'Act Arc', category: 'blueprint', targetMode: 'act', colorClass: 'bg-azure-tint text-azure-800 border-azure-edge' },
    MODIFY_SEQUENCE: { label: 'Modify Sequence', scopeBadge: 'Sequence', category: 'blueprint', targetMode: 'sequence', colorClass: 'bg-iris-tint text-iris-800 border-iris-edge' },
    ADD_SEQUENCE: { label: 'Add Sequence', scopeBadge: 'Sequence', category: 'blueprint', targetMode: 'act', colorClass: 'bg-iris-tint text-iris-800 border-iris-edge' },
    DELETE_SEQUENCE: { label: 'Delete Sequence', scopeBadge: 'Destructive', category: 'destructive', targetMode: 'sequence', colorClass: 'bg-blush-tint text-blush-800 border-blush-edge' },
    MODIFY_SCENE: { label: 'Modify Scene Blueprint', scopeBadge: 'Scene Blueprint', category: 'blueprint', targetMode: 'scene', colorClass: 'bg-gold-tint text-gold-ink border-gold-edge' },
    ADD_SCENE: { label: 'Add Scene Blueprint', scopeBadge: 'New Scene', category: 'blueprint', targetMode: 'sequence', colorClass: 'bg-sage-tint text-sage-800 border-sage-edge' },
    DELETE_SCENE: { label: 'Delete Scene', scopeBadge: 'Destructive', category: 'destructive', targetMode: 'scene', colorClass: 'bg-blush-tint text-blush-800 border-blush-edge' },
    MOVE_SCENE: { label: 'Move Scene', scopeBadge: 'Scene Blueprint', category: 'blueprint', targetMode: 'scene', colorClass: 'bg-gold-tint text-gold-ink border-gold-edge' },
    SURGICAL_PATCH_PROSE: { label: 'Surgical Prose Patch', scopeBadge: 'Written Prose', category: 'prose', targetMode: 'scene', colorClass: 'bg-plum-tint text-plum-800 border-plum-edge' },
    LINE_EDIT_PROSE: { label: 'Line Edit Prose', scopeBadge: 'Written Prose', category: 'prose', targetMode: 'scene', colorClass: 'bg-orchid-tint text-orchid-800 border-orchid-edge' },
    REWRITE_PROSE: { label: 'Write / Rewrite Prose', scopeBadge: 'Written Prose', category: 'prose', targetMode: 'scene', colorClass: 'bg-tangerine-tint text-tangerine-800 border-tangerine-edge' },
    MODIFY_STORY_METADATA: { label: 'Modify Story Metadata', scopeBadge: 'Story Premise', category: 'entity', targetMode: 'none', colorClass: 'bg-purple-tint text-purple-800 border-purple-edge' },
    ADD_LORE: { label: 'Add Lore', scopeBadge: 'World Bible', category: 'entity', targetMode: 'none', colorClass: 'bg-purple-tint text-purple-800 border-purple-edge' },
    MODIFY_LORE: { label: 'Modify Lore', scopeBadge: 'World Bible', category: 'entity', targetMode: 'none', colorClass: 'bg-purple-tint text-purple-800 border-purple-edge' },
    ADD_SECRET: { label: 'Add Secret', scopeBadge: 'Secret Vault', category: 'entity', targetMode: 'none', colorClass: 'bg-purple-tint text-purple-800 border-purple-edge' },
    MODIFY_SECRET: { label: 'Modify Secret', scopeBadge: 'Secret Vault', category: 'entity', targetMode: 'none', colorClass: 'bg-purple-tint text-purple-800 border-purple-edge' },
    ADD_CHARACTER: { label: 'Add Character', scopeBadge: 'Cast & Arcs', category: 'entity', targetMode: 'none', colorClass: 'bg-teal-tint text-teal-800 border-teal-edge' },
    MODIFY_CHARACTER: { label: 'Modify Character', scopeBadge: 'Cast & Arcs', category: 'entity', targetMode: 'none', colorClass: 'bg-teal-tint text-teal-800 border-teal-edge' },
    DELETE_CHARACTER: { label: 'Delete Character', scopeBadge: 'Destructive', category: 'destructive', targetMode: 'none', colorClass: 'bg-blush-tint text-blush-800 border-blush-edge' },
    MODIFY_RELATIONSHIP: { label: 'Modify Relationship', scopeBadge: 'Dynamics', category: 'entity', targetMode: 'none', colorClass: 'bg-teal-tint text-teal-800 border-teal-edge' },
    MODIFY_CHARACTER_ARC: { label: 'Modify Character Arc', scopeBadge: 'Cast & Arcs', category: 'entity', targetMode: 'none', colorClass: 'bg-teal-tint text-teal-800 border-teal-edge' },
    ADD_CONTINUITY_FACT: { label: 'Add Continuity Fact', scopeBadge: 'Continuity', category: 'entity', targetMode: 'scene', colorClass: 'bg-azure-tint text-azure-800 border-azure-edge' },
    ADD_THREAD: { label: 'Add Narrative Thread', scopeBadge: 'Threads', category: 'entity', targetMode: 'none', colorClass: 'bg-azure-tint text-azure-800 border-azure-edge' },
    MODIFY_THREAD: { label: 'Modify Narrative Thread', scopeBadge: 'Threads', category: 'entity', targetMode: 'none', colorClass: 'bg-azure-tint text-azure-800 border-azure-edge' },
    DELETE_THREAD: { label: 'Delete Narrative Thread', scopeBadge: 'Destructive', category: 'destructive', targetMode: 'none', colorClass: 'bg-blush-tint text-blush-800 border-blush-edge' },
    ADD_PROPOSITION: { label: 'Add Epistemic Proposition', scopeBadge: 'Knowledge Graph', category: 'entity', targetMode: 'none', colorClass: 'bg-azure-tint text-azure-800 border-azure-edge' },
    MODIFY_EPISTEMIC_BELIEF: { label: 'Modify Epistemic Belief', scopeBadge: 'Knowledge Graph', category: 'entity', targetMode: 'none', colorClass: 'bg-azure-tint text-azure-800 border-azure-edge' }
};

/** Returns UI presentation metadata for a directive action. */
export function getDirectiveActionScopeMeta(action: DirectiveActionInput = {}): DirectiveActionMeta {
    const base = DIRECTIVE_ACTION_META[action.action_type || ''] || {
        label: action.action_type || 'Unknown Action',
        scopeBadge: 'Action',
        category: 'blueprint',
        targetMode: 'scene',
        colorClass: 'bg-mist-100 text-ink-700 border-edge-strong'
    };
    if (action.action_type === 'PERSIST_FUTURE_MANDATE') {
        const pref = String(action.details?.target_scope || 'auto').trim().toLowerCase();
        const targetMode = pref === 'story_author_note' ? 'none' : pref === 'act' ? 'act' : 'sequence';
        return { ...base, targetMode };
    }
    return base;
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
