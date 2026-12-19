/**
 * @module domain/story/directiveActionPreview
 * Target pill labels and before/after diff previews for Directive Agent action cards.
 */

import type { Story } from '@/types';
import type { DirectiveActionDiffItem, DirectiveActionInput } from './directiveActionCatalog';

/** Formats a human-readable target summary pill for a proposed directive action card. */
export function resolveDirectiveTargetLabel(
    action: DirectiveActionInput = {},
    story: Partial<Story> & Record<string, unknown> = {}
): string {
    const type = action.action_type || '';
    const d = action.details || {};
    const actIdx = parseInt(String(action.target_act_idx ?? 0), 10) || 0;
    const seqIdx = parseInt(String(action.target_sequence_idx ?? action.target_seq_idx ?? 0), 10) || 0;
    const sceneIdx = parseInt(String(action.target_scene_idx ?? 0), 10) || 0;

    if (type === 'MODIFY_STORY_METADATA') {
        return story?.title ? `Story · ${story.title}` : 'Story Premise & Metadata';
    }
    if (['ADD_CHARACTER', 'MODIFY_CHARACTER', 'DELETE_CHARACTER'].includes(type)) {
        return `Cast · ${d.name || action.target_character_id || 'Character'}`;
    }
    if (type === 'MODIFY_CHARACTER_ARC') {
        return `Arc · ${d.char_id || d.name || action.target_character_id || 'Character'}`;
    }
    if (type === 'MODIFY_RELATIONSHIP') {
        return `Dynamic · ${d.relationship_key || [d.from_name, d.to_name].filter(Boolean).join(' -> ') || 'Pair'}`;
    }
    if (['ADD_THREAD', 'MODIFY_THREAD', 'DELETE_THREAD'].includes(type)) {
        return `Thread ${d.thread_id ? `${d.thread_id} · ` : ''}${d.name || d.thread_id || 'Subplot'}`;
    }
    if (['ADD_SECRET', 'MODIFY_SECRET'].includes(type)) {
        return `Secret · ${d.title || d.secret_id || 'Vault Entry'}`;
    }
    if (['ADD_LORE', 'MODIFY_LORE'].includes(type)) return `Lore · ${d.topic || 'Archive Entry'}`;
    if (type === 'ADD_CONTINUITY_FACT') return `Fact · ${d.key || 'Canon Detail'}`;
    if (['ADD_PROPOSITION', 'MODIFY_EPISTEMIC_BELIEF'].includes(type)) {
        return `Epistemic · ${d.holder_id || d.proposition_id || d.id || 'Belief'}`;
    }
    if (type === 'PERSIST_FUTURE_MANDATE') {
        const pref = String(d.target_scope || 'auto').toLowerCase();
        const seq = story?.sequences?.[seqIdx];
        const act = story?.acts?.[actIdx];
        if ((pref === 'sequence' || pref === 'auto') && seq) {
            const hasScenes = (story?.scenes?.[String(seqIdx)] || []).length > 0;
            return `Seq ${seq.number || seqIdx + 1}: ${seq.title || 'Sequence'}${hasScenes ? '' : ' · Undeveloped'}`;
        }
        if ((pref === 'act' || pref === 'auto') && act) {
            return `Act ${act.number || actIdx + 1}: ${act.title || 'Act'}`;
        }
        return "Story Author's Note (Global)";
    }
    if (type === 'MODIFY_ACT' || type === 'ADD_SEQUENCE') {
        const act = story?.acts?.[actIdx];
        return act ? `Act ${act.number || actIdx + 1}: ${act.title || 'Act'}` : `Act ${actIdx + 1}`;
    }
    if (['MODIFY_SEQUENCE', 'DELETE_SEQUENCE', 'ADD_SCENE'].includes(type)) {
        const seq = story?.sequences?.[seqIdx];
        const seqNum = seq?.number || seqIdx + 1;
        if (type === 'ADD_SCENE') {
            const seqScenes = story?.scenes?.[String(seqIdx)] || [];
            const posRaw = d.insert_at_idx;
            const posLabel =
                posRaw === '' || posRaw === undefined || posRaw === null
                    ? `end (#${seqScenes.length + 1})`
                    : `pos ${Number(posRaw) + 1}`;
            return `Seq ${seqNum} · Insert @ ${posLabel}`;
        }
        return seq ? `Seq ${seqNum}: ${seq.title || 'Sequence'}` : `Seq ${seqNum}`;
    }
    const scene = story?.scenes?.[String(seqIdx)]?.[sceneIdx];
    const proseEntry = (story?.prose as Record<string, { final?: string }> | undefined)?.[`${seqIdx}-${sceneIdx}`];
    const hasProse = Boolean(String(proseEntry?.final || '').trim());
    const baseScene = scene
        ? `Scene ${scene.number || `${seqIdx + 1}.${sceneIdx + 1}`}: ${scene.title || 'Untitled'}`
        : `Seq ${seqIdx + 1} · Scene ${sceneIdx + 1}`;
    return hasProse ? `${baseScene} · Drafted` : baseScene;
}

/** Builds a concise before -> after preview list for any directive action card. */
export function buildDirectiveActionPreview(
    action: DirectiveActionInput = {},
    story: Partial<Story> & Record<string, unknown> = {}
): DirectiveActionDiffItem[] {
    const type = action.action_type || '';
    const d = action.details || {};
    const actIdx = parseInt(String(action.target_act_idx ?? 0), 10) || 0;
    const seqIdx = parseInt(String(action.target_sequence_idx ?? action.target_seq_idx ?? 0), 10) || 0;
    const sceneIdx = parseInt(String(action.target_scene_idx ?? 0), 10) || 0;
    const trunc = (val: unknown, limit = 130): string => {
        const rec = typeof val === 'object' && val !== null ? (val as Record<string, unknown>) : null;
        const str = rec
            ? rec.start_state || rec.end_state
                ? `${rec.start_state || ''} -> ${rec.end_state || ''}`
                : JSON.stringify(val)
            : String(val ?? '').trim();
        if (!str) return '(empty)';
        return str.length > limit ? `${str.slice(0, limit - 3)}...` : str;
    };
    const diffs: DirectiveActionDiffItem[] = [];

    if (type === 'PERSIST_FUTURE_MANDATE') {
        const label = String(d.mandate_label || '').trim();
        const text = String(d.mandate_text || d.instructions || d.description || action.description || '').trim();
        const pref = String(d.target_scope || 'auto').toLowerCase();
        const seq = story?.sequences?.[seqIdx];
        const act = story?.acts?.[actIdx];
        let containerName = "Story Author's Note";
        let existing: unknown = story?.author_note || '';
        if ((pref === 'sequence' || pref === 'auto') && seq) {
            containerName = `Sequence ${seq.number || seqIdx + 1} Description`;
            existing = seq.description || seq.summary || '';
        } else if ((pref === 'act' || pref === 'auto') && act) {
            containerName = `Act ${act.number || actIdx + 1} Mandate`;
            existing = act.act_mandate || act.description || '';
        }
        const trimmedExisting = String(existing || '').trim();
        diffs.push({
            label: containerName,
            before:
                trimmedExisting.length > 130
                    ? `...${trimmedExisting.slice(-127)}`
                    : trimmedExisting || '(empty)',
            after: `+ - DIRECTIVE MANDATE${label ? ` (${label})` : ''}: ${trunc(text, 180)}`,
            mode: 'append'
        });
    } else if (type === 'MODIFY_SCENE') {
        const existing = ((story?.scenes?.[String(seqIdx)]?.[sceneIdx] || {}) as Record<string, unknown>);
        const checks: Array<[string, string]> = [
            ['title', 'Title'],
            ['pov_character', 'POV'],
            ['setting', 'Setting'],
            ['dominant_narrative_mode', 'Mode'],
            ['objective', 'Objective'],
            ['scene_events', 'Events'],
            ['value_shift', 'Value Shift'],
            ['the_hinge_moment', 'Hinge Moment'],
            ['exit_hook', 'Exit Hook']
        ];
        checks.forEach(([key, label]) => {
            if (
                d[key] !== undefined &&
                String(d[key]).trim() !== '' &&
                trunc(d[key], 999) !== trunc(existing[key], 999)
            ) {
                diffs.push({ label, before: trunc(existing[key]), after: trunc(d[key]), mode: 'modify' });
            }
        });
        if (diffs.length === 0 && d.instructions) {
            diffs.push({
                label: 'Revision Note',
                before: '',
                after: trunc(d.instructions, 160),
                mode: 'add'
            });
        }
    } else if (type === 'ADD_SCENE') {
        const seqScenes = story?.scenes?.[String(seqIdx)] || [];
        const idxRaw = d.insert_at_idx;
        const posText =
            idxRaw === '' || idxRaw === undefined || idxRaw === null
                ? `End of Sequence ${seqIdx + 1} (Position ${seqScenes.length + 1})`
                : Number(idxRaw) <= 0
                  ? `Beginning of Sequence ${seqIdx + 1} (Before Scene 1)`
                  : `After Scene ${Math.min(Number(idxRaw), seqScenes.length)} (${seqScenes[Math.min(Number(idxRaw), seqScenes.length) - 1]?.title || 'Scene'})`;
        diffs.push({ label: 'Placement', before: '', after: posText, mode: 'add' });
        if (d.title) {
            diffs.push({
                label: 'New Scene',
                before: '',
                after: `${d.title}${d.pov_character ? ` · POV: ${d.pov_character}` : ''}`,
                mode: 'add'
            });
        }
        if (d.objective || d.scene_events) {
            diffs.push({
                label: 'Blueprint',
                before: '',
                after: trunc(d.objective || d.scene_events, 150),
                mode: 'add'
            });
        }
    } else if (type === 'DELETE_SCENE') {
        const existing = story?.scenes?.[String(seqIdx)]?.[sceneIdx];
        diffs.push({
            label: 'Remove Scene',
            before: existing
                ? `Scene ${existing.number || `${seqIdx + 1}.${sceneIdx + 1}`}: ${existing.title || 'Untitled'}`
                : `Scene ${seqIdx + 1}.${sceneIdx + 1}`,
            after: '',
            mode: 'remove'
        });
    } else if (type === 'MOVE_SCENE') {
        const seqScenes = story?.scenes?.[String(seqIdx)] || [];
        const existing = seqScenes[sceneIdx];
        const toIdx = parseInt(String(d.to_idx ?? sceneIdx), 10);
        diffs.push({
            label: 'Reorder',
            before: `${existing?.title || `Scene ${sceneIdx + 1}`} (Position ${sceneIdx + 1})`,
            after: `Position ${Number.isFinite(toIdx) ? toIdx + 1 : sceneIdx + 1} in Sequence ${seqIdx + 1}`,
            mode: 'modify'
        });
    } else if (['SURGICAL_PATCH_PROSE', 'LINE_EDIT_PROSE', 'REWRITE_PROSE'].includes(type)) {
        if (d.find_text || d.replace_text) {
            diffs.push({
                label: 'Text Patch',
                before: trunc(d.find_text, 120),
                after: trunc(d.replace_text, 120),
                mode: 'modify'
            });
        } else if (d.instructions) {
            diffs.push({
                label: type === 'REWRITE_PROSE' ? 'Rewrite Plan' : 'Patch Goal',
                before: '',
                after: trunc(d.instructions, 160),
                mode: 'add'
            });
        }
    } else if (['MODIFY_SEQUENCE', 'ADD_SEQUENCE'].includes(type)) {
        const existing =
            type === 'MODIFY_SEQUENCE'
                ? ((story?.sequences?.[seqIdx] || {}) as Record<string, unknown>)
                : {};
        (
            [
                ['title', 'Title'],
                ['sequence_function', 'Function'],
                ['dramatic_question', 'Dramatic Question'],
                ['description', 'Description']
            ] as const
        ).forEach(([k, lbl]) => {
            if (d[k] !== undefined && String(d[k]).trim() !== '') {
                diffs.push({
                    label: lbl,
                    before: type === 'ADD_SEQUENCE' ? '' : trunc(existing[k]),
                    after: trunc(d[k]),
                    mode: type === 'ADD_SEQUENCE' ? 'add' : 'modify'
                });
            }
        });
    } else if (type === 'DELETE_SEQUENCE') {
        const seq = story?.sequences?.[seqIdx];
        diffs.push({
            label: 'Remove Sequence',
            before: seq ? `Seq ${seq.number || seqIdx + 1}: ${seq.title || 'Untitled'}` : `Sequence ${seqIdx + 1}`,
            after: '',
            mode: 'remove'
        });
    } else if (['ADD_THREAD', 'MODIFY_THREAD', 'DELETE_THREAD'].includes(type)) {
        const threads = (Array.isArray(story?.threads) ? story.threads : []) as Array<
            Record<string, unknown>
        >;
        const existing = threads.find(
            (t) =>
                t.id === d.thread_id ||
                (d.name && String(t.name || '').toLowerCase() === String(d.name).toLowerCase())
        );
        if (type === 'DELETE_THREAD') {
            diffs.push({
                label: 'Remove Thread',
                before: existing ? `${existing.id}: ${existing.name}` : String(d.thread_id || d.name || 'Thread'),
                after: '',
                mode: 'remove'
            });
        } else {
            diffs.push({
                label: 'Thread',
                before: type === 'MODIFY_THREAD' && existing ? trunc(existing.description) : '',
                after: `${d.name || d.thread_id || 'Thread'}${d.description ? ` — ${trunc(d.description, 120)}` : ''}`,
                mode: type === 'ADD_THREAD' ? 'add' : 'modify'
            });
        }
    } else if (
        ['ADD_CHARACTER', 'MODIFY_CHARACTER', 'DELETE_CHARACTER', 'MODIFY_CHARACTER_ARC'].includes(type)
    ) {
        const key = d.char_id || d.name || action.target_character_id || 'Character';
        if (type === 'DELETE_CHARACTER') {
            diffs.push({ label: 'Remove Character', before: String(key), after: '', mode: 'remove' });
        } else {
            const summary = [d.role, d.core_flaw, d.lie_believed, d.truth_needed, d.description]
                .filter(Boolean)
                .map((x) => trunc(x, 80))
                .join(' · ');
            diffs.push({
                label: type === 'MODIFY_CHARACTER_ARC' ? 'Arc Update' : 'Profile',
                before: type === 'ADD_CHARACTER' ? '' : `${key}`,
                after: summary || trunc(action.description),
                mode: type === 'ADD_CHARACTER' ? 'add' : 'modify'
            });
        }
    } else if (['ADD_SECRET', 'MODIFY_SECRET'].includes(type)) {
        diffs.push({
            label: 'Secret',
            before: type === 'MODIFY_SECRET' ? String(d.title || d.secret_id || 'Secret') : '',
            after: `${d.title || 'Secret'}${d.truth ? ` — ${trunc(d.truth, 110)}` : ''}`,
            mode: type === 'ADD_SECRET' ? 'add' : 'modify'
        });
    }

    return diffs.slice(0, 4);
}
