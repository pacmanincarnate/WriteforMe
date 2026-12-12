/**
 * @module pipeline/escalationRevisionPrompts
 * Builds the generator user prompt for each escalation attempt and runs the
 * generator call + initial parse step.
 */

import { RETRY_LIMITS } from '@/config';
import { AUDIO_DRAMA_SYNTAX_CONTRACT_CARD } from '@/prompts';
import { parseWritingOutput } from '@/domain/validation';
import { extractReasoningAndContent, extractTag } from '@/utils';
import { asRecord, asString, extractErrorMessage, type PipelineRuntimeContext, type PipelineStory } from './context';
import type { EscalationHistoryEntry } from './escalationTypes';

export function buildAttemptUserPrompt(args: {
    tierName: string;
    attempt: number;
    baseUserPrompt: string;
    lastGenOutput: string;
    deviationReasons: string[];
    lastCritique: string;
    escalationHistory: EscalationHistoryEntry[];
    context: Record<string, unknown> | null;
    currentStory: PipelineStory;
    parentFeedback: string[] | undefined;
}): string {
    const {
        tierName,
        attempt,
        baseUserPrompt,
        lastGenOutput,
        deviationReasons,
        lastCritique,
        escalationHistory,
        context,
        currentStory,
        parentFeedback
    } = args;
    let userPrompt = baseUserPrompt;

    if (tierName === 'Writing Agent') {
        const isAudioDramaRevision =
            asString(context?.writing_mode) === 'audio_drama' ||
            asString(currentStory.writing_mode) === 'audio_drama';
        if (attempt > 1 && lastGenOutput) {
            userPrompt = userPrompt.replace(/\n?<prior_draft_context>[\s\S]*?<\/prior_draft_context>\s*/gi, '\n');
            const cleanedLastOutput = extractReasoningAndContent(lastGenOutput).text;
            const previousDraft =
                extractTag(cleanedLastOutput, 'prose_text') ||
                extractTag(cleanedLastOutput, 'polished_prose') ||
                parseWritingOutput(cleanedLastOutput).prose ||
                cleanedLastOutput ||
                asString(context?.existingProseText);

            if (attempt === 2) {
                userPrompt += `\n\n=== DRAFT FOR REVISION (ATTEMPT 2/3 - EDITORIAL PASS) ===
The following is a previous draft of this scene's ${isAudioDramaRevision ? 'audio drama script' : 'prose'}. It has been evaluated by the Editorial Reviewer and requires targeted editorial revision to resolve the cited defects while preserving strong existing dialogue, sensory details, pacing, and emotional resonance.

<draft_to_revise>
${previousDraft}
</draft_to_revise>

<critical_issues_to_fix>
${deviationReasons.map((r) => `- ${r}`).join('\n')}
</critical_issues_to_fix>${lastCritique ? `\n\n<reviewer_critique>\n${lastCritique}\n</reviewer_critique>` : ''}

REVISION INSTRUCTIONS:
1. Retain working spoken dialogue, ${isAudioDramaRevision ? 'Narrator staging' : 'physical blocking'}, and sensory descriptions from <draft_to_revise> that advance the scene.
2. Directly overhaul every section flagged in <critical_issues_to_fix> and <reviewer_critique>.
3. Deliver the complete, revised ${isAudioDramaRevision ? 'audio drama script' : 'scene'} inside <prose_text> and </prose_text> tags.${isAudioDramaRevision ? `\n\n${AUDIO_DRAMA_SYNTAX_CONTRACT_CARD}` : ''}`;
            } else if (attempt === 3) {
                const priorAttemptsSummary = escalationHistory
                    .map(
                        (h) =>
                            `Pass ${h.attempt} Failure Reasons:\n${(h.reasons || []).map((r) => `  - ${r}`).join('\n')}${h.critique ? `\nEditorial Critique:\n${h.critique}` : ''}`
                    )
                    .join('\n\n');

                userPrompt += `\n\n=== DRAFT FOR REVISION (ATTEMPT 3/3 - FINAL ESCALATION PASS) ===
ALERT: This is your FINAL automated revision attempt for this scene. Resolve the persistent critical issues below decisively while preserving the strongest writing, dramatic momentum, and emotional clarity from the current draft.

<draft_to_revise>
${previousDraft}
</draft_to_revise>

${priorAttemptsSummary ? `<prior_attempt_history>\n${priorAttemptsSummary}\n</prior_attempt_history>\n\n` : ''}<persistent_critical_issues>
${deviationReasons.map((r) => `- ${r}`).join('\n')}
</persistent_critical_issues>${lastCritique ? `\n\n<reviewer_critique>\n${lastCritique}\n</reviewer_critique>` : ''}

FINAL ESCALATION PROTOCOL:
1. Resolve every item listed in <persistent_critical_issues> and <reviewer_critique> cleanly.
2. Prioritize blueprint choreography, physical continuity, and exact formatting compliance.
3. Consult <prior_attempt_history> so every defect from Attempt 1 and Attempt 2 stays resolved.
4. Output the complete, definitive ${isAudioDramaRevision ? 'audio drama script' : 'scene'} inside <prose_text> and </prose_text> tags.${isAudioDramaRevision ? `\n\n${AUDIO_DRAMA_SYNTAX_CONTRACT_CARD}` : ''}`;
            }
        }
    } else if (attempt > 1 && lastGenOutput) {
        const cleanedLastOutput = extractReasoningAndContent(lastGenOutput).text;
        const passLabel =
            attempt === 2
                ? 'ATTEMPT 2/3 - EDITORIAL STRUCTURAL REVISION'
                : 'ATTEMPT 3/3 - FINAL ESCALATION PASS';

        const isActTier = tierName === 'Act Agent' || tierName === 'Act Planner';
        const isSeqTier = tierName === 'Sequence Agent';
        const isSceneTier = tierName === 'Scene Agent';
        const isArcTier = tierName === 'Story Arc Agent';
        const tierSpecificRule2 = isActTier
            ? `3. For Act Structure: Ensure every act of <story_form> is present with all 5 required mandate headings, <opposition_and_counterpressure>, <world_building_developments>, 2-3 <knots>, <setups_and_payoffs>, per-act <relationship_shifts>, and <act_end_handoff> (<point_of_no_return> + <thread_positions> for every active thread ID). Never disclose an unrevealed <secret_vault> truth before its target reveal act.`
            : isSeqTier
              ? `3. For Sequence Structure: Ensure every requested sequence is present in order inside its parent act from <story_form> with <dramatic_question>, <sequence_objective>, <starting_state>, <canonical_locations>, a crisp narrative <description>, <thread_storylines>, <opposition_move>, <setups_and_payoffs>, <relationship_shifts>, <characters_in_focus>, <four_corner_movement>, <sequence_climax>, <ending_hook>, and <next_sequence_boundary_guard>. Distribute parent act knots, setups/payoffs, relationship shifts, and end-of-act Points of No Return cleanly, and honor <secret_briefing> without leaking unrevealed truths.`
              : isSceneTier
                ? `3. For Scene Blueprints: Meet the minimum scene count in <scene_count_target> inside <response><scenes>...</scenes></response>, with each <scene> carrying <scene_id>, <title>, <scene_type>, <scene_style>, <pov_character>, <characters_present>, <setting>, <opening_bridge>, <opening_state>, <staging_and_atmosphere>, <goal>, <immediate_friction>, <physical_activity>, <scene_events>, <pov_inner_tension>, <counterpart_pressure>, <turning_point>, <stakes_shift>, <scene_dynamics>, <active_threads>, <story_commitments>, <secret_tension>, and <exit_hook>. Honor <secret_briefing> without leaking unrevealed truths, and maintain seamless entry/exit handoffs.`
                : isArcTier
                  ? `3. For Story Arc: Ensure <core_thematic_argument>, <starting_value_state>, <ending_value_state>, <inciting_incident>, <major_surprises_and_twists>, at least 3 threads in <narrative_threads> (T1, T2, T3), and distinct <arc> blocks for EVERY character in the cast roster (each with lie_believed, truth_needed, arc_catalyst, arc_description) are fully specified.`
                  : `3. Ensure all required structural tags and headings for ${tierName} are fully populated.`;

        if (attempt === 2) {
            userPrompt += `\n\n=== STRUCTURAL DRAFT FOR REVISION (${passLabel}) ===
The previous generated structure for ${tierName} was evaluated by the Editorial Reviewer / Structural Gate and requires an editorial revision to meet narrative and schema standards.

CRITICAL DIRECTIVE: Do NOT discard your previous work or start over blindly from scratch. The draft below contains approved macro concepts, world-building, and character arcs. Your task is to REVISE and ENHANCE this draft into a cohesive, structurally compliant output. Preserve what works, directly fix all cited defects, and satisfy all required headings, fields, and XML tags.

<draft_to_revise>
${cleanedLastOutput}
</draft_to_revise>

<critical_issues_to_fix>
${deviationReasons.map((r) => `- ${r}`).join('\n')}
</critical_issues_to_fix>${lastCritique ? `\n\n<reviewer_critique>\n${lastCritique}\n</reviewer_critique>` : ''}

REVISION INSTRUCTIONS:
1. Retain all sound narrative developments, act/sequence foundations, and character moments from <draft_to_revise>.
2. Overhaul the specific sections cited in <critical_issues_to_fix> and <reviewer_critique>.
${tierSpecificRule2}
4. Output the complete, revised structure strictly inside the required XML tags without markdown fences around the root XML.`;
        } else if (attempt === 3) {
            const priorAttemptsSummary = escalationHistory
                .map(
                    (h) =>
                        `Pass ${h.attempt} Failure Reasons:\n${(h.reasons || []).map((r) => `  - ${r}`).join('\n')}${h.critique ? `\nReviewer Critique:\n${h.critique}` : ''}`
                )
                .join('\n\n');
            const finalTierRule = isActTier
                ? `2. Ensure every act of <story_form> includes all 5 mandate headings, <knots>, <setups_and_payoffs>, per-act <relationship_shifts>, and <act_end_handoff> thread positions, without leaking unrevealed <secret_vault> truths early.`
                : isSeqTier
                  ? `2. Ensure every requested sequence includes all required tags, <canonical_locations>, <thread_storylines>, <opposition_move>, <setups_and_payoffs>, <relationship_shifts>, aligned <starting_state>/<ending_hook>, and zero pre-reveal secret leaks.`
                  : isSceneTier
                    ? `2. Ensure the sequence meets the minimum scene count in <scene_count_target>, each <scene> includes all required plain-craft tags (<scene_style>, <staging_and_atmosphere>, <scene_events>, <turning_point>, <stakes_shift>, <exit_hook>), continuity handoffs align, and zero pre-reveal secret truths leak.`
                    : isArcTier
                      ? `2. Ensure core thematic argument, inciting incident, 3 narrative threads, and full-cast character arcs are completely specified.`
                      : `2. Ensure all required structural tags and headings for ${tierName} are completely specified.`;

            userPrompt += `\n\n=== STRUCTURAL DRAFT FOR REVISION (ATTEMPT 3/3 - FINAL ESCALATION PASS) ===
ALERT: This is your FINAL automated revision attempt for ${tierName}. The review gate is operating under relaxed standards for this pass to permit narrative flexibility while eliminating critical structural and schema defects.

CRITICAL DIRECTIVE: Prior attempts have failed review. You MUST resolve the persistent issues below without oscillating back to earlier defects. Preserve the best elements from the current draft while decisively fixing recurring issues.

<draft_to_revise>
${cleanedLastOutput}
</draft_to_revise>

${priorAttemptsSummary ? `<prior_attempt_history>\n${priorAttemptsSummary}\n</prior_attempt_history>\n\n` : ''}<persistent_critical_issues>
${deviationReasons.map((r) => `- ${r}`).join('\n')}
</persistent_critical_issues>${lastCritique ? `\n\n<reviewer_critique>\n${lastCritique}\n</reviewer_critique>` : ''}

FINAL ESCALATION PROTOCOL:
1. Fix all items listed in <persistent_critical_issues> and <reviewer_critique> with zero ambiguity.
${finalTierRule}
3. Review <prior_attempt_history> to avoid repeating errors from Attempt 1 or Attempt 2.
4. Output the complete, definitive structure strictly inside the required XML tags without markdown fences.`;
        }
    } else if (deviationReasons.length > 0) {
        userPrompt += `\n\n=== REVISION REQUESTED FROM PREVIOUS ATTEMPT ===\nPlease address the following validation failures:\n${deviationReasons.map((r) => `- ${r}`).join('\n')}\n`;
    }

    if (parentFeedback && parentFeedback.length > 0) {
        userPrompt += `\n\n=== REVISIONS REQUIRED FROM DOWNSTREAM FAILURE ===\nYour previous output caused downstream generation to fail. Please adjust your generation to resolve the following issues:\n${parentFeedback.map((r) => `- ${r}`).join('\n')}\n`;
    }

    return userPrompt;
}

export async function generateAndParseAttempt<TParsed>(args: {
    ctx: PipelineRuntimeContext;
    tierName: string;
    attempt: number;
    chunkPrefix: string;
    rsiSuffix: string;
    isRsiRedo: boolean;
    initialGenOutput: string;
    userPrompt: string;
    systemPrompt: string;
    currentModelSize: string;
    effectiveParser: (raw: string) => TParsed;
    context: Record<string, unknown> | null;
    currentStory: PipelineStory;
    escalationHistory: EscalationHistoryEntry[];
}): Promise<
    | { ok: true; genOutput: string; parsedData: TParsed; lastGenOutput: string; lastParsedData: TParsed }
    | { ok: false; lastGenOutput: string; deviationReasons: string[] }
> {
    const {
        ctx,
        tierName,
        attempt,
        chunkPrefix,
        rsiSuffix,
        isRsiRedo,
        initialGenOutput,
        userPrompt,
        systemPrompt,
        currentModelSize,
        effectiveParser,
        context,
        currentStory,
        escalationHistory
    } = args;
    let genOutput: string;
    if (attempt === 1 && !isRsiRedo && initialGenOutput && String(initialGenOutput).trim().length > 100) {
        console.log(
            `[Pipeline - ${tierName}${chunkPrefix}] Routing initial agentic draft (${String(initialGenOutput).length} chars) through structural validation & review.`
        );
        genOutput = String(initialGenOutput);
    } else {
        const generatorLogName = `${tierName} (Attempt ${attempt}/3)${chunkPrefix}${rsiSuffix}`;
        genOutput = await ctx.callAI(
            userPrompt,
            systemPrompt,
            false,
            generatorLogName,
            currentModelSize
        );
    }
    let outLastGenOutput = genOutput;
    console.log('Generator output size:', genOutput.length, 'chars');

    let parsedData: TParsed;
    try {
        parsedData = effectiveParser(genOutput);
        if (!parsedData) throw new Error('Parser returned null output.');
        const parsedRec = asRecord(parsedData);
        if (
            tierName === 'Writing Agent' &&
            parsedRec.prose &&
            (asString(context?.writing_mode) === 'audio_drama' ||
                asString(currentStory.writing_mode) === 'audio_drama')
        ) {
            genOutput = `<prose_text>\n${asString(parsedRec.prose)}\n</prose_text>`;
            outLastGenOutput = genOutput;
        }
        return {
            ok: true,
            genOutput,
            parsedData,
            lastGenOutput: outLastGenOutput,
            lastParsedData: parsedData
        };
    } catch (parseError) {
        const msg = extractErrorMessage(parseError);
        console.error(`XML/Data Parser failed on ${tierName}:`, parseError);
        const nextAction =
            attempt < 3
                ? `Retrying generation (Attempt ${attempt + 1}/3) with XML schema feedback`
                : 'Maximum attempts reached. Escalating to intervention/fallback';
        ctx.logPipelineError(
            `${tierName} Parser Failure (Attempt ${attempt}/3)${chunkPrefix}`,
            `XML/Data parsing error: ${msg}`,
            `Parser failed to extract required tags from generator response.\nError: ${msg}\nRaw Output Snippet:\n${genOutput ? `${genOutput.slice(0, 500)}...` : '(No output)'}`,
            {
                attempt,
                maxAttempts: RETRY_LIMITS.escalationMaxAttempts,
                tierName,
                actionTaken: nextAction,
                rawOutputSnippet: genOutput ? genOutput.slice(0, 500) : null
            }
        );
        escalationHistory.push({
            attempt,
            reasons: [`Failed to generate valid XML tags structure. Error: ${msg}.`],
            critique: 'Parser failed to extract required tags from generator response.'
        });
        return {
            ok: false,
            lastGenOutput: outLastGenOutput,
            deviationReasons: [
                `Failed to generate valid XML tags structure. Error: ${msg}. Make sure all required tags are correctly opened and closed.`
            ]
        };
    }
}
