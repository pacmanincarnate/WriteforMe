/**
 * @module domain/story/directivePlanBuilder
 * Directive plan XML serializer/parser, result clearing, and drafted story word counter.
 */

import { decodeXmlEntities, escapeXml, extractTag } from '@/utils';
import type {
    DirectiveActionDetails,
    DirectiveActionItem,
    DirectiveLineEdit,
    DirectivePlan
} from './directiveCastResolver';

/** Serializes a parsed/edited directive plan back into `<response>...</response>` XML. */
export function serializeDirectivePlan(plan: Partial<DirectivePlan> | null | undefined): string {
    const tag = (name: string, value: unknown): string =>
        `<${name}>${escapeXml(value == null ? '' : String(value))}</${name}>`;

    const actions = (plan?.actions || [])
        .filter((action) => !action?.skipped)
        .map((action) => {
            const fields = [
                'action_type',
                'target_act_idx',
                'target_sequence_idx',
                'target_scene_idx',
                'target_character_id',
                'description',
                'allow_large_change'
            ] as const;
            const targets = fields
                .map((field) =>
                    tag(
                        field,
                        field === 'target_sequence_idx'
                            ? action.target_sequence_idx ?? action.target_seq_idx
                            : action[field]
                    )
                )
                .join('\n');

            const details = Object.entries(action.details || {})
                .map(([field, value]) => {
                    if (field === 'line_edits') {
                        const edits = Array.isArray(value) ? (value as DirectiveLineEdit[]) : [];
                        return `<line_edits>${edits.map((edit) => `<edit>${tag('find', edit.find)}${tag('replace', edit.replace)}</edit>`).join('')}</line_edits>`;
                    }
                    return tag(
                        field,
                        typeof value === 'object' && value !== null ? JSON.stringify(value) : value
                    );
                })
                .join('\n');

            return `<action>\n${targets}\n<details>\n${details}\n</details>\n</action>`;
        })
        .join('\n');

    return `<response>\n${tag('evaluation', plan?.evaluation)}\n${tag('scope_kind', plan?.scope_kind || 'local')}\n${tag('consistency_notes', plan?.consistency_notes)}\n<actions>\n${actions}\n</actions>\n</response>`;
}

/** Strips execution results and consistency review state from a directive plan copy. */
export function clearDirectivePlanResults(plan: DirectivePlan): DirectivePlan {
    const cleanPlan: DirectivePlan = {
        evaluation: plan.evaluation,
        scope_kind: plan.scope_kind,
        consistency_notes: plan.consistency_notes,
        actions: plan.actions.map((action) => {
            const { result: _removedResult, ...rest } = action;
            void _removedResult;
            return {
                ...rest,
                details: JSON.parse(JSON.stringify(action.details || {})) as DirectiveActionDetails
            };
        })
    };
    return cleanPlan;
}

/** Parses XML output from the Directive Planner into structured actions and details. */
export function parseDirectivePlan(planText: string): DirectivePlan {
    if (!planText || typeof planText !== 'string') {
        return { evaluation: '', actions: [], scope_kind: 'local', consistency_notes: '' };
    }

    const decodePlanText = (text: string): string =>
        text.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (entity) =>
            decodeXmlEntities(entity)
        );
    const readPlanTag = (text: string, tag: string): string =>
        decodePlanText(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i').exec(text || '')?.[1]?.trim() || '');

    const cleanText = planText.replace(/<!--[\s\S]*?-->/g, '');
    const planHeader = cleanText.replace(/<actions>[\s\S]*?<\/actions>/gi, '');
    const scope_kind =
        extractTag(planHeader, 'scope_kind').toLowerCase() === 'arc' ? 'arc' : 'local';
    const consistency_notes = readPlanTag(planHeader, 'consistency_notes');

    const actionBlocks: string[] = [];
    let actionDepth = 0;
    let actionStart = 0;
    for (const match of cleanText.matchAll(/<\/?action>/gi)) {
        if (match[0][1] !== '/') {
            if (actionDepth++ === 0) actionStart = (match.index ?? 0) + match[0].length;
        } else if (actionDepth > 0 && --actionDepth === 0) {
            actionBlocks.push(cleanText.slice(actionStart, match.index ?? 0));
        }
    }

    if (actionBlocks.length > 0) {
        const evaluation = readPlanTag(planHeader, 'evaluation');
        const actions: DirectiveActionItem[] = actionBlocks.map((block) => {
            const actionType = (extractTag(block, 'action_type') || '').trim();
            const details: DirectiveActionDetails = {};
            const rawTag = (text: string | null | undefined, tag: string): string | null =>
                new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i').exec(text || '')?.[1] ?? null;
            const detBlock = rawTag(block, 'details');
            const lineEditsBlock = rawTag(detBlock, 'line_edits') ?? rawTag(block, 'line_edits') ?? '';

            const getField = (tag: string, literal = false): string => {
                const withoutList = (text: string | null | undefined): string =>
                    (text || '').replace(/<line_edits>[\s\S]*?<\/line_edits>/gi, '');
                const val =
                    rawTag(withoutList(detBlock), tag) ?? rawTag(withoutList(block), tag) ?? '';
                return decodePlanText(literal ? val : val.trim());
            };

            const setIfPresent = (field: string, aliasTag: string | null = null): void => {
                const primaryVal = getField(field);
                const aliasVal = aliasTag ? getField(aliasTag) : '';
                const hasPrimary = rawTag(detBlock, field) !== null || primaryVal !== '';
                const hasAlias = Boolean(
                    aliasTag && (rawTag(detBlock, aliasTag) !== null || aliasVal !== '')
                );
                if (hasPrimary) details[field] = primaryVal;
                else if (hasAlias) details[field] = aliasVal;
            };

            setIfPresent('title');
            setIfPresent('objective', 'goal');
            // The step's own summary is also called description: only one inside details is story text.
            const storyDescription = rawTag(detBlock, 'description');
            if (storyDescription !== null) details.description = decodePlanText(storyDescription.trim());
            const modeVal = getField('dominant_narrative_mode') || getField('mode_override');
            if (
                modeVal !== '' ||
                rawTag(detBlock, 'dominant_narrative_mode') !== null ||
                rawTag(detBlock, 'mode_override') !== null
            ) {
                details.dominant_narrative_mode = modeVal;
                details.mode_override = modeVal;
            }
            setIfPresent('scene_type');
            setIfPresent('characters_present', 'cast_names');
            setIfPresent('act_mandate', 'mandate');
            setIfPresent('core_tension');
            setIfPresent('thematic_reversal');
            setIfPresent('world_building_developments');
            setIfPresent('sequence_function', 'function');
            setIfPresent('dramatic_question');
            setIfPresent('starting_state', 'entry_anchor');
            setIfPresent('sequence_objective');
            setIfPresent('four_corner_movement');
            setIfPresent('threads_advanced');
            setIfPresent('characters_in_focus');
            setIfPresent('sequence_climax');
            setIfPresent('ending_hook');
            setIfPresent('next_sequence_boundary_guard', 'boundary_guard');

            // Scene Blueprint & Sandbox fields
            [
                'pov_character',
                'setting',
                'scene_events',
                'atmospheric_overview',
                'modality_hand',
                'surface_activity',
                'main_character_heart',
                'other_character_heart',
                'the_hinge_moment',
                'value_shift',
                'exit_hook',
                'transition_jump',
                'entrance_conditions',
                'exit_conditions',
                'epistemic_friction_level',
                'plot_commitments'
            ].forEach((field) => setIfPresent(field));

            // Persisted Future Mandate fields
            ['target_scope', 'mandate_label', 'mandate_text'].forEach((field) =>
                setIfPresent(field)
            );

            // Prose edit fields
            details.instructions = getField('instructions');
            details.find_text = getField('find_text', true) || getField('find', true);
            details.replace_text = getField('replace_text', true) || getField('replace', true);
            details.line_edits = Array.from(
                lineEditsBlock.matchAll(/<edit>([\s\S]*?)<\/edit>/gi),
                (match) => ({
                    find: decodePlanText(rawTag(match[1], 'find') ?? ''),
                    replace: decodePlanText(rawTag(match[1], 'replace') ?? '')
                })
            );

            // Story, Arc, Thread, Secret & Style fields
            [
                'concept',
                'heart_of_the_dilemma',
                'status_quo',
                'inciting_incident',
                'themes',
                'core_thematic_argument',
                'starting_value_state',
                'ending_value_state',
                'major_surprises_and_twists',
                'author_note',
                'genre',
                'mood',
                'writing_guide',
                'synthesized_authorial_persona',
                'genre_pacing_and_dialogue_rules',
                'strict_anti_patterns',
                'thread_id',
                'char_id',
                'lie_believed',
                'truth_needed',
                'arc_catalyst',
                'web_pressure',
                'secret_id',
                'truth',
                'public_cover_story',
                'known_by',
                'concealed_from',
                'reveal_target_act',
                'reveal_target_sequence'
            ].forEach((field) => setIfPresent(field));

            // Character fields (including Truby Four-Corner fields)
            [
                'name',
                'role',
                'corner_role',
                'core_flaw',
                'core_desire',
                'vocal_cadence',
                'deep_profile',
                'aliases',
                'why_it_makes_sense',
                'what_it_costs_them',
                'way_of_living',
                'why_it_is_appealing',
                'shared_outlook',
                'the_hidden_trap',
                'how_they_ended_up',
                'human_sympathy',
                'the_wake_up_call'
            ].forEach((field) => setIfPresent(field));

            // Relationship, Lore, Continuity & Epistemic fields
            [
                'relationship_key',
                'from_name',
                'to_name',
                'current',
                'hidden_tension',
                'trust_level',
                'topic',
                'detail',
                'category',
                'entity_name',
                'to_idx',
                'parent_act',
                'id',
                'claim_text',
                'subject_id',
                'predicate',
                'object_id',
                'objective_truth',
                'world_valid_from',
                'world_valid_to',
                'proposition_id',
                'holder_id',
                'target_scene',
                'scene_coord',
                'stance',
                'confidence',
                'source_type',
                'told_by'
            ].forEach((field) => setIfPresent(field));

            if (actionType === 'ADD_CONTINUITY_FACT') {
                const factDetails = (detBlock || '').replace(
                    /<line_edits>[\s\S]*?<\/line_edits>/gi,
                    ''
                );
                details.key = decodePlanText((rawTag(factDetails, 'key') || '').trim());
                details.value = decodePlanText((rawTag(factDetails, 'value') || '').trim());
            }
            if (actionType === 'MOVE_SCENE') {
                const toSequence = getField('to_sequence_idx');
                if (toSequence !== '') details.to_sequence_idx = toSequence;
                ['to_sequence_idx', 'target_sequence_idx', 'target_seq_idx'].forEach((field) => {
                    const value = rawTag(detBlock, field);
                    if (value !== null) details[field] = value.trim();
                });
            }

            const insertAt = getField('insert_at_idx');
            if (insertAt !== '') {
                details.insert_at_idx = parseInt(insertAt, 10);
            }

            // A scene has no description of its own: what the planner calls so is what happens in it.
            if (/^(MODIFY|ADD)_SCENE$/.test(actionType) && details.description !== undefined) {
                if (!details.scene_events) details.scene_events = details.description;
                delete details.description;
            }

            const targetActStr = extractTag(block, 'target_act_idx');
            const targetSeqStr =
                extractTag(block, 'target_sequence_idx') || extractTag(block, 'target_seq_idx');
            const targetSceneStr = extractTag(block, 'target_scene_idx');
            const targetCharStr = readPlanTag(block, 'target_character_id');

            const seqIdx =
                targetSeqStr !== null && targetSeqStr !== '' ? parseInt(targetSeqStr, 10) : 0;

            return {
                action_type: actionType,
                allow_protected: false,
                allow_large_change:
                    (extractTag(block, 'allow_large_change') || '').trim().toLowerCase() === 'true',
                target_act_idx:
                    targetActStr !== null && targetActStr !== '' ? parseInt(targetActStr, 10) : 0,
                target_sequence_idx: seqIdx,
                target_seq_idx: seqIdx,
                target_scene_idx:
                    targetSceneStr !== null && targetSceneStr !== ''
                        ? parseInt(targetSceneStr, 10)
                        : null,
                target_character_id: targetCharStr !== null ? targetCharStr : null,
                description: readPlanTag(
                    block.replace(/<details>[\s\S]*?<\/details>/gi, ''),
                    'description'
                ),
                details
            };
        });
        return { evaluation, actions, scope_kind, consistency_notes };
    }

    return {
        evaluation: readPlanTag(planHeader, 'evaluation'),
        actions: [],
        scope_kind,
        consistency_notes
    };
}

/** Counts prose words stored across sequence scenes and `story.prose`. */
export function countStoryWords(
    story:
        | {
              sequences?: Array<{
                  sequence_number?: number | string;
                  number?: number | string;
                  scenes?: Array<{ scene_number?: number | string; number?: number | string; prose?: unknown }>;
              }>;
              prose?: Record<string, unknown>;
          }
        | null
        | undefined
): number {
    if (!story || !story.sequences) return 0;
    let total = 0;
    story.sequences.forEach((seq) => {
        (seq.scenes || []).forEach((sc) => {
            const prose =
                sc.prose ||
                (story.prose &&
                    story.prose[`${seq.sequence_number || seq.number}-${sc.scene_number || sc.number}`]);
            if (typeof prose === 'string' && prose.trim()) {
                total += prose.trim().split(/\s+/).length;
            }
        });
    });
    return total;
}
