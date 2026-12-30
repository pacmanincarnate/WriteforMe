// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
    buildCharacterArcsBlock,
    buildSequenceSharedContext,
    formOf,
    formSequenceCount,
    sanitizeStoryContextForPosition
} from '@/domain/story';
import { buildProseContext, generateScenes, type CallAiFn } from '@/pipeline';
import { makeRuntimeContext, makeTestStory } from './helpers/characterUtilizationFixtures';

describe('Task 2: Character Field Utilization & Epistemic Gating', () => {
    it('1. buildCharacterArcsBlock() includes Arc Catalyst when present and omits when empty', () => {
        const story = makeTestStory();
        const block = buildCharacterArcsBlock(story);
        expect(block).toContain('(Arc Catalyst: Finding the forged salvage stamp on her father’s old crate.)');
        expect(block).toContain('(Arc Catalyst: The guild inspector impounds his sister’s ferry pass.)');

        const storyWithoutCatalyst = {
            ...story,
            character_arcs: [
                {
                    char_id: 'c_mara',
                    description: 'Learns to speak up.',
                    lie_believed: 'Silence is safe.',
                    truth_needed: 'Truth matters.',
                    arc_catalyst: '',
                    web_pressure: ''
                }
            ]
        };
        const emptyBlock = buildCharacterArcsBlock(storyWithoutCatalyst);
        expect(emptyBlock).not.toContain('Arc Catalyst:');
    });

    it('2. buildSequenceSharedContext() includes Why it is appealing, Why they are tempting, Human sympathy, and Arc Catalyst', () => {
        const story = makeTestStory();
        const form = formOf(story as Parameters<typeof formOf>[0]);
        const prompt = buildSequenceSharedContext({
            story: story as Record<string, unknown>,
            form,
            batch: { from: 1, to: formSequenceCount(form) },
            relevantLore: null,
            actsOverride: story.acts as Array<Record<string, unknown>>,
            relationshipsOverride: story.relationships as Record<string, Record<string, unknown>>
        });

        expect(prompt).toContain('Why it is appealing: Being self-reliant means nobody can pull the rug out');
        expect(prompt).toContain('Why they are tempting: Joining the guild pool promises effortless stability');
        expect(prompt).toContain('Human sympathy: She still leaves warm tea on the dock bench for the night watchman');
        expect(prompt).toContain('Arc Catalyst: Finding the forged salvage stamp on her father’s old crate.');
    });

    it('3. generateScenes() includes Human Sympathy, Arc Catalyst, and Web Dynamic in <cast_roster>, excludes truth_needed for seq <= 6, and includes Realization / Truth for seq >= 7', async () => {
        const makeMockResponse = (seqNum: number) => `<response><scenes>
  <scene><scene_id>${seqNum}.1</scene_id><title>One</title><pov_character>Mara Vance</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Wet planks and harbor lanterns.</staging_and_atmosphere><goal>Inspect the crate.</goal><scene_events>Mara checks the crate at Pier Four while Tobias watches the harbor gate and asks about the manifest.</scene_events><turning_point>Mara spots the chipped wax seal.</turning_point><stakes_shift>Routine -> Suspicion</stakes_shift><exit_hook>A bell tolls from the mole.</exit_hook></scene>
  <scene><scene_id>${seqNum}.2</scene_id><title>Two</title><pov_character>Tobias Wren</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Narrow customs booth above the quay.</staging_and_atmosphere><goal>Stall the audit.</goal><scene_events>Tobias stalls the customs check with a story about the tide while Mara presses him for the second copy.</scene_events><turning_point>Tobias refuses to hand over the key.</turning_point><stakes_shift>Wary -> Guarded</stakes_shift><exit_hook>Rain drums on the tin roof.</exit_hook></scene>
  <scene><scene_id>${seqNum}.3</scene_id><title>Three</title><pov_character>Mara Vance</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Rising tide slapping the lower pilings.</staging_and_atmosphere><goal>Reach the barge.</goal><scene_events>Water rises across the lower steps as Mara reaches for the mooring line and Tobias warns her back.</scene_events><turning_point>The barge shifts against the pier.</turning_point><stakes_shift>Guarded -> Urgent</stakes_shift><exit_hook>A lantern swings overhead.</exit_hook></scene>
  <scene><scene_id>${seqNum}.4</scene_id><title>Four</title><pov_character>Tobias Wren</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Lockhouse desk cluttered with wet ledgers.</staging_and_atmosphere><goal>Lock the ledger.</goal><scene_events>The ledger is locked in the iron drawer before the harbor master arrives to inspect the night shift.</scene_events><turning_point>The drawer key jams in the lock.</turning_point><stakes_shift>Urgent -> Cornered</stakes_shift><exit_hook>Footsteps cross the outer bridge.</exit_hook></scene>
  <scene><scene_id>${seqNum}.5</scene_id><title>Five</title><pov_character>Mara Vance</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Wind-whipped pier end near the hawser post.</staging_and_atmosphere><goal>Save the line.</goal><scene_events>A frayed hawser rope snaps under strain as Mara catches the cleat and Tobias hauls the slack inward.</scene_events><turning_point>The cleat holds against the surge.</turning_point><stakes_shift>Cornered -> Steadied</stakes_shift>${seqNum === 7 ? '<knowledge_shifts><shift character="Mara Vance" about="sec_rigged_auction" change="LEARNS" trigger="Altered ballast ledger" /></knowledge_shifts>' : ''}<exit_hook>Fog rolls over the breakwater.</exit_hook></scene>
  <scene><scene_id>${seqNum}.6</scene_id><title>Six</title><pov_character>Tobias Wren</pov_character><setting>Pier Four</setting><characters_present>Mara Vance, Tobias Wren</characters_present><staging_and_atmosphere>Quiet quay as dawn breaks grey.</staging_and_atmosphere><goal>Part without breaking cover.</goal><scene_events>The harbor bell rings for the morning watch as Tobias pockets the broken key and Mara walks back toward the gate.</scene_events><turning_point>Neither speaks the real reason aloud.</turning_point><stakes_shift>Steadied -> Divided</stakes_shift><exit_hook>Dawn light hits the customs roof.</exit_hook></scene>
</scenes></response>`;

        // Sequence 6 (seqIdx = 5): truth_needed MUST be excluded
        const storySeq6 = makeTestStory();
        let capturedSeq6Prompt = '';
        const callAiSeq6: CallAiFn = vi.fn(async (prompt, _s, _j, logName) => {
            if (String(logName).includes('Review')) {
                return '<response><status>PASS</status><critique_analysis>Approved.</critique_analysis></response>';
            }
            if (!capturedSeq6Prompt) capturedSeq6Prompt = prompt;
            return makeMockResponse(6);
        });
        await generateScenes(makeRuntimeContext(storySeq6, callAiSeq6), 5, storySeq6);

        const rosterMatch6 = capturedSeq6Prompt.match(/<cast_roster>[\s\S]*?<\/cast_roster>/);
        expect(rosterMatch6).not.toBeNull();
        const roster6 = rosterMatch6![0];
        expect(roster6).toContain('Human Sympathy: She still leaves warm tea on the dock bench for the night watchman');
        expect(roster6).toContain('Arc Catalyst: Finding the forged salvage stamp on her father’s old crate.');
        expect(roster6).toContain('Web Dynamic: Tobias tempts her to sign off on the clean manifest.');
        expect(roster6).not.toContain('TRUTH_NEEDED_MARA_ACCOUNTABILITY_REQUIRES_WITNESS');
        expect(roster6).not.toContain('Realization / Truth:');

        // Sequence 7 (seqIdx = 6, Act III): Realization / Truth MUST be included
        const storySeq7 = makeTestStory();
        let capturedSeq7Prompt = '';
        const callAiSeq7: CallAiFn = vi.fn(async (prompt, _s, _j, logName) => {
            if (String(logName).includes('Review')) {
                return '<response><status>PASS</status><critique_analysis>Approved.</critique_analysis></response>';
            }
            if (!capturedSeq7Prompt) capturedSeq7Prompt = prompt;
            return makeMockResponse(7);
        });
        await generateScenes(makeRuntimeContext(storySeq7, callAiSeq7), 6, storySeq7);

        const rosterMatch7 = capturedSeq7Prompt.match(/<cast_roster>[\s\S]*?<\/cast_roster>/);
        expect(rosterMatch7).not.toBeNull();
        const roster7 = rosterMatch7![0];
        expect(roster7).toContain('Human Sympathy: She still leaves warm tea on the dock bench for the night watchman');
        expect(roster7).toContain('Arc Catalyst: Finding the forged salvage stamp on her father’s old crate.');
        expect(roster7).toContain('Web Dynamic: Tobias tempts her to sign off on the clean manifest.');
        expect(roster7).toContain('Realization / Truth: TRUTH_NEEDED_MARA_ACCOUNTABILITY_REQUIRES_WITNESS');
        expect(roster7).toContain('Realization / Truth: TRUTH_NEEDED_TOBIAS_OWN_THE_DEBT');
    });

    it('4. sanitizeStoryContextForPosition() scrubs unrevealed secret_vault truths from character_arcs', () => {
        const story = makeTestStory();
        story.character_arcs = [
            {
                char_id: 'c_mara',
                description: 'Learns that Tobias altered the harbor ballast ledger to sink the rival barge.',
                lie_believed: 'She refuses to believe Tobias altered the harbor ballast ledger to sink the rival barge.',
                truth_needed: 'Admit Tobias altered the harbor ballast ledger to sink the rival barge.',
                arc_catalyst: 'Finds proof Tobias altered the harbor ballast ledger to sink the rival barge.',
                web_pressure: 'Must confront how Tobias altered the harbor ballast ledger to sink the rival barge.'
            }
        ];

        const sanitizedBeforeReveal = sanitizeStoryContextForPosition(story, 1, 2);
        const arcsTextBefore = JSON.stringify(sanitizedBeforeReveal.character_arcs);
        expect(arcsTextBefore).not.toContain('altered the harbor ballast ledger');
        expect(arcsTextBefore).not.toContain('sink the rival barge');

        const sanitizedAtReveal = sanitizeStoryContextForPosition(story, 3, 7);
        const arcsTextAtReveal = JSON.stringify(sanitizedAtReveal.character_arcs);
        expect(arcsTextAtReveal).toContain('Tobias altered the harbor ballast ledger to sink the rival barge.');
    });

    it('5. buildProseContext() does NOT proactively inject truth_needed or details.history', () => {
        const story = makeTestStory();
        const scene = story.scenes?.['0']?.[0] as Record<string, unknown>;
        const seqObj = story.sequences?.[0] as Record<string, unknown>;
        const activeCast = story.cast || [];

        type ProseParams = NonNullable<Parameters<typeof buildProseContext>[0]>;
        const prosePrompt = buildProseContext({
            storyToUse: story as ProseParams['storyToUse'],
            scene: scene as ProseParams['scene'],
            sequenceData: seqObj as ProseParams['sequenceData'],
            s: 0,
            seq: 0,
            activeCast: activeCast as ProseParams['activeCast']
        });

        expect(prosePrompt).not.toContain('TRUTH_NEEDED_MARA_ACCOUNTABILITY_REQUIRES_WITNESS');
        expect(prosePrompt).not.toContain('TRUTH_NEEDED_TOBIAS_OWN_THE_DEBT');
        expect(prosePrompt).not.toContain('SENTINEL_HISTORY_MARA_SWORE_AT_FATHERS_GRAVE');
    });
});
