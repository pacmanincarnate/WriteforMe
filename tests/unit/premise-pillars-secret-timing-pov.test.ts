import { describe, expect, it } from 'vitest';
import { ensureEpistemicGraph } from '@/domain/continuity/epistemicGraphSync';
import { parseStoryArcXml } from '@/domain/story/storyArcParser';
import { validateSceneStructuralOutput } from '@/domain/validation/sceneStructuralValidator';
import { parseConceptFoundation } from '@/pipeline/initStoryConceptCastParser';
import { buildStoryArcSharedContext } from '@/pipeline/storyArcPromptsBuilder';
import type { PipelineRuntimeContext } from '@/pipeline/context';
import { PROMPTS, STORY_FORM_PROMPTS } from '@/prompts';

describe('PR 4: premise pillars, secret activation timing, value-shift & multi-POV validation', () => {
    it('extracts <premise_pillars> from Tier 0.1 output and propagates it into Story Arc shared context', () => {
        const ctx = {
            logPipelineValidation: () => undefined,
            showToast: () => undefined
        } as unknown as PipelineRuntimeContext;
        const parsed = parseConceptFoundation({
            ctx,
            conceptOutput: `<response>
              <premise_pillars>- Sam is an ordinary florist bluffing as an art appraiser.\n- The painting is genuinely worthless.</premise_pillars>
              <heart_of_the_dilemma>Pride vs honesty.</heart_of_the_dilemma>
              <status_quo>Sam runs a corner flower shop on Elm Street.</status_quo>
              <character_briefs>
                <brief><id>C1</id><name>Sam Ellis</name><role>Protagonist</role></brief>
                <brief><id>C2</id><name>Nora Chen</name><role>Foil</role></brief>
              </character_briefs>
            </response>`,
            conceptToUse: 'A florist bluffs as an art appraiser.',
            seriesReturningCast: []
        });
        expect(parsed.premisePillars).toContain('ordinary florist bluffing');

        const arcShared = buildStoryArcSharedContext({
            concept: 'A florist bluffs as an art appraiser.',
            statusQuo: parsed.statusQuo,
            castList: parsed.startingCast,
            authorNoteStory: { premise_pillars: parsed.premisePillars }
        });
        expect(arcShared).toContain('<premise_pillars>');
        expect(arcShared).toContain('ordinary florist bluffing');
        expect(PROMPTS.conceptualDevelopment).toContain('<premise_pillars>');
        expect(STORY_FORM_PROMPTS.storyFormChooser).toContain("Reserve the 'mystery' form strictly");
    });

    it('parses introduced_at_sequence on secrets and activates epistemic propositions at that sequence rather than 0.0', () => {
        const arc = parseStoryArcXml(`<response>
          <global_arc>
            <core_thematic_argument>Bluffs compound.</core_thematic_argument>
            <starting_value_state>Carefree</starting_value_state>
            <ending_value_state>Honest</ending_value_state>
            <inciting_incident>A crate arrives in Sequence 2.</inciting_incident>
          </global_arc>
          <secret_vault>
            <secret>
              <title>Swapped Crate</title>
              <category>plot_mystery</category>
              <truth>The crate holds counterfeit porcelain.</truth>
              <public_cover_story>The crate holds rare antique vases.</public_cover_story>
              <known_by>Nora Chen</known_by>
              <concealed_from>Sam Ellis</concealed_from>
              <introduced_at_sequence>2</introduced_at_sequence>
              <reveal_target_act>3</reveal_target_act>
              <reveal_target_sequence>7</reveal_target_sequence>
            </secret>
          </secret_vault>
        </response>`);
        expect(arc.secret_vault[0].introduced_at_sequence).toBe(2);

        const graph = ensureEpistemicGraph({
            cast: [
                { id: 'c1', name: 'Sam Ellis' },
                { id: 'c2', name: 'Nora Chen' }
            ],
            secret_vault: arc.secret_vault
        });
        const truthProp = graph.propositions['prop_sec_1_truth'];
        const coverProp = graph.propositions['prop_sec_1_cover'];
        expect(truthProp.world_valid_from_scene).toBe('2.1');
        expect(coverProp.world_valid_from_scene).toBe('2.1');
        const coverEdge = graph.holds_belief_edges.find((e) => e.proposition_id === 'prop_sec_1_cover');
        expect(coverEdge?.acquired_at_scene).toBe('2.1');
    });

    it('catches parenthetical-disguised flat value shifts, locked single-POV in multi-POV stories, and single-room Act 1 breadth', () => {
        const errors: string[] = [];
        const richStatusQuo =
            'The harbor district spans the Cedar Street Flower Shop, the Brass Lantern Cafe, the Municipal Pier, and Sam’s upstairs loft. Every morning begins with flower deliveries, coffee banter with the regular vendors, and quiet bookkeeping before noon.';
        const scenes = [
            {
                number: '1.1',
                scene_type: 'PROACTIVE',
                pov_character: 'Sam Ellis',
                setting: 'Cedar Street Flower Shop',
                characters_present: ['Sam Ellis', 'Nora Chen'],
                value_shift: {
                    start_state: 'Safety Maintained',
                    end_state: 'Safety Maintained (at a cost)'
                },
                scene_events:
                    'Sam arranges morning tulips while Nora questions his sudden interest in the gallery auction and warns him not to overcommit.',
                goal: 'Finish deliveries.',
                exit_hook: 'An invitation arrives.',
                atmospheric_overview: 'Bright morning light through steamed glass.',
                the_hinge_moment: 'Sam accepts the envelope.'
            },
            {
                number: '1.2',
                scene_type: 'REACTIVE',
                pov_character: 'Sam Ellis',
                setting: 'Cedar Street Flower Shop',
                characters_present: ['Sam Ellis', 'Nora Chen'],
                value_shift: {
                    start_state: 'Calm',
                    end_state: 'Calm, for now'
                },
                scene_events:
                    'Sam debates whether to attend the preview while Nora checks the ledger and points out two unpaid invoices on the counter.',
                goal: 'Balance the books.',
                exit_hook: 'A phone rings.',
                atmospheric_overview: 'Quiet afternoon hum.',
                the_hinge_moment: 'Sam picks up.'
            },
            {
                number: '1.3',
                scene_type: 'REACTIVE',
                pov_character: 'Sam Ellis',
                setting: 'Cedar Street Flower Shop',
                characters_present: ['Sam Ellis', 'Victor Hale'],
                value_shift: {
                    start_state: 'Uncertain',
                    end_state: 'Uncertain (temporarily)'
                },
                scene_events:
                    'Victor stops by the shop counter asking for a last-minute arrangement and drops the gallery director name in casual conversation.',
                goal: 'Close the shop.',
                exit_hook: 'Victor leaves his card.',
                atmospheric_overview: 'Late afternoon shadows.',
                the_hinge_moment: 'Sam pockets the card.'
            }
        ];

        validateSceneStructuralOutput({
            tierName: 'Scene Agent',
            parsedData: { scenes },
            dataObj: { scenes },
            context: {
                enforceRichSceneSchema: true,
                sequence_number: 1,
                cast: [
                    { id: 'c1', name: 'Sam Ellis' },
                    { id: 'c2', name: 'Nora Chen' },
                    { id: 'c3', name: 'Victor Hale' }
                ],
                story: {
                    status_quo: richStatusQuo,
                    style: {
                        pov: '1st Person (Multiple)',
                        pov_note: 'Rotate POV between Sam Ellis and Nora Chen.'
                    }
                }
            },
            errors
        });

        expect(errors.some((e) => e.includes('Scene 1.1 has flat value shift'))).toBe(true);
        expect(errors.some((e) => e.includes('Every scene in this sequence has a flat stakes shift'))).toBe(true);
        expect(errors.some((e) => e.includes('locked to a single <pov_character>'))).toBe(true);
        expect(errors.some((e) => e.includes('exact same setting'))).toBe(true);
    });
});
