/**
 * @module pipeline/proseBridgeGenerator
 * Builds the Bridge Scene Generator Agent prompt, runs escalation generation, and
 * delegates XML parsing/insertion to proseBridgeInsert.
 */

import { type NarrativeModeDefinition } from '@/config';
import {
    formatScenePlannerCraftXml,
    formOf,
    parseActNumber
} from '@/domain/story';
import { formatCompactSceneStylesCatalog } from '@/domain/story/scenePromptContext';
import { PROMPTS } from '@/prompts';
import type { CastMember } from '@/types';
import { extractTag } from '@/utils';
import {
    asArray,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { runAgentWithEscalation } from './escalation';
import { insertGeneratedBridgeScene } from './proseBridgeInsert';

export async function generateAndInsertBridgeScene(args: {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    scenesList: Array<Record<string, unknown>>;
    scene: Record<string, unknown>;
    previousScene: Record<string, unknown> | null;
    previousSceneProseText: string | null;
    fullPreviousSceneProseText: string;
    sequenceData: Record<string, unknown>;
    actData: Record<string, unknown> | null;
    seq: number;
    s: number;
    autoP: boolean;
    upcomingCastStr: string;
    synopsisText: string;
    continuityResultXML: string;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
}): Promise<{
    storyToUse: PipelineStory;
    scenesList: Array<Record<string, unknown>>;
    scene: Record<string, unknown>;
}> {
    const {
        ctx,
        storyToUse,
        scenesList,
        scene,
        previousScene,
        previousSceneProseText,
        fullPreviousSceneProseText,
        sequenceData,
        actData,
        seq,
        s,
        autoP,
        upcomingCastStr,
        synopsisText,
        continuityResultXML,
        allNarrativeModes
    } = args;

    const gapReasoningMatch = continuityResultXML.match(
        /<gap_reasoning>([\s\S]*?)<\/gap_reasoning>/
    );
    const gapReasoning = gapReasoningMatch
        ? gapReasoningMatch[1].trim()
        : 'Narrative gap detected.';

    const availableStylesXml = formatCompactSceneStylesCatalog(allNarrativeModes);

    const castRosterBlock = `<cast_roster>\n${asArray<CastMember>(storyToUse.cast).map((c) => `- ${c.name} (${c.role || 'Character'}): Safety Habit / Flaw: ${c.core_flaw || 'None'}, Yearning: ${c.core_desire || 'None'}`).join('\n')}\n</cast_roster>`;

    const prevSceneLens = asString(previousScene?.dominant_narrative_mode) || 'BASELINE_NEUTRAL';
    const upcomingSceneLens = asString(scene?.dominant_narrative_mode) || 'BASELINE_NEUTRAL';
    const bridgeAllSeqs = asArray<Record<string, unknown>>(storyToUse.sequences);
    const bridgeActAndSeqXml = formatScenePlannerCraftXml(
        formOf(storyToUse),
        seq,
        bridgeAllSeqs,
        sequenceData
    );

    const bridgePrompt = `
<story_so_far>
${asString(storyToUse.story_so_far) || 'The story is just beginning (no prior scene prose).'}
</story_so_far>

<act_mandate>
Act ${parseActNumber(sequenceData.parent_act || 1)}
${actData ? asString(actData.act_mandate || actData.description) : ''}
</act_mandate>

<sequence_objective>
${asString(sequenceData.title)}
${asString(sequenceData.dramatic_question || sequenceData.tactical_question || sequenceData.description)}
</sequence_objective>

${castRosterBlock}

${bridgeActAndSeqXml}

${availableStylesXml}

<transition_endpoints>
- POINT A (Previous Scene Just Completed): Title: "${asString(previousScene?.title) || 'Previous Scene'}" | Setting: ${asString(previousScene?.setting) || 'Prior location'} | POV: ${asString(previousScene?.pov_character) || 'Prior POV'} | Narrative Lens: ${prevSceneLens}
- POINT B (Upcoming Target Scene to Bridge Into): Title: "${asString(scene.title) || 'Upcoming Scene'}" | Setting: ${asString(scene.setting) || 'Target location'} | POV: ${asString(scene.pov_character) || 'Target POV'} | Characters Present: ${upcomingCastStr} | Narrative Lens: ${upcomingSceneLens}
</transition_endpoints>

<previous_scene_ending_prose>
${previousSceneProseText || fullPreviousSceneProseText}
</previous_scene_ending_prose>

<synopsis>
${synopsisText}
</synopsis>

<gap_reasoning>
${gapReasoning}
</gap_reasoning>

<upcoming_scene_blueprint>
[TARGET DESTINATION (POINT B) — Your bridge scene MUST conclude by placing the characters into the exact opening conditions of this scene so it can begin immediately]:
Title: ${asString(scene.title)}
POV Character: ${asString(scene.pov_character)}
Setting (Required Arrival Location): ${asString(scene.setting)}
Characters Present: ${upcomingCastStr}
Scene Style: ${upcomingSceneLens}
Opening Goal: ${asString(scene.objective || scene.goal)}
Scene Events (What happens in the upcoming scene after your bridge ends): ${asString(scene.scene_events)}
</upcoming_scene_blueprint>
`;

    const bridgeGenResult = await runAgentWithEscalation(ctx, {
        tierName: 'Bridge Generator Agent',
        modelSize: 'dev',
        isAutopilot: autoP,
        context: {},
        generatorPromptFn: () => bridgePrompt,
        systemPrompt:
            PROMPTS.bridgeSceneGeneratorAgent ||
            'You are the Bridge Scene Generator Agent. Output strictly in the requested XML format.',
        parserFn: (raw) => {
            const rawStr = String(raw || '');
            return {
                raw: rawStr,
                insert_scene: extractTag(rawStr, 'insert_scene')
            };
        }
    });
    const bridgeGenResultXML = bridgeGenResult?.genOutput || '';
    const insertSceneMatch = bridgeGenResultXML.match(
        /<insert_scene>([\s\S]*?)<\/insert_scene>/
    );

    return insertGeneratedBridgeScene({
        ctx,
        storyToUse,
        scenesList,
        scene,
        previousScene,
        sequenceData,
        seq,
        s,
        autoP,
        allNarrativeModes,
        insertSceneMatch
    });
}
