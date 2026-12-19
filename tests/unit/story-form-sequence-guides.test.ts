import { describe, expect, it } from 'vitest';
import {
    BLANK_STORY_FORM_ID,
    STORY_FORM_BANK,
    STORY_FORM_SEQUENCE_GUIDES,
    bankStoryForm,
    formatSequenceFormGuideXml,
    resolveSequenceCraftGuide
} from '@/config';
import { formSequenceCount, normalizeStoryForm } from '@/domain/story';

describe('Per-form Sequence Craft Guides (all 15 bank forms + custom fallback)', () => {
    it('provides dedicated formRhythm, actGuides, and sequenceGuides for all 15 named bank forms', () => {
        const namedForms = STORY_FORM_BANK.filter((e) => e.form.id !== BLANK_STORY_FORM_ID);
        expect(namedForms).toHaveLength(15);

        for (const { form } of namedForms) {
            const spec = STORY_FORM_SEQUENCE_GUIDES[form.id];
            expect(spec, `Missing guide spec for ${form.id}`).toBeDefined();
            expect(spec.formRhythm.length).toBeGreaterThan(20);
            expect(spec.actGuides.length).toBe(form.acts.length);
            expect(spec.sequenceGuides.length).toBe(formSequenceCount(form));

            for (const seq of form.acts.flatMap((a) => a.sequences)) {
                const resolved = resolveSequenceCraftGuide(form, seq);
                expect(resolved.purpose.length).toBeGreaterThan(15);
                expect(resolved.craftMove.length).toBeGreaterThan(15);
                expect(resolved.watchOut.length).toBeGreaterThan(15);
            }
        }
    });

    it('gives Kishōtenketsu authentic non-conflict craft guidance', () => {
        const kisho = bankStoryForm('kishotenketsu')!;
        const xml = formatSequenceFormGuideXml(kisho);
        expect(xml).toContain('contrast, pattern, and sudden recognition');
        expect(xml).toContain('Do not invent an antagonist');
        expect(xml).not.toContain('Dark Night');
    });

    it('scopes <sequence_form_guide> strictly to the active batch', () => {
        const hero = bankStoryForm('heros_journey')!;
        const xml = formatSequenceFormGuideXml(hero, { from: 6, to: 9 });
        expect(xml).toContain('scope="Sequences 6-9"');
        expect(xml).toContain('number="6"');
        expect(xml).toContain('number="9"');
        expect(xml).not.toContain('number="1"');
        expect(xml).not.toContain('number="12"');
    });

    it('resolves blank_board and custom/saved forms cleanly without empty entries', () => {
        const blank = bankStoryForm(BLANK_STORY_FORM_ID)!;
        const custom = normalizeStoryForm({
            id: 'custom',
            name: 'Custom Hybrid',
            version: 1,
            chosen_by: 'writer',
            acts: [
                {
                    number: 1,
                    title: 'Start',
                    function: 'Open',
                    sequences: [
                        { number: 1, title: 'The Ordinary World', function: 'The Ordinary World', weight: 1 },
                        { number: 2, title: 'Unlisted Custom Turn', function: 'Custom', role: 'midpoint', weight: 1 },
                        { number: 3, title: 'Brand New Finale', function: 'End', weight: 1 }
                    ]
                }
            ]
        });

        expect(formatSequenceFormGuideXml(blank)).toContain('<sequence_guide number="1"');
        const customXml = formatSequenceFormGuideXml(custom);
        expect(customXml).toContain('number="1"');
        expect(customXml).toContain('number="2"');
        expect(customXml).toContain('number="3"');
        // Sequence 1 inherits the authored "The Ordinary World" guide via cross-bank title match
        expect(customXml).toContain('Give the ordinary world real warmth or weight');
    });
});
