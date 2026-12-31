import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bankStoryForm, DEFAULT_STORY_FORM, MAX_SEQUENCES_PER_BATCH } from '@/config';
import {
    CACHE_POINT,
    SEQUENCE_SECTION_TIERS,
    cacheOrderProblems,
    takeCachePoint
} from '@/domain/prompt/cacheLayout';
import { commonPrefixLength } from '@/domain/prompt/sharedPrefix';
import {
    auditSequencePlanCoherence,
    buildSequenceSharedContext,
    formatPlannedSequencesXml,
    formatSequenceBatchLabel,
    planSequenceBatches
} from '@/domain/story';
import { generateSequences, type PipelineStory } from '@/pipeline';
import { sequencePlannerFormat, sequenceReviewFormat } from '@/pipeline/plannerFormats';
import {
    buildSequenceBatchMission,
    buildSequenceReviewMission
} from '@/pipeline/sequenceBatchMission';
import { logStore, storyStore } from '@/services/storage';
import { makeStructureTestContext } from './helpers/pipelineStructureFixtures';

const REVIEW_PASS =
    '<response><critique_analysis>Strong batch.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';

function makeStoryFixture(overrides: Record<string, unknown> = {}): PipelineStory {
    return {
        id: 'seq_batch_1',
        concept: 'A harbor cartographer uncovers forged tide ledgers concealing illegal salvage.',
        heart_of_the_dilemma: 'Protect her mentor’s reputation or expose the guild’s forged charts.',
        status_quo: 'Oakhaven pier operates on tight morning ferry runs and shared watch bells.',
        target_word_count: 85000,
        book_type: 'full_length',
        author_note: 'Keep harbor details crisp, maritime, and emotionally grounded.',
        strict_anti_patterns: 'Avoid mastermind chess monologues.',
        style: {
            genre_raw: '<primary_engine>Coastal Mystery</primary_engine>',
            tone_raw: '<authorial_triangulation>Tana French and Louise Penny</authorial_triangulation>'
        },
        cast: [
            { id: 'C1', name: 'Mara Vance', role: 'Protagonist', corner_role: 'MAIN_CHARACTER', core_flaw: 'Withholds doubts', core_desire: 'Protect the quay' },
            { id: 'C2', name: 'Dov Kestrel', role: 'Foil', corner_role: 'THE_CHALLENGER', core_flaw: 'Too blunt', core_desire: 'Honest ledgers' }
        ],
        relationships: {
            'Mara Vance->Dov Kestrel': { current: 'Guarded respect', hidden_tension: 'Old debt', trust_level: 5 }
        },
        core_thematic_argument: 'Sunlight beats quiet cover-ups.',
        starting_value_state: 'Complicit silence',
        ending_value_state: 'Public honesty',
        inciting_incident: 'A vanished trawler log surfaces in the tide drawer.',
        threads: [
            { id: 'T1', name: 'Forged Charts', description: 'Trace the altered shoals.', collision_tradeoff: 'Exposes her mentor.' },
            { id: 'T2', name: 'Harbor Trust', description: 'Keep the ferry crew united.' }
        ],
        acts: [
            {
                number: 1,
                title: 'Act I: Low Tide',
                act_mandate: 'Establish the harbor routines and force Mara into the audit before the guild seals the records.',
                knots: [{ threads_involved: 'T1, T2', collision: 'Inspecting the chart delays the ferry.', irreversible_cost: 'Mentor grows suspicious.' }],
                setups_and_payoffs: [{ kind: 'plant', target_id: 'T1', detail: 'Red wax fleck on the tide drawer hinge.' }],
                act_end_handoff: {
                    point_of_no_return: 'Mara removes the forged shoal folio from the archive.',
                    thread_positions: [{ thread_id: 'T1', state: 'Folio stolen' }]
                }
            },
            {
                number: 2,
                title: 'Act II: Rising Squall',
                act_mandate: 'Escalate guild counter-pressure and invert what Mara thought her mentor was protecting.',
                knots: [{ threads_involved: 'T1, T2', collision: 'Ferry curfew blocks the outer buoy.', irreversible_cost: 'Dov loses his berth.' }],
                setups_and_payoffs: [
                    { kind: 'plant', target_id: 'T2', detail: 'Backup brass key kept inside the signal shed.' },
                    { kind: 'payoff', target_id: 'T1', detail: 'Red wax matches the harbor master’s stamp.' }
                ],
                act_end_handoff: {
                    point_of_no_return: 'Mara burns her old license and hands the proof to the ferry union.',
                    thread_positions: [{ thread_id: 'T1', state: 'Open confrontation' }]
                }
            },
            {
                number: 3,
                title: 'Act III: Clear Channel',
                act_mandate: 'Resolve the guild tribunal and establish an honest watch compact for the winter fleet.',
                setups_and_payoffs: [{ kind: 'payoff', target_id: 'T2', detail: 'Backup brass key unlocks the tribunal vault.' }],
                act_end_handoff: {
                    point_of_no_return: 'New harbor charter signed on the quay.',
                    thread_positions: [{ thread_id: 'T1', state: 'Resolved' }]
                }
            }
        ],
        sequences: [],
        lore: [],
        ...overrides
    };
}

function makeSequenceObj(num: number, act: number, overrides: Record<string, unknown> = {}) {
    return {
        number: num,
        parent_act: act,
        title: `Seq ${num}`,
        starting_state: `Start of sequence ${num} at Harbor Dock ${num} with lantern crews ready.`,
        canonical_locations: [`Harbor Dock ${num}`],
        characters_in_focus: ['Mara Vance'],
        dramatic_question: `Can Mara navigate turn ${num}?`,
        sequence_objective: `Complete objective ${num} at Pier ${num}.`,
        description: `Sequence ${num} advances Mara Vance through concrete maritime stakes at Harbor Dock ${num}, escalating guild resistance and shifting alliances.`,
        thread_storylines: [
            { thread_id: 'T1', storyline_advancement: `Advances T1 in ${num}.`, weaving_interaction: `Pressures T2 in ${num}.` }
        ],
        opposition_move: `Guild clerk audits gate ${num}.`,
        sequence_climax: `Climax turn ${num} exposes altered bearing ${num * 10} on the chart table.`,
        ending_hook: `Ending hook ${num} pushes Mara toward Station ${num + 1} with wet manifest ${num}.`,
        next_sequence_boundary_guard: `Hold turn ${num + 1} for next sequence.`,
        ...overrides
    };
}

const UNIQUE_BEATS: Record<number, { start: string; climax: string; end: string }> = {
    3: {
        start: 'Fog clings to the timber chandlery while Mara inspects hemp manifests with Dov beside the coal brazier.',
        climax: 'A hidden surveyor mark on an iron buoy chain points toward illegal night dredging across Shoal Nine.',
        end: 'Curfew lanterns flare across the outer jetty as guild wardens lock down the eastern customs pier.'
    },
    4: {
        start: 'Rain hammers the loft skylights while Mara deciphers torn signal flags beside the brass barometer.',
        climax: 'Comparing tide tables exposes that her trusted mentor altered the dredge clearances three winters ago.',
        end: 'Shaken by the betrayal, Mara grabs the duplicate wax seal and slips down the rope ladder into the squall.'
    },
    5: {
        start: 'Salt spray drenches the flooded breakwater tunnel as Dov waves Mara beneath the rusted iron sluice.',
        climax: 'Guild enforcers confiscate Dov’s harbor berth license while Mara rescues the soaked crew ledger.',
        end: 'Distant patrol whistles echo through cobblestone alleys as the ferry crew hides inside the boatyard attic.'
    },
    6: {
        start: 'Cold dawn breaks over the boarded-up drydock while exhausted dockhands stack oak crates behind the kiln.',
        climax: 'Mara’s refusal to confide earlier leaves the union blindsided when the guild freezes morning wages.',
        end: 'Mara burns her old surveyor license and hands the original proof directly to the gathered ferry union.'
    }
};

function seqXml(num: number, act: number): string {
    const b = UNIQUE_BEATS[num] || {
        start: `Unique start ${num} at location alpha-${num}.`,
        climax: `Unique climax ${num} exposing evidence beta-${num}.`,
        end: `Unique ending ${num} reaching gate gamma-${num}.`
    };
    return `<sequence>
  <number>${num}</number><parent_act>${act}</parent_act><title>Rewoven ${num}</title>
  <sequence_function>Beat ${num}</sequence_function>
  <dramatic_question>Will Mara uncover the next link in turn ${num}?</dramatic_question>
  <starting_state>${b.start}</starting_state>
  <canonical_locations><location>Pier ${num}</location></canonical_locations>
  <description>${b.start} ${b.climax} ${b.end}</description>
  <sequence_objective>Push thread ${num} forward before curfew.</sequence_objective>
  <thread_storylines><thread_storyline><thread_id>T1</thread_id><storyline_advancement>Trace ${num} deepens.</storyline_advancement><weaving_interaction>Strains crew trust in T2.</weaving_interaction></thread_storyline></thread_storylines>
  <opposition_move>Guild warden adapts patrol ${num} off-stage.</opposition_move>
  <characters_in_focus><character>Mara Vance</character></characters_in_focus>
  <sequence_climax>${b.climax}</sequence_climax>
  <ending_hook>${b.end}</ending_hook>
  <next_sequence_boundary_guard>Reserve Dock ${num + 1} encounter for Sequence ${num + 1}.</next_sequence_boundary_guard>
</sequence>`;
}

describe('Per-act & Midpoint-aware sub-act sequence batching', () => {
    beforeEach(() => {
        vi.spyOn(storyStore, 'loadStory').mockResolvedValue(null);
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
        vi.spyOn(logStore, 'saveLogs').mockResolvedValue(undefined);
    });

    it('partitions forms along act boundaries with Midpoint sub-act splits and no 1-seq orphans', () => {
        const shapeOf = (id: string) =>
            planSequenceBatches(bankStoryForm(id)!, null).map((b) => b.to - b.from + 1);

        expect(shapeOf('eight_sequence')).toEqual([2, 2, 2, 2]);
        expect(shapeOf('three_act')).toEqual([3, 3, 2]);
        expect(shapeOf('story_circle')).toEqual([2, 2, 2, 2]);
        expect(shapeOf('seven_point')).toEqual([2, 3, 2]);
        expect(shapeOf('tragedy')).toEqual([2, 2, 3]);
        expect(shapeOf('fichtean')).toEqual([3, 2, 1, 1]);
        expect(shapeOf('serial_episode')).toEqual([2, 3, 1]);
        expect(shapeOf('thriller')).toEqual([3, 2, 2, 2]);
        expect(shapeOf('mystery')).toEqual([3, 2, 2, 3]);
        expect(shapeOf('heros_journey')).toEqual([3, 2, 2, 2, 3]);
        expect(shapeOf('romance')).toEqual([2, 2, 2, 2, 2, 2]);
        expect(shapeOf('beat_sheet')).toEqual([3, 2, 2, 2, 3, 3]);

        // Compact short forms with zero secrets stay in a single pass
        expect(shapeOf('short_story')).toEqual([5]);
        expect(shapeOf('freytag')).toEqual([5]);
        expect(shapeOf('kishotenketsu')).toEqual([4]);
        expect(shapeOf('blank_board')).toEqual([3]);

        // Labels and sub-act indices on default Eight Sequences
        const eightBatches = planSequenceBatches(DEFAULT_STORY_FORM, null);
        expect(eightBatches.map(formatSequenceBatchLabel)).toEqual([
            'Act 1 (Sequences 1–2)',
            'Act 2A (Sequences 3–4)',
            'Act 2B (Sequences 5–6)',
            'Act 3 (Sequences 7–8)'
        ]);

        // Secret reveal mid-batch splits further and re-indexes subActIndex/subActCount cleanly
        const withReveal = planSequenceBatches(DEFAULT_STORY_FORM, {
            secret_vault: [
                { id: 's1', title: 'Hidden Ledger', truth: 'Truth', status: 'hidden', reveal_anchor: { sequence_number: 6 } }
            ]
        });
        expect(withReveal).toEqual([
            { from: 1, to: 2, actNumber: 1 },
            { from: 3, to: 4, actNumber: 2, subActIndex: 1, subActCount: 3 },
            { from: 5, to: 5, actNumber: 2, subActIndex: 2, subActCount: 3 },
            { from: 6, to: 6, actNumber: 2, subActIndex: 3, subActCount: 3 },
            { from: 7, to: 8, actNumber: 3 }
        ]);
        for (const b of withReveal) {
            expect(b.to - b.from + 1).toBeLessThanOrEqual(MAX_SEQUENCES_PER_BATCH);
        }
    });

    it('keeps Tiers 1–2 byte-identical across Act 1, Act 2A, Act 2B, and Act 3 (including with Bookends ON)', () => {
        const story = makeStoryFixture({
            bookends: {
                destination: {
                    opening: { event: 'Audit arrives.', stakes: 'Yard.', no_return: 'Sealed.' },
                    midpoint: { event: 'Stamp match.', stakes: 'Mentor.', no_return: 'Exposed.' },
                    closing: { event: 'New charter.', stakes: 'Harbor.', no_return: 'Reformed.' }
                },
                spine: []
            }
        });
        const batches = planSequenceBatches(DEFAULT_STORY_FORM, story as never);
        const contexts = batches.map((batch, i) =>
            buildSequenceSharedContext({
                story: story as never,
                form: DEFAULT_STORY_FORM,
                batch,
                plannedBefore: i > 0 ? [makeSequenceObj(batches[i - 1].to, batches[i - 1].actNumber || 1)] : []
            })
        );

        for (const ctx of contexts) {
            expect(ctx).toContain(CACHE_POINT);
            expect(cacheOrderProblems(ctx, SEQUENCE_SECTION_TIERS)).toEqual([]);
        }

        const threadsEnd = contexts[0].indexOf('</narrative_threads>') + '</narrative_threads>'.length;
        expect(threadsEnd).toBeGreaterThan(200);
        for (let i = 1; i < contexts.length; i++) {
            const shared = commonPrefixLength(takeCachePoint(contexts[0]).prompt, takeCachePoint(contexts[i]).prompt);
            expect(shared).toBeGreaterThanOrEqual(threadsEnd);
        }
        // Batch-scoped <story_scale> sits strictly after </narrative_threads>
        expect(contexts[1].indexOf('<story_scale>')).toBeGreaterThan(contexts[1].indexOf('</narrative_threads>'));
        expect(contexts[1]).toContain('Sequence 3');
        expect(contexts[1]).not.toContain('Sequence 7');
        expect(contexts[0]).toContain('<book_scale>');
    });

    it('renders active/completed/horizon <act_descriptions> and enriches prior-seam handoff', () => {
        const story = makeStoryFixture();
        const batches = planSequenceBatches(DEFAULT_STORY_FORM, story as never);
        const act2APrompt = buildSequenceSharedContext({
            story: story as never,
            form: DEFAULT_STORY_FORM,
            batch: batches[1], // Act 2A [3..4]
            plannedBefore: [makeSequenceObj(1, 1), makeSequenceObj(2, 1)]
        });

        expect(act2APrompt).toContain('number="1"');
        expect(act2APrompt).toContain('focus="completed"');
        expect(act2APrompt).toContain('Earlier Plants:');
        expect(act2APrompt).toContain('number="2"');
        expect(act2APrompt).toContain('focus="active"');
        expect(act2APrompt).toContain('Part 1 of 2');
        expect(act2APrompt).toContain('number="3"');
        expect(act2APrompt).toContain('focus="horizon"');
        expect(act2APrompt).toContain('Upcoming Payoffs to Seed Early:');
        expect(act2APrompt).toContain('Backup brass key unlocks the tribunal vault.');

        // Immediately preceding sequence (2) carries starting_state + characters_in_focus; older (1) stays compact
        const plannedXml = formatPlannedSequencesXml([makeSequenceObj(1, 1), makeSequenceObj(2, 1)]);
        const seq1Slice = plannedXml.slice(plannedXml.indexOf('number="1"'), plannedXml.indexOf('number="2"'));
        const seq2Slice = plannedXml.slice(plannedXml.indexOf('number="2"'));
        expect(seq1Slice).not.toContain('<starting_state>');
        expect(seq2Slice).toContain('<starting_state>');
        expect(seq2Slice).toContain('<characters_in_focus>Mara Vance</characters_in_focus>');
    });

    it('builds role-accurate <batch_mission> and <review_mission> without false Midpoint or PNR demands', () => {
        const story = makeStoryFixture();
        const [b1, b2A, b2B, b3] = planSequenceBatches(DEFAULT_STORY_FORM, story as never);

        const m2A = buildSequenceBatchMission(DEFAULT_STORY_FORM, b2A, story);
        const r2A = buildSequenceReviewMission(DEFAULT_STORY_FORM, b2A, story);
        expect(m2A).toContain('part="1 of 2"');
        expect(m2A).toContain('transformative discovery, reversal, or commitment');
        expect(m2A).toContain('Reserve Act 2\'s closing Point of No Return strictly for Sequences 5–6');
        expect(r2A).toContain('without failing this batch for leaving them unspent');
        expect(sequenceReviewFormat(DEFAULT_STORY_FORM, b2A)).toContain('do NOT fail this batch');

        const m2B = buildSequenceBatchMission(DEFAULT_STORY_FORM, b2B, story);
        const r2B = buildSequenceReviewMission(DEFAULT_STORY_FORM, b2B, story);
        expect(m2B).toContain('Final Sub-Act Completion (Part 2 of 2)');
        expect(m2B).toContain('land Sequence 6\'s ending_hook squarely on Act 2\'s Point of No Return');
        expect(r2B).toContain('combined with this batch fulfill every Act 2');
        expect(sequencePlannerFormat(DEFAULT_STORY_FORM, b2B)).toContain('Final part (Part 2 of 2)');

        // Mystery Act 2A [4..5] has Midpoint at Seq 6 (Act 2B) — must NOT demand a Midpoint in Act 2A!
        const mysteryBatches = planSequenceBatches(bankStoryForm('mystery')!, null);
        const mMystery2A = buildSequenceBatchMission(bankStoryForm('mystery')!, mysteryBatches[1]);
        expect(mMystery2A).not.toContain('Midpoint');

        // Plain Kishōtenketsu stays conflict-free
        const kisho = bankStoryForm('kishotenketsu')!;
        const mKisho = buildSequenceBatchMission(kisho, { from: 1, to: 4 });
        expect(mKisho).toContain('non-conflict');
        expect(mKisho).not.toContain('antagonist');

        // Act 1 seam has no prior sequence; Act 3 references earlier plants
        expect(buildSequenceBatchMission(DEFAULT_STORY_FORM, b1, story)).not.toContain('<seam_handoff>');
        expect(buildSequenceBatchMission(DEFAULT_STORY_FORM, b3, story)).toContain('Earlier-Act Continuity');
    });

    it('catches cross-batch duplication, non-adjacent rewinds, and stale seams without re-flagging history', () => {
        const prev1 = makeSequenceObj(1, 1);
        const prev2 = makeSequenceObj(2, 1, {
            ending_hook: 'Mara enters the lantern shed holding the damp chart.'
        });
        const dupClimax3 = makeSequenceObj(3, 2, {
            starting_state: prev1.starting_state, // stale seam duplicate + rewind vs prev2
            sequence_climax: prev1.sequence_climax // duplicate climax across acts
        });
        const issues = auditSequencePlanCoherence([dupClimax3], makeStoryFixture(), DEFAULT_STORY_FORM, {
            plannedBefore: [prev1, prev2]
        });
        expect(issues.some((i) => i.includes('Sequence 1 and Sequence 3 duplicate the same sequence_climax'))).toBe(true);
        expect(issues.some((i) => i.includes('Sequence 1 and Sequence 3 duplicate the same starting_state'))).toBe(true);

        // Historical duplicate wholly inside plannedBefore is NOT re-flagged on Act 3
        const dupHist = [makeSequenceObj(1, 1), makeSequenceObj(2, 1, { ending_hook: prev1.ending_hook })];
        const cleanAct3 = [
            makeSequenceObj(7, 3, {
                starting_state: 'Tribunal clerks unlock the cedar courtroom gallery beside the brass bell tower.',
                sequence_climax: 'Assembly aldermen read the tampered dredge invoice aloud under stormlamps.',
                ending_hook: 'Magistrates suspend guild shipping licenses pending sworn dockyard testimony.'
            }),
            makeSequenceObj(8, 3, {
                starting_state: 'Dawn sunlight warms the drydock slipway while riggers paint fresh berth numbers.',
                sequence_climax: 'Independent ferry captains ratify the open harbor compact on oak tables.',
                ending_hook: 'Morning ferries sound clear horns gliding smoothly past the restored breakwater.'
            })
        ];
        const act3Issues = auditSequencePlanCoherence(cleanAct3, makeStoryFixture(), DEFAULT_STORY_FORM, {
            plannedBefore: dupHist
        });
        expect(act3Issues).toEqual([]);
    });

    it('re-weaves only Act 2 sequences while preserving Act 1 sequences, scenes, and prose with a restore point', async () => {
        const initialSeqs = [1, 2, 3, 4, 5, 6, 7, 8].map((n) =>
            makeSequenceObj(n, n <= 2 ? 1 : n <= 6 ? 2 : 3)
        );
        const story = makeStoryFixture({
            sequences: initialSeqs,
            scenes: {
                '0': [{ number: '1.1', title: 'Keep Me Act 1' }],
                '2': [{ number: '3.1', title: 'Drop Me Act 2' }],
                '6': [{ number: '7.1', title: 'Drop Me Act 3' }]
            },
            beats: { '0-0': 'Keep beat', '2-0': 'Drop beat' },
            prose: { '0-0': { final: 'Keep prose Act 1.' }, '2-0': { final: 'Drop prose Act 2.' } },
            story_so_far: 'Act 1 summary preserved.'
        });

        const calls: string[] = [];
        const callAI = vi.fn(async (prompt: string, _sys: string, _j: boolean, logName: string) => {
            calls.push(logName);
            if (logName.includes('Reviewer')) return REVIEW_PASS;
            if (logName.includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
            const m = /This reply holds .*?Sequences (\d+)–(\d+)/.exec(prompt);
            const from = Number(m?.[1]);
            const to = Number(m?.[2]);
            return `<response><sequences>${Array.from({ length: to - from + 1 }, (_, i) => seqXml(from + i, 2)).join('')}</sequences></response>`;
        });

        const { ctx, getStorySnapshot } = makeStructureTestContext(story, callAI as never);
        await generateSequences(ctx, story, true, { onlyActNumber: 2 });

        const updated = getStorySnapshot();
        const seqs = updated.sequences as Array<{ number: number; title: string }>;
        expect(seqs.map((s) => s.title)).toEqual([
            'Seq 1',
            'Seq 2',
            'Rewoven 3',
            'Rewoven 4',
            'Rewoven 5',
            'Rewoven 6',
            'Seq 7',
            'Seq 8'
        ]);
        expect(updated.scenes).toEqual({ '0': [{ number: '1.1', title: 'Keep Me Act 1' }] });
        expect(updated.beats).toEqual({ '0-0': 'Keep beat' });
        expect(updated.prose).toEqual({ '0-0': { final: 'Keep prose Act 1.' } });
        expect(updated.story_so_far).toBe('Act 1 summary preserved.');
        // Two sub-act planner calls + two reviewer calls for Act 2A and Act 2B ONLY
        expect(calls.filter((c) => c.startsWith('Sequence Agent (Attempt'))).toHaveLength(2);
        expect(calls.filter((c) => c.startsWith('Sequence Agent Reviewer'))).toHaveLength(2);
    });
});
