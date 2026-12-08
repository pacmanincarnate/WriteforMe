/**
 * @module services/llm/writingToolExecutor
 * Sandboxed local execution of Writing Agent function tools (`executeLocalTool`),
 * dispatching to the per-tool runners with epistemic secret masking.
 */

import {
    buildLocalToolExecContext,
    type LocalToolExecContext
} from './writingToolExecContext';
import type { LocalToolContext } from './writingToolDefinitions';
import { runEvaluateDraft } from './writingToolDraftCase';
import {
    runInspectCharacterState,
    runInspectCurrentSceneDraft,
    runInspectPreviousSceneExit,
    runQueryStoryLore
} from './writingToolStateCases';
import { runQueryArchivist } from './writingToolArchivistCase';

export function executeLocalTool(
    name: string,
    args: Record<string, unknown> = {},
    context: LocalToolContext = {}
): Record<string, unknown> {
    const ctx: LocalToolExecContext = buildLocalToolExecContext(context);

    switch (name) {
        case 'inspect_character_state':
            return runInspectCharacterState(args, ctx);
        case 'query_story_lore':
            return runQueryStoryLore(args, ctx);
        case 'inspect_previous_scene_exit':
            return runInspectPreviousSceneExit(args, ctx);
        case 'inspect_current_scene_draft':
            return runInspectCurrentSceneDraft(args, ctx);
        case 'evaluate_draft':
            return runEvaluateDraft(args, ctx);
        case 'query_archivist':
            return runQueryArchivist(args, ctx);
        case 'roll_narrative_oracle': {
            const reqCat = String(args?.category || 'any').toLowerCase();
            const dContext = String(args?.dramatic_context || '').trim();

            const oracleBank: Record<string, string[]> = {
                improv_pivot: [
                    'Yes, but... The character gains what they asked for, but it comes with an immediate, unexpected physical or social cost.',
                    "No, and... The character's attempt fails completely, and the failure immediately escalates the urgency or reveals an impending hazard.",
                    "Yes, but... Agreement is reached, but the terms compromise someone's personal dignity, leverage, or secrecy.",
                    'No, and... The refusal reveals that an opposing party has already taken irreversible action elsewhere.'
                ],
                status_shift: [
                    'The character with the lowest power or perceived authority in the room suddenly seizes the high ground through a sharp observation, unvarnished truth, or unexpected refusal.',
                    'The dominant figure in the room suddenly fumbles—revealing an unexpected hesitation, physical tremor, or sudden loss of certainty.',
                    'An unspoken alliance shifts: someone in the room subtly aligns with the opposing speaker through deliberate eye contact, a shared glance, or loaded silence.'
                ],
                subtext_eruption: [
                    'A character accidentally speaks the quiet part out loud—stating an unfiltered truth they desperately meant to disguise.',
                    "A character answers a hidden question that wasn't asked, exposing their secret preoccupation or vulnerability.",
                    'A deliberate pause or slip of the tongue betrays concealed knowledge or emotional attachment.'
                ],
                sensorial_intrusion: [
                    'An intrusive physical element of the immediate environment (a sudden draft, dropping temperature, breaking glass, flickering lamp, exterior alarm/horn) forcibly interrupts the conversation.',
                    "A sharp bodily sensation (an old ache flaring, sudden muscle tremor, dry throat, ringing in the ears) breaks the character's focus and forces a physical pause."
                ],
                oblique_strategy: [
                    'Honor thy error as a hidden intention: let an awkward phrasing, clumsy hesitation, or physical mistake become the dramatic pivot of this interaction.',
                    'Look closely at the most mundane or embarrassing detail in the room and make it the focal point of the next paragraph.',
                    'State the problem in words as simply and plainly as possible, stripping away all defensive rhetoric.',
                    'Give the opposing character an unexpected moment of genuine grace, restraint, or quiet pity.'
                ]
            };

            const categories = [
                'improv_pivot',
                'status_shift',
                'subtext_eruption',
                'sensorial_intrusion',
                'oblique_strategy'
            ];
            const chosenCategory =
                reqCat !== 'any' && oracleBank[reqCat]
                    ? reqCat
                    : categories[Math.floor(Math.random() * categories.length)];
            const prompts = oracleBank[chosenCategory];
            const selectedPrompt = prompts[Math.floor(Math.random() * prompts.length)];

            return {
                oracle_roll: {
                    category: chosenCategory,
                    dramatic_context: dContext || 'Current dramatic exchange',
                    micro_friction_constraint: selectedPrompt,
                    directive:
                        "Integrate this micro-friction laterally into the next paragraph to create unexpected texture without altering the scene's ultimate Value Shift or macro objective."
                }
            };
        }

        case 'commit_scene_prose': {
            const finalProse = String(args?.final_prose || '').trim();
            return {
                status: 'COMMITTED',
                prose_length: finalProse.length,
                word_count: finalProse.split(/\s+/).filter(Boolean).length,
                character_state_updates: args?.character_state_updates || [],
                scene_exit_hook: args?.scene_exit_hook || ''
            };
        }

        default:
            return { error: `Unknown tool "${name}".` };
    }
}
