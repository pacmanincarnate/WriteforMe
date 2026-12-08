/**
 * @module pipeline/directivePlanner
 * Directive Agent planning orchestrator (Tier 6.1): runs Directive Scoper +
 * Directive Planner to compile or refine an action plan.
 */

import { STRUCTURAL_MODALITIES } from '@/config';
import {
    clearDirectivePlanResults,
    parseDirectivePlan,
    serializeDirectivePlan,
    type DirectiveActionItem,
    type DirectivePlan
} from '@/domain/story';
import { PROMPTS } from '@/prompts';
import { decodeXmlEntities, escapeXml, extractTag, extractTagList } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext
} from './context';
import { buildDirectiveStructureOverview } from './directiveStructureOverview';
/** Runs Directive Scoper + Directive Planner (Tier 6.1) to compile or refine an action plan. */
export async function runDirectivePlanner(
    ctx: PipelineRuntimeContext,
    refinementRequest = ''
): Promise<void> {
    if (ctx.getIsPlanningDirective?.() || ctx.getIsExecutingDirective?.()) return;

    const currentPlan = ctx.getDirectivePlan?.() || null;
    const isRefinement =
        typeof refinementRequest === 'string' &&
        Boolean(refinementRequest.trim()) &&
        Boolean(currentPlan);
    const previousPlan =
        isRefinement && currentPlan ? clearDirectivePlanResults(currentPlan) : null;
    const refinementContext = isRefinement
        ? `\n<previous_plan>\n${serializeDirectivePlan(previousPlan)}\n</previous_plan>\n<refinement_request>\n${escapeXml(refinementRequest)}\n</refinement_request>`
        : '';

    const directiveInput = ctx.getDirectiveInput?.() || '';
    if (!directiveInput.trim()) {
        ctx.showToast('Please enter a directive instruction.', 'warning');
        return;
    }

    ctx.setIsPlanningDirective?.(true);
    ctx.setDirectivePlanPhase?.('scoping');
    if (!isRefinement) {
        ctx.setDirectivePlan?.(null);
        ctx.setDirectivePlanHistory?.([]);
        ctx.setDirectiveRefinement?.('');
        ctx.setDirectiveUndoSnapshot?.(null);
        ctx.setDirectiveExecutionLogs?.([]);
        ctx.setDirectiveProgress?.(0);
    }

    try {
        const story = ctx.getStory();
        const protectWrittenProse = ctx.getProtectWrittenProse?.() ?? true;
        const cascadeSceneChanges = ctx.getCascadeSceneChanges?.() ?? true;
        const allNarrativeModes = ctx.getAllNarrativeModes?.() || {};

        let latestWrittenSequence = -1;
        let latestWrittenScene = -1;
        const seqs = asArray<Record<string, unknown>>(story.sequences);
        const scenesMap = asRecord(story.scenes);
        const proseMap = asRecord(story.prose);

        if (protectWrittenProse) {
            seqs.forEach((_seq, seqIdx) => {
                asArray<Record<string, unknown>>(scenesMap[`${seqIdx}`]).forEach(
                    (_scene, sceneIdx) => {
                        const sId = `${seqIdx}-${sceneIdx}`;
                        const proseEntry = asOptionalRecord(proseMap[sId]);
                        if (proseEntry && proseEntry.final) {
                            if (seqIdx > latestWrittenSequence) {
                                latestWrittenSequence = seqIdx;
                                latestWrittenScene = sceneIdx;
                            } else if (
                                seqIdx === latestWrittenSequence &&
                                sceneIdx > latestWrittenScene
                            ) {
                                latestWrittenScene = sceneIdx;
                            }
                        }
                    }
                );
            });
        }

        let protectionNote = '';
        if (protectWrittenProse && latestWrittenSequence > -1) {
            protectionNote = `\n<protect_written_prose>\nThe story has been written up to Sequence ${latestWrittenSequence + 1}, Scene ${latestWrittenScene + 1}.\nThe user has enabled 'Protect Written Prose'. SURGICAL_PATCH_PROSE and LINE_EDIT_PROSE may edit written scenes. Structural changes (including REWRITE_PROSE) at or before this written boundary are forbidden unless the directive clearly requires them. Emit any such required actions and explain in <evaluation> that the user must override protection for those actions.\n</protect_written_prose>\n`;
        }

        const structureOverview = buildDirectiveStructureOverview(
            story,
            seqs,
            scenesMap,
            proseMap,
            cascadeSceneChanges
        );

        let targetSceneDetails = '';
        let scopeKind = previousPlan?.scope_kind || 'local';
        let consistencyNotes = previousPlan?.consistency_notes || '';
        try {
            const scopePrompt = `<user_directive>
${directiveInput}
</user_directive>

<current_story_structure>
${JSON.stringify(structureOverview, null, 2)}
</current_story_structure>${refinementContext}`;
            const scopeResponse = await ctx.callAI(
                scopePrompt,
                PROMPTS.directiveScoper,
                false,
                'Directive Scoper',
                'dev'
            );
            if (
                !extractTag(scopeResponse, 'response') &&
                !/<target_scenes>/i.test(scopeResponse || '')
            ) {
                throw new Error('Scoper response missing expected XML.');
            }
            scopeKind =
                extractTag(scopeResponse, 'scope_kind').toLowerCase() === 'arc' ? 'arc' : 'local';
            consistencyNotes =
                scopeKind === 'arc'
                    ? decodeXmlEntities(extractTag(scopeResponse, 'consistency_notes') || '')
                    : '';
            const seenTargets = new Set<string>();
            const targetScenes = extractTagList(
                extractTag(scopeResponse, 'target_scenes'),
                'scene'
            )
                .map((block) => {
                    const sequenceText = extractTag(block, 'sequence_idx');
                    const sceneText = extractTag(block, 'scene_idx');
                    if (!/^\d+$/.test(sequenceText) || !/^\d+$/.test(sceneText)) return null;
                    const sequenceIdx = Number(sequenceText);
                    const sceneIdx = Number(sceneText);
                    if (
                        !Number.isSafeInteger(sequenceIdx) ||
                        !Number.isSafeInteger(sceneIdx) ||
                        !seqs[sequenceIdx] ||
                        !asArray(scenesMap[`${sequenceIdx}`])[sceneIdx]
                    ) {
                        return null;
                    }
                    return {
                        sequence_idx: sequenceIdx,
                        scene_idx: sceneIdx,
                        reason: extractTag(block, 'reason')
                    };
                })
                .filter(
                    (
                        target
                    ): target is { sequence_idx: number; scene_idx: number; reason: string } => {
                        if (!target) return false;
                        const key = `${target.sequence_idx}-${target.scene_idx}`;
                        if (seenTargets.has(key)) return false;
                        seenTargets.add(key);
                        return true;
                    }
                )
                .slice(0, scopeKind === 'arc' ? 12 : 6);

            const needsProse = extractTag(scopeResponse, 'needs_prose').toLowerCase() === 'true';
            if (targetScenes.length > 0) {
                const details = targetScenes.map((target) => {
                    const sId = `${target.sequence_idx}-${target.scene_idx}`;
                    const proseFinal = asString(asOptionalRecord(proseMap[sId])?.final);
                    return {
                        ...target,
                        scene: asArray(scenesMap[`${target.sequence_idx}`])[target.scene_idx],
                        ...(needsProse && proseFinal ? { prose: { final: proseFinal } } : {})
                    };
                });
                targetSceneDetails = `\n\n<target_scene_details>\n${JSON.stringify(details, null, 2)}\n</target_scene_details>`;
            }
        } catch (scopeError) {
            console.warn(
                'Directive scoping failed; planning with the structure overview only:',
                scopeError
            );
        }

        const availableModesXml = `<available_narrative_modes>\n${Object.values(allNarrativeModes)
            .map((m) => {
                const rec = m as unknown as Record<string, unknown>;
                const displayName = asString(rec.name) || asString(rec.title) || asString(rec.id);
                const categoryAttr = rec.category
                    ? ` category="${escapeXml(asString(rec.category))}"`
                    : '';
                const desc = [
                    asString(rec.context),
                    rec.boundaryNote ? `Boundary Note: ${asString(rec.boundaryNote)}` : ''
                ]
                    .filter(Boolean)
                    .join(' ');
                return `  <mode id="${escapeXml(asString(rec.id))}" name="${escapeXml(displayName)}"${categoryAttr}>${escapeXml(desc)}</mode>`;
            })
            .join('\n')}\n</available_narrative_modes>`;
        const availableModalitiesXml = `<available_modalities>\n${Object.values(
            STRUCTURAL_MODALITIES || {}
        )
            .map((m) => `- ${m.name} (${m.category}): ${m.summary}`)
            .join('\n')}\n</available_modalities>`;

        ctx.setDirectivePlanPhase?.('planning');
        const prompt = `${protectionNote}
<user_directive>
${directiveInput}
</user_directive>

<current_story_structure>
${JSON.stringify(structureOverview, null, 2)}
</current_story_structure>

${availableModesXml}

${availableModalitiesXml}${targetSceneDetails}${refinementContext}
<scope_kind>${scopeKind}</scope_kind>
${scopeKind === 'arc' ? `<consistency_notes>\n${escapeXml(consistencyNotes)}\n</consistency_notes>` : ''}

<output_format_description>
FORMATTING DIRECTIVE: Return your response strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

Output Schema:
<response>
  <evaluation>A detailed developmental explanation of the surgical strategy across developed and/or undeveloped regions to address the user_directive.</evaluation>
  <scope_kind>${scopeKind}</scope_kind>
  <consistency_notes>For arc scope, return refined invariants across the scenes.</consistency_notes>
  <actions>
    <action>
      <action_type>MODIFY_SCENE</action_type>
      <target_act_idx>0</target_act_idx>
      <target_sequence_idx>0</target_sequence_idx>
      <target_scene_idx>0</target_scene_idx>
      <target_character_id>Optional (only used for character actions)</target_character_id>
      <description>Brief summary of what this action does.</description>
      <details>
        <!-- Use the appropriate XML tags inside <details> for the chosen action_type: -->
        <!-- PERSIST_FUTURE_MANDATE (for undeveloped/future regions): <target_scope>auto</target_scope> (auto|sequence|act|story_author_note) <mandate_label>Optional short label</mandate_label><mandate_text>Clear persisted mandate appended to the closest generated container (sequence.description, act.act_mandate, or story.author_note).</mandate_text> -->
        <!-- MODIFY_STORY_METADATA: <title/><concept/><heart_of_the_dilemma/><status_quo/><inciting_incident/><themes/><core_thematic_argument/><starting_value_state/><ending_value_state/><major_surprises_and_twists/><author_note/><genre/><mood/><writing_guide/><synthesized_authorial_persona/><genre_pacing_and_dialogue_rules/><strict_anti_patterns/> -->
        <!-- ADD_CHARACTER / MODIFY_CHARACTER: <name/><role/><corner_role/><core_flaw/><core_desire/><vocal_cadence/><deep_profile/><aliases/> (plus optional Truby fields: why_it_makes_sense, what_it_costs_them, way_of_living, why_it_is_appealing, shared_outlook, the_hidden_trap, how_they_ended_up, human_sympathy, the_wake_up_call) -->
        <!-- MODIFY_RELATIONSHIP: <relationship_key>A-&gt;B</relationship_key> or <from_name>A</from_name><to_name>B</to_name>; <current/><hidden_tension/><trust_level>1-10</trust_level> -->
        <!-- ADD_THREAD / MODIFY_THREAD / DELETE_THREAD: <thread_id>T4</thread_id><name/><description/> -->
        <!-- MODIFY_CHARACTER_ARC: <char_id>Character Name</char_id><corner_role/><lie_believed/><truth_needed/><arc_catalyst/><description/><web_pressure/> -->
        <!-- ADD_SECRET / MODIFY_SECRET: <secret_id/><title/><category/><truth/><public_cover_story/><known_by/><concealed_from/><reveal_target_act/><reveal_target_sequence/> -->
        <!-- ADD_LORE / MODIFY_LORE: <topic/><detail/> | ADD_CONTINUITY_FACT: <key/><value/><category/><entity_name/> -->
        <!-- ADD_PROPOSITION: <id/><claim_text/><objective_truth/><subject_id/><predicate/><object_id/><world_valid_from/> | MODIFY_EPISTEMIC_BELIEF: <holder_id/><proposition_id/><stance/><confidence>0.0-1.0</confidence><target_scene>1.1</target_scene> -->
        <!-- MODIFY_ACT: <title/><act_mandate/><core_tension/><thematic_reversal/><world_building_developments/> -->
        <!-- MODIFY_SEQUENCE: <title/><sequence_function/><dramatic_question/><starting_state/><description/><sequence_objective/><four_corner_movement/><threads_advanced/><characters_in_focus/><sequence_climax/><ending_hook/><next_sequence_boundary_guard/> -->
        <!-- ADD_SEQUENCE: <title/><sequence_function/><dramatic_question/><starting_state/><description/><sequence_objective/><four_corner_movement/><next_sequence_boundary_guard/><insert_at_idx>2</insert_at_idx> | DELETE_SEQUENCE: no details needed -->
        <!-- MODIFY_SCENE / ADD_SCENE (for developed sequences; include full Scene Blueprint fields): <insert_at_idx/><title/><pov_character/><setting/><dominant_narrative_mode/><scene_type>PROACTIVE</scene_type><objective/><scene_events/><atmospheric_overview/><modality_hand/><surface_activity/><main_character_heart/><other_character_heart/><the_hinge_moment/><value_shift>Start -&gt; End</value_shift><exit_hook/><transition_jump/><entrance_conditions/><exit_conditions/><epistemic_friction_level/><activation_contexts/><characters_present>A, B</characters_present><plot_commitments/><description/> -->
        <!-- MOVE_SCENE: <to_idx>1</to_idx> within the target sequence only. | DELETE_SCENE: no details needed -->
        <!-- SURGICAL_PATCH_PROSE: <instructions>...</instructions> (or exact <find_text>/<replace_text> copied verbatim from target_scene_details) -->
        <!-- LINE_EDIT_PROSE: <find_text/><replace_text/> or <line_edits><edit><find/><replace/></edit></line_edits> copied verbatim from target_scene_details -->
        <!-- REWRITE_PROSE: <instructions>...</instructions><mode_override>Optional style ID</mode_override> -->
      </details>
    </action>
    <!-- Add more <action> blocks as needed -->
  </actions>
</response>
</output_format_description>

BEGIN DEVELOPING SURGICAL DIRECTIVES
`;

        const response = await ctx.callAI(
            prompt,
            PROMPTS.directivePlanner,
            false,
            'Directive Planner',
            'dev'
        );
        const parsed = parseDirectivePlan(response);
        parsed.scope_kind = scopeKind;
        if (scopeKind === 'arc' && !parsed.consistency_notes) {
            parsed.consistency_notes = consistencyNotes;
        }

        if (!parsed.evaluation && parsed.actions.length === 0) {
            throw new Error(
                'Failed to parse plan. Response did not contain expected XML format.'
            );
        }

        if (isRefinement && previousPlan) {
            ctx.setDirectivePlanHistory?.((prev) => [...prev, previousPlan].slice(-5));
            ctx.setDirectiveUndoSnapshot?.(null);
            ctx.setDirectiveExecutionLogs?.([]);
            ctx.setDirectiveProgress?.(0);
            ctx.setDirectiveRefinement?.('');
        }
        ctx.setDirectivePlan?.(parsed);
        ctx.setExpandedDirectiveActions?.(parsed.actions.length === 1 ? { 0: true } : {});
        ctx.showToast(
            isRefinement
                ? 'Directive plan refined successfully!'
                : 'Directive plan generated successfully!',
            'success'
        );
    } catch (err) {
        console.error('Directive planning failed:', err);
        const msg = `Planning failed: ${extractErrorMessage(err)}`;
        if (typeof ctx.notifyAlert === 'function') {
            ctx.notifyAlert(msg);
        } else {
            ctx.showToast(msg, 'error');
        }
    } finally {
        ctx.setDirectivePlanPhase?.(null);
        ctx.setIsPlanningDirective?.(false);
    }
}

export type { DirectiveActionItem, DirectivePlan };
