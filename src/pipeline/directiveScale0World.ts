/**
 * @module pipeline/directiveScale0World
 * Directive Scale 0 world & narrative handlers: ADD/MODIFY/DELETE_THREAD,
 * MODIFY_CHARACTER_ARC, ADD/MODIFY_SECRET, ADD/MODIFY_LORE, ADD_CONTINUITY_FACT.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import {
    commitPinnedFlag,
    ensureCharacterRefEntity,
    migrateLegacyStoryToUnifiedMemory,
    type LegacyMigratableStory
} from '@/domain/memory';
import { resolveCharacter } from '@/domain/story';
import { syncCanonEmbeddings } from '@/services/rag';
import type { CanonEntry, CastMember, UnifiedStoryMemory } from '@/types';
import { asArray, asOptionalRecord, asRecord, asString, type PipelineStory } from './context';
import type {
    DirectiveActionHandlerResult,
    DirectiveActionParams
} from './directiveExecutorTypes';

export async function runScale0WorldAction(
    params: DirectiveActionParams
): Promise<DirectiveActionHandlerResult> {
    const {
        ctx,
        action,
        actionNum,
        totalActions,
        actIdx,
        seqIdx,
        sceneIdx,
        details,
        logMessage
    } = params;
    let story: PipelineStory = params.currentStory;
    let resultMessage: string;

    if (
        action.action_type === 'ADD_THREAD' ||
        action.action_type === 'MODIFY_THREAD' ||
        action.action_type === 'DELETE_THREAD'
    ) {
        const threads = [...asArray<Record<string, unknown>>(story.threads)];
        const reqId = asString(details.thread_id || details.id).trim();
        const detailNameLower = asString(details.name).toLowerCase();
        const matchIdx = threads.findIndex(
            (t) =>
                (reqId && asString(t.id).toLowerCase() === reqId.toLowerCase()) ||
                (details.name && asString(t.name).toLowerCase() === detailNameLower)
        );
        if (action.action_type === 'ADD_THREAD') {
            const nextId = reqId || `T${threads.length + 1}`;
            if (!details.name && !details.description) {
                throw new Error('ADD_THREAD requires name or description.');
            }
            const entry = {
                id: nextId,
                name: asString(details.name) || `Thread ${nextId}`,
                description: asString(details.description)
            };
            if (matchIdx > -1) threads[matchIdx] = { ...threads[matchIdx], ...entry };
            else threads.push(entry);
            resultMessage = `Added narrative thread ${entry.id}: ${entry.name}.`;
        } else if (action.action_type === 'MODIFY_THREAD') {
            if (matchIdx === -1) {
                throw new Error(
                    `Thread "${reqId || asString(details.name) || '(missing)'}" not found.`
                );
            }
            const updated = { ...threads[matchIdx] };
            if (details.name !== undefined) updated.name = details.name;
            if (details.description !== undefined) {
                updated.description = details.description;
            }
            threads[matchIdx] = updated;
            resultMessage = `Updated narrative thread ${asString(updated.id)}: ${asString(updated.name)}.`;
        } else {
            if (matchIdx === -1) {
                throw new Error(
                    `Thread "${reqId || asString(details.name) || '(missing)'}" not found to delete.`
                );
            }
            const removed = threads.splice(matchIdx, 1)[0];
            resultMessage = `Deleted narrative thread ${asString(removed.id)}: ${asString(removed.name)}.`;
        }
        story = { ...story, threads };
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else if (action.action_type === 'MODIFY_CHARACTER_ARC') {
        const arcs = [...asArray<Record<string, unknown>>(story.character_arcs)];
        const lookup = asString(
            details.char_id || details.name || action.target_character_id
        ).trim();
        const resolvedChar = lookup
            ? resolveCharacter(lookup, asArray<CastMember>(story.cast))
            : null;
        const resolvedRec = resolvedChar
            ? (resolvedChar as unknown as Record<string, unknown>)
            : null;
        const matchNames = [
            lookup.toLowerCase(),
            asString(resolvedRec?.name).toLowerCase(),
            asString(resolvedRec?.id).toLowerCase()
        ].filter(Boolean);
        const arcIdx = arcs.findIndex((a) =>
            matchNames.includes(asString(a.char_id).trim().toLowerCase())
        );
        const baseArc: Record<string, unknown> =
            arcIdx > -1
                ? { ...arcs[arcIdx] }
                : {
                      char_id: asString(resolvedRec?.name) || lookup || 'Protagonist',
                      corner_role: asString(resolvedRec?.corner_role),
                      lie_believed: '',
                      truth_needed: '',
                      arc_catalyst: '',
                      description: '',
                      web_pressure: ''
                  };
        [
            'corner_role',
            'lie_believed',
            'truth_needed',
            'arc_catalyst',
            'description',
            'web_pressure'
        ].forEach((field) => {
            if (details[field] !== undefined) baseArc[field] = details[field];
        });
        if (arcIdx > -1) arcs[arcIdx] = baseArc;
        else arcs.push(baseArc);
        story = { ...story, character_arcs: arcs };
        resultMessage = `Updated character arc for ${asString(baseArc.char_id)}.`;
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else if (
        action.action_type === 'ADD_SECRET' ||
        action.action_type === 'MODIFY_SECRET'
    ) {
        const vault = [...asArray<Record<string, unknown>>(story.secret_vault)];
        const secretId = asString(details.secret_id || details.id).trim();
        const title = asString(details.title).trim();
        const parseNames = (val: unknown): string[] =>
            Array.isArray(val)
                ? val.map((x) => asString(x).trim()).filter(Boolean)
                : typeof val === 'string'
                  ? val
                        .split(/[,;\n]+/)
                        .map((s) => s.trim())
                        .filter(Boolean)
                  : [];
        const idx = vault.findIndex(
            (s) =>
                (secretId && s.id === secretId) ||
                (title && asString(s.title).toLowerCase() === title.toLowerCase())
        );
        if (action.action_type === 'ADD_SECRET') {
            if (!title && !details.truth) {
                throw new Error('ADD_SECRET requires title or truth.');
            }
            const revAct = parseInt(asString(details.reveal_target_act) || '3', 10) || 3;
            const revSeq =
                parseInt(asString(details.reveal_target_sequence) || '7', 10) || 7;
            const publicBelief = asString(details.public_cover_story);
            const knownArr = parseNames(details.known_by);
            const concealedArr = parseNames(details.concealed_from);
            const newSecret = {
                id:
                    secretId ||
                    `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                title: title || 'New Secret',
                category: asString(details.category) || 'plot_mystery',
                truth: asString(details.truth),
                cover_story: { public_belief: publicBelief, character_masks: {} },
                public_cover_story: publicBelief,
                known_by_characters: knownArr,
                known_by: knownArr,
                concealed_from_characters: concealedArr,
                concealed_from: concealedArr,
                reveal_target_act: revAct,
                reveal_target_sequence: revSeq,
                reveal_anchor: { act_number: revAct, sequence_number: revSeq },
                status: 'dormant',
                clue_schedule: []
            };
            if (idx > -1) vault[idx] = { ...vault[idx], ...newSecret };
            else vault.push(newSecret);
            resultMessage = `Added secret "${newSecret.title}".`;
        } else {
            if (idx === -1) {
                throw new Error(`Secret "${secretId || title || '(missing)'}" not found.`);
            }
            const sec: Record<string, unknown> = { ...vault[idx] };
            if (title) sec.title = title;
            if (details.category !== undefined) sec.category = details.category;
            if (details.truth !== undefined) sec.truth = details.truth;
            if (details.public_cover_story !== undefined) {
                sec.public_cover_story = details.public_cover_story;
                const existingCover = asOptionalRecord(sec.cover_story);
                sec.cover_story = {
                    ...(existingCover || { character_masks: {} }),
                    public_belief: details.public_cover_story
                };
            }
            if (details.known_by !== undefined) {
                const knownArr = parseNames(details.known_by);
                sec.known_by = knownArr;
                sec.known_by_characters = knownArr;
            }
            if (details.concealed_from !== undefined) {
                const concealedArr = parseNames(details.concealed_from);
                sec.concealed_from = concealedArr;
                sec.concealed_from_characters = concealedArr;
            }
            if (
                details.reveal_target_act !== undefined &&
                details.reveal_target_act !== ''
            ) {
                const ra = parseInt(asString(details.reveal_target_act), 10);
                if (Number.isFinite(ra)) {
                    sec.reveal_target_act = ra;
                    sec.reveal_anchor = {
                        ...asRecord(sec.reveal_anchor),
                        act_number: ra
                    };
                }
            }
            if (
                details.reveal_target_sequence !== undefined &&
                details.reveal_target_sequence !== ''
            ) {
                const rs = parseInt(asString(details.reveal_target_sequence), 10);
                if (Number.isFinite(rs)) {
                    sec.reveal_target_sequence = rs;
                    sec.reveal_anchor = {
                        ...asRecord(sec.reveal_anchor),
                        sequence_number: rs
                    };
                }
            }
            vault[idx] = sec;
            resultMessage = `Updated secret "${asString(sec.title)}".`;
        }
        story = { ...story, secret_vault: vault };
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else if (
        action.action_type === 'ADD_LORE' ||
        action.action_type === 'MODIFY_LORE'
    ) {
        const topic = asString(details.topic).trim();
        const detail = asString(details.detail).trim();
        if (!topic || details.detail === undefined) {
            throw new Error('Lore requires topic and detail.');
        }
        const rawMem = story.memory as UnifiedStoryMemory | undefined;
        const nextMem: UnifiedStoryMemory =
            rawMem?.version === 1
                ? (JSON.parse(JSON.stringify(rawMem)) as UnifiedStoryMemory)
                : migrateLegacyStoryToUnifiedMemory({ ...story } as LegacyMigratableStory);
        const matchIdx = nextMem.canon_entries.findIndex(
            (e) => e.status === 'active' && asString(e.topic).toLowerCase() === topic.toLowerCase()
        );
        if (action.action_type === 'ADD_LORE') {
            if (matchIdx === -1) {
                const entry: CanonEntry = {
                    id: `canon_dir_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                    topic,
                    statement: detail,
                    entity_ids: [WORLD_SINGLETON_ID],
                    category: 'general',
                    scope: 'global',
                    authority: 'user_canon',
                    salience: 0.9,
                    created_coord: '0.0',
                    valid_from_coord: '0.0',
                    parent_canon_id: null,
                    status: 'active'
                };
                nextMem.canon_entries.push(entry);
            } else {
                nextMem.canon_entries[matchIdx] = {
                    ...nextMem.canon_entries[matchIdx],
                    statement: detail,
                    authority: 'user_canon'
                };
            }
        } else {
            if (matchIdx === -1) throw new Error(`Lore topic "${topic}" not found.`);
            nextMem.canon_entries[matchIdx] = {
                ...nextMem.canon_entries[matchIdx],
                statement: detail,
                authority: 'user_canon'
            };
        }
        story = { ...story, memory: nextMem };
        ctx.setStory(story);
        try {
            const storyId = asString(story.id);
            const embedder = ctx.getEmbeddingService?.();
            const vecStore = ctx.getVectorStore?.();
            if (storyId && embedder?.isConfigured() && vecStore) {
                await syncCanonEmbeddings(storyId, nextMem.canon_entries, nextMem.entities, embedder, vecStore);
            }
        } catch (err) {
            console.warn('[Directive] Canon updated; embedding sync skipped:', err);
        }
        resultMessage = `Updated lore topic "${topic}".`;
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else if (action.action_type === 'ADD_CONTINUITY_FACT') {
        const key = asString(details.key).trim();
        const value = asString(details.value ?? '').trim();
        if (!key || !value) throw new Error('Continuity fact requires key and value.');
        const entityName = asString(details.entity_name).trim();
        const entity = entityName
            ? asArray<Record<string, unknown>>(story.cast).find(
                  (c) => asString(c.name).toLowerCase() === entityName.toLowerCase()
              )
            : null;
        if (entityName && !entity) {
            throw new Error(`Unknown continuity character: ${entityName}.`);
        }
        if (![actIdx, seqIdx, sceneIdx].every((idx) => Number.isInteger(idx) && idx >= 0)) {
            throw new Error('Continuity target indices must be non-negative integers.');
        }
        const rawMem = story.memory as UnifiedStoryMemory | undefined;
        const nextMem: UnifiedStoryMemory =
            rawMem?.version === 1
                ? (JSON.parse(JSON.stringify(rawMem)) as UnifiedStoryMemory)
                : migrateLegacyStoryToUnifiedMemory({ ...story } as LegacyMigratableStory);
        const targetCoord = `${seqIdx + 1}.${sceneIdx + 1}`;
        const entityId = entity?.name
            ? ensureCharacterRefEntity(nextMem, { id: asString(entity.id) || undefined, name: asString(entity.name) }, '0.0').id
            : WORLD_SINGLETON_ID;
        const statement = `${key}: ${value}`;
        const existingIdx = nextMem.pinned_flags.findIndex(
            (f) => f.resolved_at_coord === null && f.statement.toLowerCase().startsWith(`${key.toLowerCase()}:`)
        );
        if (existingIdx !== -1) nextMem.pinned_flags.splice(existingIdx, 1);
        commitPinnedFlag(nextMem, { entity_id: entityId, statement }, targetCoord);
        story = { ...story, memory: nextMem };
        resultMessage = `Recorded continuity fact "${key}".`;
        ctx.setStory(story);
        logMessage(
            `[Action ${actionNum}/${totalActions}] Success: ${resultMessage}`,
            'success'
        );
    } else {
        return { handled: false, story };
    }

    return { handled: true, story, resultMessage };
}
