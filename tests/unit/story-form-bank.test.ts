import { describe, expect, it } from 'vitest';
import {
    DEFAULT_STORY_FORM_ID,
    MAX_SEQUENCES_PER_BATCH,
    SEQUENCES_PER_PLANNER_CALL,
    SHORT_FORM_SINGLE_PASS_MAX,
    STORY_FORM_BANK,
    STORY_FORM_LIMITS,
    bankStoryForm
} from '@/config';
import { CLASSIC_STORY_FORMS } from '@/config/storyFormBankClassic';
import { GENRE_STORY_FORMS } from '@/config/storyFormBankGenre';
import {
    bookendsShape,
    formActCount,
    formOf,
    formPhaseEnds,
    formPhaseRanges,
    formSecretDefaults,
    formSequenceBatches,
    formSequenceCount,
    formSequences,
    formatActFunctionGuideXml,
    formatSceneCraftXml,
    formatSequenceCraftGuideXml,
    formatStoryFormXml,
    isStoryForm
} from '@/domain/story';

const forms = STORY_FORM_BANK.map((entry) => entry.form);

describe('story form bank', () => {
    it('opens with the default form and gives every form its own id and name', () => {
        expect(forms[0].id).toBe(DEFAULT_STORY_FORM_ID);
        expect(new Set(forms.map((form) => form.id)).size).toBe(forms.length);
        expect(new Set(forms.map((form) => form.name)).size).toBe(forms.length);
        expect(forms.length).toBe(16);
        expect(bankStoryForm('kishotenketsu')?.name).toBe('Kishōtenketsu');
        expect(bankStoryForm('nope')).toBeNull();
    });

    it.each(forms.map((form) => [form.id, form] as const))('%s is a usable form', (_id, form) => {
        expect(isStoryForm(form)).toBe(true);
        // A story reads its form back unchanged: the numbering is already in reading order.
        const numbers = (read: typeof form) =>
            read.acts.map((act) => [act.number, act.sequences.map((seq) => seq.number)]);
        expect(numbers(formOf({ form }))).toEqual(numbers(form));
        expect(formActCount(form)).toBeLessThanOrEqual(STORY_FORM_LIMITS.maxActs);
        const sequences = formSequences(form);
        expect(sequences.map((seq) => seq.number)).toEqual(sequences.map((_, i) => i + 1));
        expect(sequences.reduce((sum, seq) => sum + seq.weight, 0)).toBeCloseTo(1, 6);
        expect(form.description).toBeTruthy();
        for (const act of form.acts) expect(act.function).toBeTruthy();
        for (const seq of sequences) expect(seq.guidance).toBeTruthy();

        // A role names one sequence, and the roles come in story order.
        const roles = sequences.filter((seq) => seq.role).map((seq) => seq.role);
        expect(new Set(roles).size).toBe(roles.length);
        const order = [
            'status_quo',
            'inciting',
            'lock_in',
            'midpoint',
            'low_point',
            'climax',
            'resolution'
        ];
        const ranks = roles.map((role) => order.indexOf(role as string));
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
        expect(sequences[sequences.length - 1].role).toBe('resolution');
    });

    it.each(forms.map((form) => [form.id, form] as const))(
        '%s gives the planners phases, fixed points and secret slots that fit',
        (_id, form) => {
            const count = formSequenceCount(form);
            const [setupEnd, risingEnd, fallingEnd] = formPhaseEnds(form);
            expect(setupEnd).toBeGreaterThanOrEqual(1);
            expect(risingEnd).toBeGreaterThanOrEqual(setupEnd);
            expect(fallingEnd).toBeGreaterThanOrEqual(risingEnd);
            expect(fallingEnd).toBeLessThan(count);
            expect(formPhaseRanges(form).closing.to).toBe(count);

            const shape = bookendsShape(form);
            expect(shape.first).toBeGreaterThanOrEqual(1);
            expect(shape.midpoint).toBeGreaterThanOrEqual(shape.first);
            expect(shape.midpoint).toBeLessThanOrEqual(count);
            const anchored = shape.rounds.flat().sort((a, b) => a - b);
            expect(new Set(anchored).size).toBe(anchored.length);
            expect(anchored[anchored.length - 1]).toBe(count);

            const secret = formSecretDefaults(form);
            expect(secret.revealSequence).toBeLessThanOrEqual(count);
            for (const clue of secret.clueSequences) {
                expect(clue).toBeGreaterThanOrEqual(1);
                expect(clue).toBeLessThanOrEqual(secret.revealSequence);
            }
            expect(formatStoryFormXml(form)).toContain(`sequences="${count}"`);

            // Multi-act batches stay <= MAX_SEQUENCES_PER_BATCH (3); compact short forms stay <= SHORT_FORM_SINGLE_PASS_MAX (5).
            const formBatches = formSequenceBatches(form);
            const cap = count <= SHORT_FORM_SINGLE_PASS_MAX ? SEQUENCES_PER_PLANNER_CALL : MAX_SEQUENCES_PER_BATCH;
            for (const batch of formBatches) {
                expect(batch.to - batch.from + 1).toBeLessThanOrEqual(cap);
            }
        }
    );

    it('ends the setup phase on the lock-in when a form has one', () => {
        const threeAct = bankStoryForm('three_act')!;
        expect(formPhaseEnds(threeAct)[0]).toBe(3);
        expect(bookendsShape(threeAct).first).toBe(2);
        const beatSheet = bankStoryForm('beat_sheet')!;
        expect(formPhaseEnds(beatSheet)).toEqual([6, 9, 11]);
    });

    it('leaves conflict craft out of a plain form and gives scenes the beat instead', () => {
        const kisho = bankStoryForm('kishotenketsu')!;
        expect(formatActFunctionGuideXml(kisho)).toBe('');
        expect(formatSequenceCraftGuideXml(kisho)).toBe('');
        const scene = formatSceneCraftXml(kisho, 2, [], null, { sceneIndex: 0, totalScenes: 3 });
        expect(scene).toContain('<active_sequence_function>');
        expect(scene).toContain('Sequence 3 of 4: Twist');
        expect(scene).toContain('Scene 1 of 3');
        expect(scene).toContain('not built on conflict');
        expect(scene).not.toContain('active_act_function');
        expect(formatStoryFormXml(kisho)).toContain('<form_note>');
    });

    it('gives every classic and genre novel form an opening status_quo sequence', () => {
        const novelForms = [...CLASSIC_STORY_FORMS, ...GENRE_STORY_FORMS];
        for (const form of novelForms) {
            const sequences = formSequences(form);
            expect(sequences[0]?.role, `${form.id} Sequence 1 role`).toBe('status_quo');
            expect(bookendsShape(form).first, `${form.id} first anchored sequence`).toBeGreaterThanOrEqual(2);
        }
    });
});
