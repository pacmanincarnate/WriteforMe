import { describe, expect, it, vi } from 'vitest';
import { buildScenePlannerContinuityBlock } from '@/domain/continuity';
import {
    buildRelationshipFrictionBlock,
    buildSequenceSharedContext,
    formOf,
    formSequenceCount
} from '@/domain/story';
import { buildStoryArcGeneratorPrompt, generateScenes, type CallAiFn } from '@/pipeline';
import type { CastMember } from '@/types';
import { countOccurrences, makeFixtureStory, makeRuntimeContext } from './helpers/promptSingleInjectionFixtures';

describe('prompt single-injection deduplication: planning', () => {
    it('1. Story Arc Planner emits each character core_flaw and core_desire at most once', () => {
        const story = makeFixtureStory();
        const prompt = buildStoryArcGeneratorPrompt({
            concept: String(story.concept),
            heartOfTheDilemma: String(story.heart_of_the_dilemma),
            arcLoreBlocks: '<world_primer>Grayling Point</world_primer>',
            pillarsBlock: '<synthesized_authorial_persona>Spare coastal prose</synthesized_authorial_persona>',
            style: story.style as Record<string, unknown>,
            statusQuo: String(story.status_quo),
            castList: (story.cast || []) as Array<CastMember & Record<string, unknown>>,
            authorNoteStory: story as Record<string, unknown>
        });

        expect(countOccurrences(prompt, 'FLAW_NORA_HOARDS_RECEIPTS')).toBe(1);
        expect(countOccurrences(prompt, 'DESIRE_NORA_SAVE_HOMESTEAD')).toBe(1);
        expect(countOccurrences(prompt, 'FLAW_CALEB_JOKES_PAST_GRIEF')).toBe(1);
        expect(countOccurrences(prompt, 'DESIRE_CALEB_SELL_AND_LEAVE')).toBe(1);
    });

    it('2. Sequence Planner scopes continuity_ledger by sequence/activeCast and avoids repeating corner_role in character_psychological_arcs', () => {
        const story = makeFixtureStory();
        const form = formOf(story as Parameters<typeof formOf>[0]);
        const prompt = buildSequenceSharedContext({
            story: story as Record<string, unknown>,
            form,
            batch: { from: 1, to: formSequenceCount(form) },
            relevantLore: null,
            actsOverride: story.acts as Array<Record<string, unknown>>,
            relationshipsOverride: story.relationships as Record<string, Record<string, unknown>>
        });

        expect(prompt).not.toContain('<continuity_ledger>');
        expect(prompt).not.toContain('FUTURE_LEDGER_ENTRY_SEQ_5');
        expect(countOccurrences(prompt, '[Anchor]')).toBe(1);
        expect(countOccurrences(prompt, '[Catalyst]')).toBe(1);
    });

    it('3. Scene Blueprints Planner omits duplicate prior exit conditions, secret_id propositions, and identical Sequence Objective', async () => {
        const story = makeFixtureStory();
        const continuityBlock = buildScenePlannerContinuityBlock(
            story as Parameters<typeof buildScenePlannerContinuityBlock>[0],
            1,
            story.sequences?.[1] as Record<string, unknown>
        );
        expect(countOccurrences(continuityBlock, 'EXIT_STATE_CELLAR_DOOR_UNLATCHED')).toBe(1);

        let capturedPrompt = '';
        const callAI: CallAiFn = vi.fn(async (prompt, _sys, _j, logName) => {
            if (String(logName).includes('Review')) {
                return '<response><status>PASS</status><critique_analysis>Approved.</critique_analysis></response>';
            }
            if (!capturedPrompt) capturedPrompt = prompt;
            return `<response><scenes>
  <scene><scene_id>2.1</scene_id><title>Down the Steps</title><pov_character>Nora Halstead</pov_character><setting>Cedar Cellar</setting><characters_present>Nora Halstead, Caleb Halstead</characters_present><staging_and_atmosphere>Damp cedar shelves and a dripping stone wall.</staging_and_atmosphere><goal>Check the cellar shelf.</goal><scene_events>Nora checks the cedar shelf while Caleb holds the lantern steady above the damp floorboards.</scene_events><turning_point>Nora finds a loose slat.</turning_point><stakes_shift>Routine -> Curious</stakes_shift><exit_hook>She pries the slat up.</exit_hook></scene>
  <scene><scene_id>2.2</scene_id><title>Two Keys</title><pov_character>Caleb Halstead</pov_character><setting>Cedar Cellar</setting><characters_present>Nora Halstead, Caleb Halstead</characters_present><staging_and_atmosphere>Cold cellar corner beside the cistern.</staging_and_atmosphere><goal>Hide the spare key.</goal><scene_events>Caleb pockets one brass key before Nora turns around from the cistern grate with the lantern.</scene_events><turning_point>Nora notices his closed fist.</turning_point><stakes_shift>Curious -> Guarded</stakes_shift><exit_hook>Water drips onto the steps.</exit_hook></scene>
  <scene><scene_id>2.3</scene_id><title>Rising Water</title><pov_character>Nora Halstead</pov_character><setting>Cedar Cellar</setting><characters_present>Nora Halstead, Caleb Halstead</characters_present><staging_and_atmosphere>Flooding stone steps under cold lantern light.</staging_and_atmosphere><goal>Rescue the tin box.</goal><scene_events>Water reaches the bottom step as Nora wades toward the high shelf while Caleb braces the cellar door.</scene_events><turning_point>The latch slips in the wet.</turning_point><stakes_shift>Guarded -> Urgent</stakes_shift><exit_hook>A wave slams the outer grate.</exit_hook></scene>
  <scene><scene_id>2.4</scene_id><title>Lock Box</title><pov_character>Caleb Halstead</pov_character><setting>Upper Cellar Landing</setting><characters_present>Nora Halstead, Caleb Halstead</characters_present><staging_and_atmosphere>Upper landing above the flooded cellar.</staging_and_atmosphere><goal>Settle the handoff.</goal><scene_events>Caleb hands over the soaked tin box on the upper landing and bolts the cellar door shut behind them.</scene_events><turning_point>The lid clicks open.</turning_point><stakes_shift>Urgent -> Exposed</stakes_shift><exit_hook>The tide crest hits the seawall.</exit_hook></scene>
</scenes></response>`;
        });
        const ctx = makeRuntimeContext(story, callAI);
        await generateScenes(ctx, 1, story);

        expect(capturedPrompt).toContain('PUBLIC_PROP_CAUSEWAY_FLOODED_AT_NOON');
        expect(capturedPrompt).not.toContain('SECRET_PROP_CALEB_FORGED_THE_BOATYARD_LIEN');
        expect(capturedPrompt).not.toContain('Sequence Objective: They pry open the rusted cellar latch together.');
    });

    it('4. buildRelationshipFrictionBlock emits only existing relationships without synthesizing hidden_tension or default trust_level', () => {
        const story = makeFixtureStory();
        const cast = (story.cast || []) as Parameters<typeof buildRelationshipFrictionBlock>[0];
        const block = buildRelationshipFrictionBlock(cast, {
            'Nora Halstead->Caleb Halstead': {
                current: 'Guarded truce'
            }
        });

        expect(countOccurrences(block, '<pair ')).toBe(1);
        expect(block).toContain('source="Nora Halstead" target="Caleb Halstead"');
        expect(block).not.toContain('<hidden_tension>');
        expect(block).not.toContain('Unspoken emotional tension:');
        expect(block).not.toContain('<trust_level>');
    });

});
