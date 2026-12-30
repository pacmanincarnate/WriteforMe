import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    DEFAULT_STORY_FORM,
    NARRATIVE_MODES,
    bankStoryForm
} from '@/config';
import { CLASSIC_STORY_FORMS } from '@/config/storyFormBankClassic';
import { GENRE_STORY_FORMS } from '@/config/storyFormBankGenre';
import { CLASSIC_FORM_SEQUENCE_GUIDES_PART2 } from '@/config/storyFormGuidesClassicPart2';
import { GENRE_FORM_SEQUENCE_GUIDES } from '@/config/storyFormGuidesGenre';
import { scrubSecretFromText, textTellsSecret } from '@/domain/continuity/secretScrub';
import {
    auditBookendSpineIntegrity,
    auditScenePlanCoherence,
    auditSequencePlanCoherence,
    bookendsShape,
    computeSequenceLengthPlan,
    formSequences,
    formatRoundTargetsXml,
    reconcileSpineSeams,
    scenePlannerBookendsBlock,
    type SpineEntry,
    type StoryDestination
} from '@/domain/story';
import { buildSceneSharedContext } from '@/domain/story/scenePromptContext';
import { formatSceneStoryFoundationXml } from '@/domain/story/scenePromptSections';
import { planSpine } from '@/pipeline/bookendPipeline';
import type { PipelineRuntimeContext } from '@/pipeline/context';

vi.mock('@/services/storage', () => ({ storyStore: { saveStory: vi.fn(async () => undefined) } }));

const DESTINATION: StoryDestination = {
    opening: {
        event: 'Captain Elena Vance receives the sealed distress beacon inside the navigation bay.',
        stakes: 'Her crew risks losing salvage rights.',
        no_return: 'She diverts the freighter off its commercial lane.'
    },
    midpoint: {
        event: 'Elena Vance unlocks the buried observatory vault and discovers the crew manifest was altered.',
        stakes: 'Every surviving officer is implicated.',
        no_return: 'The hull lockdown cannot be reversed.'
    },
    closing: {
        event: 'Elena Vance jettisons the corrupted navigation core into the sun while Marcus watches from the airlock.',
        stakes: 'Humanity loses the archive forever.',
        no_return: 'No vessel can return to the outer rim.'
    }
};

describe('pipeline coherence refactors', () => {
    beforeEach(() => vi.clearAllMocks());

    it('audits bookends spine integrity across all four failure modes without false positives on short fixtures', () => {
        const shape = bookendsShape(DEFAULT_STORY_FORM);

        const cleanExisting: SpineEntry[] = [
            {
                number: 2,
                opens: DESTINATION.opening.event,
                closes: 'Elena confronts Marcus in the cargo hold over the altered logbook.',
                stakes: 'Trust between captain and navigator fractures.'
            }
        ];

        const badEntries: SpineEntry[] = [
            // 1. Opens on closing scene
            {
                number: 8,
                opens: 'Elena Vance jettisons the corrupted navigation core into the sun while Marcus watches.',
                closes: DESTINATION.closing.event,
                stakes: 'Final stakes.'
            },
            // 2. Duplicate of sequence 8
            {
                number: 7,
                opens: 'Elena Vance jettisons the corrupted navigation core into the sun while Marcus watches.',
                closes: DESTINATION.closing.event,
                stakes: 'Same stakes.'
            },
            // 3. Static sequence (opens and closes on same event)
            {
                number: 5,
                opens: 'Mara searches the flooded greenhouse deck for the missing botanical ledger.',
                closes: 'Mara searches the flooded greenhouse deck for the missing botanical ledger.',
                stakes: 'Time runs short.'
            },
            // 4. Non-adjacent rewind to Sequence 2's close when Sequence 4 is not anchored
            {
                number: 6,
                opens: 'Elena confronts Marcus in the cargo hold over the altered logbook.',
                closes: 'The reactor bulkhead seals shut.',
                stakes: 'Crew trapped.'
            }
        ];

        const violations = auditBookendSpineIntegrity(badEntries, cleanExisting, DESTINATION, shape);
        const kinds = new Set(violations.map((v) => v.kind));
        expect(kinds.has('opens_on_closing_scene')).toBe(true);
        expect(kinds.has('duplicate_anchor')).toBe(true);
        expect(kinds.has('static_sequence')).toBe(true);
        expect(kinds.has('non_adjacent_rewind')).toBe(true);

        // Clean progression passes with zero violations
        const cleanRound: SpineEntry[] = [
            {
                number: 3,
                opens: 'Elena confronts Marcus in the cargo hold over the altered logbook.',
                closes: 'The signal decoder reveals a second transponder buried beneath the keel.',
                stakes: 'Mutiny looms.'
            },
            {
                number: 7,
                opens: 'Marcus sabotages the auxiliary thrusters to force a descent into the solar corona.',
                closes: 'Elena reaches the core release lever in the burning engine room.',
                stakes: 'One shot left.'
            }
        ];
        expect(auditBookendSpineIntegrity(cleanRound, cleanExisting, DESTINATION, shape)).toEqual([]);
    });

    it('formats explicit per-target neighbor boundaries in formatRoundTargetsXml', () => {
        const shape = bookendsShape(DEFAULT_STORY_FORM);
        const existing: SpineEntry[] = [
            { number: 2, opens: 'O2', closes: 'C2', stakes: 'S2' },
            { number: 4, opens: 'O4', closes: 'C4', stakes: 'S4' },
            { number: 8, opens: 'O8', closes: 'C8', stakes: 'S8' }
        ];
        const xml = formatRoundTargetsXml([7, 3], existing, DESTINATION, shape);
        expect(xml).toContain('<anchor_boundaries>');
        expect(xml).toContain('<target sequence="7">');
        expect(xml).toContain('Lead directly into Sequence 8');
        expect(xml).toContain('<target sequence="3">');
        expect(xml).toContain('Continue directly from Sequence 2');
        expect(xml).toContain('Lead directly into Sequence 4');
    });

    it('retries planSpine with <spine_integrity_correction> when an anchor opens on closing_scene and never commits broken anchors on final retry', async () => {
        const prompts: string[] = [];
        // Rounds for DEFAULT_STORY_FORM are [[2, 3], [4], [5, 6], [7, 8]].
        const replies = [
            `<response><sequence_anchor><number>2</number><opens>${DESTINATION.opening.event}</opens><closes>Elena locks the bridge door against Marcus.</closes><stakes>Ship.</stakes></sequence_anchor><sequence_anchor><number>3</number><opens>O3</opens><closes>C3</closes><stakes>S3</stakes></sequence_anchor></response>`,
            `<response><sequence_anchor><number>4</number><opens>O4</opens><closes>${DESTINATION.midpoint.event}</closes><stakes>S4</stakes></sequence_anchor></response>`,
            `<response><sequence_anchor><number>5</number><opens>O5</opens><closes>C5</closes><stakes>S5</stakes></sequence_anchor><sequence_anchor><number>6</number><opens>O6</opens><closes>C6</closes><stakes>S6</stakes></sequence_anchor></response>`,
            // Round 4 attempt 1: Seq 8 opens on closing_scene, Seq 7 is valid
            `<response>
              <sequence_anchor><number>7</number><opens>O7</opens><closes>C7</closes><stakes>S7</stakes></sequence_anchor>
              <sequence_anchor><number>8</number><opens>${DESTINATION.closing.event}</opens><closes>${DESTINATION.closing.event}</closes><stakes>All.</stakes></sequence_anchor>
            </response>`,
            // Round 4 retry: fixed Seq 8
            `<response>
              <sequence_anchor><number>8</number><opens>Elena fights her way into the burning engine room to reach the core release lever.</opens><closes>${DESTINATION.closing.event}</closes><stakes>All.</stakes></sequence_anchor>
            </response>`
        ];
        let story: Record<string, unknown> = {
            id: 's_spine',
            concept: 'Deep space salvage.',
            bookends: { destination: DESTINATION, spine: [] }
        };
        const ctx = {
            getStory: () => story,
            setStory: (next: unknown) => {
                story = typeof next === 'function' ? (next as (p: typeof story) => typeof story)(story) : (next as typeof story);
                return story;
            },
            setLoadingStep: () => undefined,
            showToast: () => undefined,
            callAI: async (prompt: string) => {
                prompts.push(prompt);
                return replies.shift() ?? '';
            }
        } as unknown as PipelineRuntimeContext;

        const spine = await planSpine(ctx);
        expect(prompts).toHaveLength(5);
        expect(prompts[4]).toContain('<spine_integrity_correction>');
        expect(prompts[4]).toContain('prematurely stages <closing_scene>');
        expect(spine.find((e) => e.number === 8)?.opens).toContain('burning engine room');
    });

    it('flags independent duplicate <closes>, reconciles verbatim seam copies, and catches outline rewinds and teleports', () => {
        const shape = bookendsShape(DEFAULT_STORY_FORM);
        const existing: SpineEntry[] = [
            {
                number: 5,
                opens: 'Elena confronts Marcus in the flooded cargo bay over the missing transponder.',
                closes: 'The station siren blares as security shutters slam down across the main docking concourse.',
                stakes: 'Escape cut off.'
            }
        ];
        const dupClosesOnly: SpineEntry[] = [
            {
                number: 6,
                opens: 'Mara reroutes auxiliary power through the maintenance crawlspace beneath the deck.',
                closes: 'The station siren blares as security shutters slam down across the main docking concourse.',
                stakes: 'Same ending.'
            }
        ];
        const dupViolations = auditBookendSpineIntegrity(dupClosesOnly, existing, DESTINATION, shape);
        expect(dupViolations.some((v) => v.kind === 'duplicate_anchor')).toBe(true);

        const reconciled = reconcileSpineSeams(
            [
                existing[0],
                {
                    number: 6,
                    opens: existing[0].closes,
                    closes: 'Elena pries open the manual hatch to the observation gantry.',
                    stakes: 'One route left.'
                }
            ],
            DESTINATION,
            shape
        );
        expect(reconciled).toHaveLength(2);
        expect(reconciled[1].opens).toContain('In the immediate aftermath of Sequence 5');

        const seqRewindIssues = auditSequencePlanCoherence(
            [
                { number: 2, starting_state: 'Start 2', sequence_climax: 'Climax 2', ending_hook: 'Elena seals the cracked observatory hatch behind the fleeing salvage crew.' },
                { number: 3, starting_state: 'After sealing the hatch, they reach the corridor.', sequence_climax: 'Climax 3', ending_hook: 'Marcus cuts the power relay to the bridge.' },
                { number: 4, starting_state: 'Elena seals the cracked observatory hatch behind the fleeing salvage crew.', sequence_climax: 'Climax 4', ending_hook: 'They board the shuttle.' }
            ],
            {},
            DEFAULT_STORY_FORM
        );
        expect(seqRewindIssues.some((msg) => msg.includes('rewinds to non-adjacent Sequence 2'))).toBe(true);

        const sceneIssues = auditScenePlanCoherence(
            [
                {
                    setting: 'Dockside Crane Yard',
                    scene_events: 'Elena intercepts the harbor clerk beside the cargo manifest locker.',
                    exit_hook: 'The brass ledger disappears into the clerk coat pocket.'
                },
                {
                    setting: 'Mountain Observatory Dome',
                    transition_from_prev: 'Continuous, seconds later.',
                    scene_events: 'Elena climbs the telescope catwalk while Marcus argues with the director.',
                    exit_hook: 'The director locks the dome shutters.'
                },
                {
                    setting: 'Mountain Observatory Dome',
                    scene_events: 'Marcus detonates the relay tower and reveals the fake distress signal.',
                    exit_hook: 'The relay collapses into the ravine.'
                }
            ],
            {
                sequences: [
                    { number: 2, ending_hook: 'Elena intercepts the harbor clerk beside the cargo manifest locker.' },
                    { number: 3, sequence_climax: 'Marcus detonates the relay tower and reveals the fake distress signal.' }
                ]
            },
            2,
            DEFAULT_STORY_FORM
        );
        expect(sceneIssues.some((msg) => msg.includes('prematurely stages Sequence 2\'s ending_hook'))).toBe(true);
        expect(sceneIssues.some((msg) => msg.includes('crosses the Sequence 3 boundary'))).toBe(true);
        expect(sceneIssues.some((msg) => msg.includes('declares a continuous transition'))).toBe(true);
    });

    it('scrubs independent semicolon clauses without false-positive scrubbing trailing em-dash prop lists', () => {
        const truth =
            'The vessel never left orbit; the reactor actually broadcasts fabricated telemetry logs to the crew — brass gauges, copper wire, and oak desks.';

        const leakInSecondClause = 'He discovered the reactor broadcasts fabricated telemetry logs to the crew.';
        expect(textTellsSecret(leakInSecondClause, truth)).toBe(true);
        expect(
            scrubSecretFromText(leakInSecondClause, { truth }, { placeholder: '[REDACTED]' })
        ).toBe('[REDACTED]');

        const innocentPropsOnly = 'She polished the brass gauges and copper wire on the oak desks.';
        expect(textTellsSecret(innocentPropsOnly, truth)).toBe(false);
    });

    it('reconciles scenePlannerBookendsBlock with live drafted prose when hasPreviousProse is true', () => {
        const bookends = {
            destination: DESTINATION,
            spine: [
                { number: 2, opens: 'O2', closes: 'C2', stakes: 'S2' },
                { number: 3, opens: 'Elena steps onto the dock.', closes: 'C3', stakes: 'S3' }
            ]
        };
        const withoutProse = scenePlannerBookendsBlock({ bookends }, 3, { hasPreviousProse: false });
        expect(withoutProse).not.toContain('live terminal prose state');

        const withProse = scenePlannerBookendsBlock({ bookends }, 3, { hasPreviousProse: true });
        expect(withProse).toContain('live terminal prose state');

        const storyForContext = {
            id: 's_prose',
            concept: 'Harbor',
            cast: [{ id: 'c1', name: 'Elena', role: 'protagonist' }],
            bookends,
            sequences: [
                { number: 1, title: 'S1' },
                { number: 2, title: 'S2' },
                { number: 3, title: 'S3' }
            ],
            scenes: { '1': [{ title: 'Scene 2.last' }] },
            prose: { '1-0': { final: 'Elena already boarded the skiff and cast off into the fog.' } }
        };
        const shared = buildSceneSharedContext({
            story: storyForContext,
            seqIdx: 2,
            currentSequence: { number: 3, parent_act: 2, title: 'S3' },
            currentSeqNum: 3,
            allNarrativeModes: NARRATIVE_MODES,
            lengthPlan: computeSequenceLengthPlan(storyForContext as never, 2),
            sequenceLoreBlock: ''
        });
        expect(shared).toContain('live terminal prose state');
    });

    it('propagates story.style.pov_note into <tone_and_atmosphere> for the Scene Planner', () => {
        const { toneXml: withPov } = formatSceneStoryFoundationXml({
            style: {
                pov: '1st Person (Multiple)',
                pov_note: 'Multiple first-person narrators: rotate "I" across Elena and Marcus.'
            }
        });
        expect(withPov).toContain('<pov_directive>1st Person (Multiple) — Multiple first-person narrators: rotate &quot;I&quot; across Elena and Marcus.</pov_directive>');

        const { toneXml: withoutPov } = formatSceneStoryFoundationXml({
            style: { mood: 'Quiet dread' }
        });
        expect(withoutPov).not.toContain('<pov_directive>');
    });

    it('keeps fichtean, mystery, and thriller guides aligned 1:1 with their status_quo-first sequences', () => {
        const fichtean = bankStoryForm('fichtean')!;
        expect(formSequences(fichtean).map((s) => s.title)).toEqual(
            CLASSIC_FORM_SEQUENCE_GUIDES_PART2.fichtean.sequenceGuides.map((g) => g.title)
        );
        const mystery = bankStoryForm('mystery')!;
        expect(formSequences(mystery).map((s) => s.title)).toEqual(
            GENRE_FORM_SEQUENCE_GUIDES.mystery.sequenceGuides.map((g) => g.title)
        );
        const thriller = bankStoryForm('thriller')!;
        expect(formSequences(thriller).map((s) => s.title)).toEqual(
            GENRE_FORM_SEQUENCE_GUIDES.thriller.sequenceGuides.map((g) => g.title)
        );

        for (const form of [...CLASSIC_STORY_FORMS, ...GENRE_STORY_FORMS]) {
            expect(formSequences(form)[0]?.role).toBe('status_quo');
        }
    });
});
