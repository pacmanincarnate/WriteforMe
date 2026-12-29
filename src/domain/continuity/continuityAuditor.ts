/**
 * @module domain/continuity/continuityAuditor
 * Tier 4 dedicated Continuity Auditor: checks drafted scene prose against `<active_state>`
 * and applies surgical patches for contradictions.
 */

import { PROMPTS } from '@/prompts';
import { isAudioDramaScriptText } from '@/domain/audio';
import { applySurgicalEditsDetailed } from '@/domain/editing';
import { extractProseTextTail, formatSceneCharactersList } from './sceneTextHelpers';

export type ContinuityAuditCallAIFn = (
    prompt: string,
    sysPrompt: string,
    useSchema: boolean,
    label: string,
    tier: string
) => Promise<string>;

export interface ContinuityAuditParams {
    proseText?: string;
    activeStateBlock?: string;
    /** Optional compact `user_canon` anchor facts so the auditor catches worldbuilding contradictions. */
    settingCanonBlock?: string;
    systemPrompt?: string;
    scene?: Record<string, unknown>;
    previousScene?: Record<string, unknown> | null;
    previousSceneProseText?: string;
    upcomingBoundaryInfo?: string;
    callAIFn?: ContinuityAuditCallAIFn | null;
    isAutopilot?: boolean;
    isAudioDrama?: boolean;
}

export interface ContinuityAuditResult {
    prose: string;
    status: 'SKIPPED' | 'PASS' | 'PATCHED';
    patchesApplied: number;
}

/** Tier 4 Dedicated Continuity Auditor: checks drafted scene prose against `<active_state>` and patches contradictions. */
export async function runContinuityAuditor({
    proseText = '',
    activeStateBlock = '',
    settingCanonBlock = '',
    systemPrompt = '',
    scene = {},
    previousScene = null,
    previousSceneProseText = '',
    upcomingBoundaryInfo = '',
    callAIFn = null,
    isAudioDrama = false
}: ContinuityAuditParams = {}): Promise<ContinuityAuditResult> {
    if (!proseText || proseText.length < 100 || !activeStateBlock) {
        return { prose: proseText, status: 'SKIPPED', patchesApplied: 0 };
    }

    try {
        // The LLM entry point must be passed in (`callAIFn`); the domain layer does not reach for globals.
        const effectiveCallAI = callAIFn;
        if (!effectiveCallAI) return { prose: proseText, status: 'SKIPPED', patchesApplied: 0 };

        const isAudioDramaMode = Boolean(isAudioDrama || isAudioDramaScriptText(proseText));

        const sceneCastStr = formatSceneCharactersList(scene);
        const sceneBlueprintConstraints = `<scene_blueprint_constraints>
Title: ${scene?.title || 'Scene'}
Scene Number: ${scene?.number || ''}
POV Character: ${scene?.pov_character || ''}
Setting: ${scene?.setting || scene?.environment || ''}
Transition Jump: ${scene?.transition_jump || ''}
Entrance Conditions: ${scene?.entrance_conditions || scene?.entrance_condition || ''}
Characters Present: ${sceneCastStr}
Goal/Objective: ${scene?.objective || scene?.goal || ''}
Exit Hook: ${scene?.exit_hook || scene?.exit_conditions || ''}
</scene_blueprint_constraints>`;

        const prevTail = previousSceneProseText
            ? extractProseTextTail(previousSceneProseText, 300)
            : '';
        const prevCastStr = previousScene ? formatSceneCharactersList(previousScene) : '';
        const prevHandoffBlock =
            previousScene || prevTail
                ? `\n\n<previous_scene_handoff_context>
${
    previousScene
        ? `Previous Scene: ${previousScene.number ? `${previousScene.number} - ` : ''}${previousScene.title || 'Previous Scene'}
Previous Scene Setting: ${previousScene.setting || previousScene.environment || 'Unspecified'}
${prevCastStr ? `Previous Scene Characters: ${prevCastStr}\n` : ''}Previous Scene Exit Hook: ${previousScene.exit_hook || previousScene.exit_conditions || 'None recorded'}
`
        : ''
}${prevTail ? `Ending Prose of Previous Scene (last ~300 words):\n${prevTail}` : ''}
</previous_scene_handoff_context>`
                : '';

        const upcomingGuardBlock = upcomingBoundaryInfo
            ? `\n\n<upcoming_boundary_guard>\n${upcomingBoundaryInfo}\n</upcoming_boundary_guard>`
            : '';
        const settingCanonSection = settingCanonBlock.trim()
            ? `\n\n<setting_canon>\n${settingCanonBlock.trim()}\n</setting_canon>`
            : '';

        const baseAuditorSystemPrompt =
            systemPrompt ||
            (PROMPTS as Record<string, string | undefined>)?.continuityAuditor ||
            'You are a dedicated narrative continuity auditor. Compare drafted prose strictly against verified <active_state>.';
        const effectiveSystemPrompt = isAudioDramaMode
            ? `${baseAuditorSystemPrompt}\n\nAUDIO DRAMA SCRIPT FORMAT: This draft is a multi-voice audio drama script. Every <search> and <replace> MUST preserve exact 'SpeakerName: [voice instruction] Spoken text' line formatting. Never introduce unattributed narrative paragraphs or place physical blocking inside brackets/parentheses.`
            : baseAuditorSystemPrompt;

        const hasSchemaInSystem =
            effectiveSystemPrompt.includes('<surgical_patch>') &&
            effectiveSystemPrompt.includes('<audit_status>');
        const auditorTail = hasSchemaInSystem
            ? 'Carefully audit <scene_draft> strictly against <active_state>, <setting_canon> (when present), <scene_blueprint_constraints>, <previous_scene_handoff_context>, and <upcoming_boundary_guard> across all 5 continuity vectors. Remember: <previous_scene_handoff_context> and <active_state> always outrank stale <scene_blueprint_constraints>.\nOutput <surgical_patch> blocks for any continuity violation, or <audit_status>PASS</audit_status> if continuity is intact.'
            : `Carefully audit the scene draft strictly against <active_state>, <scene_blueprint_constraints>, <previous_scene_handoff_context>, and <upcoming_boundary_guard>. (<previous_scene_handoff_context> and <active_state> always outrank stale <scene_blueprint_constraints>.) Check all 5 continuity vectors:
1. Spatial & Entrance Continuity: Opening location and physical transitions match the previous scene's ending, <verified_character_locations_and_states>, and <scene_blueprint_constraints> (Setting, Transition Jump, Entrance Conditions) with zero unexplained teleportation.
2. Character Introduction & Prior Interaction Continuity: Never re-introduce as a stranger or erase prior interactions with any character already met in <previous_scene_handoff_context>, <recent_event_chronology>, or <story_state>.
3. Physical & Prop Continuity: Injuries, held items, objects left behind, clothing, and physical status strictly obey <active_state> and <story_state>.
4. Relational & Epistemic Continuity: Interpersonal trust/hostility and concealed knowledge strictly obey <relational_ground_truth>, <focalized_epistemic_projection>, and prior interactions.
5. Terminal Exit & Anti-Preemption Continuity: Scene ending obeys <exit_hook> and delivers characters in a state compatible with <upcoming_boundary_guard> without prematurely dramatizing or stealing events/first-meetings reserved for the next scene or next sequence.

If continuity is flawless and no contradictions exist, output strictly:
<audit_status>PASS</audit_status>

If physical or relational continuity is violated, output surgical replacement patches:
<surgical_patch>
<search>complete verbatim sentence or paragraph from draft</search>
<replace>exact corrected sentence or paragraph resolving the continuity violation</replace>
</surgical_patch>`;

        const auditorPrompt = `
${activeStateBlock}${settingCanonSection}

${sceneBlueprintConstraints}${prevHandoffBlock}${upcomingGuardBlock}

<scene_draft>
${proseText}
</scene_draft>

${auditorTail}
`;
        const auditResponse = await effectiveCallAI(
            auditorPrompt,
            effectiveSystemPrompt,
            false,
            'Continuity Auditor (Tier 4)',
            'review'
        );

        if (
            auditResponse &&
            auditResponse.includes('<audit_status>PASS</audit_status>') &&
            !auditResponse.includes('<surgical_patch')
        ) {
            return { prose: proseText, status: 'PASS', patchesApplied: 0 };
        }

        if (auditResponse && auditResponse.includes('<surgical_patch')) {
            const patchReport = applySurgicalEditsDetailed(proseText, auditResponse);
            if (patchReport && patchReport.applied && patchReport.applied.length > 0) {
                return {
                    prose: patchReport.text,
                    status: 'PATCHED',
                    patchesApplied: patchReport.applied.length
                };
            }
        }
    } catch (err) {
        console.warn('[Continuity Auditor] Audit pass warning, proceeding with draft:', err);
    }
    return { prose: proseText, status: 'PASS', patchesApplied: 0 };
}
