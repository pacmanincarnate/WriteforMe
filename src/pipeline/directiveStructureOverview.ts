/**
 * @module pipeline/directiveStructureOverview
 * Pure builder for the story-structure overview snapshot embedded in the
 * Directive Scoper/Planner prompts (acts, sequences, scenes, cast, secrets, lore).
 */

import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import { countWords } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineStory
} from './context';

export function buildDirectiveStructureOverview(
    story: PipelineStory,
    seqs: Record<string, unknown>[],
    scenesMap: Record<string, unknown>,
    proseMap: Record<string, unknown>,
    cascadeSceneChanges: boolean
) {
    const developedSeqIndices: number[] = [];
    const undevelopedSeqIndices: number[] = [];
    seqs.forEach((_, seqIdx) => {
        if (asArray(scenesMap[`${seqIdx}`]).length > 0) developedSeqIndices.push(seqIdx);
        else undevelopedSeqIndices.push(seqIdx);
    });

    const storyStyle = asRecord(story.style);
    return {
        title: story.title,
        concept: story.concept,
        heart_of_the_dilemma: asString(story.heart_of_the_dilemma),
        status_quo: story.status_quo,
        inciting_incident: story.inciting_incident,
        themes: story.themes,
        core_thematic_argument: asString(story.core_thematic_argument),
        starting_value_state: asString(story.starting_value_state),
        ending_value_state: asString(story.ending_value_state),
        major_surprises_and_twists: asString(story.major_surprises_and_twists),
        author_note: asString(story.author_note),
        style: {
            ...storyStyle,
            synthesized_authorial_persona:
                asString(story.synthesized_authorial_persona) ||
                asString(storyStyle.synthesized_authorial_persona),
            genre_pacing_and_dialogue_rules:
                asString(story.genre_pacing_and_dialogue_rules) ||
                asString(storyStyle.genre_pacing_and_dialogue_rules),
            strict_anti_patterns:
                asString(story.strict_anti_patterns) ||
                asString(storyStyle.strict_anti_patterns)
        },
        development_status: {
            acts_count: asArray(story.acts).length,
            sequences_count: seqs.length,
            developed_sequence_indices: developedSeqIndices,
            undeveloped_sequence_indices: undevelopedSeqIndices,
            written_scenes_count: Object.values(proseMap).filter(
                (p) => Boolean(asOptionalRecord(p)?.final)
            ).length
        },
        threads: asArray<Record<string, unknown>>(story.threads).map((t) => ({
            id: t.id,
            name: t.name,
            description: t.description
        })),
        character_arcs: asArray<Record<string, unknown>>(story.character_arcs).map((a) => ({
            char_id: a.char_id,
            corner_role: asString(a.corner_role),
            lie_believed: asString(a.lie_believed),
            truth_needed: asString(a.truth_needed),
            arc_catalyst: asString(a.arc_catalyst),
            description: asString(a.description),
            web_pressure: asString(a.web_pressure)
        })),
        secret_vault: asArray<Record<string, unknown>>(story.secret_vault).map((s) => {
            const coverObj = asOptionalRecord(s.cover_story);
            const revealAnchor = asOptionalRecord(s.reveal_anchor);
            return {
                id: s.id,
                title: s.title,
                category: s.category,
                truth: s.truth,
                public_cover_story:
                    typeof s.cover_story === 'string'
                        ? s.cover_story
                        : asString(coverObj?.public_belief) || asString(s.public_cover_story),
                known_by: s.known_by_characters || s.known_by || [],
                concealed_from: s.concealed_from_characters || s.concealed_from || [],
                reveal_target_act: revealAnchor?.act_number || s.reveal_target_act || 3,
                reveal_target_sequence:
                    revealAnchor?.sequence_number || s.reveal_target_sequence || 7
            };
        }),
        cast: asArray<Record<string, unknown>>(story.cast).map((c) => ({
            id: c.id,
            name: c.name,
            role: c.role,
            corner_role: asString(c.corner_role),
            core_flaw: c.core_flaw,
            core_desire: c.core_desire,
            vocal_cadence: c.vocal_cadence
        })),
        relationships: story.relationships || {},
        lore: (() => {
            const mem = story.memory as import('@/types').UnifiedStoryMemory | undefined;
            if (mem?.version === 1) {
                return mem.canon_entries
                    .filter((c) => c.status === 'active')
                    .map((c) => ({ topic: c.topic || c.category, detail: c.statement.slice(0, 200) }));
            }
            return asArray<Record<string, unknown>>(story.lore).map((l) => ({
                topic: l.topic,
                detail: asString(l.detail).slice(0, 200)
            }));
        })(),
        continuity_facts: (() => {
            const mem = story.memory as import('@/types').UnifiedStoryMemory | undefined;
            if (mem?.version === 1) {
                return [
                    ...mem.state_slots
                        .filter((s) => s.valid_until_coord === null && !s.hidden_from_context)
                        .map((s) => ({
                            id: s.id,
                            entity: mem.entities[s.entity_id]?.canonical_name || s.entity_id,
                            slot: s.slot_key,
                            value: s.value
                        })),
                    ...mem.pinned_flags
                        .filter((f) => f.resolved_at_coord === null)
                        .map((f) => ({
                            id: f.id,
                            entity: mem.entities[f.entity_id]?.canonical_name || f.entity_id,
                            statement: f.statement
                        }))
                ];
            }
            return story.continuity_ledger || [];
        })(),
        cascade_scene_changes: cascadeSceneChanges,
        acts: asArray<Record<string, unknown>>(story.acts).map((act, actIdx) => {
            const actNum = parseActNumber(
                typeof act.number === 'string' || typeof act.number === 'number'
                    ? act.number
                    : undefined,
                actIdx + 1
            );
            const hasSequences = seqs.some(
                (sq, sIdx) =>
                    parseActNumber(
                        typeof sq.parent_act === 'string' || typeof sq.parent_act === 'number'
                            ? sq.parent_act
                            : undefined,
                        actForSequence(sIdx + 1, formOf(story))
                    ) === actNum
            );
            return {
                index: actIdx,
                number: act.number,
                title: act.title,
                mandate: asString(act.act_mandate) || asString(act.description),
                core_tension: asString(act.core_tension),
                thematic_reversal: asString(act.thematic_reversal),
                world_building_developments: asString(act.world_building_developments),
                knots: act.knots || [],
                has_sequences: hasSequences
            };
        }),
        sequences: seqs.map((seq, seqIdx) => {
            const seqScenes = asArray(scenesMap[`${seqIdx}`]);
            return {
                index: seqIdx,
                number: seq.number,
                parent_act: seq.parent_act,
                title: seq.title,
                sequence_function: asString(seq.sequence_function),
                dramatic_question: asString(seq.dramatic_question),
                starting_state: asString(seq.starting_state),
                sequence_objective: asString(seq.sequence_objective),
                description: asString(seq.description),
                four_corner_movement: asString(seq.four_corner_movement),
                threads_advanced: seq.threads_advanced || [],
                characters_in_focus: seq.characters_in_focus || [],
                sequence_climax: asString(seq.sequence_climax),
                ending_hook: asString(seq.ending_hook),
                next_sequence_boundary_guard: asString(seq.next_sequence_boundary_guard),
                is_developed: seqScenes.length > 0,
                scenes_count: seqScenes.length
            };
        }),
        scenes: seqs.flatMap((_seq, seqIdx) =>
            asArray<Record<string, unknown>>(scenesMap[`${seqIdx}`]).map((scene, sceneIdx) => {
                const sId = `${seqIdx}-${sceneIdx}`;
                const proseEntry = asOptionalRecord(proseMap[sId]);
                const proseFinal = asString(proseEntry?.final);
                return {
                    sequence_idx: seqIdx,
                    scene_idx: sceneIdx,
                    number: scene.number || `${seqIdx + 1}.${sceneIdx + 1}`,
                    title: scene.title,
                    pov_character: asString(scene.pov_character),
                    setting: asString(scene.setting),
                    scene_type: asString(scene.scene_type) || 'PROACTIVE',
                    dominant_narrative_mode:
                        asString(scene.dominant_narrative_mode) || 'BASELINE_NEUTRAL',
                    objective: asString(scene.objective) || asString(scene.goal),
                    scene_events: asString(scene.scene_events).slice(0, 320),
                    surface_activity: asString(scene.surface_activity),
                    the_hinge_moment: asString(scene.the_hinge_moment),
                    value_shift: asString(scene.value_shift),
                    exit_hook: asString(scene.exit_hook),
                    characters_present: scene.characters_present || [],
                    has_written_prose: Boolean(proseFinal),
                    prose_word_count: proseFinal ? countWords(proseFinal) : 0
                };
            })
        )
    };
}
