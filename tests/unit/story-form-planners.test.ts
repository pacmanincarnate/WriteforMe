import { describe, expect, it } from 'vitest';
import {
    DEFAULT_STORY_FORM,
    resolveNarrativeActForSequence,
    resolveNarrativeSequenceForIndex
} from '@/config';
import { allocateThreadBeats } from '@/domain/series';
import {
    formCraftSlot,
    formPhaseForSequence,
    formPhaseRanges,
    formSecretDefaults,
    formSequenceBatches,
    formSequenceCount,
    formatActFunctionGuideXml,
    formatSequenceCraftGuideXml,
    formatSceneCraftXml,
    formatStoryFormXml,
    normalizeSecretVault,
    normalizeStoryForm,
    parseSequencesXML,
    sequenceBatchOf,
    sceneCraftFor,
    storySequenceCount
} from '@/domain/story';
import {
    ensureActOutputCompleteness,
    ensureSequenceOutputCompleteness,
    validateStructuralOutput
} from '@/domain/validation';
import {
    actPlannerFormat,
    actReviewFormat,
    sequencePlannerFormat,
    sequenceReviewFormat
} from '@/pipeline/plannerFormats';
import { PROMPTS } from '@/prompts';
import type { FormSequenceRole, StoryForm } from '@/types';

/** A form from act sizes, with roles by sequence number. */
function makeForm(split: number[], roles: Record<number, FormSequenceRole> = {}): StoryForm {
    let number = 0;
    return normalizeStoryForm({
        id: 'test',
        name: 'Test Form',
        version: 1,
        chosen_by: 'writer',
        acts: split.map((size, actIdx) => ({
            number: actIdx + 1,
            title: `Part ${actIdx + 1}`,
            function: `What part ${actIdx + 1} does.`,
            sequences: Array.from({ length: size }, () => {
                number += 1;
                return {
                    number,
                    title: `Beat ${number}`,
                    function: `Beat ${number} function`,
                    role: roles[number],
                    weight: 1
                };
            })
        }))
    });
}

const FOUR_PART = makeForm([1, 1, 1, 1]);
const TWELVE = makeForm([3, 6, 3], { 3: 'inciting', 6: 'midpoint', 9: 'low_point' });
const count = (text: string, needle: string): number => text.split(needle).length - 1;

describe('form phases and craft slots', () => {
    it('gives each default sequence its own craft slot', () => {
        const slots = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => formCraftSlot(DEFAULT_STORY_FORM, n));
        expect(slots).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        expect(formPhaseRanges(DEFAULT_STORY_FORM)).toEqual({
            setup: { from: 1, to: 2 },
            rising: { from: 3, to: 4 },
            falling: { from: 5, to: 6 },
            closing: { from: 7, to: 8 }
        });
    });

    it('ends each phase on the role that closes it', () => {
        expect(formPhaseRanges(TWELVE)).toEqual({
            setup: { from: 1, to: 3 },
            rising: { from: 4, to: 6 },
            falling: { from: 7, to: 9 },
            closing: { from: 10, to: 12 }
        });
        expect(formCraftSlot(TWELVE, 2)).toBe(1);
        expect(formCraftSlot(TWELVE, 3)).toBe(2);
        expect(formCraftSlot(TWELVE, 6)).toBe(4);
        expect(formCraftSlot(TWELVE, 11)).toBe(7);
        expect(formCraftSlot(TWELVE, 12)).toBe(8);
    });

    it('falls back to act breaks when a form has no roles', () => {
        expect([1, 2, 3, 4].map((n) => formPhaseForSequence(FOUR_PART, n))).toEqual([
            'setup',
            'rising',
            'falling',
            'closing'
        ]);
        expect(formCraftSlot(FOUR_PART, 4)).toBe(8);
    });

    it('always leaves the last sequence in the closing phase', () => {
        const three = makeForm([3]);
        expect(formPhaseForSequence(three, 3)).toBe('closing');
        expect(formPhaseForSequence(three, 1)).toBe('setup');
    });
});

describe('the form as the planners read it', () => {
    it('lists every act and sequence of the form', () => {
        const xml = formatStoryFormXml(TWELVE);
        expect(xml).toContain('<story_form name="Test Form" acts="3" sequences="12">');
        expect(count(xml, '<sequence number=')).toBe(12);
        expect(xml).toContain('holds="Sequences 4–9"');
        expect(xml).toContain('<sequence number="6" act="2" role="midpoint">');
    });

    it('carries the default form guidance and a pinned beat', () => {
        expect(formatStoryFormXml(DEFAULT_STORY_FORM)).toContain(
            '<deliver>Drive active, intelligent resistance'
        );
        const pinned = makeForm([2, 2]);
        pinned.acts[1].sequences[0].pinned = 'The bridge falls.';
        expect(formatStoryFormXml(pinned)).toContain(
            '<fixed_by_author>The bridge falls.</fixed_by_author>'
        );
    });

    it('writes one craft entry per sequence, numbered by the form', () => {
        const xml = formatSequenceCraftGuideXml(TWELVE);
        expect(count(xml, '<sequence_craft number=')).toBe(12);
        expect(xml).toContain('<sequence_craft number="12" act="3" parent_act="ACT_3"');
        expect(count(formatSequenceCraftGuideXml(DEFAULT_STORY_FORM), '<sequence_craft ')).toBe(8);
    });

    it('scopes each act function to the sequences of the form', () => {
        const xml = formatActFunctionGuideXml(TWELVE);
        expect(xml).toContain('id="ACT_2A" scope="Sequences 4–6"');
        expect(xml).toContain('Act 2 = Sequences 4–9');
        expect(formatActFunctionGuideXml(DEFAULT_STORY_FORM)).toContain(
            'id="ACT_3" scope="Sequences 7–8"'
        );
    });
});

describe('planner output formats', () => {
    const threads = [{ id: 'T1', name: 'Main' }];

    it('asks the act planner for every act of the form', () => {
        const def = actPlannerFormat(DEFAULT_STORY_FORM, threads, ['Ana', 'Ben']);
        expect(def).toContain('You MUST generate all 3 acts');
        expect(count(def, '      <number>')).toBe(3);
        expect(def).toContain('Act II houses 4 Sequences (Seq 3:');

        const four = actPlannerFormat(FOUR_PART, [], []);
        expect(four).toContain('You MUST generate all 4 acts');
        expect(count(four, '      <number>')).toBe(4);
        expect(four).toContain('Act IV houses 1 Sequence (Seq 4: Beat 4 function).');
        expect(four).toContain('<thread_id>T1</thread_id>');
        expect(actReviewFormat(FOUR_PART, [])).toContain('each of the 4 Acts');
    });

    it('asks the sequence planner for every sequence of the form', () => {
        const def = sequencePlannerFormat(DEFAULT_STORY_FORM);
        expect(def).toContain('EXACTLY 8 SEQUENCES across all 3 Acts');
        expect(def).toContain('<!-- 1, 2, or 3 -->');
        expect(def).toContain('(Act 1: 1-2, Act 2: 3-6, Act 3: 7-8)');

        const twelve = sequencePlannerFormat(TWELVE);
        expect(twelve).toContain('EXACTLY 12 SEQUENCES across all 3 Acts');
        expect(twelve).toContain('- Act 2: Sequence 4 (Beat 4 function), Sequence 5');
        expect(twelve).toContain('final sequence resolution for Sequence 12');
        expect(sequencePlannerFormat(FOUR_PART)).toContain(
            '(Act 1: 1, Act 2: 2, Act 3: 3, Act 4: 4)'
        );
        expect(sequenceReviewFormat(TWELVE)).toContain(
            'exactly 12 sequences across Acts 1, 2, and 3'
        );
    });

    it('points the four planner prompts at the form', () => {
        for (const key of ['actAgent', 'actReview', 'sequenceAgent', 'sequenceReview'] as const) {
            expect(PROMPTS[key]).toContain('<story_form>');
        }
    });
});

describe('repair of cut-off plans follows the form', () => {
    it('writes the sequences of a five-sequence form when the reply held none', () => {
        const form = makeForm([1, 3, 1], { 3: 'midpoint' });
        const report = ensureSequenceOutputCompleteness('<response></response>', { form });
        expect(formSequenceCount(form)).toBe(5);
        expect(count(report.rawOutput, '<sequence>')).toBe(5);
        expect(report.rawOutput).toContain(
            '<sequence_function>Beat 5 function</sequence_function>'
        );
        expect(report.rawOutput).toContain('<parent_act>3</parent_act>');
    });

    it('fills an act mandate from the sequences the form places in that act', () => {
        const report = ensureActOutputCompleteness(
            '<response><acts><act><number>4</number><title>Four</title></act></acts></response>',
            { form: FOUR_PART }
        );
        expect(report.rawOutput).toContain('Beat 4 function (Sequence 4)');
    });
});

describe('repair of cut-off plans reads escaped headings', () => {
    it('does not add a heading the model wrote with an escaped ampersand', () => {
        const mandate = [
            'THEMATIC &amp; STRUCTURAL FUNCTION',
            'DRAMATIC ARC &amp; PACING CURVES',
            'THREAD PROGRESSION &amp; CONVERGENCE',
            'CHARACTER &amp; PSYCHOLOGICAL JOURNEY',
            'ANTICIPATED ISSUES &amp; CRITICAL CONSTRAINTS'
        ]
            .map((h) => `- **${h}:** Written.`)
            .join('\n');
        const acts = ensureActOutputCompleteness(
            `<response><acts><act><number>1</number><act_mandate>${mandate}</act_mandate></act></acts></response>`,
            {}
        );
        expect(acts.repairs.filter((r) => r.includes('heading'))).toEqual([]);

        const seqs = ensureSequenceOutputCompleteness(
            `<response><sequences><sequence><number>1</number><description>${mandate}</description><sequence_climax>c</sequence_climax><ending_hook>h</ending_hook><next_sequence_boundary_guard>g</next_sequence_boundary_guard></sequence></sequences></response>`,
            {}
        );
        expect(seqs.repairs.filter((r) => r.includes('Sequence 1: Added'))).toEqual([]);
    });
});

describe('secrets, scene craft and series follow the form', () => {
    it('places a reveal and its clues by role', () => {
        expect(formSecretDefaults(DEFAULT_STORY_FORM)).toEqual({
            revealAct: 3,
            revealSequence: 7,
            clueSequences: [2, 5]
        });
        expect(formSecretDefaults(FOUR_PART)).toEqual({
            revealAct: 3,
            revealSequence: 3,
            clueSequences: [2, 2]
        });
    });

    it('pulls a secret planned past the end of the form back inside it', () => {
        const [secret] = normalizeSecretVault(
            [
                {
                    title: 'The page',
                    truth: 'It was him.',
                    reveal_target_sequence: 7,
                    reveal_target_act: 3,
                    clue_schedule: [{ sequence_number: 6, behavioral_directive: 'x' }]
                }
            ],
            { form: FOUR_PART }
        );
        expect(secret.reveal_anchor).toMatchObject({ act_number: 4, sequence_number: 4 });
        expect(secret.clue_schedule[0].sequence_number).toBe(4);

        const [byDefault] = normalizeSecretVault([{ title: 'The page', truth: 'It was him.' }]);
        expect(byDefault.reveal_anchor).toMatchObject({ act_number: 3, sequence_number: 7 });
        expect(byDefault.clue_schedule.map((c) => c.sequence_number)).toEqual([2, 5]);
    });

    it('gives a scene the craft of its phase', () => {
        const sequences = Array.from({ length: 12 }, (_, i) => ({ number: i + 1 }));
        const late = sceneCraftFor(TWELVE, 8, sequences);
        expect(late.act.id).toBe('ACT_2B');
        expect(late.act.sequenceScope).toBe('Sequences 7–9');
        expect(late.sequence.id).toBe('SEQUENCE_6');
        expect(formatSceneCraftXml(TWELVE, 11, sequences)).toContain('SEQUENCE_8');

        const eight = Array.from({ length: 8 }, (_, i) => ({
            number: i + 1,
            parent_act: [1, 1, 2, 2, 2, 2, 3, 3][i]
        }));
        for (let i = 0; i < 8; i++) {
            const craft = sceneCraftFor(DEFAULT_STORY_FORM, i, eight);
            expect(craft.sequence.id).toBe(`SEQUENCE_${i + 1}`);
            expect(craft.act).toEqual(resolveNarrativeActForSequence(i, eight));
        }
    });

    it('reads a story off its form by position and keeps an override', () => {
        const nine = Array.from({ length: 9 }, (_, i) => ({ number: i + 1, parent_act: 2 }));
        expect(sceneCraftFor(DEFAULT_STORY_FORM, 4, nine).sequence).toEqual(
            resolveNarrativeSequenceForIndex(4, nine)
        );
        const pinned = [{ number: 1, narrative_sequence_id: 'SEQUENCE_5' }];
        expect(sceneCraftFor(makeForm([1, 1, 1]), 0, pinned).sequence.id).toBe('SEQUENCE_5');
    });

    it('counts the sequences of a series book from its form', () => {
        expect(storySequenceCount({ form: TWELVE })).toBe(12);
        expect(allocateThreadBeats([], 12)).toEqual([]);
    });

describe('sequence batches', () => {
    const twelve = normalizeStoryForm({
        id: 'custom',
        name: 'Twelve',
        version: 1,
        chosen_by: 'writer',
        acts: [5, 4, 3].map((size, actIdx) => ({
            number: actIdx + 1,
            title: `Part ${actIdx + 1}`,
            function: 'Function.',
            sequences: Array.from({ length: size }, (_, i) => ({
                number: 0,
                title: `Beat ${actIdx + 1}.${i + 1}`,
                function: `Beat ${actIdx + 1}.${i + 1}`,
                weight: 1
            }))
        }))
    });
    const block = (n: number) =>
        `<sequence><number>${n}</number><title>Seq ${n}</title><description>Body ${n}</description></sequence>`;

    it('plans multi-act forms in balanced <=3-sequence act/sub-act batches', () => {
        expect(formSequenceBatches(DEFAULT_STORY_FORM)).toEqual([
            { from: 1, to: 2, actNumber: 1 },
            { from: 3, to: 4, actNumber: 2, subActIndex: 1, subActCount: 2 },
            { from: 5, to: 6, actNumber: 2, subActIndex: 2, subActCount: 2 },
            { from: 7, to: 8, actNumber: 3 }
        ]);
        expect(formSequenceBatches(twelve)).toEqual([
            { from: 1, to: 3, actNumber: 1, subActIndex: 1, subActCount: 2 },
            { from: 4, to: 5, actNumber: 1, subActIndex: 2, subActCount: 2 },
            { from: 6, to: 7, actNumber: 2, subActIndex: 1, subActCount: 2 },
            { from: 8, to: 9, actNumber: 2, subActIndex: 2, subActCount: 2 },
            { from: 10, to: 12, actNumber: 3 }
        ]);
        expect(sequenceBatchOf({ sequence_batch: { from: 6, to: 9 } })).toEqual({ from: 6, to: 9 });
        expect(sequenceBatchOf({})).toBeNull();
        expect(sequenceBatchOf({ sequence_batch: { from: 4, to: 2 } })).toBeNull();
    });

    it('asks for, parses and checks only the sequences of the batch', () => {
        const batch = { from: 6, to: 9 };
        const format = sequencePlannerFormat(twelve, batch);
        expect(format).toContain('EXACTLY 4 SEQUENCES, numbered 6 to 9');
        expect(format).toContain('- Act 2: Sequence 6 (Beat 2.1)');
        expect(format).not.toContain('- Act 1:');
        expect(format).toContain('<number>6</number>');
        expect(format).toContain('Sequences 1 to 5 are already planned');
        expect(format).toContain('Sequences 10 to 12 are planned next');
        expect(sequenceReviewFormat(twelve, batch)).toContain(
            'exactly 4 sequences, numbered 6 to 9, are required in this batch.'
        );
        // The whole-form format is unchanged by batches.
        expect(sequencePlannerFormat(DEFAULT_STORY_FORM)).toContain('EXACTLY 8 SEQUENCES across all 3 Acts');

        const reply = `<response><sequences>${[6, 7, 8, 9].map(block).join('')}</sequences></response>`;
        const parsed = parseSequencesXML(reply, twelve, batch);
        expect(parsed.map((seq) => seq.number)).toEqual([6, 7, 8, 9]);
        expect(parsed.map((seq) => seq.parent_act)).toEqual([2, 2, 2, 2]);
        expect(
            validateStructuralOutput('Sequence Agent', { sequences: parsed }, {
                form: twelve,
                sequence_batch: batch
            }).valid
        ).toBe(true);
        expect(
            validateStructuralOutput('Sequence Agent', { sequences: parsed.slice(1) }, {
                form: twelve,
                sequence_batch: batch
            }).errors[0]
        ).toContain('Exactly 4 sequences required for Sequences 6 to 9 (got 3)');
    });

    it('repairs a cut-off batch to its own sequences and no others', () => {
        const batch = { from: 6, to: 9 };
        const cut = `<response><sequences>${block(6)}${block(7)}`;
        const fixed = ensureSequenceOutputCompleteness(cut, { form: twelve, sequence_batch: batch });
        const numbers = parseSequencesXML(fixed.rawOutput, twelve, batch).map((seq) => seq.number);
        expect(numbers).toEqual([6, 7, 8, 9]);
        expect(fixed.rawOutput).not.toContain('<number>1</number>');
        expect(fixed.rawOutput).not.toContain('<number>10</number>');
    });
});
});
